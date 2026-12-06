# Git workflow, branches and worktrees: full text

> Moved verbatim from the root `CLAUDE.md` on 2026-12-06, to make that file shorter. The
> rules stay in the root `CLAUDE.md` in short form. This file keeps the full text: history,
> measurements, per-phase tables and examples. Counts and dates below were true when written.
> Measure again before you quote them. Words like "above" and "below" point inside the old
> root `CLAUDE.md`; most of those sections are now in this file or in its sibling files listed
> in the root `CLAUDE.md`.

The short version of the git flow is `2026-11-30-git-flow.md` in this folder.

### Workflow

**Branch Management:**

After completing a brainstorming session and before writing the design document, create a new branch and worktree, then enter the worktree. All feature work happens inside the worktree from this point on:
- The design document
- The brainstorming log
- Implementation plans
- The actual code implementation

The timing is important: create the branch and worktree after brainstorming is complete but before writing the design document. This keeps all related work in one place and ensures the entire feature history (docs + code) lives in the worktree.

**Default Workflow: Git Worktrees**

Use git worktrees by default for feature work. Create isolated workspaces in `.worktrees/` directory. See "Advanced: Git Worktrees" section below for setup details.

**Worktree before implementation (mandatory):** After brainstorming is complete and the branch name is derived, before writing the design doc, always create a git worktree using `superpowers:using-git-worktrees` (or follow the manual steps in "Advanced: Git Worktrees" below if the skill is unavailable). All subsequent work — design doc, implementation plan, and code — happens inside the worktree. Branch name is derived from the brainstorming topic: choose `feature/`, `fix/`, `refactor/`, or `docs/` prefix based on context, then add a short kebab-case topic (e.g. brainstorming about cooking expand/collapse → `feature/cooking-expand`).

**Every PR targets `develop`. `develop` goes into `main` in batch releases.** A merge to
`main` deploys to production: Cloudflare Pages builds the web, and Railway deploys the
server (and runs `prisma migrate deploy`). A merge to `develop` deploys nothing, so the owner
can test several PRs together on a local server first. Base every branch on
`origin/develop` and rebase onto it. A release is a PR from `develop` to `main`, merged with
"Create a merge commit", never with `--delete-branch`.

**The whole flow, with a diagram and every command, is in
`docs/global/ai-sop/2026-11-30-git-flow.md`.** The one rule to remember: **never merge
`main` into `develop`.** Fast-forward `develop`, rebase it onto `main`, or re-create it
from `main` (owner rule, 2026-11-30).

History: from 2026-11-12 to 2026-11-23 the households phases (H3a to H7b) collected in
`develop` and went to production together in release #403 (merge `16929909`). On 2026-11-24
the owner deleted `develop`, then asked for it back the same day for batch testing. It was
made again from `main` at `56d7de3a`. See `docs/global/backend/2026-11-23-households-release-plan.md`,
*Results*.

**After a release, bring `develop` level with `main`.** The release merge commit is on
`main` only. Fast-forward `develop` with `git push origin origin/main:develop` (no force),
when no PR has merged into `develop` since the release. Check that
`git log origin/develop..origin/main --oneline` prints nothing.

**When `main` has commits `develop` lacks AND `develop` has its own, rebase `develop` onto
`main`.** Owner decision 2026-11-25. Do not merge `main` into `develop`. The owner must
say yes each time, because it rewrites a shared branch:

1. Check that no open PR targets `develop` and no local branch is built on it.
2. Try it on a throwaway branch first: `git rebase --rebase-merges origin/main`. Without
   `--rebase-merges` the PR merge commits are lost.
3. Rebase `develop`, run the root `pnpm build`, then
   `git push --force-with-lease=develop:<old sha> origin develop` (the pre-push hook runs
   `pnpm test`).
4. Every commit only on `develop` gets a new id. Search the docs for the old ids and
   replace them.

First done on 2026-11-25, after #424 (the consumable items server change) went straight to
`main` as a server-first release: `develop` moved from `a217ce37` to `ebdfb717`, with no
conflicts and all 13 PR merges kept.

**Or re-create `develop` from `main`**, when everything on `develop` is already in `main`
(`git diff origin/main origin/develop` prints nothing) or the owner drops what is left:
`git push --force-with-lease=develop:<old sha> origin origin/main:develop`. The owner must
say yes each time, and no open PR may target `develop`.

**When the web needs a server change first, put them in two releases.** For example, the web
selects a new field or sends a new argument that today's server does not know. One release
deploys both apps at about the same time, so the new web would talk to the old server for a
while and fail GraphQL validation.

1. Release the server change first: the schema, the resolvers and their tests.
2. Wait until Railway shows the new deployment of that commit as active.
3. Release the web change after that.

The server change must keep today's web documents valid: add fields and OPTIONAL arguments
only. A new required argument that a web document omits makes `pnpm codegen` write nothing
(see *`pnpm codegen` is all-or-nothing* above), and the old web would fail on it anyway.

**After every merge to `main`, check that Railway started a new deploy of that commit.** In
release #403 it did not, and the owner had to start the deploy by hand. The cause is not
confirmed (the owner thinks the server may have been asleep). Release #409 deployed on its
own.

**Absorbing upstream changes: always rebase, never merge**

When a feature branch needs to incorporate newer work, rebase it onto `develop`:
```bash
git rebase origin/develop
```
Never use `git merge origin/develop` (or `origin/main`) on a feature branch. Rebase keeps history linear and avoids merge commits. (Until 2026-11-30 this said `origin/main`, from before `develop` existed.)

**Alternative: Regular Branches**

For GUI tool users (GitHub Desktop, VS Code) or when worktrees are not suitable, use standard git branches instead.

**Branch Naming:**

Choose the branch prefix based on the primary purpose of the work:
- `docs/` - for documentation-heavy changes
- `feature/` - for new functionality
- `refactor/` - for code restructuring
- `chore/` - for maintenance tasks
- `fix/` - for bug fixes
- Other prefixes as appropriate to the mission

Use descriptive names: `docs/design-tokens`, `feature/dark-mode`, `refactor/component-extraction`

**Branch Cleanup:**

Always delete branches after their PR is merged. This keeps the repository clean and prevents confusion about which branches are active.

Recommended approach using GitHub CLI:
```bash
gh pr merge <number> --merge --delete-branch
```

This automatically deletes the remote branch after merging. Alternative approaches are fine as long as the branch gets deleted.

**Never use `--delete-branch` when another open PR is stacked on that branch.** Deleting
the base branch does not retarget the child PR. GitHub **closes** it, and a closed PR
cannot have its base changed either, so the usual recovery fails twice:

```
Cannot change the base branch of a closed pull request. (updatePullRequest)
Could not open the pull request. (reopenPullRequest)
```

This happened on 2026-09-22 with #304 and #306.

**For a stacked PR, merge the base without deleting its branch, retarget the child, then
delete:**

```bash
gh pr merge <base-pr> --merge            # no --delete-branch
gh pr edit <child-pr> --base main
git push origin --delete <base-branch>
```

**If it has already happened**, push the deleted branch back at its old tip so the child
can be reopened. The tip is the merge commit's second parent:

```bash
git rev-parse <merge-sha>^2                                   # the old branch tip
git push --no-verify origin "<tip-sha>:refs/heads/<base-branch>"
gh pr reopen <child-pr>
gh pr edit <child-pr> --base main
git push origin --delete <base-branch>
```

`--no-verify` is right **only** here: the ref points at a commit already merged into `main`,
so `pre-push` would re-run the whole suite to prove nothing. Do not reach for it otherwise.

**Two more things `gh pr merge` gets wrong in this repo:**

- **`--delete-branch` fails when the target branch is checked out somewhere else**, including
  another worktree: `fatal: 'main' is already checked out at …`. **The merge itself still
  succeeds** — only the local cleanup step fails, so check `gh pr view <n> --json state`
  before retrying. Delete the remote branch by hand with
  `git push origin --delete <branch>`.
- **After merging, `main` in the shared checkout is still behind.** `git branch -d` then
  refuses with "not fully merged", because it cannot see the commits as merged. Run
  `git merge --ff-only origin/main` first.

Local cleanup after the remote branch is deleted:
```bash
git branch -d <branch-name>
```

If using git worktrees, also remove the worktree:
```bash
git worktree remove <worktree-path>
```

**Exceptions:**

For minor changes that don't require brainstorming, ask the user whether to create a branch or commit directly to main. This applies to:
- Small bug fixes
- Typo corrections
- Simple configuration changes
- Other trivial updates

Quick documentation fixes (like fixing a typo in CLAUDE.md) can go directly to main without asking.

**Design docs and brainstorming logs must always go through a branch — never committed directly to `main`:**
- `docs/global/` — always requires a branch or worktree
- `docs/features/` — always requires a branch or worktree

This applies even for minor additions. The CLAUDE.md typo exception does not extend to these directories.

**General Rule:** If the work involves brainstorming, design decisions, or implementation planning, it should go through the full branch workflow. If it's a quick fix or minor adjustment, check with the user about their preference.

**Before Finishing a Branch:**

Always check for uncommitted changes before completing work:

```bash
git status
```

**If there are uncommitted changes:**
1. Review what's uncommitted - common culprits:
   - Design documents in `docs/global/<area>/` or `docs/features/<area>/`
   - Brainstorming logs (same folders as design docs)
   - Implementation plans
   - Test files or Storybook stories
2. Commit all relevant changes with appropriate commit messages
3. Verify `git status` shows a clean working tree
4. Only then proceed with merge/PR/cleanup

**Why this matters:**
- Uncommitted work can be lost during branch cleanup
- Design docs and plans are part of the feature and should be in the PR
- A clean working tree ensures nothing is left behind

**Completeness audit (mandatory):** When the `finishing-a-development-branch` skill is invoked, it automatically audits 6 areas using the branch diff: (1) CLAUDE.md — architecture/pattern updates; (2) Storybook stories — `.stories.tsx` for new/modified components and page-level routes (`.tsx` files in `src/routes/` that render visible UI, excluding layout wrappers and generated files); (3) Tests — `.test.ts`/`.test.tsx` for new/modified behaviors; (4) Design docs — whether implementation matches the plan (N/A if no plan file); (5) Inline comments — no stale references; (6) E2E tests — audit `e2e/tests/*.spec.ts` for changed routes/pages (add or update specs as needed), then run the spec files of the changed areas by path, plus `a11y.spec.ts` when UI changed, in `local` and (for files in the cloud list) `cloud` (no `--grep` — see the Verification Gate). The whole suite, `pnpm test:e2e:all`, runs only on a PR into `main` (owner rule, 2026-12-05). Any failure is a hard stop and the branch must not be pushed until fixed. Gaps must be fixed or explicitly skipped (type "skip") before merge/PR/cleanup options are presented.

**Advanced: Git Worktrees**

For CLI users who want to work on multiple branches simultaneously without switching, git worktrees provide isolated workspaces.

**Setup:**
```bash
# Create worktree in .worktrees/ directory
# Use dashes instead of slashes in the directory name (e.g. feature-xxx, not feature/xxx)
git worktree add .worktrees/<feature-xxx> -b <branch-name>
```
(The EnterWorktree tool runs `pnpm install` and `pnpm codegen` automatically via the WorktreeCreate hook, in addition to copying `.env` files)

**Verify the base ref before trusting anything you test there.** Immediately after creating a worktree, run `git log --oneline -1` and confirm it matches the merge you expect. `EnterWorktree` resolves the base ref at creation time, and the `git fetch` that updated `origin/main` may have happened in a *different* worktree — on 2026-08-23 a new worktree landed on the previous release minutes after a newer PR had merged, and four Playwright runs silently exercised code that no longer existed. If it is behind: `git fetch origin develop && git rebase origin/develop` before doing any work (it said `main` until 2026-11-30, from before `develop` existed). The risk is highest right after merging a PR, which is exactly when "my change isn't taking effect" gets misread as a code problem.

**Copy both env files when creating a worktree manually.** `git worktree add` skips the `WorktreeCreate` hook, and so does `EnterWorktree path:` on an already-existing worktree (the hook only fires on creation):

```bash
cp apps/web/.env.local .worktrees/<name>/apps/web/.env.local
cp apps/server/.env    .worktrees/<name>/apps/server/.env
```

Without them the dev server throws `VITE_CLERK_PUBLISHABLE_KEY is not set` and the backend won't connect. Prefer `EnterWorktree name:` (creation mode) to get the copy automatically.

**Exclude `.worktrees/` from every repo-wide file walk.** Each worktree is a *separate branch's* working tree holding a full copy of the source, so `Path('.').rglob('*')`, `find .`, and bulk sed/grep-replace will silently modify files belonging to other branches — it happened on 2026-08-18 during a bulk comment fix, modifying 12 files on another branch. Prefer `git ls-files`, which is scoped to the current worktree automatically; otherwise exclude `.worktrees/`, `node_modules`, `storybook-static` and `.git` explicitly. Afterwards check `git status` in each worktree and verify with `git diff -U0` that every changed line is yours before reverting anything.

**Only one E2E suite can run per machine** — the ports are shared across all worktrees. See `e2e/CLAUDE.md`.

**Directory Convention:**
Use `.worktrees/` directory for git worktrees (project-local, hidden). Ensure it's in `.gitignore`. Use dashes instead of slashes in directory names (e.g. `feature-xxx`, not `feature/xxx`) to avoid creating subfolders.

**Cleanup:**
```bash
# After branch is merged and deleted
git worktree remove .worktrees/<feature-xxx>
```

**Note:** Git worktrees are not supported in GitHub Desktop. If you use GUI tools, stick with regular branches.

