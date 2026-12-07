// Run with: pnpm test:spec
//
// Tests of the skip rules in .husky/pre-push. Each test feeds the hook the
// lines git would send on stdin and puts a fake `pnpm` first on PATH. The
// fake prints "RAN CHECKS" and exits 0, so nothing real runs and nothing is
// pushed.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const HOOK = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.husky',
  'pre-push',
)

const ZERO = '0000000000000000000000000000000000000000'
const SHA = '1111111111111111111111111111111111111111'
const SHA2 = '2222222222222222222222222222222222222222'

let fakeBin

before(() => {
  fakeBin = mkdtempSync(join(tmpdir(), 'pre-push-test-'))
  const fake = join(fakeBin, 'pnpm')
  writeFileSync(fake, '#!/bin/sh\necho "RAN CHECKS $*"\nexit 0\n')
  chmodSync(fake, 0o755)
})

after(() => {
  rmSync(fakeBin, { recursive: true, force: true })
})

// Runs the hook the way husky does (`sh -e`) and returns its stdout.
function runHook(stdin) {
  const result = spawnSync('sh', ['-e', HOOK], {
    input: stdin,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${fakeBin}:/usr/bin:/bin` },
  })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout
}

const ranChecks = (out) => out.includes('RAN CHECKS')

describe('.husky/pre-push', () => {
  it('skips the checks for a push of only pr-screenshots', () => {
    const out = runHook(
      `HEAD ${SHA} refs/heads/pr-screenshots ${ZERO}\n`,
    )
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
      `refs/heads/pr-screenshots ${SHA} refs/heads/pr-screenshots ${SHA2}\n` +
        `refs/heads/feature/x ${SHA} refs/heads/feature/x ${SHA2}\n`,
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

  it('runs all three checks for a normal branch', () => {
    const out = runHook(
      `refs/heads/feature/x ${SHA} refs/heads/feature/x ${SHA2}\n`,
    )
    assert.match(out, /RAN CHECKS typecheck/)
    assert.match(out, /RAN CHECKS lint/)
    assert.match(out, /RAN CHECKS test/)
  })
})
