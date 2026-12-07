#!/usr/bin/env bash
#
# Run a heavy command (the full test suite, a build, E2E) under ONE lock for the
# whole machine, so that only one heavy run happens at a time.
#
#   scripts/heavy.sh <command...>   wait for the lock, run the command, free the lock
#   scripts/heavy.sh --status       print who holds the lock, or "free"
#
# Why: several agents (each in its own worktree) and the pre-push hook used to
# run `pnpm test`, `pnpm build` and E2E at the same time. The load average then
# reached 60 to 200 and tests in untouched files failed at random.
# Root CLAUDE.md -> Verification Gate has the rule.
#
# The lock is a directory. `mkdir` is atomic: when two processes call it at the
# same time, exactly one succeeds. macOS has no `flock`.
#
# The lock lives in $HOME, not in the worktree and not in $TMPDIR:
#   - every worktree and every session of this user must see the SAME lock;
#   - $TMPDIR is per user on macOS, but a tool can change it for its own
#     children (a sandbox, a test runner), and then two processes would use two
#     different locks without knowing it. $HOME does not change.
#
# Environment:
#   P1I_HEAVY_TIMEOUT_MIN   give up waiting after this many minutes (default 90).
#                           Giving up exits with 75 (EX_TEMPFAIL).
#   P1I_HEAVY_LOCK_HELD=1   set by this script for its command. A nested
#                           `scripts/heavy.sh` then runs at once (no deadlock).
#   P1I_VITEST_MAX_WORKERS  Vitest worker cap, read by apps/web/vitest.config.ts
#                           and apps/server/vitest.config.ts. Optional; this
#                           script does not set it (see below).
#   For tests only:
#   P1I_HEAVY_LOCK_DIR      the lock directory (default $HOME/.cache/p1i/heavy.lock)
#   P1I_HEAVY_TIMEOUT_SEC   the timeout in seconds; wins over P1I_HEAVY_TIMEOUT_MIN
#   P1I_HEAVY_POLL_SEC      how often to try the lock (default 2)
#   P1I_HEAVY_REPORT_SEC    how often to print the "waiting" line (default 30)

set -u

LOCK_DIR="${P1I_HEAVY_LOCK_DIR:-$HOME/.cache/p1i/heavy.lock}"
OWNER_FILE="$LOCK_DIR/owner"
TAKEOVER_DIR="$LOCK_DIR.takeover"
POLL_SEC="${P1I_HEAVY_POLL_SEC:-2}"
REPORT_SEC="${P1I_HEAVY_REPORT_SEC:-30}"
TIMEOUT_SEC="${P1I_HEAVY_TIMEOUT_SEC:-$(( ${P1I_HEAVY_TIMEOUT_MIN:-90} * 60 ))}"

say() { echo "heavy.sh: $*" >&2; }

# The modification time of a path, in seconds since 1970 (macOS, then Linux).
mtime() { stat -f %m "$1" 2>/dev/null || stat -c %Y "$1" 2>/dev/null || echo 0; }

# One field of the owner file: pid, cmd, dir or start.
owner_field() { sed -n "s/^$1=//p" "$OWNER_FILE" 2>/dev/null | head -1; }

# True when the pid is a live process. `kill -0` alone is not enough: after a
# reboot or a long time the same number can belong to another program. So the
# process must also be a shell running this script.
pid_alive() {
  local pid="$1"
  [ -n "$pid" ] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  ps -p "$pid" -o command= 2>/dev/null | grep -q 'heavy\.sh'
}

describe_owner() {
  local pid cmd dir start mins
  pid=$(owner_field pid)
  cmd=$(owner_field cmd)
  dir=$(owner_field dir)
  start=$(owner_field start)
  mins=0
  [ -n "$start" ] && mins=$(( ($(date +%s) - start) / 60 ))
  echo "pid $pid, '$cmd', in $dir, held $mins min"
}

# Is the current lock stale (its owner is gone)?
lock_is_stale() {
  local pid
  pid=$(owner_field pid)
  if [ -z "$pid" ]; then
    # The owner creates the directory, then writes the file a moment later.
    # No file is normal for a moment; for 30 s it means the owner died between
    # the two steps.
    [ -d "$LOCK_DIR" ] && [ $(( $(date +%s) - $(mtime "$LOCK_DIR") )) -gt 30 ]
    return
  fi
  ! pid_alive "$pid"
}

# Remove a stale lock. A second, short lock (TAKEOVER_DIR) makes sure only one
# waiter does it: without it, waiter B could remove the NEW lock that waiter A
# took a moment after A removed the stale one.
take_over_stale() {
  if ! mkdir "$TAKEOVER_DIR" 2>/dev/null; then
    # Another waiter is taking over. A takeover lock older than 60 s was left
    # by a waiter that died in the middle; remove it so the next try works.
    if [ $(( $(date +%s) - $(mtime "$TAKEOVER_DIR") )) -gt 60 ]; then
      rmdir "$TAKEOVER_DIR" 2>/dev/null
    fi
    return
  fi
  if lock_is_stale; then
    say "the lock was stale ($(describe_owner)); that process is gone, taking the lock over"
    rm -rf "$LOCK_DIR"
  fi
  rmdir "$TAKEOVER_DIR" 2>/dev/null
}

try_lock() {
  mkdir "$LOCK_DIR" 2>/dev/null || return 1
  {
    echo "pid=$$"
    echo "cmd=$*"
    echo "dir=$PWD"
    echo "start=$(date +%s)"
  } >"$OWNER_FILE.tmp.$$"
  mv "$OWNER_FILE.tmp.$$" "$OWNER_FILE"
  HAVE_LOCK=1
}

release_lock() {
  if [ "${HAVE_LOCK:-0}" -eq 1 ] && [ "$(owner_field pid)" = "$$" ]; then
    rm -rf "$LOCK_DIR"
  fi
  HAVE_LOCK=0
}

if [ "$#" -eq 0 ]; then
  echo "usage: scripts/heavy.sh <command...> | --status" >&2
  exit 64
fi

if [ "$1" = "--status" ]; then
  if [ ! -d "$LOCK_DIR" ]; then
    echo "free"
  elif lock_is_stale; then
    echo "stale: $(describe_owner) (the process is gone; the next run takes the lock over)"
  else
    echo "held: $(describe_owner)"
  fi
  exit 0
fi

# No default Vitest worker cap: with the lock only one suite runs at a time, and
# a 50% cap measured slower. P1I_VITEST_MAX_WORKERS passes through unchanged.
# The measurement: docs/global/ai-sop/2026-12-06-verification-gate-history.md,
# "Heavy-run lock".

# Nested call: the parent heavy.sh already holds the lock for us.
if [ "${P1I_HEAVY_LOCK_HELD:-}" = "1" ]; then
  exec "$@"
fi

mkdir -p "$(dirname "$LOCK_DIR")"

HAVE_LOCK=0
trap 'release_lock' EXIT
trap 'release_lock; exit 130' INT
trap 'release_lock; exit 143' TERM

waited=0
next_report=0
while ! try_lock "$@"; do
  if lock_is_stale; then
    take_over_stale
    try_lock "$@" && break
  fi
  if [ "$waited" -ge "$next_report" ]; then
    if [ -d "$LOCK_DIR" ]; then
      say "waiting for the lock ($(describe_owner)); waited $(( waited / 60 )) min"
    fi
    next_report=$(( waited + REPORT_SEC ))
  fi
  if [ "$waited" -ge "$TIMEOUT_SEC" ]; then
    say "gave up after $(( waited / 60 )) min ($waited s) of waiting. The lock is held by: $(describe_owner)"
    say "check it with: scripts/heavy.sh --status"
    exit 75
  fi
  sleep "$POLL_SEC"
  waited=$(( waited + POLL_SEC ))
done

[ "$waited" -gt 0 ] && say "got the lock after $waited s"

export P1I_HEAVY_LOCK_HELD=1
# The command runs in the foreground, so Ctrl-C reaches it too. A TERM sent to
# this script alone is handled when the command ends: the lock is held as long
# as the heavy work really runs.
"$@"
code=$?
release_lock
exit "$code"
