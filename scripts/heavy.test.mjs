// Tests for scripts/heavy.sh, the machine-wide lock for heavy runs.
// Run: pnpm test:scripts (node --test). They never touch the real lock: every
// test gets its own P1I_HEAVY_LOCK_DIR in a fresh temp folder. The commands are
// fakes (`sleep`, `sh -c 'exit 3'`), never a real suite.

import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const HEAVY = join(dirname(fileURLToPath(import.meta.url)), 'heavy.sh')

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'p1i-heavy-test-'))
  const env = { ...process.env }
  // `pnpm test` itself may run under heavy.sh. Those values must not leak in,
  // or every run here would skip the lock.
  delete env.P1I_HEAVY_LOCK_HELD
  delete env.P1I_HEAVY_TIMEOUT_MIN
  delete env.P1I_HEAVY_TIMEOUT_SEC
  Object.assign(env, {
    P1I_HEAVY_LOCK_DIR: join(dir, 'heavy.lock'),
    P1I_HEAVY_POLL_SEC: '1',
    P1I_HEAVY_REPORT_SEC: '30',
    // A broken script must fail a test, not hang it for the 90 min default.
    P1I_HEAVY_TIMEOUT_SEC: '15',
  })
  return { dir, lock: join(dir, 'heavy.lock'), env }
}

function run(args, env) {
  return spawnSync('bash', [HEAVY, ...args], { env, encoding: 'utf8' })
}

// Start heavy.sh in the background; resolve with its exit code and stderr.
function start(args, env) {
  const child = spawn('bash', [HEAVY, ...args], { env })
  let stderr = ''
  child.stderr.on('data', (d) => {
    stderr += d
  })
  const done = new Promise((resolve) => {
    child.on('exit', (code, signal) => resolve({ code, signal, stderr }))
  })
  return { child, done }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitFor(pred, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (pred()) return
    await sleep(50)
  }
  throw new Error('condition not met in time')
}

// A pid that is surely dead: a finished child.
function deadPid() {
  const p = spawnSync('sh', ['-c', 'echo $$'], { encoding: 'utf8' })
  return Number(p.stdout.trim())
}

function writeLock(lock, pid) {
  mkdirSync(lock)
  writeFileSync(
    join(lock, 'owner'),
    `pid=${pid}\ncmd=pnpm test\ndir=/some/worktree\nstart=${Math.floor(Date.now() / 1000) - 120}\n`,
  )
}

test('passes the exit code of the command through', () => {
  const { env, lock } = setup()
  assert.equal(run(['sh', '-c', 'exit 3'], env).status, 3)
  assert.equal(run(['true'], env).status, 0)
  assert.equal(existsSync(lock), false, 'the lock is freed after a failed command')
})

test('two runs at once run one after the other, not together', async () => {
  const { env, dir } = setup()
  const log = join(dir, 'log')
  const cmd = (name) => [
    'sh',
    '-c',
    `echo "${name} start $(date +%s)" >> ${log}; sleep 2; echo "${name} end $(date +%s)" >> ${log}`,
  ]
  const a = start(cmd('a'), env)
  await waitFor(() => existsSync(log))
  const b = start(cmd('b'), env)
  const [ra, rb] = await Promise.all([a.done, b.done])
  assert.equal(ra.code, 0)
  assert.equal(rb.code, 0)
  const lines = readFileSync(log, 'utf8').trim().split('\n')
  assert.deepEqual(
    lines.map((l) => l.split(' ').slice(0, 2).join(' ')),
    ['a start', 'a end', 'b start', 'b end'],
  )
  const time = (i) => Number(lines[i].split(' ')[2])
  assert.ok(time(2) >= time(1), 'b starts after a ends')
  assert.match(rb.stderr, /waiting for the lock \(pid \d+, 'sh -c/)
})

test('a stale lock (dead pid) is taken over, with a message', () => {
  const { env, lock } = setup()
  writeLock(lock, deadPid())
  const r = run(['sh', '-c', 'exit 0'], env)
  assert.equal(r.status, 0)
  assert.match(r.stderr, /the lock was stale .*taking the lock over/)
  assert.equal(existsSync(lock), false)
})

test('a lock held by a live heavy.sh is NOT taken over', async () => {
  const { env, lock } = setup()
  const holder = start(['sleep', '3'], env)
  await waitFor(() => existsSync(join(lock, 'owner')))
  const r = run(['true'], { ...env, P1I_HEAVY_TIMEOUT_SEC: '1' })
  assert.equal(r.status, 75)
  assert.doesNotMatch(r.stderr, /stale/)
  assert.equal((await holder.done).code, 0)
})

test('a live pid that is not heavy.sh counts as stale (pid reused)', () => {
  const { env, lock } = setup()
  // process.pid is this node process: alive, but not heavy.sh.
  writeLock(lock, process.pid)
  const r = run(['true'], env)
  assert.equal(r.status, 0)
  assert.match(r.stderr, /stale/)
})

test('the lock is freed after SIGTERM', async () => {
  const { env, lock } = setup()
  const h = start(['sleep', '1'], env)
  await waitFor(() => existsSync(join(lock, 'owner')))
  h.child.kill('SIGTERM')
  const r = await h.done
  assert.equal(r.code, 143)
  assert.equal(existsSync(lock), false)
})

test('the lock is freed after SIGTERM while waiting, and the holder keeps it', async () => {
  const { env, lock } = setup()
  const holder = start(['sleep', '2'], env)
  await waitFor(() => existsSync(join(lock, 'owner')))
  const holderPid = readFileSync(join(lock, 'owner'), 'utf8').match(/pid=(\d+)/)[1]
  const waiter = start(['true'], env)
  await sleep(500)
  waiter.child.kill('SIGTERM')
  assert.equal((await waiter.done).code, 143)
  // The waiter must not remove a lock it does not own.
  assert.match(readFileSync(join(lock, 'owner'), 'utf8'), new RegExp(`pid=${holderPid}`))
  await holder.done
  assert.equal(existsSync(lock), false)
})

test('nested P1I_HEAVY_LOCK_HELD=1 runs at once', async () => {
  const { env, lock } = setup()
  // A lock held by someone else, and the timeout at 1 s: only a skip passes.
  const holder = start(['sleep', '3'], { ...env, P1I_HEAVY_LOCK_DIR: `${lock}2` })
  await waitFor(() => existsSync(join(`${lock}2`, 'owner')))
  const t0 = Date.now()
  const r = run(['sh', '-c', 'exit 4'], {
    ...env,
    P1I_HEAVY_LOCK_DIR: `${lock}2`,
    P1I_HEAVY_LOCK_HELD: '1',
    P1I_HEAVY_TIMEOUT_SEC: '1',
  })
  assert.equal(r.status, 4)
  assert.ok(Date.now() - t0 < 1000, 'ran without waiting')
  await holder.done
})

test('the child sees P1I_HEAVY_LOCK_HELD=1 and a nested heavy.sh does not deadlock', () => {
  const { env } = setup()
  const r = run(['bash', HEAVY, 'sh', '-c', 'echo "held=$P1I_HEAVY_LOCK_HELD"'], {
    ...env,
    P1I_HEAVY_TIMEOUT_SEC: '2',
  })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /held=1/)
})

test('the timeout gives exit 75 and a clear message', () => {
  const { env, lock } = setup()
  // A lock with no owner file yet is treated as "being written", not stale.
  mkdirSync(lock)
  const r = run(['true'], { ...env, P1I_HEAVY_TIMEOUT_SEC: '2' })
  assert.equal(r.status, 75)
  assert.match(r.stderr, /gave up after 0 min \(2 s\) of waiting/)
  assert.equal(existsSync(lock), true, 'the other lock is left alone')
})

test('P1I_HEAVY_TIMEOUT_MIN=0 gives up at once', () => {
  const { env, lock } = setup()
  mkdirSync(lock)
  delete env.P1I_HEAVY_TIMEOUT_SEC
  const r = run(['true'], { ...env, P1I_HEAVY_TIMEOUT_MIN: '0' })
  assert.equal(r.status, 75)
})

test('--status says free, held or stale', async () => {
  const { env, lock } = setup()
  assert.equal(run(['--status'], env).stdout.trim(), 'free')
  const h = start(['sleep', '2'], env)
  await waitFor(() => existsSync(join(lock, 'owner')))
  assert.match(run(['--status'], env).stdout, /^held: pid \d+, 'sleep 2', in .+, held 0 min$/m)
  await h.done
  writeLock(lock, deadPid())
  assert.match(run(['--status'], env).stdout, /^stale: .*'pnpm test', in \/some\/worktree, held 2 min/m)
})

test('sets no Vitest worker cap, and passes one already set through', () => {
  const { env } = setup()
  const show = ['sh', '-c', 'echo "w=$P1I_VITEST_MAX_WORKERS"']
  delete env.P1I_VITEST_MAX_WORKERS
  assert.match(run(show, env).stdout, /^w=$/m)
  assert.match(run(show, { ...env, P1I_VITEST_MAX_WORKERS: '3' }).stdout, /w=3/)
})

test('no command is a usage error', () => {
  const { env } = setup()
  assert.equal(run([], env).status, 64)
})
