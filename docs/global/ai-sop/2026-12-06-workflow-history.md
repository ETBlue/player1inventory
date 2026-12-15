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

## Workflow: root `CLAUDE.md` text of 2026-12-14

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. A newer full text (2026-12-15) is at the end of this file.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

> **Full text** with history and incidents: `docs/global/ai-sop/2026-12-06-workflow-history.md`.
> The git flow, with a diagram and every command: `docs/global/ai-sop/2026-11-30-git-flow.md`.

**Branch and worktree (mandatory).** After brainstorming is complete and before writing the
design doc, create a branch and a git worktree in `.worktrees/`, and enter it
(`superpowers:using-git-worktrees`, or the manual steps below). The design doc, the
brainstorming log, the plan and the code all happen there. Branch name: a prefix by purpose
(`feature/`, `fix/`, `refactor/`, `docs/`, `chore/`, …) plus a short kebab-case topic, for
example `feature/cooking-expand`. GUI tool users (GitHub Desktop, VS Code) may use regular
branches instead.

**One feature PR at a time** (owner rule, 2026-12-13). Rebasing PRs that were open at the
same time took a lot of time: nearly every feature PR edits the same status docs
(`docs/INDEX.md`, the plan's status table, the design's gap list), and each rebase means
the gate and E2E run again.

- Start the next feature PR only after the previous one is merged, from the new `develop`.
- A PR whose files cannot overlap may run beside another one, for example a docs-only PR,
  or a server-only PR next to a web-only PR. Say so when you do it.
- A PR that waits for the owner's review (screenshots) still counts as open. While it
  waits, start only work that cannot conflict with it, or nothing.

**`develop` and `main`.**

- **Every PR targets `develop`. `develop` goes into `main` in batch releases.** A merge to
  `main` deploys to production (Cloudflare Pages builds the web; Railway deploys the server
  and runs `prisma migrate deploy`). A merge to `develop` deploys nothing. A release is a PR
  from `develop` to `main`, merged with "Create a merge commit", never with
  `--delete-branch`.
- Base every branch on `origin/develop`. To take in newer work, `git rebase origin/develop`.
  Never `git merge origin/develop` (or `origin/main`) on a feature branch.
- **Never merge `main` into `develop`.**
- After a release, fast-forward `develop` when nothing merged into it since the release:
  `git push origin origin/main:develop` (no force). Then
  `git log origin/develop..origin/main --oneline` must print nothing.
- When `main` and `develop` both have their own commits, rebase `develop` onto `main`. The
  owner must say yes each time (it rewrites a shared branch):
  1. Check that no open PR targets `develop` and no local branch is built on it.
  2. Try it on a throwaway branch first: `git rebase --rebase-merges origin/main`. Without
     `--rebase-merges` the PR merge commits are lost.
  3. Rebase `develop`, run the root `pnpm build`, then
     `git push --force-with-lease=develop:<old sha> origin develop`.
  4. Search the docs for the old commit ids and replace them.
- Or re-create `develop` from `main` when everything on it is in `main`
  (`git diff origin/main origin/develop` prints nothing) or the owner drops the rest:
  `git push --force-with-lease=develop:<old sha> origin origin/main:develop`. Owner yes
  each time; no open PR may target `develop`.
- **When the web needs a server change first, use two releases.** Release the server
  (schema, resolvers, tests) first. It may add fields and OPTIONAL arguments only. Wait until
  Railway shows that deployment as active. Then release the web.
- **After every merge to `main`, check that Railway started a deploy of that commit.**
  Release #403 did not start one.

**Branch cleanup.** Delete a branch after its PR is merged:

```bash
gh pr merge <number> --merge --delete-branch
```

**Never use `--delete-branch` when another open PR is stacked on that branch.** GitHub then
closes the child PR, and a closed PR cannot be retargeted. For a stacked PR:

```bash
gh pr merge <base-pr> --merge            # no --delete-branch
gh pr edit <child-pr> --base main
git push origin --delete <base-branch>
```

If it has already happened, push the deleted branch back at its old tip, then reopen:

```bash
git rev-parse <merge-sha>^2                                   # the old branch tip
git push --no-verify origin "<tip-sha>:refs/heads/<base-branch>"
gh pr reopen <child-pr>
gh pr edit <child-pr> --base main
git push origin --delete <base-branch>
```

`--no-verify` is right **only** here. Do not use it otherwise.

- `--delete-branch` fails when the target branch is checked out in another worktree, but
  the merge itself still succeeds. Check `gh pr view <n> --json state` before retrying, and
  delete the remote branch with `git push origin --delete <branch>`.
- After merging, update the shared checkout (`git merge --ff-only origin/main`) before
  `git branch -d`, or it refuses with "not fully merged".
- Local cleanup: `git branch -d <branch-name>`, and `git worktree remove <worktree-path>`.
- A subagent worktree also leaves a branch named `worktree-agent-<id>` (made when the
  worktree is created; the agent then works on its own named branch). Delete it too with
  `git branch -d worktree-agent-<id>` when you remove that worktree. On 2026-12-09, 17 of
  these had piled up, all already in `develop`.

**After every merge to `develop`: update the local `develop` checkout** (owner rule,
2026-12-07). The owner runs the app from the main checkout, so it must match `develop`
with its generated files and databases. Do it at once, without asking, in the main
checkout (not a worktree), after the `git merge --ff-only origin/develop`:

```bash
pnpm install --frozen-lockfile          # when a package.json or pnpm-lock.yaml changed; always is fine
pnpm codegen                            # GraphQL types for web and server
pnpm --filter server exec prisma generate
pnpm --filter server e2e:db:migrate     # the local E2E database
pnpm --filter server exec prisma migrate deploy   # the database in apps/server/.env
```

- The owner said yes, once for all merges to `develop`, to `prisma migrate deploy` on
  the database in `apps/server/.env` (a remote Neon database). This covers ONLY
  `migrate deploy` in this step. `migrate reset`, `migrate dev`, `db push`, and any
  other write to a remote database still need the owner's yes each time.
- Filter the Prisma output: `| grep -viE "postgres(ql)?://|neon\.tech"`. Never show a
  connection string or a host.
- Finish with `prisma migrate status` ("Database schema is up to date!") and a clean
  `git status`. Tell the owner what ran, in one short table.
- Several PRs merged in a row: run it once, after the last one.

**Exceptions.** For minor changes that need no brainstorming (small fixes, typos, simple
config), ask the user whether to create a branch or commit directly. Quick documentation
fixes (like a typo in CLAUDE.md) can go directly without asking. **Design docs and
brainstorming logs in `docs/global/` and `docs/features/` always go through a branch**, even
small additions. If the work involves brainstorming, design decisions or planning, use the
full branch workflow.

**Before Finishing a Branch:** run `git status` and commit everything (design docs,
brainstorming logs, plans, tests, stories) until the tree is clean.

**Completeness audit (mandatory):** When the `finishing-a-development-branch` skill is invoked, it automatically audits 6 areas using the branch diff: (1) CLAUDE.md — architecture/pattern updates; (2) Storybook stories — `.stories.tsx` for new/modified components and page-level routes (`.tsx` files in `src/routes/` that render visible UI, excluding layout wrappers and generated files); (3) Tests — `.test.ts`/`.test.tsx` for new/modified behaviors; (4) Design docs — whether implementation matches the plan (N/A if no plan file); (5) Inline comments — no stale references; (6) E2E tests — audit `e2e/tests/*.spec.ts` for changed routes/pages (add or update specs as needed), then run the spec files of the changed areas by path, plus `a11y.spec.ts` when UI changed, in `local` and (for files in the cloud list) `cloud` (no `--grep` — see the Verification Gate). The whole suite, `pnpm test:e2e:all`, runs only on a PR into `main` (owner rule, 2026-12-05). Any failure is a hard stop and the branch must not be pushed until fixed. Gaps must be fixed or explicitly skipped (type "skip") before merge/PR/cleanup options are presented.

**Git worktrees.**

```bash
# Create worktree in .worktrees/ directory
# Use dashes instead of slashes in the directory name (e.g. feature-xxx, not feature/xxx)
git worktree add .worktrees/<feature-xxx> -b <branch-name>
```

- The `EnterWorktree` tool runs `pnpm install` and `pnpm codegen` and copies the `.env`
  files (the `WorktreeCreate` hook). Prefer `EnterWorktree name:` (creation mode).
- **Verify the base ref right after creating a worktree:** `git log --oneline -1` must match
  the merge you expect. If it is behind: `git fetch origin develop && git rebase origin/develop`.
- **A manual `git worktree add` (or `EnterWorktree path:` on an existing worktree) skips the
  hook. Copy both env files:**

```bash
cp apps/web/.env.local .worktrees/<name>/apps/web/.env.local
cp apps/server/.env    .worktrees/<name>/apps/server/.env
```

- **Exclude `.worktrees/` from every repo-wide file walk** (it holds other branches' files).
  Prefer `git ls-files`; otherwise exclude `.worktrees/`, `node_modules`, `storybook-static`
  and `.git`. After a bulk edit, check `git status` in each worktree and `git diff -U0`.
- **Only one E2E suite can run per machine** — the ports are shared across all worktrees.
  Start E2E with `pnpm gate:e2e` so it waits for the heavy-run lock. See `e2e/CLAUDE.md`.
- `.worktrees/` must be in `.gitignore`. Cleanup: `git worktree remove .worktrees/<feature-xxx>`.
- Git worktrees are not supported in GitHub Desktop.

## Workflow: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


> **Full text** with history and incidents: `docs/global/ai-sop/2026-12-06-workflow-history.md`.
> The git flow, with a diagram and every command: `docs/global/ai-sop/2026-11-30-git-flow.md`.

**Branch and worktree (mandatory).** After brainstorming is complete and before writing the
design doc, create a branch and a git worktree in `.worktrees/`, and enter it
(`superpowers:using-git-worktrees`, or the manual steps below). The design doc, the
brainstorming log, the plan and the code all happen there. Branch name: a prefix by purpose
(`feature/`, `fix/`, `refactor/`, `docs/`, `chore/`, …) plus a short kebab-case topic, for
example `feature/cooking-expand`. GUI tool users (GitHub Desktop, VS Code) may use regular
branches instead.

**One feature PR at a time** (owner rule, 2026-12-13). Rebasing PRs that were open at the
same time took a lot of time: nearly every feature PR edits the same status docs
(`docs/INDEX.md`, the plan's status table, the design's gap list), and each rebase means
the gate and E2E run again.

- Start the next feature PR only after the previous one is merged, from the new `develop`.
- A PR whose files cannot overlap may run beside another one, for example a docs-only PR,
  or a server-only PR next to a web-only PR. Say so when you do it.
- A PR that waits for the owner's review (screenshots) still counts as open. While it
  waits, start only work that cannot conflict with it, or nothing.

**`develop` and `main`.**

- **Merge a finished PR into `develop` without asking.** Wait for the owner's "merge" only
  when the PR has screenshots or content the owner must review. Every release into `main`
  needs the owner's OK each time.
- **Every PR targets `develop`. `develop` goes into `main` in batch releases.** A merge to
  `main` deploys to production (Cloudflare Pages builds the web; Railway deploys the server
  and runs `prisma migrate deploy`). A merge to `develop` deploys nothing. A release is a PR
  from `develop` to `main`, merged with "Create a merge commit", never with
  `--delete-branch`.
- Base every branch on `origin/develop`. To take in newer work, `git rebase origin/develop`.
  Never `git merge origin/develop` (or `origin/main`) on a feature branch.
- **Never merge `main` into `develop`.**
- After a release, fast-forward `develop` when nothing merged into it since the release:
  `git push origin origin/main:develop` (no force). Then
  `git log origin/develop..origin/main --oneline` must print nothing.
- When `main` and `develop` both have their own commits, follow
  `docs/global/ai-sop/2026-11-30-git-flow.md` (rebase or re-create `develop`). It needs the
  owner's yes each time, because it rewrites a shared branch.
- **When the web needs a server change first, use two releases.** Release the server
  (schema, resolvers, tests) first. It may add fields and OPTIONAL arguments only. Wait until
  Railway shows that deployment as active. Then release the web.
- **After every merge to `main`, check that Railway started a deploy of that commit.**
  Release #403 did not start one.

**Branch cleanup.** Delete a branch after its PR is merged:

```bash
gh pr merge <number> --merge --delete-branch
```

**Never use `--delete-branch` when another open PR is stacked on that branch.** GitHub then
closes the child PR, and a closed PR cannot be retargeted. For a stacked PR:

```bash
gh pr merge <base-pr> --merge            # no --delete-branch
gh pr edit <child-pr> --base main
git push origin --delete <base-branch>
```

If it has already happened, the child PR can be recovered: see *Workflow* in
`docs/global/ai-sop/2026-12-06-workflow-history.md`. That recovery is the ONLY case where
`--no-verify` is right.

- `--delete-branch` fails when the target branch is checked out in another worktree, but
  the merge itself still succeeds. Check `gh pr view <n> --json state` before retrying, and
  delete the remote branch with `git push origin --delete <branch>`.
- After merging, update the shared checkout (`git merge --ff-only origin/main`) before
  `git branch -d`, or it refuses with "not fully merged".
- Local cleanup: `git branch -d <branch-name>`, and `git worktree remove <worktree-path>`.
- A subagent worktree also leaves a branch named `worktree-agent-<id>` (made when the
  worktree is created; the agent then works on its own named branch). Delete it too with
  `git branch -d worktree-agent-<id>` when you remove that worktree. On 2026-12-09, 17 of
  these had piled up, all already in `develop`.

**After every merge to `develop`: update the local `develop` checkout** (owner rule,
2026-12-07). The owner runs the app from the main checkout, so it must match `develop`
with its generated files and databases. Do it at once, without asking, in the main
checkout (not a worktree), after the `git merge --ff-only origin/develop`:

```bash
pnpm install --frozen-lockfile          # when a package.json or pnpm-lock.yaml changed; always is fine
pnpm codegen                            # GraphQL types for web and server
pnpm --filter server exec prisma generate
pnpm --filter server e2e:db:migrate     # the local E2E database
pnpm --filter server exec prisma migrate deploy   # the database in apps/server/.env
```

- The owner said yes, once for all merges to `develop`, to `prisma migrate deploy` on
  the database in `apps/server/.env` (a remote Neon database). This covers ONLY
  `migrate deploy` in this step. `migrate reset`, `migrate dev`, `db push`, and any
  other write to a remote database still need the owner's yes each time.
- Filter the Prisma output: `| grep -viE "postgres(ql)?://|neon\.tech"`. Never show a
  connection string or a host.
- Finish with `prisma migrate status` ("Database schema is up to date!") and a clean
  `git status`. Tell the owner what ran, in one short table.
- Several PRs merged in a row: run it once, after the last one.

**Exceptions.** For minor changes that need no brainstorming (small fixes, typos, simple
config), ask the user whether to create a branch or commit directly. Quick documentation
fixes (like a typo in CLAUDE.md) can go directly without asking. **Design docs and
brainstorming logs in `docs/global/` and `docs/features/` always go through a branch**, even
small additions. If the work involves brainstorming, design decisions or planning, use the
full branch workflow.

**Before Finishing a Branch:** run `git status` and commit everything (design docs,
brainstorming logs, plans, tests, stories) until the tree is clean.

**Completeness audit (mandatory).** The `finishing-a-development-branch` skill checks six
areas against the branch diff: (1) `CLAUDE.md`, (2) stories for new or changed components and
pages, (3) tests for new or changed behaviour, (4) design docs, (5) inline comments, (6) E2E
specs of the changed routes, run by path as in *E2E in the gate*. Fix each gap, or the user
types "skip", before merge or PR.

**Git worktrees.**

```bash
# Create worktree in .worktrees/ directory
# Use dashes instead of slashes in the directory name (e.g. feature-xxx, not feature/xxx)
git worktree add .worktrees/<feature-xxx> -b <branch-name>
```

- The `EnterWorktree` tool runs `pnpm install` and `pnpm codegen` and copies the `.env`
  files (the `WorktreeCreate` hook). Prefer `EnterWorktree name:` (creation mode).
- **Verify the base ref right after creating a worktree:** `git log --oneline -1` must match
  the merge you expect. If it is behind: `git fetch origin develop && git rebase origin/develop`.
- **A manual `git worktree add` (or `EnterWorktree path:` on an existing worktree) skips the
  hook. Copy both env files:**

```bash
cp apps/web/.env.local .worktrees/<name>/apps/web/.env.local
cp apps/server/.env    .worktrees/<name>/apps/server/.env
```

- **Exclude `.worktrees/` from every repo-wide file walk** (it holds other branches' files).
  Prefer `git ls-files`; otherwise exclude `.worktrees/`, `node_modules`, `storybook-static`
  and `.git`. After a bulk edit, check `git status` in each worktree and `git diff -U0`.
- **Only one E2E suite can run per machine** — the ports are shared across all worktrees.
  Start E2E with `pnpm gate:e2e` so it waits for the heavy-run lock. See `e2e/CLAUDE.md`.
- `.worktrees/` must be in `.gitignore`. Cleanup: `git worktree remove .worktrees/<feature-xxx>`.
- Git worktrees are not supported in GitHub Desktop.

## Third-party libraries: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


**Do not add a third-party library unless it is really necessary** (owner rule,
2026-12-05). Every new package is more code to download, more updates to follow, and one
more way to do a thing the app already does.

Before you add a package to any `package.json`:

1. **Look for what the repo already has.** Check `apps/web/src/components/ui/`,
   `components/shared/`, `lib/` and `hooks/`, and the packages already in `package.json`.
2. **Prefer a small change to existing code** over a new package that does the same job.
3. **Add a package only when** writing it yourself would be large or risky (for example
   focus and position handling of a floating panel, a date library, a parser), and nothing
   in the repo does it.
4. **Say why in the PR.** Name the package and its version, what it does that the repo
   cannot, and what you checked first. A subagent must not add a package without saying
   so in its report; the main session asks the owner when in doubt.

Example: the entity switcher (2026-12-05) first added `cmdk` for its search list. The repo
already had `components/shared/SuggestionList`, a tested combobox with the same keyboard
and IME handling, so `cmdk` was removed. `@radix-ui/react-popover` stayed: nothing in the
repo gave a floating panel that holds a text field.

## Bug fixes: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


When the user reports a bug (post-implementation or otherwise), treat it as **substantive** unless it is clearly a typo or cosmetic-only change. Required sequence — no shortcuts:

1. **Create a branch** (`fix/<slug>`) — unless already inside a feature branch/worktree, in which case the bug fix belongs to that branch
2. **Dispatch an `Explore` subagent** to investigate — it returns a concise summary: symptom, root cause, affected files
3. **Write a bug doc stub** before starting the fix:
   - Single feature area → `docs/features/<area>/YYYY-MM-DD-bug-<slug>.md`
   - Multiple feature areas → `docs/global/bugs/YYYY-MM-DD-bug-<slug>.md`
   - Fields: bug description, root cause, fix applied (*TBD*), test added (*TBD*), PR/commit (*TBD*)
4. **Dispatch an implementation subagent** — given the root cause summary and bug doc stub as context; it writes a failing test and implements the fix (TDD)
5. **Fill in the bug doc** — update fix applied, test added, and PR/commit reference
6. **Commit in order:**
   - Commit 1: fix code + tests
   - Commit 2: completed bug doc
7. **Create a PR** — only if this is a standalone fix branch; skip if already inside a feature worktree/branch

This applies even when the fix seems obvious. The test serves as a regression guard and the doc enables future tracing. Confirm the test actually *is* a guard — see **Proving a Test Works (Mutation Check)** below.

## Commit splitting: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


Every time the agent commits — whether triggered by "commit my changes", at the end of a task, or any other moment — split the diff into logical groups and make **one commit per group**.

**Grouping algorithm:**

1. Run `git diff HEAD` to survey all pending changes (staged and unstaged combined)
2. Identify distinct logical concerns — each purpose becomes one commit:
   - Bug fix → one commit
   - New feature (code + its tests + its stories) → one commit
   - Config or docs update → one commit
   - Refactor → one commit
3. Tests and stories for a feature travel in the **same commit** as the feature code — do not split by file type or layer
4. **Best-effort when inseparable:** if changes genuinely span concerns (e.g. a refactor that also fixes an incidental bug in a touched file), combine them into one commit whose message explains the mix — e.g. `refactor(items): extract helper — also fixes off-by-one in quantity calc`

**When uncertain:** lean toward more commits rather than fewer. A commit that does one thing is always better than one that does several.

**Large refactors:** size alone is not a reason to split. A refactor touching 30 files for one purpose is still one commit.

**Mid-task atomicity:** Do not apply this rule within a TDD red/green cycle — those commits are intentionally atomic and should not be split.

## Human code changes: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


When the user asks the AI agent to commit code they wrote manually (e.g. "commit my changes", "commit this"):

1. Run `git diff HEAD` to review exactly what changed (staged and unstaged combined)
2. For each modified component or behavior: check if tests exist and are up to date — add or update tests as needed
3. For each modified component: check if Storybook stories exist and are up to date — add or update stories as needed
4. Update `CLAUDE.md` and inline comments if architecture or patterns changed
5. Apply the **Commit Splitting** rule — survey all staged changes and split into one commit per logical concern. Tests and stories for a feature go in the same commit as the feature code.

Human code changes receive the same completeness audit as agent-authored changes. There is no "just commit it" shortcut.

**Exceptions:** Changes to non-code files only (docs, config, assets) do not require a test/Storybook audit.

## CSS variable renames: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


When you detect or perform a CSS variable rename:

1. **Search the entire project** for all occurrences of the obsolete CSS variable
2. **Replace all instances** with the new variable name
3. **Check all file types**:
   - CSS files (`.css`)
   - TypeScript/TSX files (`.ts`, `.tsx`)
   - Test files (`.test.ts`, `.test.tsx`)
   - Storybook files (`.stories.tsx`)
   - Current documentation (`.md`) - CLAUDE.md, README.md, etc.
   - **Do NOT update** historical docs in `docs/global/` or `docs/features/`

Use Grep to find all references:
```bash
# Example: search for old variable name
grep --pattern="--old-var-name" --glob="**/*.{css,ts,tsx,md}"
```

This ensures the design token system remains consistent across the entire codebase.

## Coding tasks: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


For any **non-trivial** coding task (feature, bug fix, refactoring, test, etc.), always use a subagent — never implement directly in the main conversation. Trivial edits (rename a variable, fix a typo, add one line) may be done in the main session. See global `~/.claude/CLAUDE.md` for the full subagent policy.

**Pass the report structure down.** Every subagent brief must tell the subagent to
report in the shape described under *Pull Requests and Agent Reports* below. A
subagent's report is what the main session repeats to the user, and what later
becomes the PR description — so a report missing its traps or its known gaps loses
them for good. The brief should also ask, explicitly, what the plan got wrong: an
agent that silently works around a bad instruction leaves the next one to hit it.
A brief for a UI change also asks for before and after screenshots, saved in the
scratchpad, with full paths in the report (see *Screenshots go IN the PR description*).
The brief must also say: run heavy commands (full test suite, build, Storybook build,
type-check, E2E) only through the lock (`pnpm gate:*`, see *Verification Gate*).
Briefs tell the agent to finish with the focused `pnpm gate` (never `--full` for a `develop`
PR, not a hand-written list of commands).

**Subagent brief checklist.** Every brief says:

1. The four *Owner rules* above, and plain English (`~/.claude/CLAUDE.md`).
2. Report in the format of `docs/global/ai-sop/2026-12-14-pr-and-report-format.md`, with
   "What the plan got wrong". Commit early.
3. Touch no database, except E2E and `pnpm --filter server e2e:db:migrate`.
4. The production database URL never appears in a chat; the owner runs production scripts
   in their own terminal. Mask Prisma output with
   `sed -E 's#postgres(ql)?://[^ "]*#<url>#g; s#[A-Za-z0-9.-]*neon\.tech[^ "]*#<host>#g'`.
5. A PR body draft goes in a scratchpad file named for that PR, never `pr-body.md`.
6. Milestone: `gh api repos/ETBlue/player1inventory/issues/<n> --method PATCH --field milestone=1`.
7. After pasting screenshots, check that every image name appears as `](http` in the PR
   body. Demo data only; give full paths.
8. In zsh, pass several E2E spec paths as an array.
9. Wait only on your own runs, through the tool's completion notice; never `pgrep -f`.
   No new third-party package.

## Documentation updates: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


**Keep root `CLAUDE.md` short** (it loads into every session and every subagent). It holds
rules and commands only. A feature PR adds at most one or two lines here: the rule and where
the detail is. What a PR built, its history, dates, counts and reasons go in the area's
as-built doc. On 2026-12-06 this file was cut to 68 KB; eight days later it was 103 KB.
The same holds for every sub-directory `CLAUDE.md`.

**The design guide (`apps/design/src/content/docs/`) is the single source of truth for design
rules** (owner rule, 2026-12-14): what the user sees and why. Write a design rule there only.
Code notes link to its page and section, and do not repeat it.

Before creating a PR, update all relevant documentation:

1. **CLAUDE.md** - Update if architecture, commands, or patterns change
2. **Design docs** (`docs/global/<area>/` or `docs/features/<area>/`) - Update if implementation diverges from plan
3. **Inline comments** - Ensure code comments reflect the changes
4. **Brainstorming logs** (same folder as the design doc for that topic) - Create when brainstorming leads to decisions
5. **`docs/INDEX.md`** - Update the status column when creating new plans (🔲 Pending) or completing implementations (✅)

## Pull requests and agent reports: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


> **Full format, with the template and every rule:**
> `docs/global/ai-sop/2026-12-14-pr-and-report-format.md`. **Read it before you write a PR
> body or an agent report.** Every subagent brief names this file.

A PR description and an agent report use the same five sections, in this order:

1. **Goals**: the problem in one or two sentences, and a user story table.
2. **Positioning**: design, plan, every PR of the feature with its state, order rules,
   earlier work.
3. **Before and after**: one small table per stakeholder group, one row per place.
4. **Implementation**: problems and solutions, bugs found and fixed, traps, known gaps, what
   the plan got wrong. Each split by problem type.
5. **Test plan**: commands with real numbers, and the mutations that were run.

- Leave out an empty section. Known gaps are required when there are any.
- Never invent a benefit. If the app UI does not change, say so.
- **Screenshots go IN the PR description** when a PR changes what a person sees: before and
  after, at 390 px at least. Upload with
  `scripts/pr-screenshots.sh <branch name with / as -> <file>...`. Only test or demo data:
  the repo is public and the images stay forever.
- No commit list. Link to a committed doc; do not copy it.
- After you create the PR, attach it to the milestone that fits, if any, by NUMBER.
  `gh milestone` does not exist and `gh pr edit --milestone` does not work here:

```bash
gh api repos/OWNER/REPO/milestones | grep -E '"title"|"number"'
gh api repos/OWNER/REPO/issues/PR_NUMBER --method PATCH --field milestone=MILESTONE_NUMBER
```

## Commands: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form, with a link here.

The full list of `pnpm` scripts. The root keeps only the ones an agent needs often.

```bash
pnpm dev          # Start development server (Vite)
pnpm build        # Build for production
pnpm test         # Run ALL tests — web + server (Vitest)
pnpm test:web     # Run web tests only
pnpm test:server  # Run server tests only
pnpm test:watch   # Run web tests in watch mode
pnpm test:ui      # Run web tests with UI browser interface
pnpm test:e2e      # Run E2E tests with Playwright (headless) — ONE project at a time, or narrowed by path
pnpm test:e2e:all  # THE RELEASE GATE (PRs into main only) — runs local, cloud (local Postgres), cloud-neon (9 files on Neon) and pwa, one after another
pnpm test:e2e:all:neon # The checkpoint gate — local, the WHOLE cloud list on Neon, and pwa
pnpm test:e2e:ui   # Run E2E tests with Playwright UI (interactive)
pnpm test:e2e:debug # Debug E2E tests step-by-step
pnpm lint         # Lint with Biome — apps/web/src AND e2e/
pnpm lint:e2e     # Lint e2e/ only (biome lint ./e2e, root biome.jsonc)
pnpm format       # Format with Biome — apps/web/src AND e2e/
pnpm format:e2e   # Format e2e/ only (biome format ./e2e --write, root biome.jsonc)
pnpm check        # Run all Biome checks — apps/web/src AND e2e/
pnpm check:e2e    # Biome check on e2e/ only (biome check ./e2e, root biome.jsonc)
pnpm typecheck    # tsc for apps/web, apps/server and e2e/
pnpm typecheck:e2e      # tsc -p e2e/tsconfig.json (also the last step of pnpm build)
pnpm storybook         # Start Storybook dev server
pnpm storybook:build   # Build Storybook to apps/web/storybook-static/
pnpm design            # Start design guide dev server (Astro/Starlight)
pnpm design:build      # Build design guide to apps/design/dist/
pnpm design:preview    # Preview built design guide locally
pnpm spec:build        # Build the living spec sites from the test reports on disk (spec-dist/, spec-dist-dev/)
pnpm spec:publish      # Run all tests, build, and upload both spec sites to Cloudflare Pages
pnpm test:spec         # Test the scripts in scripts/spec/ and scripts/ (node --test), incl. .husky/pre-push
pnpm gate              # THE gate: checks picked by the changed files (--plan, --full, --base)
pnpm gate:test         # Heavy runs through the machine-wide lock (scripts/heavy.sh):
pnpm gate:build        #   gate:test, gate:build, gate:storybook, gate:typecheck,
pnpm gate:e2e <args>   #   gate:e2e, gate:e2e:all, gate:e2e:all:neon
pnpm gate:status       # Who holds the heavy-run lock, or "free"
```

## After every merge to develop: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form, with a link here.

**After every merge to `develop`: update the local `develop` checkout** (owner rule,
2026-12-07). Do it at once, without asking, in the main checkout (not a worktree), after the
`git merge --ff-only origin/develop`:

```bash
pnpm install --frozen-lockfile          # when a package.json or pnpm-lock.yaml changed; always is fine
pnpm codegen                            # GraphQL types for web and server
pnpm --filter server exec prisma generate
pnpm --filter server e2e:db:migrate     # the local E2E database
pnpm --filter server exec prisma migrate deploy   # the database in apps/server/.env
```

- The owner said yes, once for all merges to `develop`, to `prisma migrate deploy` on
  the database in `apps/server/.env` (a remote Neon database). This covers ONLY
  `migrate deploy` in this step. `migrate reset`, `migrate dev`, `db push`, and any
  other write to a remote database still need the owner's yes each time.
- Filter the Prisma output: `| grep -viE "postgres(ql)?://|neon\.tech"`. Never show a
  connection string or a host.
- Finish with `prisma migrate status` ("Database schema is up to date!") and a clean
  `git status`. Tell the owner what ran, in one short table. Several PRs merged in a row:
  run it once, after the last one.
