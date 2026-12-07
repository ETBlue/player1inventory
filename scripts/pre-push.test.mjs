// Run with: pnpm test:spec
//
// Tests of .husky/pre-push: its skip rules, and that its checks run under
// the heavy-run lock (scripts/heavy.sh). Each test feeds the hook the lines
// git would send on stdin and puts a fake `pnpm` first on PATH. The fake
// prints "RAN CHECKS <args> lock=<yes|no> held=<P1I_HEAVY_LOCK_HELD>" and
// exits 0 (or 1 for the sub-command named in FAKE_PNPM_FAIL), so nothing real
// runs and nothing is pushed. Each test gets its own lock directory, so the
// real lock (~/.cache/p1i/heavy.lock) is never touched.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const HOOK = join(ROOT, '.husky', 'pre-push')
const HEAVY = join(ROOT, 'scripts', 'heavy.sh')

const ZERO = '0000000000000000000000000000000000000000'
const SHA = '1111111111111111111111111111111111111111'
const SHA2 = '2222222222222222222222222222222222222222'

let fakeBin

before(() => {
  fakeBin = mkdtempSync(join(tmpdir(), 'pre-push-test-'))
  const fake = join(fakeBin, 'pnpm')
  writeFileSync(
    fake,
    `#!/bin/sh
lock=no; [ -f "$P1I_HEAVY_LOCK_DIR/owner" ] && lock=yes
echo "RAN CHECKS $* lock=$lock held=$P1I_HEAVY_LOCK_HELD"
[ "$1" = "$FAKE_PNPM_FAIL" ] && exit 1
exit 0
`,
  )
  chmodSync(fake, 0o755)
})

after(() => {
  rmSync(fakeBin, { recursive: true, force: true })
})

// The environment for the hook. Git exports GIT_DIR and other GIT_* variables
// to hooks. If this test runs inside a hook, they would point any git call at
// the real repo, so every GIT_* variable is dropped. P1I_HEAVY_* from a run
// that holds the real lock are dropped too: with P1I_HEAVY_LOCK_HELD=1 the
// hook would skip the lock and the lock tests would prove nothing.
function hookEnv(lockDir, extra = {}) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('GIT_') || key.startsWith('P1I_HEAVY_')) continue
    env[key] = value
  }
  return {
    ...env,
    PATH: `${fakeBin}:/usr/bin:/bin`,
    P1I_HEAVY_LOCK_DIR: lockDir,
    P1I_HEAVY_POLL_SEC: '1',
    // A broken lock must fail a test, not hang it for the 90 min default.
    P1I_HEAVY_TIMEOUT_SEC: '15',
    ...extra,
  }
}

const newLockDir = () =>
  join(mkdtempSync(join(tmpdir(), 'pre-push-lock-')), 'heavy.lock')

// Runs the hook the way husky does (`sh -e`). The current folder is a temp
// folder on purpose: the hook must find scripts/heavy.sh from its own path.
function runHookRaw(stdin, extra = {}) {
  const lockDir = newLockDir()
  const result = spawnSync('sh', ['-e', HOOK], {
    cwd: tmpdir(),
    input: stdin,
    encoding: 'utf8',
    env: hookEnv(lockDir, extra),
  })
  return { ...result, lockDir }
}

// Returns stdout and checks that the hook passed.
function runHook(stdin) {
  const result = runHookRaw(stdin)
  assert.equal(result.status, 0, result.stderr)
  return result.stdout
}

const ranChecks = (out) => out.includes('RAN CHECKS')
const PUSH = `refs/heads/feature/x ${SHA} refs/heads/feature/x ${SHA2}\n`

describe('.husky/pre-push', () => {
  it('skips the checks for a push of only pr-screenshots', () => {
    const out = runHook(`HEAD ${SHA} refs/heads/pr-screenshots ${ZERO}\n`)
    assert.equal(ranChecks(out), false, out)
    assert.match(out, /skipping checks/)
  })

  it('skips the checks for pr-screenshots mixed with a deletion', () => {
    const out = runHook(
      `refs/heads/pr-screenshots ${SHA} refs/heads/pr-screenshots ${SHA2}\n` +
        `(delete) ${ZERO} refs/heads/old-branch ${SHA2}\n`,
    )
    assert.equal(ranChecks(out), false, out)
  })

  it('runs the checks for pr-screenshots plus another branch', () => {
    const out = runHook(
      `refs/heads/pr-screenshots ${SHA} refs/heads/pr-screenshots ${SHA2}\n` + PUSH,
    )
    assert.equal(ranChecks(out), true, out)
  })

  it('runs the checks for a branch whose name only contains pr-screenshots', () => {
    const out = runHook(
      `refs/heads/docs/pr-screenshots ${SHA} refs/heads/docs/pr-screenshots ${ZERO}\n`,
    )
    assert.equal(ranChecks(out), true, out)
  })

  it('skips the checks for only deletions', () => {
    const out = runHook(
      `(delete) ${ZERO} refs/heads/a ${SHA}\n(delete) ${ZERO} refs/heads/b ${SHA2}\n`,
    )
    assert.equal(ranChecks(out), false, out)
  })

  it('runs the checks when stdin is empty (fail-safe)', () => {
    const out = runHook('')
    assert.equal(ranChecks(out), true, out)
  })

  it('runs all three checks for a normal branch, in order', () => {
    const out = runHook(PUSH)
    const ran = out.split('\n').filter((l) => l.startsWith('RAN CHECKS'))
    assert.deepEqual(
      ran.map((l) => l.split(' ')[2]),
      ['typecheck', 'lint', 'test'],
    )
  })

  it('runs every check while holding the heavy-run lock, then frees it', () => {
    const { stdout, status, lockDir } = runHookRaw(PUSH)
    assert.equal(status, 0)
    const ran = stdout.split('\n').filter((l) => l.startsWith('RAN CHECKS'))
    assert.equal(ran.length, 3, stdout)
    for (const line of ran) assert.match(line, /lock=yes held=1$/)
    assert.equal(existsSync(lockDir), false, 'the lock is freed after the hook')
  })

  it('a failing check fails the push, stops the rest, and frees the lock', () => {
    const { stdout, status, lockDir } = runHookRaw(PUSH, {
      FAKE_PNPM_FAIL: 'typecheck',
    })
    assert.notEqual(status, 0)
    assert.match(stdout, /RAN CHECKS typecheck/)
    assert.doesNotMatch(stdout, /RAN CHECKS lint/)
    assert.equal(existsSync(lockDir), false)
  })

  it('waits while another heavy run holds the lock', async () => {
    // Given another heavy run that holds the lock for 3 s
    const lockDir = newLockDir()
    const holder = spawn('bash', [HEAVY, 'sleep', '3'], {
      env: hookEnv(lockDir),
    })
    const holderDone = new Promise((r) => holder.on('exit', r))
    const end = Date.now() + 5000
    while (!existsSync(join(lockDir, 'owner')) && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 50))
    }
    // When the hook runs with a 1 s wait limit
    const result = spawnSync('sh', ['-e', HOOK], {
      cwd: tmpdir(),
      input: PUSH,
      encoding: 'utf8',
      env: hookEnv(lockDir, { P1I_HEAVY_TIMEOUT_SEC: '1' }),
    })
    // Then it gives up with 75 and runs no check
    assert.equal(result.status, 75, result.stderr)
    assert.equal(ranChecks(result.stdout), false)
    assert.match(result.stderr, /waiting for the lock/)
    await holderDone
  })
})
