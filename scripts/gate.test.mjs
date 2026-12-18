// Run with: pnpm test:spec
//
// Tests of scripts/gate.mjs: the tier decision (a pure function over a list of
// paths), the plan text, and the runner. The runner tests put a fake `pnpm`
// first on PATH. It prints "RAN <args> lock=<yes|no> held=<P1I_HEAVY_LOCK_HELD>"
// and exits 0, or 1 when its arguments contain FAKE_PNPM_FAIL. Nothing real
// runs. Each run gets its own heavy-run lock directory, so the real lock
// (~/.cache/p1i/heavy.lock) is never touched.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { changedFiles, classify, decide, formatPlan, globToRegExp } from './gate.mjs'

const GATE = join(dirname(fileURLToPath(import.meta.url)), 'gate.mjs')

const names = (d) => d.steps.map((s) => s.name)
const cmds = (d) => d.steps.map((s) => s.cmd.join(' '))
const heavyOf = (d) => Object.fromEntries(d.steps.map((s) => [s.name, s.heavy]))

describe('gate: the path rules', () => {
  it('globToRegExp: ** matches zero or more folders, * stays in one folder', () => {
    assert.ok(globToRegExp('**/package.json').test('package.json'))
    assert.ok(globToRegExp('**/package.json').test('apps/web/package.json'))
    assert.ok(globToRegExp('apps/web/src/**').test('apps/web/src/a/b/c.ts'))
    assert.equal(globToRegExp('scripts/*.mjs').test('scripts/spec/x.mjs'), false)
    assert.ok(globToRegExp('apps/{web,server}/x').test('apps/server/x'))
    assert.equal(globToRegExp('codegen.*').test('codegenXts'), false, 'a dot is a dot')
  })

  // The root dependencies and tools still run the full gate, for any base.
  const FULL = ['pnpm-lock.yaml', 'package.json', 'pnpm-workspace.yaml', '.npmrc', '.node-version', 'tsconfig.json']
  for (const path of FULL) {
    it(`a root dependency or tool runs the full gate: ${path}`, () => {
      assert.deepEqual(classify(path).areas, ['full'])
      assert.equal(decide([path]).tier, 'full')
    })
  }

  // Owner rule, 2026-12-15: the full gate runs only for a PR into main. With the
  // default base a shared path runs FOCUSED checks. One row per kind of path.
  const FOCUSED = [
    ['packages/types/src/locationRoles.ts', ['web', 'web-build', 'server', 'e2e']],
    ['packages/types/package.json', ['web', 'web-build', 'server', 'e2e']],
    ['packages/types/tsconfig.json', ['web', 'server', 'e2e']],
    ['apps/server/src/schema/item.graphql', ['codegen', 'web', 'server', 'e2e']],
    ['codegen.ts', ['codegen', 'web', 'server', 'e2e']],
    ['apps/web/src/apollo/operations/item.graphql', ['codegen', 'web', 'web-build']],
    ['apps/web/src/generated/graphql.ts', ['codegen', 'web', 'web-build']],
    ['apps/server/src/generated/graphql.ts', ['codegen', 'server']],
    ['apps/server/prisma/schema.prisma', ['server']],
    ['apps/server/prisma/migrations/2026_x/migration.sql', ['server']],
    ['apps/web/src/i18n/locales/tw.json', ['web', 'web-build']],
    ['apps/web/src/test/cloudFixtures.ts', ['web']],
    ['apps/web/src/test/setup.ts', ['web', 'web-all']],
    ['apps/web/src/routeTree.gen.ts', ['web', 'web-build']],
    ['apps/web/.storybook/preview.tsx', ['web', 'web-all', 'web-ui']],
    ['apps/web/package.json', ['web', 'web-all', 'web-ui', 'web-build']],
    ['apps/web/vite.config.ts', ['web', 'web-all', 'web-ui', 'web-build']],
    ['apps/web/vitest.config.ts', ['web', 'web-all', 'web-ui', 'web-build']],
    ['apps/web/tsconfig.test.json', ['web']],
    ['apps/web/index.html', ['web-build']],
    ['apps/server/package.json', ['server']],
    ['apps/server/vitest.config.ts', ['server']],
    ['apps/design/package.json', ['design']],
    ['e2e/tsconfig.json', ['e2e']],
    ['biome.jsonc', ['docs']],
    ['apps/web/biome.json', ['docs']],
    ['.husky/pre-push', ['scripts']],
    ['.gitignore', ['docs']],
  ]
  for (const [path, areas] of FOCUSED) {
    it(`a shared path runs focused checks for develop: ${path}`, () => {
      assert.deepEqual(classify(path).areas, areas)
      assert.notEqual(decide([path]).tier, 'full')
      assert.equal(decide([path], { base: 'origin/main' }).tier, 'full + e2e:all', 'main: always full')
      assert.equal(decide([path], { full: true }).tier, 'full', '--full: always full')
    })
  }

  it('an unknown path runs the full gate (fail-safe)', () => {
    for (const path of ['Dockerfile', 'apps/web/scripts/x.ts', 'something/new.txt']) {
      const c = classify(path)
      assert.deepEqual(c.areas, ['full'], path)
      assert.match(c.why, /fail-safe/)
    }
  })

  it('a Markdown file anywhere is text, also inside a code folder', () => {
    for (const path of ['README.md', 'apps/web/src/i18n/CLAUDE.md', 'apps/server/prisma/CLAUDE.md', 'docs/global/x.md']) {
      assert.deepEqual(classify(path).areas, ['docs'], path)
    }
  })
})

describe('gate: decide()', () => {
  it('docs only: Biome lint and check, nothing heavy', () => {
    const d = decide(['docs/global/a.md', 'CLAUDE.md', 'docs/features/img.png'])
    assert.equal(d.tier, 'docs')
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check'])
    assert.ok(d.steps.every((s) => !s.heavy))
    assert.deepEqual(d.e2eSpecs, [])
  })

  it('the design guide: adds its build', () => {
    const d = decide(['apps/design/src/content/docs/principles.mdx'])
    assert.equal(d.tier, 'design')
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check', 'pnpm design:build'])
    assert.equal(heavyOf(d)['design guide build'], true)
  })

  it('web only (a .ts file): web typecheck, vitest related and the web build, no Storybook', () => {
    const d = decide(['apps/web/src/lib/quantityUtils.ts'], {
      guardTests: ['apps/web/src/lib/catalogNameReads.guard.test.ts'],
      specFiles: ['e2e/tests/a11y.spec.ts'],
    })
    assert.equal(d.tier, 'web + web-build')
    assert.deepEqual(names(d), ['lint', 'check', 'web typecheck', 'web related tests', 'web build'])
    assert.deepEqual(d.e2eSpecs, [], 'a plain .ts file does not suggest a11y.spec.ts')
    assert.deepEqual(d.steps[3].cmd, [
      'pnpm', '--filter', 'web', 'exec', 'vitest', 'related', '--run', '--passWithNoTests',
      'src/lib/quantityUtils.ts', 'src/lib/catalogNameReads.guard.test.ts',
    ])
    assert.equal(cmds(d).some((c) => c.includes('storybook')), false)
  })

  it('web UI (a .tsx file): also builds Storybook and suggests a11y.spec.ts', () => {
    const d = decide(['apps/web/src/routes/cooking.tsx'], {
      specFiles: ['e2e/tests/a11y.spec.ts', 'e2e/tests/cooking.spec.ts', 'e2e/tests/shopping.spec.ts'],
    })
    assert.equal(d.tier, 'web + web-ui + web-build')
    assert.ok(cmds(d).includes('pnpm storybook:build'))
    assert.ok(cmds(d).includes('pnpm --filter web build'))
    assert.equal(heavyOf(d)['web build'], true)
    assert.deepEqual(d.e2eSpecs, ['e2e/tests/a11y.spec.ts', 'e2e/tests/cooking.spec.ts'])
  })

  it('E2E hint: a11y.spec.ts for a shared web file, not for a root config', () => {
    const specFiles = ['e2e/tests/a11y.spec.ts']
    assert.deepEqual(decide(['apps/web/src/i18n/locales/tw.json'], { specFiles }).e2eSpecs, [
      'e2e/tests/a11y.spec.ts',
    ])
    assert.deepEqual(decide(['package.json'], { specFiles }).e2eSpecs, [])
  })

  it('E2E hint: common folder words do not match spec names', () => {
    const specFiles = ['e2e/tests/hooks-types.spec.ts', 'e2e/tests/cooking.spec.ts']
    const d = decide(['apps/web/src/hooks/types/useCooking.ts'], { specFiles })
    assert.deepEqual(d.e2eSpecs, ['e2e/tests/cooking.spec.ts'])
  })

  it('a web file the design guide imports: adds the design guide build', () => {
    const d = decide(['apps/web/src/components/ui/button.tsx'])
    assert.ok(cmds(d).includes('pnpm design:build'))
  })

  it('a web test file alone: no Storybook, no web build', () => {
    for (const f of [
      'apps/web/src/components/shared/SectionHeading/SectionHeading.test.tsx',
      'apps/web/src/lib/quantityUtils.test.ts',
      'apps/web/src/components/shared/SectionHeading/SectionHeading.stories.test.tsx',
    ]) {
      const d = decide([f])
      assert.equal(d.tier, 'web', f)
      assert.equal(cmds(d).some((c) => c.includes('storybook') || c.includes('design') || c.endsWith('web build')), false, f)
    }
  })

  it('a story, a web test helper or the Storybook config: no web build', () => {
    for (const f of [
      'apps/web/src/routes/cooking.stories.tsx',
      'apps/web/src/components/ui/button.stories.tsx',
      'apps/web/src/test/cloudFixtures.ts',
      'apps/web/src/test/setup.ts',
      'apps/web/.storybook/preview.tsx',
    ]) {
      assert.equal(cmds(decide([f])).some((c) => c.endsWith('web build')), false, f)
    }
    assert.ok(cmds(decide(['apps/web/src/routes/cooking.stories.tsx'])).includes('pnpm storybook:build'))
  })

  it('every web file that goes into the bundle builds the web app (PR #685)', () => {
    for (const f of [
      'apps/web/src/routes/cooking.tsx',
      'apps/web/src/index.css',
      'apps/web/src/lib/quantityUtils.ts',
      'apps/web/src/components/ui/button.tsx',
      'apps/web/src/design-tokens/colors.ts',
      'apps/web/src/i18n/locales/tw.json',
      'apps/web/src/routeTree.gen.ts',
      'apps/web/src/generated/graphql.ts',
      'apps/web/src/apollo/operations/item.graphql',
      'packages/types/src/locationRoles.ts',
      'apps/web/index.html',
      'apps/web/public/icon.png',
      'apps/web/vite.config.ts',
    ]) {
      const d = decide([f])
      assert.ok(cmds(d).includes('pnpm --filter web build'), f)
      const p = decide([f], { prePush: true })
      assert.equal(cmds(p).some((c) => c.endsWith('web build')), false, `pre-push: ${f}`)
    }
  })

  it('a guard test that is changed itself is not passed twice', () => {
    const g = 'apps/web/src/lib/catalogNameReads.guard.test.ts'
    const d = decide([g], { guardTests: [g] })
    const cmd = d.steps.find((s) => s.name === 'web related tests').cmd
    assert.equal(cmd.filter((a) => a === 'src/lib/catalogNameReads.guard.test.ts').length, 1)
  })

  it('only deleted web files: the whole web suite runs', () => {
    const d = decide(['apps/web/src/lib/gone.ts'], { existing: () => false })
    assert.ok(cmds(d).includes('pnpm --filter web test'))
    assert.equal(cmds(d).some((c) => c.includes('related')), false)
  })

  it('server only: server tests and server build', () => {
    const d = decide(['apps/server/src/resolvers/cart.ts'])
    assert.equal(d.tier, 'server')
    assert.deepEqual(cmds(d), [
      'pnpm lint', 'pnpm check', 'pnpm --filter server test', 'pnpm --filter server build',
    ])
    assert.ok(d.steps.slice(2).every((s) => s.heavy))
  })

  it('web + server: the union of both tiers', () => {
    const d = decide(['apps/web/src/lib/a.ts', 'apps/server/src/lib/b.ts'])
    assert.equal(d.tier, 'web + web-build + server')
    assert.deepEqual(names(d), [
      'lint', 'check', 'server tests', 'server build', 'web typecheck', 'web related tests', 'web build',
    ])
  })

  it('e2e only: the e2e type-check, and the changed spec files are printed', () => {
    const d = decide(['e2e/tests/shopping.spec.ts', 'e2e/pages/ShoppingPage.ts'], {
      specFiles: ['e2e/tests/shopping.spec.ts', 'e2e/tests/cooking.spec.ts'],
    })
    assert.equal(d.tier, 'e2e')
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check', 'pnpm typecheck:e2e'])
    assert.equal(heavyOf(d)['e2e typecheck'], true)
    assert.deepEqual(d.e2eSpecs, ['e2e/tests/shopping.spec.ts'])
  })

  it('scripts only: the script tests, without the lock', () => {
    const d = decide(['scripts/heavy.sh'])
    assert.equal(d.tier, 'scripts')
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check', 'pnpm test:spec'])
    assert.ok(d.steps.every((s) => !s.heavy))
  })

  it('a shared package: both sides, vitest related gets the package file from apps/web', () => {
    const d = decide(['packages/types/src/locationRoles.ts'])
    assert.equal(d.tier, 'web + web-build + server + e2e')
    assert.deepEqual(names(d), [
      'lint', 'check', 'e2e typecheck', 'server tests', 'server build', 'web typecheck', 'web related tests',
      'web build',
    ])
    assert.ok(d.steps.find((s) => s.name === 'web related tests').cmd.includes('../../packages/types/src/locationRoles.ts'))
  })

  it('the GraphQL schema: codegen first, then both sides; no web tests without a web file', () => {
    const d = decide(['apps/server/src/schema/item.graphql'])
    assert.deepEqual(names(d), [
      'lint', 'check', 'codegen', 'e2e typecheck', 'server tests', 'server build', 'web typecheck',
    ])
    assert.equal(heavyOf(d).codegen, false)
    assert.ok(d.notes.some((n) => n.includes('no web source file changed')))
  })

  it('the translations: web type-check and vitest related, and a11y.spec.ts is suggested', () => {
    const d = decide(['apps/web/src/i18n/locales/tw.json'], { specFiles: ['e2e/tests/a11y.spec.ts'] })
    assert.equal(d.tier, 'web + web-build')
    assert.deepEqual(names(d), ['lint', 'check', 'web typecheck', 'web related tests', 'web build'])
    assert.ok(d.steps.find((s) => s.name === 'web related tests').cmd.includes('src/i18n/locales/tw.json'))
    assert.deepEqual(d.e2eSpecs, ['e2e/tests/a11y.spec.ts'])
  })

  it('the web test setup: the whole web suite, not vitest related', () => {
    const d = decide(['apps/web/src/test/setup.ts'])
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check', 'pnpm --filter web typecheck', 'pnpm --filter web test'])
  })

  it('a web build config: web type-check, the whole web suite, Storybook and the web build', () => {
    const d = decide(['apps/web/vite.config.ts'])
    assert.deepEqual(cmds(d), [
      'pnpm lint', 'pnpm check', 'pnpm --filter web typecheck', 'pnpm --filter web test',
      'pnpm storybook:build', 'pnpm --filter web build',
    ])
    const p = decide(['apps/web/vite.config.ts'], { prePush: true })
    assert.equal(cmds(p).some((c) => c.includes('storybook') || c.endsWith('web build')), false)
  })

  it('full: build (watching for TS6385), Storybook, test, all under the lock', () => {
    const d = decide(['pnpm-lock.yaml', 'apps/web/src/lib/a.ts'])
    assert.equal(d.tier, 'full')
    assert.deepEqual(cmds(d), [
      'pnpm lint', 'pnpm check', 'pnpm build', 'pnpm storybook:build', 'pnpm test',
    ])
    assert.deepEqual(
      d.steps.map((s) => s.heavy),
      [false, false, true, true, true],
    )
    assert.ok(d.steps[2].failOn.test('error TS6385: x is deprecated'))
  })

  it('--full forces the full gate for a docs change', () => {
    assert.equal(decide(['docs/a.md'], { full: true }).tier, 'full')
  })

  it('a base named main: the full gate plus test:e2e:all, even for docs', () => {
    for (const base of ['origin/main', 'main']) {
      const d = decide(['docs/a.md'], { base })
      assert.equal(d.tier, 'full + e2e:all')
      assert.equal(cmds(d).at(-1), 'pnpm test:e2e:all')
      assert.equal(d.steps.at(-1).heavy, true)
    }
    assert.equal(decide(['docs/a.md'], { base: 'origin/maintenance' }).tier, 'docs')
  })

  it('pre-push: the full tier runs the old hook checks, not the builds', () => {
    const d = decide(['package.json'], { prePush: true })
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check', 'pnpm typecheck', 'pnpm test'])
    assert.ok(d.notes.some((n) => n.includes('pnpm gate:storybook')))
  })

  it('pre-push: a web UI change leaves Storybook out and says so', () => {
    const d = decide(['apps/web/src/routes/cooking.tsx'], { prePush: true })
    assert.equal(cmds(d).some((c) => c.includes('storybook')), false)
    assert.ok(d.notes.some((n) => n.includes('pnpm gate:storybook')))
  })

  it('pre-push to main: the full checks; e2e:all is a reminder, not a step', () => {
    const d = decide(['docs/a.md'], { base: 'origin/main', prePush: true })
    assert.deepEqual(cmds(d), ['pnpm lint', 'pnpm check', 'pnpm typecheck', 'pnpm test'])
    assert.ok(d.notes.some((n) => n.includes('pnpm gate:e2e:all')))
  })
})

describe('gate: formatPlan()', () => {
  it('prints the tier, the reason per path, and every command with its lock', () => {
    const d = decide(['apps/server/src/lib/b.ts', 'docs/a.md'])
    const text = formatPlan(d, { base: 'origin/develop', fileCount: 2 })
    assert.match(text, /base origin\/develop, 2 changed file/)
    assert.match(text, /tier: docs \+ server/)
    assert.match(text, /apps\/server\/src\/lib\/b\.ts {2}-> {2}server {2}\(server source\)/)
    assert.match(text, /1\. lint: pnpm lint\n/)
    assert.match(text, /3\. server tests \[lock\]: scripts\/heavy\.sh pnpm --filter server test/)
  })

  it('quotes a path with a $ in it', () => {
    const d = decide(['apps/web/src/routes/shopping/$vendorId.ts'])
    const text = formatPlan(d, { base: 'b', fileCount: 1 })
    assert.match(text, /'src\/routes\/shopping\/\$vendorId\.ts'/)
  })
})

// --- The git part: a throwaway repo -----------------------------------------

function cleanEnv(extra = {}) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    // Git exports GIT_DIR and friends to hooks; a run under heavy.sh exports
    // P1I_HEAVY_LOCK_HELD=1. Either one would point these tests at the real
    // repo or the real lock (lessons of #533 and #534).
    if (key.startsWith('GIT_') || key.startsWith('P1I_HEAVY_') || key === 'P1I_GATE_FILES') continue
    env[key] = value
  }
  return { ...env, ...extra }
}

describe('gate: changedFiles()', () => {
  let repo
  const g = (...args) => {
    const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', env: cleanEnv() })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  before(() => {
    repo = mkdtempSync(join(tmpdir(), 'gate-git-'))
    g('init', '-q', '-b', 'develop')
    g('config', 'user.email', 't@example.com')
    g('config', 'user.name', 'T')
    mkdirSync(join(repo, 'packages/types'), { recursive: true })
    writeFileSync(join(repo, 'packages/types/a.ts'), 'export const a = 1\n')
    writeFileSync(join(repo, 'README.md'), 'x\n')
    writeFileSync(join(repo, 'keep.txt'), 'x\n')
    g('add', '.')
    g('commit', '-q', '-m', 'base')
    g('checkout', '-q', '-b', 'feature')
    // A rename out of a shared folder, committed on the branch
    mkdirSync(join(repo, 'docs'))
    g('mv', 'packages/types/a.ts', 'docs/a.ts')
    g('commit', '-q', '-m', 'move')
    // An uncommitted edit and an untracked file
    writeFileSync(join(repo, 'README.md'), 'y\n')
    writeFileSync(join(repo, 'new.md'), 'n\n')
  })
  after(() => rmSync(repo, { recursive: true, force: true }))

  it('reads commits, uncommitted edits and untracked files; a rename shows both paths', () => {
    const files = changedFiles('develop', repo, cleanEnv())
    assert.deepEqual(files, ['README.md', 'docs/a.ts', 'new.md', 'packages/types/a.ts'])
    assert.ok(decide(files).areas.includes('server'), 'the old path of the rename is shared')
  })

  it('returns null for a base git cannot find', () => {
    assert.equal(changedFiles('origin/no-such-branch', repo, cleanEnv()), null)
  })
})

// --- The runner ---------------------------------------------------------------

describe('gate: the command line', () => {
  let fakeBin
  before(() => {
    fakeBin = mkdtempSync(join(tmpdir(), 'gate-test-'))
    writeFileSync(
      join(fakeBin, 'pnpm'),
      `#!/bin/sh
lock=no; [ -f "$P1I_HEAVY_LOCK_DIR/owner" ] && lock=yes
echo "RAN $* lock=$lock held=$P1I_HEAVY_LOCK_HELD"
[ -n "$npm_config_reporter" ] && echo "REPORTER=$npm_config_reporter"
[ -n "$FAKE_PNPM_OUTPUT" ] && [ "$*" = "$FAKE_PNPM_OUTPUT_FOR" ] && echo "$FAKE_PNPM_OUTPUT"
[ -n "$FAKE_PNPM_FAIL" ] && [ "$*" = "$FAKE_PNPM_FAIL" ] && exit 3
exit 0
`,
    )
    chmodSync(join(fakeBin, 'pnpm'), 0o755)
  })
  after(() => rmSync(fakeBin, { recursive: true, force: true }))

  function gate(args, files, extra = {}) {
    const lockDir = join(mkdtempSync(join(tmpdir(), 'gate-lock-')), 'heavy.lock')
    const r = spawnSync(process.execPath, [GATE, ...args], {
      encoding: 'utf8',
      env: cleanEnv({
        PATH: `${fakeBin}:${dirname(process.execPath)}:/usr/bin:/bin`,
        P1I_GATE_FILES: files.join('\n'),
        P1I_HEAVY_LOCK_DIR: lockDir,
        P1I_HEAVY_POLL_SEC: '1',
        // A broken lock must fail a test, not hang it for the 90 min default.
        P1I_HEAVY_TIMEOUT_SEC: '15',
        ...extra,
      }),
    })
    const ran = r.stdout.split('\n').filter((l) => l.startsWith('RAN '))
    return { ...r, ran, lockDir }
  }

  it('--plan prints the plan and runs nothing', () => {
    const r = gate(['--plan'], ['pnpm-lock.yaml'])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /tier: full/)
    assert.match(r.stdout, /pnpm-lock\.yaml {2}-> {2}full {2}\(the lockfile\)/)
    assert.match(r.stdout, /scripts\/heavy\.sh pnpm build/)
    assert.deepEqual(r.ran, [])
  })

  it('runs the steps in order; heavy ones hold the lock, light ones do not', () => {
    const r = gate([], ['apps/server/src/lib/b.ts'])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(r.ran, [
      'RAN lint lock=no held=',
      'RAN check lock=no held=',
      'RAN --filter server test lock=yes held=1',
      'RAN --filter server build lock=yes held=1',
    ])
    assert.match(r.stdout, /all 4 steps passed \(tier: server\)/)
    assert.equal(existsSync(r.lockDir), false, 'the lock is freed')
  })

  it('a failing step stops the run, names the step, and passes its exit code', () => {
    const r = gate([], ['apps/server/src/lib/b.ts'], { FAKE_PNPM_FAIL: '--filter server test' })
    assert.equal(r.status, 3)
    assert.match(r.stderr, /FAILED at step 3\/4 "server tests" \(exit 3\)/)
    assert.equal(r.ran.some((l) => l.includes('server build')), false)
    assert.equal(existsSync(r.lockDir), false)
  })

  it('a TS6385 line in the build output fails the build step', () => {
    const r = gate([], ['package.json'], {
      FAKE_PNPM_OUTPUT: 'src/x.ts(1,1): error TS6385: y is deprecated',
      FAKE_PNPM_OUTPUT_FOR: 'build',
    })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /FAILED at step 3\/5 "build"/)
    assert.equal(r.ran.some((l) => l.startsWith('RAN storybook:build')), false)
  })

  it('drops the silent pnpm reporter, so `pnpm -s gate` still shows test output', () => {
    const r = gate([], ['docs/a.md'], { npm_config_reporter: 'silent' })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.ran.length, 2, r.stdout)
    assert.doesNotMatch(r.stdout, /REPORTER=silent/)
    const r2 = gate([], ['docs/a.md'], { npm_config_reporter: 'ndjson' })
    assert.match(r2.stdout, /REPORTER=ndjson/, 'another reporter is kept')
  })

  it('--full runs the full gate for a docs change', () => {
    const r = gate(['--full'], ['docs/a.md'])
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(
      r.ran.map((l) => l.split(' lock=')[0]),
      ['RAN lint', 'RAN check', 'RAN build', 'RAN storybook:build', 'RAN test'],
    )
  })

  it('--base origin/main runs the full gate and test:e2e:all last', () => {
    const r = gate(['--base', 'origin/main'], ['docs/a.md'])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.ran.at(-1), 'RAN test:e2e:all lock=yes held=1')
  })

  it('a base git cannot find runs the full gate', () => {
    const r = gate(['--plan', '--base', 'origin/no-such-branch-p1i'], [], {
      P1I_GATE_FILES: undefined,
    })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /tier: full/)
    assert.match(r.stdout, /cannot compare with origin\/no-such-branch-p1i/)
  })

  it('an unknown argument exits 64', () => {
    const r = gate(['--fast'], [])
    assert.equal(r.status, 64)
    assert.match(r.stderr, /unknown argument: --fast/)
  })
})
