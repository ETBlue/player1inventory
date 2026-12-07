#!/usr/bin/env bash
# Upload PR screenshots to the branch `pr-screenshots` and print Markdown
# image lines to paste into a PR description.
#
#   scripts/pr-screenshots.sh <folder> <file>...
#
#   <folder>  the PR's branch name with `/` replaced by `-`,
#             for example fix-members-mobile-headings
#   <file>    .png, .jpg, .jpeg, .gif or .webp files
#
# Why: GitHub has no API to attach an image to a PR body. So the images go to
# an orphan branch `pr-screenshots` (images only, never code, never merged),
# and the PR body links to them on raw.githubusercontent.com. Each link names
# the commit sha, not the branch, so it never moves.
#
# The repo is PUBLIC and the branch keeps every image forever, even after the
# PR closes. Use only test or demo data in screenshots.
#
# It does not touch the caller's branch, index or working tree: it works in a
# temporary worktree made with `mktemp -d` (outside `.worktrees/`) and removes
# it on exit, even on failure. The temporary worktree has no `.husky/` folder,
# so no git hook runs there. `.husky/pre-push` also skips its checks for a
# push that only updates `pr-screenshots`.
#
# Root `CLAUDE.md`, "Pull Requests and Agent Reports", has the rule.
set -euo pipefail

REPO_SLUG="ETBlue/player1inventory"
BRANCH="pr-screenshots"
REMOTE="origin"

# The README of the branch, written only when the branch is created.
# (A heredoc inside "$( )" breaks on the apostrophe in bash 3.2, the macOS
# bash, so it lives in a function.)
readme_text() {
  cat <<'EOF'
# pr-screenshots

This branch holds only screenshots for pull request descriptions.
It never holds code. Nothing in it is ever merged into another branch.

Each PR has one folder, named after the PR's branch with `/` replaced by `-`.
Upload with `scripts/pr-screenshots.sh <folder> <file>...` from any normal
branch of the repo. It prints Markdown image lines pinned to a commit sha.

The repo is public and this branch keeps every image forever.
Use only test or demo data in screenshots.
EOF
}

die() {
  echo "pr-screenshots: $*" >&2
  exit 1
}

[ $# -ge 1 ] || die "usage: scripts/pr-screenshots.sh <folder> <file>..."
folder="$1"
shift
[ $# -ge 1 ] || die "no file given. Usage: scripts/pr-screenshots.sh <folder> <file>..."

case "$folder" in
  "" | */* | *..*) die "bad folder name '$folder': it must not be empty or hold '/' or '..'" ;;
esac
case "$folder" in
  *[!A-Za-z0-9._-]*) die "bad folder name '$folder': use only letters, digits, '.', '_' and '-'" ;;
esac

# Check every file before anything is fetched or written.
for f in "$@"; do
  [ -f "$f" ] || die "not a file: $f"
  name="$(basename "$f")"
  lower="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')"
  case "$lower" in
    *.png | *.jpg | *.jpeg | *.gif | *.webp) ;;
    *) die "not an image (.png, .jpg, .jpeg, .gif or .webp): $f" ;;
  esac
  # The name goes into a URL as it is, so keep it to safe characters.
  case "$name" in
    *[!A-Za-z0-9._-]*) die "bad file name '$name': use only letters, digits, '.', '_' and '-'" ;;
  esac
done

git rev-parse --git-dir >/dev/null 2>&1 || die "run this inside the repo"

# Resolve the file paths now: git -C below runs in another folder.
files=()
for f in "$@"; do
  files+=("$(cd "$(dirname "$f")" && pwd)/$(basename "$f")")
done

tmp="$(mktemp -d)"
cleanup() {
  git worktree remove --force "$tmp" >/dev/null 2>&1 || true
  rm -rf "$tmp"
  git worktree prune >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Git in the temporary worktree. A git hook exports GIT_DIR (and others);
# with GIT_DIR set, `git -C "$tmp"` would still act on GIT_DIR, so the
# commit and push would land on the caller's branch. Drop them here.
tmpgit() {
  env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE -u GIT_PREFIX \
    -u GIT_COMMON_DIR git -C "$tmp" "$@"
}

# `ls-remote --exit-code` exits 2 when the branch is missing. Any other
# failure (no network, no access) stops here, so a network error never
# starts a second orphan branch.
remote_status=0
git ls-remote --exit-code --heads "$REMOTE" "$BRANCH" >/dev/null || remote_status=$?
if [ "$remote_status" -eq 0 ]; then
  git fetch --quiet "$REMOTE" "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH"
  base="$(git rev-parse "refs/remotes/$REMOTE/$BRANCH")"
elif [ "$remote_status" -ne 2 ]; then
  die "could not reach $REMOTE (git ls-remote exit $remote_status)"
else
  # The branch does not exist yet. Make its first commit with plumbing
  # commands only: they write objects, never the caller's index or files.
  echo "pr-screenshots: no $REMOTE/$BRANCH yet, creating it as an orphan branch" >&2
  readme_blob="$(readme_text | git hash-object -w --stdin)"
  tree="$(printf '100644 blob %s\tREADME.md\n' "$readme_blob" | git mktree)"
  base="$(git commit-tree "$tree" -m "chore(screenshots): start the pr-screenshots branch

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")"
fi

git worktree add --quiet --detach "$tmp" "$base"

mkdir -p "$tmp/$folder"
for f in "${files[@]}"; do
  cp "$f" "$tmp/$folder/"
done
tmpgit add -- "$folder"

if tmpgit diff --cached --quiet; then
  echo "pr-screenshots: these files are already on $BRANCH, nothing new to commit" >&2
else
  tmpgit commit --quiet -m "chore(screenshots): $folder

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
fi
sha="$(tmpgit rev-parse HEAD)"

# No force: if someone else pushed in between, this fails and you run it again.
tmpgit push --quiet "$REMOTE" "HEAD:refs/heads/$BRANCH"

for f in "${files[@]}"; do
  name="$(basename "$f")"
  echo "![$name](https://raw.githubusercontent.com/$REPO_SLUG/$sha/$folder/$name)"
done
