// Run with: pnpm test:spec
//
// Tests of scripts/pr-screenshots.sh. Each test makes a throwaway repo in a
// temp folder whose `origin` is a local bare repo, so nothing reaches GitHub.
// The script runs inside that throwaway repo, never in the real checkout.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'pr-screenshots.sh')

// Drop every inherited GIT_* variable. `pnpm test` also runs inside the
// pre-push hook, and git exports GIT_DIR (and others) to its hooks. With
// GIT_DIR set, `git init --bare` and `git -C <temp repo> …` act on the REAL
// repo: on 2026-12-07 this test set `core.bare = true` in the real
// `.git/config` that way.
const inherited = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
)

const GIT_ENV = {
  ...inherited,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  // Keep the user's global and system git config out of the test.
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
}

let root
let origin
let work

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: GIT_ENV })
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}

function run(...args) {
  return spawnSync('bash', [SCRIPT, ...args], {
    cwd: work,
    encoding: 'utf8',
    env: GIT_ENV,
  })
}

function remoteHasBranch() {
  const r = spawnSync(
    'git',
    ['ls-remote', '--exit-code', '--heads', origin, 'pr-screenshots'],
    { encoding: 'utf8', env: GIT_ENV },
  )
  return r.status === 0
}

// Everything that shows the caller's state: branch, HEAD, index and files.
function callerState() {
  return {
    branch: git(work, 'rev-parse', '--abbrev-ref', 'HEAD'),
    head: git(work, 'rev-parse', 'HEAD'),
    status: git(work, 'status', '--porcelain', '--untracked-files=all'),
    worktrees: git(work, 'worktree', 'list').split('\n').length,
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pr-screenshots-test-'))
  origin = join(root, 'origin.git')
  work = join(root, 'work')
  git(root, 'init', '--quiet', '--bare', origin)
  git(root, 'init', '--quiet', '-b', 'feature/x', work)
  git(work, 'remote', 'add', 'origin', origin)
  writeFileSync(join(work, 'app.txt'), 'code\n')
  git(work, 'add', 'app.txt')
  git(work, 'commit', '--quiet', '-m', 'app')
  // An uncommitted edit and an untracked file: the script must leave both.
  writeFileSync(join(work, 'app.txt'), 'code, edited\n')
  mkdirSync(join(work, 'shots'))
  writeFileSync(join(work, 'shots', 'before-en-390.png'), 'png one')
  writeFileSync(join(work, 'shots', 'after-en-390.png'), 'png two')
  writeFileSync(join(work, 'shots', 'notes.txt'), 'not an image')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('scripts/pr-screenshots.sh refusals', () => {
  const cases = [
    ['no argument at all', []],
    ['no file', ['fix-a']],
    ['a .txt file', ['fix-a', 'shots/notes.txt']],
    ['an image and a .txt file', ['fix-a', 'shots/before-en-390.png', 'shots/notes.txt']],
    ['a folder with /', ['fix/a', 'shots/before-en-390.png']],
    ['a folder with ..', ['..', 'shots/before-en-390.png']],
    ['a folder with .. inside', ['a..b', 'shots/before-en-390.png']],
    ['a missing file', ['fix-a', 'shots/missing.png']],
  ]
  for (const [name, args] of cases) {
    it(`refuses ${name}`, () => {
      const before = callerState()
      const r = run(...args)
      assert.equal(r.status, 1, r.stdout + r.stderr)
      assert.match(r.stderr, /pr-screenshots: /)
      assert.equal(r.stdout, '')
      assert.equal(remoteHasBranch(), false)
      assert.deepEqual(callerState(), before)
    })
  }
})

describe('scripts/pr-screenshots.sh upload', () => {
  it('creates the orphan branch, pushes the files and prints pinned links', () => {
    const before = callerState()
    const r = run(
      'fix-a',
      'shots/before-en-390.png',
      join(work, 'shots', 'after-en-390.png'),
    )
    assert.equal(r.status, 0, r.stderr)

    const sha = git(origin, 'rev-parse', 'refs/heads/pr-screenshots')
    assert.deepEqual(r.stdout.trim().split('\n'), [
      `![before-en-390.png](https://raw.githubusercontent.com/ETBlue/player1inventory/${sha}/fix-a/before-en-390.png)`,
      `![after-en-390.png](https://raw.githubusercontent.com/ETBlue/player1inventory/${sha}/fix-a/after-en-390.png)`,
    ])

    // The branch shares no history with the code: two commits, the root
    // holds only the README.
    assert.equal(git(origin, 'rev-list', '--count', sha), '2')
    assert.equal(git(origin, 'ls-tree', '--name-only', `${sha}~1`), 'README.md')
    assert.deepEqual(git(origin, 'ls-tree', '-r', '--name-only', sha).split('\n'), [
      'README.md',
      'fix-a/after-en-390.png',
      'fix-a/before-en-390.png',
    ])
    assert.equal(git(origin, 'show', `${sha}:fix-a/after-en-390.png`), 'png two')
    assert.match(git(origin, 'log', '-1', '--format=%B', sha), /^chore\(screenshots\): fix-a\n\nCo-Authored-By: Claude Opus 5\.5 <noreply@anthropic\.com>$/)

    // The caller's branch, index, files and worktree list did not change.
    assert.deepEqual(callerState(), before)
    assert.equal(git(work, 'show', 'HEAD:app.txt'), 'code')
  })

  it('adds a second folder on top of the existing branch', () => {
    assert.equal(run('fix-a', 'shots/before-en-390.png').status, 0)
    const first = git(origin, 'rev-parse', 'refs/heads/pr-screenshots')

    const r = run('fix-b', 'shots/after-en-390.png')
    assert.equal(r.status, 0, r.stderr)
    const second = git(origin, 'rev-parse', 'refs/heads/pr-screenshots')
    assert.equal(git(origin, 'rev-parse', `${second}~1`), first)
    assert.match(r.stdout, new RegExp(`/${second}/fix-b/after-en-390.png\\)`))
    assert.deepEqual(git(origin, 'ls-tree', '--name-only', second).split('\n'), [
      'README.md',
      'fix-a',
      'fix-b',
    ])
  })

  it('commits in the temporary worktree even when GIT_DIR is set (as in a git hook)', () => {
    const before = callerState()
    const r = spawnSync('bash', [SCRIPT, 'fix-a', 'shots/before-en-390.png'], {
      cwd: work,
      encoding: 'utf8',
      env: { ...GIT_ENV, GIT_DIR: join(work, '.git') },
    })
    assert.equal(r.status, 0, r.stderr)
    const sha = git(origin, 'rev-parse', 'refs/heads/pr-screenshots')
    assert.equal(git(origin, 'ls-tree', '--name-only', sha), 'README.md\nfix-a')
    // The caller's branch did not get the screenshot commit.
    assert.deepEqual(callerState(), before)
  })

  it('removes its temporary worktree', () => {
    assert.equal(run('fix-a', 'shots/before-en-390.png').status, 0)
    assert.equal(git(work, 'worktree', 'list').split('\n').length, 1)
    const meta = join(work, '.git', 'worktrees')
    assert.deepEqual(existsSync(meta) ? readdirSync(meta) : [], [])
  })
})
