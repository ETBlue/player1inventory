#!/usr/bin/env node
//
// scripts/gate.mjs — the verification gate, picked by WHICH files changed.
//
//   pnpm gate                   decide, print the plan, then run it
//   pnpm gate --plan            print the plan only, run nothing
//   pnpm gate --full            run the full gate, whatever changed (a PR into
//                               main only: never for a PR into develop)
//   pnpm gate --base origin/main  compare with another base. A base named
//                               `main` always means the full gate plus
//                               `pnpm test:e2e:all` (a release PR).
//   --pre-push                  used by .husky/pre-push: the full tier runs the
//                               old hook checks (typecheck, lint, test), and the
//                               Storybook, web, design guide and E2E builds are
//                               left out (they are printed as a reminder instead).
//
// Owner rules: pick the checks by the files that changed, never by the size of
// the PR (2026-12-07). The full gate runs only for a PR into main (2026-12-15):
// with the default base (origin/develop) a shared path (packages/, the schema,
// a GraphQL document, prisma/, the translations, the test setup, one app's
// config) runs FOCUSED checks on each side it touches. Only the root
// dependencies and tools (root package.json, the lockfile, the workspace, the
// Node and pnpm setup, a root tsconfig) and a path no rule knows still run the
// full tier. Root CLAUDE.md -> Verification Gate has the short table;
// docs/global/ai-sop/2026-12-06-verification-gate-history.md has the reasons
// and the measurements.
//
// The changed files are the UNION of:
//   - `git diff --name-only --no-renames <base>...HEAD`  (the commits of the branch)
//   - `git diff --name-only --no-renames HEAD`           (staged and unstaged edits)
//   - `git ls-files --others --exclude-standard`         (new files not yet added)
// The checks run on the working tree, so uncommitted edits count too. A file
// that is only in the working tree can make the tier heavier, never lighter.
// `--no-renames`: a renamed file shows BOTH its old and its new path, so moving
// a shared file out of a shared folder still runs the full gate.
//
// Fail-safe: a path that matches no rule runs the full gate. A base that git
// cannot find runs the full gate.
//
// Every heavy command runs through scripts/heavy.sh (the machine-wide lock).
// Light commands (Biome, the node --test script tests) do not take the lock.
//
// For tests only: P1I_GATE_FILES (one path per line) replaces the git calls.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = join(SCRIPT_DIR, '..')
const HEAVY = join(SCRIPT_DIR, 'heavy.sh')

// ---------------------------------------------------------------------------
// THE PATH RULES. Edit here. The FIRST rule that matches a path wins.
//
// Areas:
//   full      the full gate. Only the root dependencies and tools, a path no
//             rule knows, --full, and a base named main.
//   docs      text only: Biome lint and check
//   design    the design guide build (pnpm design:build)
//   codegen   `pnpm codegen` first (the schema or a GraphQL document changed)
//   web       web type-check + `vitest related` for the changed web and
//             packages/ files
//   web-all   the whole web suite instead of `vitest related`
//   web-ui    also build Storybook
//   web-build also build the web app (pnpm --filter web build). Every file
//             that can change the web bundle: web source, the translations,
//             the generated files, packages/, the web build config, the entry
//             page and the PWA assets. NOT a web test, a story, a web test
//             helper or the Storybook config (they are not in the bundle).
//             Why: PR #685 passed the focused gate, but the Cloudflare Pages
//             build failed (the main chunk crossed the PWA precache limit,
//             `maximumFileSizeToCacheInBytes`). Owner rule, 2026-12-19.
//   server    server tests + server build (type-check, esbuild bundle, start check)
//   e2e       the e2e/ type-check; print the changed spec files
//   scripts   the node --test script tests (pnpm test:spec)
//
// Patterns: `**` is any number of folders (also none), `*` is any text inside
// one folder name, `{a,b}` is a or b. A pattern always matches the WHOLE path.
// ---------------------------------------------------------------------------
export const RULES = [
  // Dependencies and tools of the whole repo: a change here can break anything.
  ['package.json', ['full'], 'the root package.json (tools, scripts)'],
  ['pnpm-lock.yaml', ['full'], 'the lockfile'],
  ['pnpm-workspace.yaml', ['full'], 'the workspace list'],
  ['{.npmrc,.node-version}', ['full'], 'the pnpm or Node setup'],
  ['tsconfig*.json', ['full'], 'the root TypeScript config'],

  // The config of ONE app: that app's checks, with its whole test suite.
  ['apps/web/{package.json,vite.config.*,vitest.config.*}', ['web', 'web-all', 'web-ui', 'web-build'], 'a web dependency or build config'],
  ['apps/web/tsconfig*.json', ['web'], 'a web TypeScript config (the web type-check)'],
  ['apps/server/{package.json,vitest.config.*,tsconfig*.json}', ['server'], 'a server dependency or config'],
  ['apps/design/{package.json,tsconfig*.json,astro.config.*}', ['design'], 'a design guide config'],
  ['packages/*/package.json', ['web', 'web-build', 'server', 'e2e'], 'a shared package config (the web bundles the package)'],
  ['packages/*/tsconfig*.json', ['web', 'server', 'e2e'], 'a shared package TypeScript config'],
  ['e2e/tsconfig*.json', ['e2e'], 'the E2E TypeScript config'],
  ['{biome.jsonc,**/biome.json}', ['docs'], 'a Biome config (lint and check run anyway)'],
  ['codegen.*', ['codegen', 'web', 'server', 'e2e'], 'the GraphQL codegen config'],
  ['.husky/**', ['scripts'], 'a git hook (scripts/pre-push.test.mjs tests it)'],
  ['commitlint.config.*', ['docs'], 'the commit message config'],
  ['railway.toml', ['server'], 'the server deploy config'],
  ['{.gitignore,.claude/**,**/.env.example,apps/web/components.json}', ['docs'], 'a repo setting no check reads'],

  // The design guide. Its .md/.mdx pages are built, so they are not "docs".
  ['apps/design/**', ['design'], 'the design guide'],

  // Text only. A CLAUDE.md inside a code folder is still text.
  ['**/*.md', ['docs'], 'a Markdown file'],
  ['docs/**', ['docs'], 'the docs folder'],

  // Shared code and generated code: focused checks on both sides (owner rule,
  // 2026-12-15: the full gate runs only for a PR into main).
  ['packages/**', ['web', 'web-build', 'server', 'e2e'], 'a shared package (web and server both use it; the web bundles it)'],
  ['apps/server/src/schema/**', ['codegen', 'web', 'server', 'e2e'], 'the GraphQL schema (codegen for web and server)'],
  ['apps/server/prisma/**', ['server'], 'the Prisma schema or a migration'],
  ['apps/web/src/generated/**', ['codegen', 'web', 'web-build'], 'a generated web file'],
  ['apps/server/src/generated/**', ['codegen', 'server'], 'a generated server file'],
  ['apps/web/src/routeTree.gen.ts', ['web', 'web-build'], 'the generated route tree'],
  ['apps/web/src/apollo/operations/**', ['codegen', 'web', 'web-build'], 'a GraphQL document (codegen)'],
  ['apps/web/src/test/{setup,nodeWebStorage}.ts', ['web', 'web-all'], 'a web test setup file (every web test runs it)'],
  ['apps/web/src/test/**', ['web'], 'a web test helper'],
  ['apps/web/src/i18n/**', ['web', 'web-build'], 'the translations'],
  ['apps/web/.storybook/**', ['web', 'web-all', 'web-ui'], 'the Storybook config (the story smoke tests use it)'],
  ['apps/web/{index.html,public/**}', ['web-build'], 'the web entry page or a PWA asset'],

  // E2E and the repo scripts.
  ['e2e/**', ['e2e'], 'an E2E file'],
  ['scripts/**', ['scripts'], 'a repo script'],

  // Web source. A test file first: changing a test does not need Storybook.
  // A test and a story are not in the bundle, so they do not build the web app.
  ['apps/web/src/**/*.test.{ts,tsx}', ['web'], 'a web test'],
  ['apps/web/src/**/*.stories.{ts,tsx}', ['web', 'web-ui'], 'a story (Storybook only, not in the web bundle)'],
  // The design guide imports these web files (apps/design/src, `@/…` imports).
  [
    'apps/web/src/{design-tokens/**,components/ui/**,components/shared/**,hooks/useTheme*}',
    ['web', 'web-ui', 'web-build', 'design'],
    'a web file the design guide imports too',
  ],
  ['apps/web/src/**/*.{tsx,css}', ['web', 'web-ui', 'web-build'], 'a web component, page or style'],
  ['apps/web/src/**', ['web', 'web-build'], 'web source'],

  // Server source.
  ['apps/server/{src,scripts}/**', ['server'], 'server source'],
]


// A tiny glob: see the comment above RULES.
export function globToRegExp(glob) {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        re += '(?:.*/)?'
        i += 2
      } else {
        re += '.*'
        i += 1
      }
    } else if (c === '*') re += '[^/]*'
    else if (c === '?') re += '[^/]'
    else if (c === '{') re += '(?:'
    else if (c === '}') re += ')'
    else if (c === ',') re += '|'
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}$`)
}

const COMPILED = RULES.map(([pattern, areas, why]) => ({
  pattern,
  areas,
  why,
  re: globToRegExp(pattern),
}))

// The rule for one path. A path no rule knows runs the full gate.
export function classify(path) {
  const rule = COMPILED.find((r) => r.re.test(path))
  if (rule) return { areas: rule.areas, why: rule.why, pattern: rule.pattern }
  return { areas: ['full'], why: 'no rule knows this path (fail-safe)', pattern: null }
}

export const isMainBase = (base) => /(^|\/)main$/.test(base ?? '')

const AREA_ORDER = [
  'full', 'docs', 'design', 'codegen', 'web', 'web-all', 'web-ui', 'web-build', 'server', 'e2e', 'scripts',
]

// Spec words too common to point at one area.
const STOP_WORDS = new Set([
  'apps', 'web', 'server', 'src', 'components', 'component', 'routes', 'route',
  'shared', 'lib', 'hooks', 'index', 'test', 'tests', 'stories', 'story', 'spec',
  'cloud', 'local', 'with', 'from', 'utils', 'types', 'resolvers', 'resolver',
])

function wordsOf(text) {
  return text
    .replace(/\$/g, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => !STOP_WORDS.has(w))
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
}

// The E2E spec files to suggest: the changed spec files, the specs whose file
// name shares a word with a changed web or server file, and a11y.spec.ts when
// UI changed. A hint only: the agent still picks the spec files it touched.
export function e2eSpecsFor(files, areaSet, specFiles) {
  const out = new Set()
  for (const f of files) {
    if (/^e2e\/tests\/.*\.spec\.ts$/.test(f) && specFiles.includes(f)) out.add(f)
  }
  const words = new Set()
  for (const f of files) {
    if (!/^apps\/(web|server)\/src\//.test(f)) continue
    for (const w of wordsOf(f.replace(/^apps\/(web|server)\/src\//, '').replace(/\.[^/]*$/, ''))) {
      words.add(w)
    }
  }
  for (const spec of specFiles) {
    const name = spec.replace(/^e2e\/tests\//, '').replace(/\.spec\.ts$/, '')
    if (wordsOf(name).some((w) => words.has(w))) out.add(spec)
  }
  // UI changed: a component, page or style, the translations (they change
  // the text on every page), the entry page or a PWA asset. Not `web-build`
  // alone: every web source file builds the web app, also a plain .ts file.
  const ui =
    areaSet.has('web-ui') ||
    files.some((f) => /^apps\/web\/(index\.html$|public\/|src\/i18n\/)/.test(f))
  if (ui) out.add('e2e/tests/a11y.spec.ts')
  return [...out].sort()
}

const light = (name, cmd) => ({ name, cmd, heavy: false })
const heavy = (name, cmd, extra = {}) => ({ name, cmd, heavy: true, ...extra })

// The decision, as a pure function.
//   files       the changed paths
//   options     { base, full, prePush, guardTests, specFiles, existing }
//     guardTests  web test files that read source files as text (always run
//                 with `vitest related`, which cannot see that link)
//     specFiles   every e2e/tests/**/*.spec.ts
//     existing    (path) => boolean; a deleted file is not passed to vitest
// Returns { tier, areas, reasons, steps, e2eSpecs, notes }.
export function decide(files, options = {}) {
  const {
    base = 'origin/develop',
    full = false,
    prePush = false,
    guardTests = [],
    specFiles = [],
    existing = () => true,
  } = options
  const reasons = []
  const areaSet = new Set()
  for (const f of files) {
    const c = classify(f)
    for (const a of c.areas) areaSet.add(a)
    reasons.push({ path: f, areas: c.areas, why: c.why })
  }
  const main = isMainBase(base)
  if (full) areaSet.add('full')
  if (main) areaSet.add('full')
  const areas = AREA_ORDER.filter((a) => areaSet.has(a))
  const notes = []
  if (full) notes.push('--full was given')
  if (main) notes.push(`the base ${base} is main: a release PR runs the full gate and pnpm test:e2e:all`)
  if (files.length === 0) notes.push('no changed files: only Biome lint and check')

  const steps = [light('lint', ['pnpm', 'lint']), light('check', ['pnpm', 'check'])]
  const skipped = []
  const isFull = areaSet.has('full')

  if (isFull && prePush) {
    steps.push(heavy('typecheck', ['pnpm', 'typecheck']))
    steps.push(heavy('test', ['pnpm', 'test']))
    skipped.push('pnpm gate:build', 'pnpm gate:storybook')
  } else if (isFull) {
    steps.push(heavy('build', ['pnpm', 'build'], { failOn: /TS6385/ }))
    steps.push(heavy('storybook build', ['pnpm', 'storybook:build']))
    steps.push(heavy('test', ['pnpm', 'test']))
  } else {
    if (areaSet.has('codegen')) steps.push(light('codegen', ['pnpm', 'codegen']))
    if (areaSet.has('scripts')) steps.push(light('script tests', ['pnpm', 'test:spec']))
    if (areaSet.has('e2e')) steps.push(heavy('e2e typecheck', ['pnpm', 'typecheck:e2e']))
    if (areaSet.has('server')) {
      steps.push(heavy('server tests', ['pnpm', '--filter', 'server', 'test']))
      steps.push(heavy('server build', ['pnpm', '--filter', 'server', 'build']))
    }
    if (areaSet.has('web')) {
      steps.push(heavy('web typecheck', ['pnpm', '--filter', 'web', 'typecheck']))
      // `vitest related` runs from apps/web, so a packages/ file is ../../packages/…
      const related = files.filter((f) => /^(apps\/web\/src|packages\/[^/]+\/src)\//.test(f))
      const webFiles = related
        .filter((f) => existing(f))
        .map((f) => (f.startsWith('apps/web/') ? f.slice('apps/web/'.length) : `../../${f}`))
      if (areaSet.has('web-all')) {
        steps.push(heavy('web tests', ['pnpm', '--filter', 'web', 'test']))
      } else if (related.length === 0) {
        notes.push('no web source file changed: the web type-check only, no web tests')
      } else if (webFiles.length === 0) {
        notes.push('only deleted web files: the whole web suite runs')
        steps.push(heavy('web tests', ['pnpm', '--filter', 'web', 'test']))
      } else {
        const extra = guardTests
          .map((f) => f.slice('apps/web/'.length))
          .filter((f) => !webFiles.includes(f))
        steps.push(
          heavy('web related tests', [
            'pnpm', '--filter', 'web', 'exec', 'vitest', 'related', '--run',
            '--passWithNoTests', ...webFiles, ...extra,
          ]),
        )
      }
    }
    if (areaSet.has('web-ui')) {
      if (prePush) skipped.push('pnpm gate:storybook')
      else steps.push(heavy('storybook build', ['pnpm', 'storybook:build']))
    }
    if (areaSet.has('web-build')) {
      if (prePush) skipped.push('pnpm --filter web build (through scripts/heavy.sh)')
      else steps.push(heavy('web build', ['pnpm', '--filter', 'web', 'build']))
    }
  }
  if (areaSet.has('design')) {
    if (prePush) skipped.push('pnpm design:build (through scripts/heavy.sh)')
    else steps.push(heavy('design guide build', ['pnpm', 'design:build']))
  }
  if (main) {
    if (prePush) skipped.push('pnpm gate:e2e:all')
    else steps.push(heavy('e2e all', ['pnpm', 'test:e2e:all']))
  }
  if (skipped.length) {
    notes.push(`the pre-push hook leaves out: ${skipped.join(', ')}. Run \`pnpm gate\` before you push.`)
  }

  const e2eSpecs =
    main || !['web', 'web-build', 'server', 'e2e', 'full'].some((a) => areaSet.has(a))
      ? []
      : e2eSpecsFor(files, areaSet, specFiles)
  const tier = isFull ? (main ? 'full + e2e:all' : 'full') : areas.join(' + ') || 'docs'
  return { tier, areas, reasons, steps, e2eSpecs, notes }
}

// ---------------------------------------------------------------------------
// Everything below talks to git, the file system and the terminal.
// ---------------------------------------------------------------------------

function git(args, root = ROOT, env = process.env) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env })
  return r.status === 0 ? r.stdout : null
}

const lines = (text) => (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)

// The changed files, or null when the base cannot be found.
// `root` and `env` are for the tests (a throwaway repo).
export function changedFiles(base, root = ROOT, env = process.env) {
  if (env.P1I_GATE_FILES !== undefined) return lines(env.P1I_GATE_FILES)
  const run = (args) => git(args, root, env)
  if (run(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]) === null) return null
  const committed = run(['diff', '--name-only', '--no-renames', `${base}...HEAD`])
  const uncommitted = run(['diff', '--name-only', '--no-renames', 'HEAD'])
  const untracked = run(['ls-files', '--others', '--exclude-standard'])
  if (committed === null || uncommitted === null || untracked === null) return null
  return [...new Set([...lines(committed), ...lines(uncommitted), ...lines(untracked)])].sort()
}

// Web tests that read source files as text (fs, import.meta.glob, ?raw).
// `vitest related` follows imports only, so it would never pick these.
export function findGuardTests() {
  const src = join(ROOT, 'apps/web/src')
  if (!existsSync(src)) return []
  const out = []
  for (const rel of readdirSync(src, { recursive: true })) {
    const name = String(rel)
    if (!/\.test\.tsx?$/.test(name) || name.includes('node_modules')) continue
    const text = readFileSync(join(src, name), 'utf8')
    if (/readFileSync|readdirSync|import\.meta\.glob|\?raw['"]|from '(node:)?fs'/.test(text)) {
      out.push(`apps/web/src/${name.split('\\').join('/')}`)
    }
  }
  return out.sort()
}

function findSpecFiles() {
  const dir = join(ROOT, 'e2e/tests')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.spec.ts'))
    .map((f) => `e2e/tests/${f.split('\\').join('/')}`)
    .sort()
}

const shellWord = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)
export const showCommand = (step) =>
  `${step.heavy ? 'scripts/heavy.sh ' : ''}${step.cmd.map(shellWord).join(' ')}`

export function formatPlan(decision, { base, fileCount, maxReasons = 30 }) {
  const out = []
  out.push(`gate: base ${base}, ${fileCount} changed file(s)`)
  out.push(`gate: tier: ${decision.tier}`)
  if (decision.reasons.length) {
    out.push('gate: why:')
    for (const r of decision.reasons.slice(0, maxReasons)) {
      out.push(`  ${r.path}  ->  ${r.areas.join(', ')}  (${r.why})`)
    }
    if (decision.reasons.length > maxReasons) {
      out.push(`  … and ${decision.reasons.length - maxReasons} more`)
    }
  }
  for (const n of decision.notes) out.push(`gate: note: ${n}`)
  out.push('gate: plan:')
  decision.steps.forEach((s, i) => {
    out.push(`  ${i + 1}. ${s.name}${s.heavy ? ' [lock]' : ''}: ${showCommand(s)}`)
  })
  if (decision.e2eSpecs.length) {
    out.push('gate: E2E spec files to run yourself (a hint: check it against what you touched):')
    for (const s of decision.e2eSpecs) out.push(`  ${s}`)
    out.push('  pnpm gate:e2e <files> --project=local   (and --project=cloud for files in the cloud list)')
  }
  return out.join('\n')
}

// `pnpm -s gate` exports npm_config_reporter=silent to its children. A nested
// `pnpm -r test` (inside `pnpm test`) then hides ALL Vitest output, failures
// included (seen 2026-12-07). The gate must show what failed, so drop it.
function stepEnv() {
  const env = { ...process.env }
  if (env.npm_config_reporter === 'silent') delete env.npm_config_reporter
  return env
}

// Run one step. Resolves with the exit code.
function runStep(step) {
  const [cmd, args] = step.heavy ? [HEAVY, step.cmd] : [step.cmd[0], step.cmd.slice(1)]
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: ROOT,
      env: stepEnv(),
      stdio: step.failOn ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    })
    let seen = false
    if (step.failOn) {
      const watch = (stream, sink) =>
        stream.on('data', (d) => {
          sink.write(d)
          if (step.failOn.test(String(d))) seen = true
        })
      watch(child.stdout, process.stdout)
      watch(child.stderr, process.stderr)
    }
    child.on('error', (e) => {
      console.error(`gate: cannot start ${cmd}: ${e.message}`)
      resolve(127)
    })
    child.on('close', (code, signal) => {
      if (code === 0 && seen) {
        console.error(`gate: the output matched ${step.failOn} (a deprecated import, TS6385)`)
        resolve(1)
      } else resolve(code ?? (signal ? 1 : 0))
    })
  })
}

function parseArgs(argv) {
  const opts = { plan: false, full: false, prePush: false, base: 'origin/develop' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--plan') opts.plan = true
    else if (a === '--full') opts.full = true
    else if (a === '--pre-push') opts.prePush = true
    else if (a === '--base') {
      opts.base = argv[++i]
      if (!opts.base) throw new Error('--base needs a ref, for example --base origin/main')
    } else if (a.startsWith('--base=')) opts.base = a.slice('--base='.length)
    else if (a === '-h' || a === '--help') opts.help = true
    else if (a === '--') continue
    else throw new Error(`unknown argument: ${a}`)
  }
  return opts
}

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (e) {
    console.error(`gate: ${e.message}`)
    console.error('usage: pnpm gate [--plan] [--full] [--base <ref>] [--pre-push]')
    process.exit(64)
  }
  if (opts.help) {
    console.log('usage: pnpm gate [--plan] [--full] [--base <ref>] [--pre-push]')
    console.log('Reads the head comment of scripts/gate.mjs for the details.')
    return
  }
  let files = changedFiles(opts.base)
  let full = opts.full
  const notes = []
  if (files === null) {
    notes.push(`git cannot compare with ${opts.base} (no such ref?): the full gate runs`)
    files = []
    full = true
  }
  const decision = decide(files, {
    base: opts.base,
    full,
    prePush: opts.prePush,
    guardTests: findGuardTests(),
    specFiles: findSpecFiles(),
    existing: (f) => existsSync(join(ROOT, f)),
  })
  decision.notes.unshift(...notes)
  console.log(formatPlan(decision, { base: opts.base, fileCount: files.length }))
  if (opts.plan) return

  for (const [i, step] of decision.steps.entries()) {
    console.log(`\ngate: step ${i + 1}/${decision.steps.length}: ${step.name}: ${showCommand(step)}`)
    const code = await runStep(step)
    if (code !== 0) {
      console.error(
        `\ngate: FAILED at step ${i + 1}/${decision.steps.length} "${step.name}" (exit ${code}): ${showCommand(step)}`,
      )
      process.exit(code)
    }
  }
  console.log(`\ngate: all ${decision.steps.length} steps passed (tier: ${decision.tier})`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main()
}
