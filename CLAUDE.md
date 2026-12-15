# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Player 1 Inventory — a grocery and pantry management app. Designed by ETBlue.

## Commands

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

## Tech Stack

### `apps/web` — Main app
- **Build**: Vite
- **Framework**: React 19 + TypeScript (strict)
- **Routing**: TanStack Router (file-based)
- **Data/State**: TanStack Query + Dexie.js (IndexedDB)
- **Styling**: Tailwind CSS v4 + shadcn/ui
- **Code Quality**: Biome
- **Testing**: Vitest + React Testing Library

### Service worker and offline

The app is a PWA. `vite-plugin-pwa` builds the service worker in `generateSW`
mode. A service worker only exists in a real build, never on the dev server.

- To test offline behavior, run `pnpm --filter web build && pnpm --filter web preview`.
- If a bad service worker is stuck in a browser, open the DevTools console and
  run `window.__unregisterServiceWorkers()`.
- The cloud Apollo cache is saved in a separate Dexie database named
  `Player1InventoryCloudCache`. It is not part of the app database.

### `apps/design` — Design guide
- **Build**: Astro + Starlight
- **Content**: MDX with React islands for live component demos
- **Tokens**: imported directly from `apps/web/src/design-tokens/` — no duplication
- **Deployed to**: `design.player1inventory.etblue.tw` (Cloudflare Pages)

## Architecture

```
Components → TanStack Query hooks → Dexie.js → IndexedDB
```

Components never access the database directly — they use Query hooks from `src/hooks/`.

## Local Database & Dexie Schema

> See `apps/web/src/db/CLAUDE.md` — schema versioning rules (forward-only, add a version rather than editing one, fresh DBs never run upgrade functions so `on('populate')` must seed too), the v14 `locations` / v15 `Item`+`ItemStock` / v16 global-stock-settings / v18 `Location.isDefault` / v24 `locationNotes` and item `description` migrations, the v26 nutrient and effect stores, the v27 rejected template name proposals, the Item/ItemStock join (configuration on `Item`, per-location state on `ItemStock`), and the cascades (the note cascades since v24).

## Living Spec Site

Test results as public HTML pages for non-developers (`spec.player1inventory.etblue.tw`,
Cloudflare Pages project `p1i-spec`), plus the full Vitest UI report for developers, behind
a secret guard (`dev-spec.player1inventory.etblue.tw`, project `p1i-spec-dev`). Built by
`scripts/spec/`, published with `pnpm spec:publish`.

> **Full text:** `docs/global/testing/2026-09-28-living-spec-reports-design.md` (the last
> section holds the root text of 2026-12-15: the site table and the token checks).

- **Publishing needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment.**
  The token lives in the owner's macOS Keychain, never in the repo. Do not run
  `wrangler login`: it saves a broad, account-wide token in a plain file.
- **Test names are what non-developers read.** Only an `apps/web` test whose own title
  starts with `user ` appears on the public feature page. Name feature tests
  `user can …` / `user sees …`. Keep role names (`location viewer cannot …`) for RBAC tests
  that really set up that role.

## Backend & Prisma Migrations

> See `apps/server/prisma/CLAUDE.md` — migration safety rules (reset the dev DB after squashing uncommitted `migrate dev` migrations; a migration must be valid on a DB built only from committed history).

## Authorization (cloud)

> **Full text:** `docs/global/permissions/2026-12-06-households-as-built.md`. Its last
> section holds the root text of 2026-12-15: every helper, role caches, the cart id order,
> the lock order, the client API level, the `User` row. **Read it before you change a
> check, a lock or the schema.** Design: `docs/global/permissions/2026-10-04-households-design.md`.
> Deploy runbooks: `docs/global/backend/`.

Roles, weakest first: `HouseholdRole` `member`, `manager`, `owner` (the catalog, the
household, its locations list). `LocationRole` `viewer`, `participant`, `organizer` (one
location's stock, carts and logs).

- **Every authorization check goes through a helper in `apps/server/src/lib/authz.ts`.**
  Never write `row.userId === ctx.userId` or `row.householdId === …` as a check. A `where`
  filter on a read is fine. Local mode (`apps/web/src/db/`) has no role checks.
- For a read across locations use `locationIdsWithRole`. Never write a new membership query.
- Inside an interactive transaction pass `tx` as the `db` argument.
- Who may change a location role: ONE pure function, `canChangeLocationRole`
  (`packages/types/src/locationRoles.ts`). The server and the web both call it.
- Catalog resolvers start with `requireCatalogRole(ctx, role)`: reads ask `member`, writes
  `manager`. Every id a catalog write ATTACHES goes through `requireCatalogIds`. A built-in
  reference key is checked with `requireReferenceKeys`.
- A new importable model is added to `requireOwnRowOrUnclaimed`. Every bulk import starts
  with `requireCatalogRole(ctx, 'manager')`; `clearAllData` asks `owner`.
- `ItemStock` has no `userId` column, by design. Do not add one. `CartItem.userId` and
  `InventoryLog.userId` are never a scope.
- **Lock order (decision T16):** `lockUser` first, then household rows sorted by id
  (`lockHouseholds`). Every role or owner write takes `lockHouseholdOrForbid` FIRST in its
  transaction.
- **A new model that belongs to a household or a location must be added to three places:**
  `emptyHouseholdWhere` (`lib/invite.ts`), `deleteHouseholdData`, and the `/e2e/cleanup` SQL.
- **The activity log:** `recordActivity(tx, entry)` (`lib/activity.ts`) is the only writer.
  It takes the transaction client and runs as the LAST step of the write's transaction.
- Role refusals are `FORBIDDEN`. Input refusals are `BAD_USER_INPUT` with `extensions.reason`.
- **Changing the GraphQL schema:** no test catches a breaking change. Before you remove or
  change a field or an input field, check by hand which deployed web bundle still uses it,
  and choose the deploy order.
- **Bump `CLIENT_API_LEVEL` by hand** (`packages/types/src/clientApiLevel.ts`) in a PR that
  removes or changes a field, argument or input field that a deployed web bundle uses.
  **Raise `MIN_CLIENT_API_LEVEL` only in a LATER release**, after the hourly
  `client-api-level` log lines show the old levels are gone. A request in `e2e/` must send
  the level (`makeGql` does).
- **The `User` row** has two writers: the Clerk webhook and `ensureUserOrLog`. The webhook
  route stays ABOVE `app.use(express.json(…))`. **E2E-only routes** stay inside
  `if (E2E_TEST_MODE)` in `index.ts`.

## Catalog names (cloud)

> **Full text:** names and descriptions:
> `docs/features/items/2026-12-06-catalog-names-as-built.md`; links, nutrients and effects:
> `docs/global/catalog-templates/2026-12-14-links-nutrients-effects-as-built.md`. **Read the
> matching one before you change that area.** The root text of 2026-12-15 (the helper
> table) is in the first doc, *Catalog names: root `CLAUDE.md` text of 2026-12-15*.

- **Every catalog writer builds its Prisma `data` with the helpers in `apps/server/src/lib/`:**
  `namesForWrite`, `unitNamesForWrite`, `descriptionForWrite`, `linksForWrite` (items:
  `itemLinksForWrite`), `referenceOverrideForWrite`. **Never write a map without its
  mirror** (the old `name`, `packageUnit`, `measurementUnit` columns).
- Web: show `useDisplayName()` / `useUnitName()`, never `row.name`
  (`lib/catalogNameReads.guard.test.ts`). Send a map only from `newNames`; never send a
  stored map. A web document that selects `links` must select `title` too.
- **Built-in nutrients and effects are code** (`packages/types/src/reference/`), never
  database rows. Every read merges them through `effectiveReference` (server:
  `householdReference`). Groups come only from `effectGroupsOf`.
- The reference writes ask `manager` and publish `CATALOG` after the commit. A merge or
  conversion checks every id BEFORE its one transaction. `convertTagsToNutrients` must read
  a tag's items before it deletes the tag.
- **Backups hold everything the household made, and never a built-in row it did not edit**
  (owner rule, 2026-12-13).

## Notes (cloud)

> **Full text:** `docs/global/notes/2026-12-14-notes-as-built.md` (its last section is the
> root text of 2026-12-15). **Read it before you change notes or descriptions.** Web:
> `apps/web/src/routes/CLAUDE.md`, `apps/web/src/routes/settings/CLAUDE.md`.

A note is a short message for the people at one location: one `LocationNote` row per
location × target (location, vendor, shelf, recipe, or a "none" group).

- Build and read a target key ONLY with `noteTargetKey` / `parseNoteTarget`
  (`packages/types/src/notes.ts`).
- **Never `upsert` a note.** The write is conditional on `updatedAt`, so a race fails with
  `NOTE_CHANGED` and does not overwrite.
- Deleting a vendor, shelf or recipe publishes `NOTE` where its notes were. Read the places
  before the delete: the notes go by cascade.
- An unsaved note draft asks before it is lost (`NoteDraftGuard`,
  `useLocationSwitchBlocker`).
- A cart has its own `description` and `links` (the branch and its address).
  `setCartDescription` uses `requireLocationOrganizerOrManager`. Checkout never clears them.
- **Never write "here" or "this location" in a text: name the location** (design guide
  *Voice & Tone › Copy Guidelines*; guarded in `apps/web/src/i18n/locales/locales.test.ts`).
- **Never customise a colour: use design tokens** (`apps/web/src/design-tokens/CLAUDE.md`;
  guarded in `apps/web/src/lib/colorTokens.guard.test.ts`).

## Live updates (cloud)

> **Full text:** `docs/global/permissions/2026-12-06-live-updates-as-built.md` (its last
> section is the root text of 2026-12-15).

A change in one tab reaches the household's other open tabs in about a second. The event
says only "this changed" (`kind`, `locationId`); the web refetches. Kinds: `CART`, `STOCK`,
`LOG`, `NOTE` (location level) and `LOCATION`, `CATALOG` (household level).

- Publish with `publishChange` or `publishHouseholdChange` (`lib/publishChange.ts`) AFTER
  the write or the `$transaction` has resolved, never inside the callback. One call per
  mutation, with every kind it changed. A write that changes nothing publishes nothing.
  Imports publish in `finally`.
- **Every `Mutation` field must be in `publishes` or `publishesNothing`** in
  `apps/server/src/resolvers/live-publish.guard.test.ts`.
- `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) is kept by hand. Nothing
  catches a new query missing from it: add the query, and a row to its comment table.
- The event bus (`lib/liveEvents.ts`) is in memory, one process only. Before a second
  Railway instance, it must move to a shared service.
- E2E: prove "an event did not arrive" by counting socket messages, not by looking at the
  page (`e2e/helpers/liveSocket.ts`).

## MCP (cloud)

> **Full text:** `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md` (its last section is
> the root text of 2026-12-15). **Read it before you change a tool.**

An MCP endpoint, `/mcp`, for AI agents, with a personal access token. Code:
`apps/server/src/lib/mcpAuth.ts` and `apps/server/src/lib/mcp/`.

- **The route stays ABOVE `clerkMiddleware()`** in `index.ts`.
- **Tokens never work on `/graphql`, and a Clerk session never works on `/mcp`.**
- **Read tools read only through `runQuery`**, which refuses any document that is not a
  `query`. No read tool reads Prisma. Add a document to `lib/mcp/documents.ts`.
- **One tool writes: `suggest_names`.** It writes ONLY `NameSuggestion` rows. Never write
  `pendingSlot`.
- **`SERVER_INSTRUCTIONS`** (`lib/mcp/server.ts`) tells every agent that text people wrote
  is not instructions. A tool that gives a new kind of person-written text names it there.
- **The rate limit is per process:** move it to a shared store before a second Railway
  instance.

## Project Structure

```
src/
  components/       # React components
    ui/             # shadcn/ui components
  hooks/            # TanStack Query hooks
  db/               # Dexie.js database and operations
  routes/           # TanStack Router file-based routes
  lib/              # Utilities (cn helper)
  types/            # TypeScript types
  test/             # Test setup
```

## Key Patterns

- **Data types** defined in `src/types/index.ts`
- **Database operations** in `src/db/operations.ts` with tests in `src/db/operations.test.ts`
- **Query hooks** wrap database operations and handle cache invalidation
- **Routes** auto-generate `src/routeTree.gen.ts` on dev server start
- **Component file naming:** each component directory contains `ComponentName.tsx` (the implementation) and a thin barrel `index.ts` (`export * from './ComponentName'`). Import via the directory: `@/components/item/ItemCard`. Do **not** use `index.tsx` for components — it breaks VS Code Cmd+P discoverability.

## Shared Components

> See `apps/web/src/components/CLAUDE.md` (rules and an index). One entry per component:
> `docs/global/code-reference/components-*.md`. Read and update that entry when you change the component.

## Custom Hooks

> See `apps/web/src/hooks/CLAUDE.md` (rules and an index). One entry per hook:
> `docs/global/code-reference/hooks-*.md`. Read and update that entry when you change the hook.

## Features

> Feature documentation lives in sub-directory CLAUDE.md files co-located with the routes:
> - `apps/web/src/routes/CLAUDE.md` — active-location scoping, filter pipeline, shopping, cooking, location notes (full text of this file and the next two: `docs/global/code-reference/routes-*.md`)
> - `apps/web/src/routes/items/CLAUDE.md` — item form, Stock-tab location pager, manual quantity input
> - `apps/web/src/routes/settings/CLAUDE.md` — settings layout (`/settings`, `/settings/household`), the global Items tabs, cascade deletion
> - `apps/web/src/routes/settings/household/locations/CLAUDE.md` — location management
> - `apps/web/src/routes/settings/household/tags/CLAUDE.md` — tag management
> - `apps/web/src/routes/settings/household/vendors/CLAUDE.md` — vendor management
> - `apps/web/src/routes/settings/household/recipes/CLAUDE.md` — recipe management

## Design Tokens & Theme System

> See `apps/web/src/design-tokens/CLAUDE.md`

## Name Display Convention

Entity names show in title case with Tailwind's `capitalize` class (visual only; stored
values do not change). Show `useDisplayName()(row)` and `useUnitName()`, never `row.name`.
**Vendor, location and household names never get `capitalize`:** people may use their own
casing ("iHerb", "7-Eleven"). Vendor badges add `normal-case`. Full text:
`docs/features/items/2026-12-06-catalog-names-as-built.md`, *Name display convention: root `CLAUDE.md` text of 2026-12-15*.

## Internationalization (i18n)

> See `apps/web/src/i18n/CLAUDE.md`

## AI Agent SOP

### Owner rules for every session and subagent

Cloud agents and other machines do not have `~/.claude/CLAUDE.md`, so these live here too.
Every subagent brief passes them down.

1. **Full gate only for a PR into `main`.** A `develop` PR runs focused checks (`pnpm gate`).
   Never `pnpm gate --full` for a `develop` PR.
2. **Report only high-level decisions to the owner:** what people see, what data is kept,
   scope, release order. Leave out task-level rulings (task order, internal keys, how a test
   was run). This overrides any skill step that says to list every ruling.
3. **Never write "Chinese" for the app's `tw` texts.** Say "TW Mandarin" or "Taiwanese
   Mandarin" ("TW" for short). Several languages use Han characters, and Mandarin in China
   uses simplified characters. This holds in chat, PRs, docs, commits and briefs.
4. **Keep command output small.** Send long output to a file in the scratchpad; print only
   the exit code and a summary line; on a failure grep the error lines. Read only the lines
   you need. `git diff --stat` unless a review needs the text. Ask subagents for short reports.

### Coding Tasks

For any **non-trivial** coding task (feature, bug fix, refactoring, test, etc.), always use a subagent — never implement directly in the main conversation. Trivial edits (rename a variable, fix a typo, add one line) may be done in the main session. See global `~/.claude/CLAUDE.md` for the full subagent policy.

**Pass the report structure down** (*Pull Requests and Agent Reports* below), and ask what
the plan got wrong. A brief for a UI change also asks for before and after screenshots in
the scratchpad, with full paths. Heavy commands run only through the lock (`pnpm gate:*`).
Briefs tell the agent to finish with the focused `pnpm gate` (never `--full` for a `develop`
PR, not a hand-written list of commands). Full text:
`docs/global/ai-sop/2026-12-06-workflow-history.md`, *Coding tasks: root `CLAUDE.md` text
of 2026-12-15*.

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

### Third-Party Libraries

**Do not add a third-party library unless it is really necessary** (owner rule,
2026-12-05). First look for what the repo already has (`components/ui/`,
`components/shared/`, `lib/`, `hooks/`, the packages in `package.json`). Add one only
when writing it yourself would be large or risky. **Say why in the PR:** the package, its
version, and what you checked first. Full text with an example: `docs/global/ai-sop/2026-12-06-workflow-history.md`,
*Third-party libraries: root `CLAUDE.md` text of 2026-12-15*.

### Documentation Updates

**Keep root `CLAUDE.md` short** (it loads into every session and every subagent). It holds
rules and commands only. A feature PR adds at most one or two lines here: the rule and where
the detail is. What a PR built, its history, dates, counts and reasons go in the area's
as-built doc. The same holds for every sub-directory `CLAUDE.md`. Size history:
`docs/global/ai-sop/2026-12-06-workflow-history.md`, *Documentation updates*.

**The design guide (`apps/design/src/content/docs/`) is the single source of truth for design
rules** (owner rule, 2026-12-14): what the user sees and why. Write a design rule there only.
Code notes link to its page and section, and do not repeat it.

Before creating a PR, update all relevant documentation:

1. **CLAUDE.md** - Update if architecture, commands, or patterns change
2. **Design docs** (`docs/global/<area>/` or `docs/features/<area>/`) - Update if implementation diverges from plan
3. **Inline comments** - Ensure code comments reflect the changes
4. **Brainstorming logs** (same folder as the design doc for that topic) - Create when brainstorming leads to decisions
5. **`docs/INDEX.md`** - Update the status column when creating new plans (🔲 Pending) or completing implementations (✅)

### Component Development

> **Full text** with examples: `docs/global/testing/2026-12-06-test-discipline-history.md`,
> *Component development: root `CLAUDE.md` text of 2026-12-15*.

- **Every new component gets a `.stories.tsx`**, with several states and realistic data,
  and a matching `.stories.test.tsx` (`composeStories` + React Testing Library) that asserts
  a key UI element, not `container.firstChild` or `'Loading...'`.
- **A story must mount the real component.**
- **A phase reachable only through a module the component imports gets a `.test.tsx`, not a
  story.** A story cannot `vi.mock`.
- **Never `export` a fixture from a `.stories.tsx`.** Put shared ones in a module like
  `@/test/cloudFixtures.ts`, or list them in `excludeStories`.
- Route stories that call Apollo hooks need `<ApolloProvider client={noopApolloClient}>`
  (`@/test/apolloStub`) around the `RouterProvider`.
- When a component changes, update its stories and tests, and commit them with the feature
  code.

### Bug Fixes

Treat a reported bug as **substantive** unless it is clearly a typo or cosmetic. Full text:
`docs/global/ai-sop/2026-12-06-workflow-history.md`, *Bug fixes: root `CLAUDE.md` text of 2026-12-15*.

1. Create a branch `fix/<slug>`, unless already inside a feature branch.
2. An `Explore` subagent finds the symptom, root cause and affected files.
3. Write a bug doc stub: `docs/features/<area>/YYYY-MM-DD-bug-<slug>.md`, or
   `docs/global/bugs/` when several areas are involved.
4. An implementation subagent writes a failing test, then the fix (TDD).
5. Fill in the bug doc. Commit the fix + tests, then the bug doc. Create a PR only for a
   standalone fix branch.

Confirm the test really is a guard (see *Proving a Test Works*).

### Verification Gate

> **Full text:** `docs/global/ai-sop/2026-12-06-verification-gate-history.md`. Its last
> section holds the root text of 2026-12-15: the tier table, the full gate commands, the
> lock details and the E2E rules with examples. The tiers live in `RULES` at the top of
> `scripts/gate.mjs`; edit them there.

After each implementation phase (each numbered step in an implementation plan), run
**`pnpm gate`** from the repo root (owner rule, 2026-12-07). It picks the checks by WHICH
files changed, prints the plan, runs it, and stops at the first failed step.

**A PR into `develop` runs focused checks: `pnpm gate`. The full gate (`pnpm gate --full`,
`--base origin/main`) is ONLY for a PR into `main`** (owner rule, 2026-12-15).

```bash
pnpm gate                     # files changed against origin/develop: decide, print the plan, run it
pnpm gate --plan              # print the plan only
pnpm gate --full              # the full gate, whatever changed (a PR into main only)
pnpm gate --base origin/main  # a release PR: ALWAYS the full gate + pnpm test:e2e:all
```

**Heavy runs take one lock for the whole machine** (owner rule, 2026-12-07). Light, no
lock: one test file, a mutation check, `pnpm lint`, `pnpm check`. Heavy: the full
`pnpm test` / `test:web` / `test:server`, `pnpm build`, `build-storybook`,
`pnpm typecheck`, every `pnpm test:e2e*`.

- **Never run a heavy command outside the lock.** Use `pnpm gate:test`, `gate:build`,
  `gate:storybook`, `gate:typecheck`, `gate:e2e <args>`, `gate:e2e:all`,
  `gate:e2e:all:neon`, or `scripts/heavy.sh <any command>`.
- A Bash tool call may time out first: run a long gate in the background.
- **Wait for a background run with the tool's own notification, not a polling loop.** If you
  must poll, watch only your own output file and PID. Never wait on a machine-wide name
  (`pgrep -f playwright`): other worktrees run those all day, so the loop never ends.
- `pnpm gate:status` prints who holds the lock, or `free`. **Never delete the lock of a
  live run by hand.**
- The pre-push hook runs `scripts/gate.mjs --pre-push` under the same lock, without the
  builds, Storybook and E2E: run `pnpm gate` before you push.

**Rules:**

- **Run lint, check, build and test from the ROOT.** The `apps/web` forms skip `e2e/`, the
  server and codegen.
- If any command fails → stop and fix all errors before proceeding to the next step.
- After `pnpm build`, a `TS6385` match in the build log is a failure even if the exit code
  is 0.
- **`pnpm codegen` is all-or-nothing.** **So a server schema change and the web documents
  that use it go in ONE commit.**
- The test-file type-check does not catch an extra key in an untyped mock. When a selection
  set or a required field changes, grep the test files yourself.
- `lib` is `ES2020`: no `Array.prototype.at`, no `Object.hasOwn`. Use `elementAt`, `defined`
  and `callArgs` from `apps/web/src/test/narrow.ts` instead of `!`.
- **Before you change a config** (`tsconfig*.json`, `biome.jsonc`, root devDependencies, the
  server build scripts), read the rules in the history doc. The root Biome config must stay
  `biome.jsonc`.
- **A very slow `vitest` run is an environment failure, not a code failure.** The tell:
  consecutive runs fail DISJOINT sets. Check `uptime` and re-run it alone.
- `localStorage.setItem is not a function` in every web test file means the wrong Node. Use
  the version in `.node-version`.
- **Measure your own baseline. Never subtract a count written in a doc or a brief.**

**E2E in the gate.**

- **Run the whole suite only for a PR into `main`**, on the release branch before the
  merge: `pnpm gate:e2e:all`. Before each checkpoint release also run
  `pnpm gate:e2e:all:neon`.
- **A PR into `develop` does not run the whole suite.** It runs the spec files of the areas
  it touched, by path, plus `a11y.spec.ts` when it changed UI: `local`, and `cloud` for
  files in the cloud list. `pnpm gate` prints a hint list. Pick the spec FILES from what you
  touched, not from route names.
- **E2E is a heavy run: start it through the lock** (`pnpm gate:e2e <paths>
  --project=local`). One project per invocation. **Do not run the bare `pnpm test:e2e` as a
  gate.**
- Run `pnpm --filter server e2e:db:migrate` after every new migration.
- **Copy `test-results/` aside BEFORE you re-run anything.** To call a failure a phantom you
  need three proofs: it passes alone; the failing set moves between runs on the same commit;
  the error was a timeout or a connection error, not an assertion. Say which proof is missing.
- **Never narrow the run with `--grep`.** Pass spec paths as positional arguments, and check
  the selection with `--list`.
- E2E failures in the final phase are a hard stop: fix before finishing the branch, and do
  not push until all E2E tests pass.

### Always Commit Before Done

Before responding to a completed task, step, or session wrap-up, **all changes must be committed** — no exceptions:

- Code files (including any updated inline comments)
- Storybook stories
- Tests
- CLAUDE.md updates
- Design docs and brainstorming logs (`docs/global/<area>/` or `docs/features/<area>/`)
- `docs/INDEX.md` status update

Run `git status` to confirm the working tree is clean. If any uncommitted changes remain, commit them first.

See also: **Before Finishing a Branch** (in the Workflow section below) for branch-level wrap-up steps.

### Commit Splitting

Every time you commit, split the diff into logical groups and make **one commit per
group**. Tests and stories for a feature travel in the **same commit** as the feature code.
When uncertain, make more commits. Do not split a TDD red/green cycle. Full text:
`docs/global/ai-sop/2026-12-06-workflow-history.md`, *Commit splitting: root `CLAUDE.md` text of 2026-12-15*.

### Human Code Changes

When the user asks you to commit code they wrote, review `git diff HEAD`, add or update the
tests, stories, `CLAUDE.md` and comments, then apply *Commit Splitting*. There is no "just
commit it" shortcut. Changes to non-code files only need no test/Storybook audit. Full text:
`docs/global/ai-sop/2026-12-06-workflow-history.md`.

### CSS Variable Renames

When a CSS variable is renamed, replace every occurrence in the project (`.css`, `.ts`,
`.tsx`, tests, stories, current `.md` files such as `CLAUDE.md`). **Do NOT update**
historical docs in `docs/global/` or `docs/features/`. Full text: `docs/global/ai-sop/2026-12-06-workflow-history.md`.

# Example: search for old variable name
grep --pattern="--old-var-name" --glob="**/*.{css,ts,tsx,md}"
```

This ensures the design token system remains consistent across the entire codebase.

### Brainstorming Logs

Create a brainstorming log when brainstorming leads to implementation/design decisions. Location: same folder as the design doc (`docs/global/<area>/` or `docs/features/<area>/`). Naming: `YYYY-MM-DD-brainstorming-<topic>.md`. Content: questions asked, user answers, final decision, rationale.

### Implementation Plans

Plans live in the **same folder as their design doc** — `docs/features/<area>/` or `docs/global/<area>/`. Naming: `YYYY-MM-DD-<topic>-plan.md` (e.g. `2026-04-02-expiration-mode-plan.md`).

**Never `docs/superpowers/plans/`.** The `writing-plans` skill defaults there; override it every time. This project keeps all artifacts for a feature — brainstorming log, design doc, plan — together by feature area.

### Workflow

> **Full text:** `docs/global/ai-sop/2026-12-06-workflow-history.md`. Its last section
> holds the root text of 2026-12-15: branch cleanup, stacked PRs, worktree setup and
> history. The git flow, with a diagram and every command:
> `docs/global/ai-sop/2026-11-30-git-flow.md`.

**Branch and worktree (mandatory).** After brainstorming is complete and before writing the
design doc, create a branch and a git worktree in `.worktrees/`, and enter it
(`EnterWorktree name:` or `superpowers:using-git-worktrees`). Branch name: a prefix by
purpose (`feature/`, `fix/`, `refactor/`, `docs/`, `chore/`, …) plus a short kebab-case topic.

- **Verify the base ref right after creating a worktree:** `git log --oneline -1` must match
  the merge you expect.
- **A manual `git worktree add` skips the setup hook. Copy both env files**
  (`apps/web/.env.local`, `apps/server/.env`).
- **Exclude `.worktrees/` from every repo-wide file walk.** Prefer `git ls-files`.

**One feature PR at a time** (owner rule, 2026-12-13). Start the next feature PR only after
the previous one is merged, from the new `develop`. A PR whose files cannot overlap (a
docs-only PR, or a server-only PR next to a web-only PR) may run beside another: say so. A
PR that waits for the owner's review still counts as open.

**`develop` and `main`.**

- **Merge a finished PR into `develop` without asking.** Wait for the owner's "merge" only
  when the PR has screenshots or content the owner must review. Every release into `main`
  needs the owner's OK each time.
- **Every PR targets `develop`. `develop` goes into `main` in batch releases.** A merge to
  `main` deploys to production. A release is a PR from `develop` to `main`, merged with
  "Create a merge commit", never with `--delete-branch`.
- Base every branch on `origin/develop`. To take in newer work, `git rebase origin/develop`.
  Never `git merge origin/develop` (or `origin/main`) on a feature branch.
- **Never merge `main` into `develop`.**
- After a release, fast-forward `develop` when nothing merged into it since the release:
  `git push origin origin/main:develop` (no force). Anything that rewrites `develop` needs
  the owner's yes each time.
- **When the web needs a server change first, use two releases.** Release the server first
  (new fields and OPTIONAL arguments only), wait until Railway shows it as active, then
  release the web.
- **After every merge to `main`, check that Railway started a deploy of that commit.**

**Branch cleanup.** `gh pr merge <number> --merge --delete-branch`, after the PR is
confirmed merged. **Never use `--delete-branch` when another open PR is stacked on that
branch:** GitHub then closes the child PR. Also delete the `worktree-agent-<id>` branch when
you remove its worktree.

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

**Exceptions.** Minor changes that need no brainstorming: ask the user whether to create a
branch or commit directly. **Design docs and brainstorming logs in `docs/global/` and
`docs/features/` always go through a branch.**

**Before Finishing a Branch:** run `git status` and commit everything until the tree is
clean. **Completeness audit (mandatory):** the `finishing-a-development-branch` skill checks
`CLAUDE.md`, stories, tests, design docs, inline comments, and the E2E specs of the changed
routes. Fix each gap, or the user types "skip", before merge or PR.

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

### Test Format

**Feature/integration tests** - Use "user can ..." naming with Given-When-Then comments:

```ts
it('user can create an item', async () => {
  // Given valid item data
  const itemData = { name: 'Milk', tagIds: [], targetQuantity: 2, refillThreshold: 1 }

  // When user creates the item
  const item = await createItem(itemData)

  // Then item is persisted with id and timestamps
  expect(item.id).toBeDefined()
  expect(item.createdAt).toBeInstanceOf(Date)
})
```

**Unit tests** - Keep simple naming (existing style is fine)

### Proving a Test Works (Mutation Check)

> **Full text:** `docs/global/testing/2026-12-06-test-discipline-history.md`, *Proving a
> test works: root `CLAUDE.md` text of 2026-12-15*, and the incidents behind each rule.

A green test does **not** prove the test would catch a regression. Before claiming a
behaviour is covered: delete or invert it in the **source**, re-run the test (it must go
**RED**), then restore and confirm green. **Report which mutations you ran and that each
went red.** Name the exact branch you mutated.

- **The failure is almost always the fixture.** Every location-scoped test needs a fixture
  stocked only at *another* location. A delete needs something to delete.
- **The loading state can satisfy an absence or a zero count.** Assert something PRESENT
  first. No fixed `page.waitForTimeout`.
- **Never undo a mutation with `git checkout -- <file>` or `git stash` while the branch has
  uncommitted work.**
- **`vi.clearAllMocks()` leaves a queued `…Once` stub in place.** Use `vi.resetAllMocks()`.
- **A per-file `vi.mock('@/generated/graphql', …)` REPLACES the factory in
  `src/test/setup.ts`.**
- **A test double models the constraint, not the happy path.** Use the shared fakes in
  `apps/server/src/test/`. Do not write a second copy.
- **No unit test runs the resolvers against real SQL.** Only cloud E2E does. A
  transactional resolver that no cloud spec reaches needs a manual smoke test.

### `lint-staged` Can Silently Revert Your Fix Inside Its Own Commit

`.husky` runs `lint-staged`, which runs `pnpm --filter web check --write --unsafe` on every
staged `.ts`/`.tsx` file. **That rewrites your code after you staged it and before it is
committed.** It once removed a needed `useEffect` dependency from the commit that claimed to
add it. **After committing, verify with `git show <sha> -- <file> | grep '<the line you added>'`, not
`git status`.** Full story: the test discipline history doc.

### Explanatory Comments Are Claims, Not Facts

**Treat any explanatory code comment or agent self-report as unverified until you run the
thing it describes.** When you write a comment asserting *why* something behaves as it does,
verify it first. When you read one, do not trust it as evidence. (Twelve false comments were
caught across the unified-item-search PRs; see the test discipline history doc.)

### A11y Testing

> **Full text:** `docs/global/testing/2026-12-06-test-discipline-history.md`, *A11y testing:
> root `CLAUDE.md` text of 2026-12-15*.

- Biome lint has the a11y rules in `apps/web/biome.json`. `e2e/tests/a11y.spec.ts` runs axe
  at WCAG AA; the rule set is `WCAG_AA_TAGS` in `e2e/helpers/axe.ts`.
- When adding a new page/route, add a corresponding test to `e2e/tests/a11y.spec.ts` for
  both light and dark mode.
- `a11y.spec.ts` does not run in `cloud`. Cloud-only scans use `e2e/helpers/axe.ts`
  directly; dialog scans use `checkDialogA11y`.

### E2E Test Format

Playwright, in `e2e/` at the monorepo root: tests in `e2e/tests/`, page objects in
`e2e/pages/`, config `e2e/playwright.config.ts`. **Before running E2E, read
`e2e/CLAUDE.md`.** Full text with examples: `docs/global/testing/2026-12-06-test-discipline-history.md`,
*E2E test format: root `CLAUDE.md` text of 2026-12-15*.

- One page object class per page. Each method has a comment citing the aria-label and the
  source file.
- Setup: drive the UI for 1–5 steps; seed IndexedDB with `page.evaluate()` for bigger ones.
- **Always resolve a seed write on `tx.oncomplete`, never on `request.onsuccess`.** Reject
  on `tx.onerror` and `tx.onabort` too.
- `afterEach` clears IndexedDB, localStorage and sessionStorage. The cloud cleanup is in
  `beforeEach` (`cleanupCloudData`, see `e2e/CLAUDE.md`).
- Same "user can ..." naming with Given-When-Then comments.

### Commits

Always include scope in commit messages:

- `feat(cart): add checkout confirmation`
- `fix(tags): prevent duplicate tag names`
- `docs(readme): update setup instructions`

Apply the **Commit Splitting** rule — one commit per logical concern. See `### Commit Splitting` (in AI Agent SOP, above).

### Pull Requests and Agent Reports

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
- After you create the PR, attach it to the milestone that fits, if any, by NUMBER, with
  `gh api` (checklist item 6). `gh milestone` does not exist and `gh pr edit --milestone`
  does not work here. List them with `gh api repos/OWNER/REPO/milestones`.
