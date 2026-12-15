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

Test results published as public HTML pages for non-developers, plus the full Vitest UI
report for developers. Built by `scripts/spec/`, published with `pnpm spec:publish`.

| Site | Cloudflare Pages project | Content |
|---|---|---|
| `spec.player1inventory.etblue.tw` | `p1i-spec` | landing page, the three Playwright reports, the feature page (every `apps/web` test whose own title starts with `user `) |
| `dev-spec.player1inventory.etblue.tw` | `p1i-spec-dev` | the full Vitest UI report, behind a secret guard |

> See `docs/global/testing/2026-09-28-living-spec-reports-design.md` for how it works and
> the one-time Cloudflare setup, and the brainstorming log beside it for why.

**Publishing needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment.**
The token has only the Cloudflare Pages: Edit permission and lives in the owner's macOS
Keychain, never in the repo. Do not run `wrangler login`: it saves a broad, account-wide
token in a plain file. `publish.sh` checks the token, the account ID and both Pages
projects before any test runs, and stops in seconds if one is wrong.

**Test names are what non-developers read.** A `user …` title appears on the public
feature page as a sentence; any other title does not appear at all. Name feature tests
`user can …` / `user sees …`. Keep role names (`location viewer cannot …`) for RBAC tests
that really set up that role.

## Backend & Prisma Migrations

> See `apps/server/prisma/CLAUDE.md` — migration safety rules (reset the dev DB after squashing uncommitted `migrate dev` migrations; a migration must be valid on a DB built only from committed history).

## Authorization (cloud)

> **Full text:** `docs/global/permissions/2026-12-06-households-as-built.md` — what each
> households phase (H3a to H7b) added, every helper in detail, the counts after each phase,
> the import guard tables and the history. Design:
> `docs/global/permissions/2026-10-04-households-design.md`. Deploy runbooks:
> `docs/global/backend/`.

| Role ladder | Names, weakest first | Governs |
|---|---|---|
| `HouseholdRole` (Prisma enum) | `member`, `manager`, `owner` | the catalog, the household and its locations list |
| `LocationRole` (Prisma enum) | `viewer`, `participant`, `organizer` | one location's stock, carts and logs |

**Rules for every server change:**

- **Every authorization check goes through a helper in `apps/server/src/lib/authz.ts`.**
  Never write `row.userId === ctx.userId` or `row.householdId === …` as a check. It denies a
  legitimate `member` of a shared location. A `where` filter on a read is fine. Local mode
  (`apps/web/src/db/`) is single-user and has no role checks.
- The main helpers: `requireHousehold`, `requireHouseholdRole`, `requireCatalogRole`,
  `requireLocationRole`, `locationIdsWithRole`, `locationRoleOf`, `roleAtLeast`,
  `requireLocationInHousehold`, `requireLocationItems`, `requireCatalogIds`,
  `requireOwnRowOrUnclaimed`, `requireLocationOrganizerOrManager`.
  What each does: the as-built doc, first table.
- For a read across locations use `locationIdsWithRole(ctx, role?, { householdId }?)`.
  Never write a new membership query.
- A location role counts only while the matching `HouseholdMember` row exists (decision
  H18). A deleted account (`User.deletedAt`) does not count as an organizer and is not
  listed (T61). `roleOfPerson` is not filtered, on purpose.
- `requireHousehold(ctx)` picks `User.activeHouseholdId` while the person is still a member
  there, else the oldest membership (T14). It throws `HOUSEHOLD_CHANGED` when the
  `x-household-id` header names another household. Only the `household` query passes
  `{ ignoreShown: true }`.
- Inside an interactive transaction pass `tx` as the `db` argument
  (`requireHouseholdRole(ctx, id, role, tx)`, `locationRoleOf(ctx, id, tx)`).
- Role caches: `forgetRolesAroundEach` (`lib/mutationRoleCache.ts`) clears them before and
  after EVERY root `Mutation` field. A new writer of a member row needs nothing extra. A
  household pinned on `ctx.requestCache` holds for a query, NOT for a `Mutation` field; a
  test that needs one person in one of two households uses `world.setActiveHousehold`.
- Who may change a location role: ONE pure function, `canChangeLocationRole` in
  `packages/types/src/locationRoles.ts`. The server check and the web buttons both call it.
- Catalog resolvers start with `requireCatalogRole(ctx, role)`: reads ask `member`, writes
  `manager`. Exception: marking a recipe as cooked needs only `member`.
- Every id a catalog write ATTACHES goes through `requireCatalogIds(ctx, householdId, model,
  ids)`: another household's id is `FORBIDDEN`, a missing id is `BAD_USER_INPUT` (shelf
  arrays use `{ missing: 'allow' }`). Its models: the six catalog models, plus the own
  `nutrient` and `effect` rows (catalog templates plan PR N1b).
- A BUILT-IN nutrient, effect or link is code, not a row (`packages/types/src/reference/`).
  A write that names one by its key checks it with `requireReferenceKeys(kind, keys)`
  (`BAD_USER_INPUT`, reason `REFERENCE_KEY_UNKNOWN`; a retired key passes).
- `requireOwnRowOrUnclaimed(ctx, model, id, targetHouseholdId)` decides ownership for every
  model an import writes by id: `'own'`, `'unclaimed'`, or it throws `FORBIDDEN`. A new
  importable model is added there.
- A `Cart` id is checked in a fixed order: no `:` is `BAD_USER_INPUT`; a prefix the caller
  cannot write is `FORBIDDEN` BEFORE the cart table is read; only then the "is it taken"
  read.
- `ItemStock` has no `userId` column, by design. It is scoped through its location. Do not
  add one. `CartItem.userId` ("added by") and `InventoryLog.userId` ("written by") are never
  a scope.
- `removeItemFromLocation` needs `organizer`. `bulkUpdateItems` asks `member` for a call
  with ONLY location fields (the five `stock` keys); any catalog field asks `manager`; the
  `stock` location always asks `participant`.
- Every bulk import mutation starts with `requireCatalogRole(ctx, 'manager')`;
  `clearAllData` asks `owner`. The target is the household the person acts in: there is no
  household argument. `importCheck` is a convenience, not a guard. An attached id that does
  not resolve is SKIPPED, not refused; a shelf drops only ids of ANOTHER household.

**Lock order (decision T16).** `lockUser` (the `User` row) first, then household rows,
sorted by id (`lockHouseholds`, `lib/household.ts`). Never write a `User` row after a
household lock unless `lockUser` is already held. Deleting a household writes `User` rows
(`activeHouseholdId` is `onDelete: SetNull`), so those writes retry once on Prisma's
`P2034`. Every role or owner write takes `lockHouseholdOrForbid` FIRST in its transaction,
then reads the caller's role through `tx`.

**A new model that belongs to a household or a location must be added to three places:**
`emptyHouseholdWhere` (`lib/invite.ts`), `deleteHouseholdData`, and the `/e2e/cleanup` SQL. A
join deletes the joiner's own household when the `where` matches, so a household that holds
only data of an unnamed model would be deleted. A text a person wrote counts as data too.
Some models are left out of the `where` on purpose: the comments there and the as-built doc
say why. `resolvers/purge-coverage.test.ts` checks the purges. `householdFake` throws on a key it does not model;
a test that `extend`s the world with its own model must also put rows in `world.contents`.

**The activity log.** `recordActivity(tx, entry)` (`lib/activity.ts`) is the only writer.
It takes the transaction client, never the global `prisma`, and runs as the LAST step of
the write's own transaction.

**Refusals.** Role refusals are `FORBIDDEN`. Input refusals are `BAD_USER_INPUT` with
`extensions.reason` (for example `INVITE_INVALID`, `ALREADY_MEMBER`, `ALREADY_IN_HOUSEHOLD`,
`IMPORT_NEEDS_LOCATION`, `NOT_CONSUMABLE`). `NO_HOUSEHOLD` and `HOUSEHOLD_CHANGED` are
`GraphQLError` codes.

**Changing the GraphQL schema.** The old-bundle shim and its `findBreakingChanges` test
were deleted on 2026-11-25, and nothing replaces that test. Before you remove or change a
field or an input field, check by hand which deployed web bundle still uses it, and choose
the deploy order. Dropping a field a deployed bundle still selects fails GraphQL
validation for the whole query, so remove the web selections in an earlier release.

**The client API level** (design `docs/global/pwa/2026-12-10-client-version-check-design.md`).
The web sends `CLIENT_API_LEVEL` (`packages/types/src/clientApiLevel.ts`) on every `/graphql`
request (header `x-client-api-level`) and socket (`connectionParams.clientApiLevel`). No
header counts as level 0. The server refuses a level below `MIN_CLIENT_API_LEVEL`
(`apps/server/src/lib/clientApiLevel.ts`, now `0`) with the code `CLIENT_TOO_OLD` (socket:
close code `4426`), BEFORE it validates the query, and the web shows a full-page "Reload"
screen. `/mcp` is not checked.

- **Bump `CLIENT_API_LEVEL` by hand** in a PR that removes or changes a field, argument or
  input field that a deployed web bundle uses.
- **Raise `MIN_CLIENT_API_LEVEL` only in a LATER release** than the one that ships the web
  with the new level. Before you raise it, read the hourly `client-api-level via=… level=…
  requests=… refused=…` log lines (`lib/clientLevelLog.ts`) and check the old levels are gone.
- Cloud E2E runs with the minimum at `1` (`E2E_MIN_CLIENT_API_LEVEL`, read only in E2E mode),
  so a request in `e2e/` must send the level too (`makeGql` does).
- The server's `cors()` has no fixed list of allowed headers (`lib/cors.ts`), so a new web
  header passes the preflight of an old server. `cors.preflight.test.ts` checks it.

**The `User` row.** Two writers: the Clerk webhook (`lib/clerkWebhook.ts`) and the
request-path safety net `ensureUserOrLog` (`lib/userRow.ts`). `ensureUser` never fails a
request, never un-deletes, and logs only an error's name and code (a Prisma message prints
the email). The webhook route is mounted ABOVE `app.use(express.json(…))`
(`webhookRouteOrder.test.ts`).

**E2E-only routes** (`POST /e2e/household-members`, `GET /e2e/users/:id`) check no
signature and no session. They must stay inside `if (E2E_TEST_MODE)` in `index.ts`;
`webhookRouteOrder.test.ts` checks it.

## Catalog names (cloud)

> **Full text:** names and descriptions:
> `docs/features/items/2026-12-06-catalog-names-as-built.md`; links, nutrients and effects:
> `docs/global/catalog-templates/2026-12-14-links-nutrients-effects-as-built.md`. **Read the
> matching one before you change that area.** Designs:
> `docs/features/items/2026-11-28-catalog-name-i18n-design.md`,
> `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`. Web detail:
> `apps/web/src/db/CLAUDE.md` and `apps/web/src/hooks/CLAUDE.md`.

**Every catalog writer builds its Prisma `data` with these helpers** (`apps/server/src/lib/`):

| Field | Helper | Rule |
|---|---|---|
| `names` (`{ en?, tw? }`) and the two unit maps | `namesForWrite`, `unitNamesForWrite` | The old `name`, `packageUnit`, `measurementUnit` columns are a mirror for old bundles. **Never write a map without its mirror.** A refused `names` in an import refuses the whole batch |
| `description` on `Item`, `Vendor`, `Cart`, … | `descriptionForWrite` | Absent keeps, blank clears, over 1000 code points is `TEXT_TOO_LONG` (items and item imports have options, see the doc) |
| `links` on `Item`, `Vendor`, `Cart` | `linksForWrite`; items use `itemLinksForWrite` | Absent or `null` keeps, `[]` clears. Imports pass `forImport: true` and drop a broken link. `Item.wikidataUrl` is a mirror until plan PR L3/L4; the web never sends it. "Custom" is not a stored kind |
| a household version of a nutrient or effect | `referenceOverrideForWrite` | Stores the replaced fields only |

- Web: show `useDisplayName()` / `useUnitName()`, never `row.name`
  (`lib/catalogNameReads.guard.test.ts`). Send a map only from `newNames`; never send a
  stored map. A web document that selects `links` must select `title` too.
- **Nutrients and effects:** the BUILT-IN rows are code (`packages/types/src/reference/`),
  never database rows. Every read, in both modes, merges them with the household's rows
  through the one function `effectiveReference` (server: `householdReference`). Groups come
  only from `effectGroupsOf`. A ref is `b:<key>` or `h:<id>` (`refOf` / `parseRef`).
- The reference writes ask `manager` and publish `CATALOG` after the commit. A merge or
  conversion checks every id BEFORE its one transaction. `convertTagsToNutrients` must read
  a tag's items before it deletes the tag.
- **Backups hold everything the household made, and never a built-in row it did not edit**
  (owner rule, 2026-12-13).
- Tests: `src/test/referenceFake.ts` and `src/test/referenceWorld.ts`.

## Notes (cloud)

> **Full text:** `docs/global/notes/2026-12-14-notes-as-built.md`. **Read it before you
> change notes or descriptions.** Design: `docs/global/notes/2026-12-07-notes-design.md`.
> Web: `apps/web/src/routes/CLAUDE.md` (*Notes on Pantry, Shopping and Cooking*),
> `apps/web/src/routes/settings/CLAUDE.md` (*Descriptions*, *The Notes tab*).

A note is a short message for the people at one location: one `LocationNote` row per
location × target (location, vendor, shelf, recipe, or a "none" group).

- Build and read a target key ONLY with `noteTargetKey` / `parseNoteTarget`
  (`packages/types/src/notes.ts`). A stored key that cannot be read makes
  `LocationNote.kind` throw, so imports check keys first and skip a bad one.
- `locationNotes` asks `viewer`, `setLocationNote` asks `participant`, `notesDeletedWith`
  asks household `manager`.
- **Never `upsert` a note.** The write is conditional on `updatedAt`, so a race fails with
  `NOTE_CHANGED` and does not overwrite. Checkout clears the cart note by the same rule.
- Deleting a vendor, shelf or recipe publishes `NOTE` where its notes were. Read the places
  before the delete: the notes go by cascade.
- An unsaved note draft asks before it is lost (`NoteDraftGuard`,
  `useLocationSwitchBlocker`).
- Tests: `apps/server/src/test/locationNoteFake.ts` (in `householdWorld`).
- A cart (one vendor at one location) has its own `description` and `links`: the branch and its
  address. `setCartDescription` asks location `organizer`, or household `manager` with a role
  there (`requireLocationOrganizerOrManager`). Checkout never clears them. Detail: the notes
  as-built doc, *Cart description*. Web: Edit and Add wait for `useCartsOfVendor().answer === 'answered'`.
- **Never write "here" or "this location" in a text: name the location** (design guide
  *Voice & Tone › Copy Guidelines*; guarded in `apps/web/src/i18n/locales/locales.test.ts`).
- **Never customise a colour: use design tokens** (`apps/web/src/design-tokens/CLAUDE.md`;
  guarded in `apps/web/src/lib/colorTokens.guard.test.ts`).

## Live updates (cloud)

> **Full text** (the kinds table, close codes, the E2E specs and traps, the history of the
> guard counts): `docs/global/permissions/2026-12-06-live-updates-as-built.md`. Design:
> `docs/global/permissions/2026-11-16-households-h3c-design.md`.

A change in one tab reaches the household's other open tabs in about a second. The event
says only "this changed" (`kind`, `locationId`); the web refetches. Kinds: `CART`, `STOCK`,
`LOG`, `NOTE` (location level; `NOTE` since notes plan PR 2) and `LOCATION`, `CATALOG`
(household level, `locationId: null`). `LOCATION` refetches every active query. `NOTE` is
not a data kind: it does not move `Location.dataUpdatedAt`. The web's `QUERIES_BY_KIND.NOTE`
is `['LocationNotes', 'NotesDeletedWith']` (notes PR 5; the second since G7 was closed).

- Publish with `publishChange(ctx, kinds, locations)` or
  `publishHouseholdChange(ctx, kinds, householdId)` (`lib/publishChange.ts`) AFTER the
  write or the `$transaction` has resolved, never inside the callback. One call per
  mutation, with every kind it changed, side effects included (exception: kinds at
  different locations, like `deleteItem`). A write that changes nothing publishes nothing.
  Imports publish in `finally`.
- **Every `Mutation` field must be in `publishes` or `publishesNothing`** in
  `apps/server/src/resolvers/live-publish.guard.test.ts`. The guard cannot see whether a
  resolver really publishes; the `*-live-publish.resolver.test.ts` files check that.
- The event bus (`lib/liveEvents.ts`) is in memory, one process only. Before a second
  Railway instance, it must move to a shared service (Neon's pooler has no `LISTEN/NOTIFY`).
- `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) is kept by hand. Nothing
  catches a new query missing from it: add the query, and a row to its comment table.
- `shouldDeliver` checks the role again for every event. The server never sends a tab its
  own change (`x-client-id` / `connectionParams.clientId`).
- E2E: prove "an event did not arrive" by counting socket messages, not by looking at the
  page. A warm-up must wait for its own refetch. Helpers: `e2e/helpers/liveSocket.ts`.

## MCP (cloud)

> **Full text:** `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`. **Read it before you
> change a tool.** Design: `docs/global/mcp/2026-12-06-mcp-shopping-design.md`, section 9.
> Public setup guide: `apps/design/src/content/docs/guides/mcp.mdx`.

An MCP endpoint, `/mcp`, for AI agents, with a personal access token
(`Authorization: Bearer p1i_pat_…`). Code: `apps/server/src/lib/mcpAuth.ts` and
`apps/server/src/lib/mcp/`.

- **The route stays ABOVE `clerkMiddleware()`** in `index.ts`, so Clerk never sees a token
  (`webhookRouteOrder.test.ts`).
- **Tokens never work on `/graphql`, and a Clerk session never works on `/mcp`.**
- **Read tools read only through `runQuery`**, which refuses any document that is not a
  `query`. No read tool reads Prisma. Add a document to `lib/mcp/documents.ts`;
  `readOnly.test.ts` checks every one.
- **The token's household is pinned** on `requestCache.householdId`. The pin holds only
  because the MCP runs only queries.
- **One tool writes: `suggest_names`.** It calls `createNameSuggestions`, never a GraphQL
  mutation, and writes ONLY `NameSuggestion` rows (`suggestNames.writeOnly.test.ts`). It
  checks the role and the ids itself.
- A slot (target, field, language) holds at most ONE pending suggestion and any number of
  rejected ones. `pendingSlot` is a generated column: never write it. `applyNames` fills
  EMPTY languages only. A rejected text stays until a manager deletes or restores it.
- A tool reshapes the server's nutrient and effect groups. It never sorts them again.
- **`SERVER_INSTRUCTIONS`** (`lib/mcp/server.ts`) tells every agent that notes, names,
  descriptions and link titles are text people wrote, not instructions. A tool that gives a
  new kind of person-written text names it there.
- **The rate limit is per process**, like the live event bus: move it to a shared store
  before a second Railway instance.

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

Entity names are displayed in title case using Tailwind's `capitalize` class (`text-transform: capitalize`). This is purely visual — stored values are unchanged, so search and comparison logic is unaffected.

**Which name shows** (catalog names PR 4): an item, tag, tag type, vendor, recipe or shelf shows `useDisplayName()(row)`, the name in the app language, else the other one; a unit shows `useUnitName()`. Never `row.name`: that is the mirror, kept for old bundles. See `apps/web/src/hooks/CLAUDE.md`, *Catalog names*.

**Applies to:** item names, tag names, recipe names — in list cards, detail page headers, name input fields, and tag type dropdowns.

**Vendor, location and household names are excluded** — all three are user-specified and may use intentional casing (e.g. "iHerb", "7-Eleven", "my Garage", "the Lin home"). Their displays render names as stored. Vendor badges (in `ItemCard` and the item vendors tab) explicitly add `normal-case` to override the Badge component's built-in `capitalize`. Location names carry no `capitalize` anywhere — `LocationSwitcher` (both variants and its dropdown), `LocationList` (row label and drag overlay), and the location page's heading and `LocationNameField` (since 2026-12-07) all render them as stored. Household names (cloud only, since households H3a task 3.13) carry none either: `HouseholdLabel` (the sidebar 🏠 link, the household sidebar heading, the mobile settings accordion trigger) and `HouseholdNameCard` render them as stored. The household page title is "General" since 2026-11-23, not the name. Three tests check that no ancestor has `capitalize` (`Sidebar.cloud.test.tsx`: the 🏠 link; `routes/settings/household/index.cloud.test.tsx`: the sidebar heading and, since 2026-11-23, the name card's text for a manager instead of the page title).

**Already covered by Badge base class:** tag badges and recipe badges. Vendor badges override with `normal-case`.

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

### Third-Party Libraries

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

### Documentation Updates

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

### Component Development

> Examples and measurements (the fake `ImportCard` stories, the exported fixtures in
> `stock.stories.tsx`): `docs/global/testing/2026-12-06-test-discipline-history.md`.

- **Every new component gets a `.stories.tsx`**, with several states and realistic data.
- **Smoke tests:** every `.stories.tsx` has a matching `.stories.test.tsx` using
  `composeStories` + React Testing Library. Assert a key UI element (role, text, heading) —
  not `container.firstChild` or `'Loading...'`.
- **A story must mount the real component.** A story whose `render:` returns its own markup
  makes its smoke test test the story, not the component.
- **A phase reachable only through a module the component imports gets a `.test.tsx`, not a
  story.** A story cannot `vi.mock`.
- **Never `export` a fixture from a `.stories.tsx`.** CSF treats every named export as a
  story, so it becomes a broken sidebar entry. Keep fixtures module-local, put shared ones in
  a module like `@/test/cloudFixtures.ts`, or list them in `excludeStories`.
  `pnpm build-storybook` does not catch it; check the story ids:

```bash
node -e "console.log(Object.keys(require('./apps/web/storybook-static/index.json').entries).filter(k=>k.startsWith('pages-item-stock')))"
```

**Apollo context in route stories:** stories that render routes calling Apollo hooks with `skip:true` (e.g. local-mode guards) need `<ApolloProvider client={noopApolloClient}>` around the `RouterProvider`. Tests pass without it because `setup.ts` stubs all Apollo hooks via `vi.mock`. Import the shared stub:
```ts
import { noopApolloClient } from '@/test/apolloStub'
import { ApolloProvider } from '@apollo/client/react'
```

**Before committing feature code:**
1. **Check Storybook** - Update existing stories if component API changed
2. **Check Tests** - Update or add tests for new functionality
3. **Verify both pass** - Run `pnpm storybook` and `pnpm test` to ensure no breakage

**Commit together:**
- Commit feature code, Storybook stories, and tests in the same commit when possible
- This keeps the codebase in a consistent state where stories and tests match the code
- Exception: Large refactors may need separate commits, but stories/tests should follow immediately

### Bug Fixes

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

### Verification Gate

> **Full text:** `docs/global/ai-sop/2026-12-06-verification-gate-history.md` — why each
> command is in the gate, the type-check measurements (`tsconfig.test.json`, `e2e/`, the
> server `scripts/` pass, the esbuild bundle), Biome history, test counts over time, E2E
> timings and the phantom-failure incidents.

After each implementation phase (each numbered step in an implementation plan), run
**`pnpm gate`** from the repo root (owner rule, 2026-12-07). It picks the checks by WHICH
files changed, never by the size of the PR, prints the plan, then runs it. It stops at
the first failed step and names it. Every heavy step goes through the lock (below).

**A PR into `develop` runs focused checks: `pnpm gate`. The full gate (`pnpm gate --full`,
`--base origin/main`) is ONLY for a PR into `main`** (owner rule, 2026-12-15).

```bash
pnpm gate                     # files changed against origin/develop: decide, print the plan, run it
pnpm gate --plan              # print the plan only
pnpm gate --full              # the full gate, whatever changed (a PR into main only)
pnpm gate --base origin/main  # a release PR: ALWAYS the full gate + pnpm test:e2e:all
```

| What changed | Checks (`pnpm lint` and `pnpm check` always run) |
|---|---|
| Docs, Biome config, `.gitignore`, `.claude/**` | nothing more. `apps/design/**`: `pnpm design:build` |
| Web files | web type-check (incl. `tsconfig.test.json`), `vitest related --run <changed files>` plus the tests that read source files as text, `build-storybook` when a `.tsx`/`.css` changed, the design guide build when a file it imports changed |
| Server files, `prisma/**` | server tests, server build (type-check, esbuild bundle, start check) |
| `packages/**` | web type-check + `vitest related`, server tests + build, `pnpm typecheck:e2e` |
| GraphQL schema, documents, `codegen.ts` | `pnpm codegen` first, then the checks of each side |
| Translations, web test helpers | web type-check + `vitest related` |
| `src/test/setup.ts`, a web build config, `.storybook/**` | the whole web suite (+ Storybook, web build for a build config) |
| `e2e/**` | `pnpm typecheck:e2e` |
| `scripts/**`, `.husky/**` | `pnpm test:spec` |
| Root `package.json`, lockfile, workspace, Node/pnpm setup, a path no rule knows | the FULL gate (the block below) |

- The list is the `RULES` table at the top of `scripts/gate.mjs`. Edit it there. Mixed
  changes run the union of their tiers.
- Changed files = the branch commits (`<base>...HEAD`) + uncommitted edits + untracked
  files. A rename counts both paths.
- **E2E is still yours to run.** The script prints a list of spec files (the changed ones,
  those whose name shares a word with a changed file, and `a11y.spec.ts` when UI changed).
  It is a hint. Run the spec files you touched with `pnpm gate:e2e <files> --project=local`
  (and `cloud`), as described under *E2E in the gate*.
- **A PR into `main` always runs the full gate and `pnpm gate:e2e:all`.**
- The pre-push hook runs the same script with `--pre-push` (see below).

The full gate, what `pnpm gate` runs for the full tier. **Each command must be run with an explicit path** — do not rely on `cd` persisting between Bash tool calls:

```bash
pnpm lint                                       # ROOT, not apps/web: web src + e2e/ (see below)
pnpm gate:build 2>&1 | tee /tmp/p1i-build.log   # FULL build from repo root, under the lock: codegen + web (tsc -b && vite) + server (tsc + esbuild bundle + start check) + e2e/ type-check
pnpm gate:storybook                             # pnpm --filter web build-storybook, under the lock
pnpm check                                      # ROOT, not apps/web: web src + e2e/ (see below)
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
pnpm gate:test                                  # BOTH suites — web + server, from the repo root, under the lock
```

**Heavy runs take one lock for the whole machine** (owner rule, 2026-12-07). Often 3 or 4
agents run in their own worktrees at once. When they all ran the gate together, the load
average reached 60 to 200 and tests in untouched files failed at random.

| Kind | Commands | Lock |
|---|---|---|
| Light | one test file (`pnpm --filter web exec vitest run <file>`), a mutation check, lint or check of a few files, `pnpm lint`, `pnpm check` | none: run it freely |
| Heavy | the full `pnpm test` / `test:web` / `test:server`, `pnpm build`, `build-storybook`, `pnpm typecheck`, every `pnpm test:e2e*` | `scripts/heavy.sh <command>` or `pnpm gate:*` |

- **Never run a heavy command outside the lock.** Use `pnpm gate:test`, `gate:build`,
  `gate:storybook`, `gate:typecheck`, `gate:e2e <args>`, `gate:e2e:all`,
  `gate:e2e:all:neon`, or `scripts/heavy.sh <any command>`.
- The script waits until no other heavy run holds the lock, runs the command and passes
  its exit code through. It frees the lock when the command ends, fails, or is stopped
  with Ctrl-C or `kill`.
- While it waits, it prints one line every 30 s: who holds the lock (pid, command,
  worktree, minutes). It gives up after 90 min with exit code `75`
  (`P1I_HEAVY_TIMEOUT_MIN` changes it). A Bash tool call may time out first: run a long
  gate in the background.
- **Wait for a background run with the tool's own notification, not a polling loop.** If you
  must poll, watch only your own output file and PID. Never wait on a machine-wide name
  (`pgrep -f playwright`): other worktrees run those all day, so the loop never ends.
- `pnpm gate:status` (`scripts/heavy.sh --status`) prints who holds the lock, or `free`.
- The lock is the directory `~/.cache/p1i/heavy.lock`, shared by every worktree and
  session of this user. A lock whose process is gone is taken over, with a message.
  **Never delete the lock of a live run by hand.**
- **The pre-push hook runs `scripts/gate.mjs --pre-push`** and takes the same lock, so a
  `git push` may wait. It leaves out the builds, Storybook and E2E: run `pnpm gate` before
  you push.

**Run lint, check, build and test from the ROOT.** The `apps/web` forms skip `e2e/`, the
server and codegen. Only the root `pnpm build` type-checks both apps and every test file.

**Rules:**
- If any command fails → stop and fix all errors before proceeding to the next step.
- After `pnpm build`, a `TS6385` match in `/tmp/p1i-build.log` is a failure even if the exit
  code is 0.
- **`pnpm codegen` is all-or-nothing.** If one web document does not match the schema,
  NEITHER generated file is written. **So a server schema change and the web documents that
  use it go in ONE commit.**
- The test-file type-check does not catch an extra key in an untyped mock. When a selection
  set or a required field changes, grep the test files yourself.
- `lib` is `ES2020`: no `Array.prototype.at`, no `Object.hasOwn`. Use `elementAt`, `defined`
  and `callArgs` from `apps/web/src/test/narrow.ts` instead of `!`. `?.` is wrong in a
  NEGATIVE assertion.
- `lint-staged` does not cover `e2e/` (issue #346).
- **Before you change a config** (`tsconfig*.json`, `biome.jsonc`, root devDependencies, the
  server build scripts), read the rules in the history doc. Several settings look useless
  but are needed. The root Biome config must stay `biome.jsonc`.
- **A very slow `vitest` run is an environment failure, not a code failure.** The tell:
  consecutive runs fail DISJOINT sets, and each test passes alone. Check `uptime` and re-run
  it alone.
- **`localStorage.setItem is not a function` in every web test file means the wrong Node**
  (Node 25). Use the version in `.node-version`.
- **Measure your own baseline. Never subtract a count written in a doc or a brief.** Run the
  check on the unmodified tree first (a second worktree) and compare the outputs.

**E2E in the gate.**

- **Run the whole suite only for a PR into `main`** (a release, or a hotfix to `main`), on
  the release branch before the merge: `pnpm test:e2e:all`. `e2e/run-all.sh` runs four
  rows one after another: `local`; `cloud` (the cloud list on the local E2E database);
  `cloud-neon` (the 9 files of `e2e/neonSpecs.ts` on the Neon test branch); `pwa`. It runs
  every row even after a failure, prints a summary, exits non-zero if any row failed,
  writes `playwright-report/<row>` and keeps `e2e-results/<project>.json` and
  `e2e-results/test-results-<project>/`. A `--reporter=…` argument turns the JSON times off.
- **Checkpoint gate:** `pnpm test:e2e:all:neon` (the whole cloud list on Neon), before each
  checkpoint release (section 15 of
  `docs/global/backend/2026-11-17-deploy-runbook-households-h4.md`). `cloud` green on the
  local database is not Neon green.
- The full gate needs the local E2E database, migrated: run
  `pnpm --filter server e2e:db:migrate` after every new migration (`e2e/CLAUDE.md`, *The
  local E2E database*).
- **A PR into `develop` does not run the whole suite.** Its final phase runs the spec files
  of the areas it touched, by path, plus `a11y.spec.ts` when it changed UI: `local`, and
  `cloud` for files in the cloud list.
- **E2E is a heavy run: start it through the lock** (`pnpm gate:e2e <paths> --project=local`,
  `pnpm gate:e2e:all`). Only one E2E run can happen per machine: the four ports and the
  cloud test databases are shared by all worktrees (`e2e/CLAUDE.md`). The lock replaces
  checking the ports by hand.
- **Do not run the bare `pnpm test:e2e` as a gate.** It runs all projects at once, starves
  the machine and reports failures nobody caused. Run one project per invocation.
  `--workers=N` does nothing (`workers: 1`, `fullyParallel: false`).
- A `--project` run starts only that project's servers (`local` → `5175`; `cloud` → `5174`
  + `4001`; `pwa` → `5176` after a build). No `--project`, `--ui`/`--debug` or a glob
  starts all four.
- **Copy `test-results/` aside BEFORE you re-run anything.** The error text lives there,
  not in `playwright-report/`, and the next run deletes it. To call a failure a phantom
  you need three proofs: it passes alone; the failing set moves between runs on the same
  commit; the error was a timeout or a connection error, not an assertion. Say which proof
  is missing.
- `Test timeout of 30000ms exceeded` can mean a starved machine OR a test that needs more
  time. Re-run the file alone at low load and time it. Raise the timeout on that one test
  only (`test.setTimeout`).
- **Never narrow the run with `--grep`.** It matches one joined string (project, path from
  `e2e/tests/`, describe titles, test title), so an area word silently drops whole spec
  files. Pass spec paths as positional arguments, and check the selection with `--list`:

```bash
pnpm test:e2e e2e/tests/shopping.spec.ts e2e/tests/a11y.spec.ts   # full paths
pnpm test:e2e shopping a11y                                       # path substrings
pnpm test:e2e <your filters> --list | sed -nE 's/.*› ([^:]+):.*/\1/p' | sort | uniq -c
```

- Always include `a11y.spec.ts` when UI changed.
- **Pick the spec FILES from what you touched, not from route names** (`ls e2e/tests/
  e2e/tests/settings/`). When pantry group views are touched, include `shelves`,
  `vendors-group` and `recipes-group`.
- E2E failures in the final phase are a hard stop: fix before finishing the branch, and do
  not push until all E2E tests pass.

**Applies to:** all implementation workflows and any session where code changes are made, regardless of whether a formal plan exists.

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

### Human Code Changes

When the user asks the AI agent to commit code they wrote manually (e.g. "commit my changes", "commit this"):

1. Run `git diff HEAD` to review exactly what changed (staged and unstaged combined)
2. For each modified component or behavior: check if tests exist and are up to date — add or update tests as needed
3. For each modified component: check if Storybook stories exist and are up to date — add or update stories as needed
4. Update `CLAUDE.md` and inline comments if architecture or patterns changed
5. Apply the **Commit Splitting** rule — survey all staged changes and split into one commit per logical concern. Tests and stories for a feature go in the same commit as the feature code.

Human code changes receive the same completeness audit as agent-authored changes. There is no "just commit it" shortcut.

**Exceptions:** Changes to non-code files only (docs, config, assets) do not require a test/Storybook audit.

### CSS Variable Renames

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

### Brainstorming Logs

Create a brainstorming log when brainstorming leads to implementation/design decisions. Location: same folder as the design doc (`docs/global/<area>/` or `docs/features/<area>/`). Naming: `YYYY-MM-DD-brainstorming-<topic>.md`. Content: questions asked, user answers, final decision, rationale.

### Implementation Plans

Plans live in the **same folder as their design doc** — `docs/features/<area>/` or `docs/global/<area>/`. Naming: `YYYY-MM-DD-<topic>-plan.md` (e.g. `2026-04-02-expiration-mode-plan.md`).

**Never `docs/superpowers/plans/`.** The `writing-plans` skill defaults there; override it every time. This project keeps all artifacts for a feature — brainstorming log, design doc, plan — together by feature area.

### Workflow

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

> **Full text:** `docs/global/testing/2026-12-06-test-discipline-history.md`: the incidents
> behind each rule, and what each shared Prisma fake models.

A green test does **not** prove the test would catch a regression. Before claiming a
behaviour is covered:

1. Delete or invert that behaviour in the **source**.
2. Re-run the test. It must go **RED**.
3. Restore, and confirm green again.

If the test stays green, fix the test. **Report which mutations you ran and that each went
red.** Name the exact branch you mutated. A negative control may stay green: say so, and do
not count it as coverage.

- **The failure is almost always the fixture.** Every location-scoped test needs a fixture
  stocked only at *another* location. A delete needs something to delete.
- **The loading state can satisfy an absence or a zero count.** Assert something PRESENT
  first, or read the state back from the backend (`e2e/helpers/stockReadback.ts`). No fixed
  `page.waitForTimeout`. Use `expect.poll` for a readback after a click.
- Assert the mechanism, not only the end result. Prefer a locator that still resolves when
  the behaviour is broken. Check the rows do not tie under the sort or filter you test.
- **Never undo a mutation with `git checkout -- <file>` or `git stash` while the branch has
  uncommitted work.** Commit first, or copy the green file aside and restore from the copy.
- **`vi.clearAllMocks()` leaves a queued `…Once` stub in place.** Use `vi.resetAllMocks()`,
  unless the file arms a mock value at module scope.
- **A per-file `vi.mock('@/generated/graphql', …)` REPLACES the factory in
  `src/test/setup.ts`.** It does not add to it.
- **A test double models the constraint, not the happy path.** Use the shared fakes in
  `apps/server/src/test/` (`ownedRowFake`, `cartFake`, `stockFake`, `inventoryLogFake`,
  `shoppingFake`, `householdFake`, `userFake`, …) and `runInTransaction`
  (`stockFake.ts`, callback form only). Do not write a second copy.
- **No unit test runs the resolvers against real SQL.** Only cloud E2E does, for the files in
  `CLOUD_SPECS` (`e2e/playwright.config.ts`). A transactional resolver that no cloud spec
  reaches needs a manual smoke test.
- Two people in one cloud household: `addHouseholdMember` (`e2e/helpers/cloudUsers.ts`),
  called BEFORE the member sends any request (else 409). Two browsers: `newUserContext`
  (`e2e/helpers/userContext.ts`). GraphQL as another user: `makeGql(request, userId)`.

### `lint-staged` Can Silently Revert Your Fix Inside Its Own Commit

`.husky` runs `lint-staged`, which runs `pnpm --filter web check --write --unsafe` on every
staged `.ts`/`.tsx` file. **That rewrites your code after you staged it and before it is
committed.** It once removed a needed `useEffect` dependency from the commit that claimed to
add it. **After committing, verify with `git show`, not `git status`:**

```bash
git show <sha> -- path/to/file.ts | grep 'the line you added'
```

The fix there was to read the value inside the effect body, so Biome no longer wants to
remove it. This failure looks exactly like an agent claiming a change it never made. It is
not. (Full story: the test discipline history doc.)

### Explanatory Comments Are Claims, Not Facts

**Treat any explanatory code comment or agent self-report as unverified until you run the
thing it describes.** When you write a comment asserting *why* something behaves as it does,
verify it first. When you read one, do not trust it as evidence. (Twelve false comments were
caught across the unified-item-search PRs; see the test discipline history doc.)

### A11y Testing

> History of the WCAG filter fix (2026-10-11) and the rule-set measurements: the test
> discipline history doc.

- **Biome lint (`pnpm lint`):** 37 a11y rules in `apps/web/biome.json`.
- **axe-playwright (`e2e/tests/a11y.spec.ts`):** runtime checks at WCAG AA (`wcag2a`,
  `wcag2aa`, `wcag21aa`, `wcag22aa`). Light pages, detail pages, dark mode (set through
  `page.addInitScript(() => localStorage.setItem('theme-preference', 'dark'))`), a mobile
  viewport (390×844) and the offline banner. The 2 `offline banner a11y` tests run only in
  `pwa` (a describe-level `test.skip`; a body-level skip runs too late for the top-level
  `beforeEach`). Run it by path:
  `pnpm test:e2e a11y.spec.ts`.
- When adding a new page/route, add a corresponding test to `e2e/tests/a11y.spec.ts` for both light and dark mode.
- The rule set lives in `WCAG_AA_TAGS` in `e2e/helpers/axe.ts`. It feeds `AXE_RUN_OPTIONS`
  (bare, for `getViolations`) and `AXE_OPTIONS` (nested as `axeOptions`, for `checkA11y`;
  at the top level axe-playwright drops it). **To widen the gate, add `'best-practice'` to
  `WCAG_AA_TAGS`.**
- `a11y.spec.ts` does not run in `cloud`. Cloud-only scans use `e2e/helpers/axe.ts`
  directly; dialog scans use `checkDialogA11y`.

### E2E Test Format

E2E tests use Playwright. The `e2e/` directory lives at the **monorepo root** (not inside `apps/web/`) because e2e tests cover the full stack. Test files live in `e2e/tests/`, page objects in `e2e/pages/`, config at `e2e/playwright.config.ts`.

> **Before running E2E, read `e2e/CLAUDE.md`** — port collisions across worktrees, a stale `generated/graphql.ts`, and the shared cloud dev database each produce failures that look like code regressions and are not.

**Page objects** — one class per page, encapsulating selectors and actions. Include a comment on each method citing the aria-label string and source file location:

```ts
// e2e/pages/CookingPage.ts
export class CookingPage {
  constructor(readonly page: Page) {}

  async navigateTo() { await this.page.goto('/cooking') }

  async checkRecipe(name: string) {
    // Recipe checkbox: aria-label={recipe.name}, role="checkbox" (src/routes/cooking.tsx:438)
    // Use getByRole to avoid strict-mode conflict with the "Expand {name}" button
    await this.page.getByRole('checkbox', { name }).click()
  }
}
```

**Test setup** — two strategies:

1. **UI-driven** (default): Navigate through the app to create test data. Use for simple setup (1–5 steps).
2. **`page.evaluate()` seeding**: Seed IndexedDB directly for complex multi-entity setup. Navigate to `/` first so Dexie initialises the schema, then open `indexedDB.open('Player1Inventory')` and use `readwrite` transactions. Use when UI setup would require 10+ steps (e.g. creating items + linking them to a recipe).

**Always resolve a seed write on `tx.oncomplete`, never on `request.onsuccess`.** `IDBRequest`'s success event fires while the transaction is still open, so a helper that resolves there reports success for a write that has not committed — and the navigation which follows every seed destroys the document, aborting the open transaction and silently discarding those rows. The page then renders an empty state and the test fails much later, as an unexplained locator timeout, only on slow runs. Reject on `tx.onerror` and `tx.onabort` too:

```ts
await new Promise<void>((resolve, reject) => {
  const tx = db.transaction(store, 'readwrite')
  for (const row of rows) tx.objectStore(store).put(row)
  tx.oncomplete = () => resolve()
  tx.onerror = () => reject(tx.error)
  tx.onabort = () => reject(tx.error)
})
```

**`afterEach` teardown** — always clear IndexedDB, localStorage, and sessionStorage. See the root `e2e/tests/shopping.spec.ts` or `e2e/tests/cooking.spec.ts` for the canonical teardown block. **The cloud cleanup is NOT in `afterEach`** (since E2E speed plan task S.3): each cloud test calls `cleanupCloudData` once, in `beforeEach`, with every user it uses. See `e2e/CLAUDE.md`, *Every cloud spec uses `cleanupCloudData`*.

**Test naming** — same "user can ..." convention with Given-When-Then comments as unit tests.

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
- After you create the PR, attach it to the milestone that fits, if any, by NUMBER.
  `gh milestone` does not exist and `gh pr edit --milestone` does not work here:

```bash
gh api repos/OWNER/REPO/milestones | grep -E '"title"|"number"'
gh api repos/OWNER/REPO/issues/PR_NUMBER --method PATCH --field milestone=MILESTONE_NUMBER
```
