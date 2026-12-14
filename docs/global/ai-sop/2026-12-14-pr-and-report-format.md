# Pull requests and agent reports: the full format

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. **Read this whole file before you write a PR body or an agent report.**
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

**One structure, two audiences.** A PR description and an agent report (a subagent to
the main session, or the main session to the user) use the same shape. Both are read
by someone who decides whether to trust the work. A subagent's report often becomes
the PR description. (Owner format, 2026-11-30.)

**Five sections, in this order.** Omit a section, or a part, that would be empty. An
empty heading reads as "nothing went wrong" when it means "nothing was written".

```
## 1. Goals
The high-level problem, feature or need. One or two short sentences.

| As a | I want | So that I can |
|---|---|---|
| household owner | <what they want> | <their need> |
| app coder (also an AI agent) | … | … |

## 2. Positioning
Design: <link>. Plan: <link>. This PR is <n> of <total>.

Done before this PR:
- PR 1 (#456) template — merged, deployed (release #459)
- PR 2 (#458) server — merged, deployed (release #459)

This PR:
- PR 3 web data: tasks W.1–W.7

After this PR:
- PR 4 web display
- PR 5 form
- PR 6 suggestions

Order rules:
- <what must merge or deploy first; what this PR blocks>

Earlier work on the same problem:
- 2026-09-20 <what changed> — <link to the design, plan or commit>

## 3. Before and after
One small table per stakeholder group. One row per place.

### App UI (household owner)
| Where | Before this PR | After this PR (merged AND deployed) |
|---|---|---|
| <a page or dialog, e.g. Pantry › quick edit dialog> | … | … |

### Frontend code (developer)
| Where | Before this PR | After this PR (merged AND deployed) |
|---|---|---|
| <a file or module, e.g. `apps/web/src/lib/catalogNames.ts`> | … | … |

### Repo docs (developer)
| Where | Before this PR | After this PR (merged AND deployed) |
|---|---|---|
| <a doc, e.g. root `CLAUDE.md`> | … | … |

## 4. Implementation
One small table (or bullet list) per problem type, under a `####` heading.
Only the types that have entries.

### Problems and solutions
#### User flow
| Problem | Chosen | Rejected, and why |
|---|---|---|
#### Data structure
| Problem | Chosen | Rejected, and why |
|---|---|---|
### Bugs found and fixed
(defects that existed before this work, or that this work added and then fixed)
#### i18n
| Bug | Cause | Fix |
|---|---|---|
### Traps discovered and avoided
#### Tests
- …
### Known gaps
#### User flow
- …
### What the plan got wrong
| The plan, design or brief said | What was true | What was done instead |
|---|---|---|
### Other notes

## 5. Test plan
- [ ] <command> — <real numbers: counts before and after, exact failure text>
```

**Writing rules for every section:**

- Use a table when you can. Else use bullets. Use a plain paragraph only for a short
  description or an extra note.
- Use the shortest sentence that keeps the facts.
- Keep exact names, numbers, error texts and warnings.

**Positioning lists EVERY PR of the feature**, in three bullet lists: *Done before this
PR*, *This PR*, *After this PR*. A big feature has 5 to 10 PRs, so the reader sees the
rough share that is done. Each bullet: the PR's number in the plan, its GitHub number when
it has one, a few words, and its state (merged, deployed, open, not started). A one-PR
change says "This PR is 1 of 1" and leaves the other two lists out.

**Positioning also lists earlier work on the same problem**, when there is any: earlier
designs, plans, bug docs or commits that changed the same area. Each bullet: the date, a few
words on what changed, and a link (a doc path, or a commit / PR). Newest first. Find them with `git log -S`
on the changed text and a search of `docs/` and `docs/INDEX.md`. Leave the list out when
nothing earlier exists.

**Stakeholders.** List everyone the result affects, one user story each, in three columns:
*As a* | *I want* | *So that I can*. Common stakeholders in this repo: user, household owner,
household manager, household member, location organizer, location participant, location
viewer, product owner, app coder (a person or an AI agent), app maintainer, site
administrator. Name only the ones this PR touches.

**Before and after is split by stakeholder.** One small table per stakeholder group,
under a short heading that names the kind of place and the stakeholder, for example
`### App UI (household owner)`. Inside a table, one row per place (a page, a dialog, a
file, a command). Leave out a group with no change. (Owner rule, 2026-12-01. Until then
this was one big table grouped by place.)

| Heading | Places in its rows |
|---|---|
| `### App UI (household owner)`, `(household manager)`, `(household member)`, `(location viewer)`, … | a page or dialog: Pantry, item Info tab, quick edit dialog, Settings › Tags |
| `### Frontend code (developer)` | a web file, hook, component, Dexie, a backup file |
| `### Server and data (developer)` | a resolver, the GraphQL schema, a Prisma migration |
| `### Repo docs (developer)` | root `CLAUDE.md`, a design doc, the design guide site |
| `### Developer tools (developer)` | the terminal (`pnpm test`, E2E gate), VS Code (types, `tsc`), CI, Storybook |

When several stakeholders see the same change on the same page, use one table and name
them all in the heading, for example `### App UI (household owner, manager)`.

**Before and after is the honest test.**

- If a PR changes nothing in the app UI yet (groundwork, a column nothing reads, a fake only
  tests see), say so in one row: "App UI: no change yet; it unblocks X". Never invent a
  benefit.
- Developer places are required when they change. A PR with nothing user-visible is often
  the one with the biggest developer gain. Name it: less to remember, fewer ways to get it
  wrong, faster feedback, less code (with counts), a failure that now has a name, an honest
  doc.
- If a change COSTS the developer something (one more list to keep in sync, a slower gate),
  put it in the "after" cell too, and say why it was worth it.
- "Merged AND deployed" is deliberate. A merged PR that is not deployed gives the user
  nothing. *Positioning* says which has happened.

**Screenshots go IN the PR description** (owner rule, 2026-12-07). A PR that changes what
a person sees puts its before and after screenshots in *Before and after*, next to the row
they show. A small table with `Before | After` columns is easiest to read.

- **Which:** phone width (390 px) at least. EN and TW when text changed. Dark mode when
  colours changed. Desktop when the layout changed there.
- **Who:** the agent that builds the change saves them in its scratchpad and names the full
  paths in its report. Whoever opens the PR uploads them and pastes the printed lines:
  `scripts/pr-screenshots.sh <branch name with / as -> <file>...`
- **How it works:** GitHub has no API to attach an image to a PR body. The script commits
  the images to the orphan branch `pr-screenshots` (images only, never merged) and prints
  one Markdown image line per file, pinned to the commit sha. `.husky/pre-push` skips its
  checks for a push of only that branch.
- **Only test or demo data.** The repo is public, and the branch keeps every image
  forever, even after the PR closes.

**The four lists of *Implementation* are split by problem type.** Under *Problems and
solutions*, *Bugs found and fixed*, *Traps discovered and avoided* and *Known gaps*, give
one small table (or bullet list) per type, each under a short `####` heading. Only the
types that have entries. Common types: `#### User flow`, `#### Data structure`, `#### DX`,
`#### Performance`, `#### A11y`, `#### i18n`, `#### Tests`. Traps and known gaps may be
tables or bullets. (Owner rule, 2026-12-01.)

**Bugs found and fixed** lists real defects: ones that existed before this work, and ones
this work added and then fixed before the PR. Give each its cause and its fix. A bug
found but NOT fixed goes under *Known gaps* instead.

**What the plan got wrong** is its own heading, in PRs and in agent reports. List each
instruction in the plan, the design or the task brief that was wrong, unclear or impossible,
what was really true, and what was done instead. An agent that quietly works around a bad
instruction leaves the next agent to hit it.

**Problems and solutions vs traps.** A *solution* is a choice between workable options:
what you picked, what you rejected, and why. A *trap* is something that would have been
wrong: a test that could not fail, a fixture that could not tell two implementations
apart, a comment that said something untrue. Traps get their own heading because nobody
can see them in the diff.

**Known gaps is required when gaps exist.** A PR that says nothing is missing, when
something is, makes the reviewer's job harder.

**Test plan carries real numbers**, not "tests pass": counts before and after, the exact
command, the exact failure text. See *Proving a Test Works* above. "I added tests" and "I
verified these tests fail without the behaviour" are different claims; only the second
one means anything.

**No commit list in a PR body.** The PR's *Commits* tab already shows it. A single sha
may still be named where it is evidence, for example "fixed in `abc123`". (Owner rule,
2026-12-01.)

**Do not copy a committed doc into a PR body. Link to it.** If a table or a section is
already in a repo doc (a plan, a design doc, a bug doc, a `CLAUDE.md`), the PR names the
doc and the section instead. Check that the doc really holds it first. The test plan keeps
its commands and real numbers, and names the mutations that were run in one short line,
or links to the full mutation table in the plan or design doc. A table that lives ONLY in
the PR body stays there, kept short. (Owner rule, 2026-12-01.)

**Design docs and plans** still carry *What the user gets* and *What the developer gets*.
They may use the same user story table and before/after table instead.

History: until 2026-11-30 the first section was a four-part *Summary* (where it sits,
relations, UX, DX), followed by *Solutions*, *Bugs found and fixed*, *Traps*, *Other
insights*, *Test Plan* and *Known gaps*. The same facts now live in the five sections.
2026-12-01: *Before and after* and the four *Implementation* lists are split by
stakeholder and by problem type, in small tables; no commit list; no copies of repo docs.

After creating the PR, attach it to the relevant milestone. **Use `gh api` — `gh milestone` is not a valid subcommand and `gh pr edit --milestone` does not work here:**

```bash
# List milestones (note the number, not the title)
gh api repos/OWNER/REPO/milestones | grep -E '"title"|"number"'

# Attach the PR, by milestone NUMBER
gh api repos/OWNER/REPO/issues/PR_NUMBER --method PATCH --field milestone=MILESTONE_NUMBER
```

Match the milestone to the feature area being worked on (e.g. `v0.2.0 — Cloud Foundation` for cloud work). If no milestone fits, skip this step.
