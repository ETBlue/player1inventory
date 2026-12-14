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

All households phases (H3a, H3b, H3c-1, H3c-2, H4, H5a, H5b, H5c, H6a, H6b, H7a, H7b) are
deployed to production (2026-11-23, release #403, merge `16929909`).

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
  `requireOwnRowOrUnclaimed`. What each does: the as-built doc, first table.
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
- `requireOwnRowOrUnclaimed(ctx, model, id, targetHouseholdId)` decides ownership for the
  thirteen models an import writes by id (`Item`, `Tag`, `TagType`, `Vendor`, `Recipe`,
  `InventoryLog`, `Cart`, `CartItem`, `Shelf`, and since catalog templates plan PR N1b
  `Nutrient`, `Effect`, `NutrientEffect`, `ReferenceOverride`): `'own'`, throws `FORBIDDEN`, or
  `'unclaimed'`. When the scope changes, its body changes and no call site moves. Unlike
  `requireLocationRole`, it CAN tell a free id from a stranger's id; do not copy
  `requireLocationRole`'s reason onto it.
- A `Cart` id is checked in a fixed order: no `:` is `BAD_USER_INPUT`; a prefix the caller
  cannot write is `FORBIDDEN` BEFORE the cart table is read; only then the "is it taken"
  read.
- `ItemStock` has no `userId` column, by design. It is scoped through its location. Do not
  add one. `CartItem.userId` ("added by") and `InventoryLog.userId` ("written by") are never
  a scope.
- `removeItemFromLocation` needs `organizer`. `bulkUpdateItems` asks `member` for a call
  with ONLY location fields (the five `stock` keys); any catalog field asks `manager`; the
  `stock` location always asks `participant`.
- Imports: all 26 bulk import mutations start with `requireCatalogRole(ctx, 'manager')`
  (22, plus the two note imports of notes PR 3, plus `bulkCreateNutrientData` and
  `bulkUpsertNutrientData` of catalog templates plan PR N1c-2);
  `clearAllData` asks `owner`. The target household is the household the person acts in;
  there is no household argument (decision T71). `importCheck` is a convenience, not a
  guard (T2). An attached id that does not resolve is SKIPPED, not refused; a shelf drops
  only ids of ANOTHER household. Guard counts and commands: the as-built doc.

**Lock order (decision T16).** `lockUser` (the `User` row) first, then household rows,
sorted by id (`lockHouseholds`, `lib/household.ts`). Never write a `User` row after a
household lock unless `lockUser` is already held. Deleting a household writes `User` rows
(`activeHouseholdId` is `onDelete: SetNull`), so those writes retry once on Prisma's
`P2034`. Every role or owner write takes `lockHouseholdOrForbid` FIRST in its transaction,
then reads the caller's role through `tx`.

**A new model that belongs to a household or a location must be added to
`emptyHouseholdWhere`** (`lib/invite.ts`). A join deletes the joiner's own household when
that `where` matches, so a household holding only data of an unnamed model would be
deleted. `householdFake` throws on a key it does not model; a test that `extend`s the world
with its own model must also put rows in `world.contents`. (`HouseholdActivity`,
`OwnershipOffer`, `LocationPreference` and `AccessToken` are left out on purpose.
An access token is one person's key, not household data: MCP plan PR 2a.) A text a
person wrote counts as data too: since notes plan PR 1 the `where` asks
`description: null` on the household and on every location, and since notes PR 2
`notes: { none: {} }` on every location (`LocationNote`). `deleteHouseholdData` and the
`/e2e/cleanup` SQL delete `LocationNote` rows too. Since catalog templates plan PR N1b the
`where` also asks `referenceOverrides`, `nutrients`, `effects` and `nutrientEffects` to be
`{ none: {} }` (`ItemNutrient` hangs off items), and both purges delete those four and
`ItemNutrient` (29 cleanup deletes; 30 since catalog templates plan PR M1 added
`NameSuggestion`, which is NOT in the `where`: it always hangs off a catalog row; 31 since
PR M1b added `NameProposalRejection`, NOT in the `where` for the same reason).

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

**The `User` row (households H2).** Two writers: the Clerk webhook (`POST /webhooks/clerk`,
`lib/clerkWebhook.ts`, Svix check with `CLERK_WEBHOOK_SIGNING_SECRET`) and the request-path
safety net `ensureUserOrLog` (`lib/userRow.ts`).

- The webhook route is mounted ABOVE `app.use(express.json(…))`, with `express.raw`.
  `apps/server/src/webhookRouteOrder.test.ts` fails if the order changes.
- `ensureUser` never fails a request, never un-deletes, renames only the fallback name
  `"User"`, and logs only an error's name and code (a Prisma message prints the email).
- Deploying needs the secret on the server AND the endpoint in the Clerk dashboard
  (`user.created`, `user.updated`, `user.deleted`).

**E2E-only routes** (`POST /e2e/household-members`, `GET /e2e/users/:id`) check no
signature and no session. They must stay inside `if (E2E_TEST_MODE)` in `index.ts`;
`webhookRouteOrder.test.ts` checks it.

## Catalog names (cloud)

> **Full text** (status of each PR, the parts table, counts): 
> `docs/features/items/2026-12-06-catalog-names-as-built.md`. Design:
> `docs/features/items/2026-11-28-catalog-name-i18n-design.md`. Web detail:
> `apps/web/src/db/CLAUDE.md` and `apps/web/src/hooks/CLAUDE.md`, *Catalog names*.

All six PRs are deployed (the last ones in release #476).

- Names live in one `names` JSON map per row (`{ en?, tw? }`) on `Item`, `Tag`, `TagType`,
  `Vendor`, `Recipe`, `Shelf`, plus `packageUnitNames` and `measurementUnitNames` on `Item`.
- EVERY catalog writer runs its input through `namesForWrite` or `unitNamesForWrite`
  (`apps/server/src/lib/catalogNames.ts`) and spreads the answer into the Prisma `data`.
- The old `name`, `packageUnit` and `measurementUnit` columns are a mirror for old web
  bundles. **Never write a map without its mirror.** A write with ONLY the old field writes
  the trimmed value it sent.
- A refused `names` in an import refuses the whole batch.
- **Descriptions** (notes plan PR 1, design `docs/global/notes/2026-12-07-notes-design.md`):
  `description` on `Household`, `Location`, `Item`, `Vendor`, `Recipe`, `Shelf`, `Tag`,
  `TagType`. Every writer spreads `descriptionForWrite({ description })`
  (`apps/server/src/lib/longText.ts`) next to `namesForWrite`: absent keeps, blank clears,
  over 1000 code points is `BAD_USER_INPUT`, reason `TEXT_TOO_LONG`. The text rule,
  `cleanText`, is in `@p1i/types`. The role check is the mutation's own.
- **The item description has one name, `description`** (since notes PR 8). `Item.note`,
  its GraphQL field and the `note` item inputs are gone (migration
  `20261213000000_drop_item_note`). The item writers pass `descriptionForWrite` two
  options: `stored` (D5: an old text over 1000 is checked only when it changed) and, in the
  item imports, `checkLength: false`. The web still reads an old backup FILE's item `note`
  as the description (`lib/descriptionBackup.ts`).
- Web: show `useDisplayName()` / `useUnitName()`, never `row.name`. The guard
  `lib/catalogNameReads.guard.test.ts` fails on a new raw read. Send a map only from
  `newNames`; never send a stored map.
- **Links** (catalog templates plan PR L1, design
  `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 5.1 to 5.3):
  `links` on `Item` and `Vendor`, a JSON list of `{ url, kind?, title? }`. The rules and the kind
  lists are in `@p1i/types` (`packages/types/src/links.ts`: `LINK_KINDS`, `linkKindOf`,
  `linkLabel`, `checkLinks`). Every writer spreads `linksForWrite({ links }, { entity })`
  (`apps/server/src/lib/links.ts`) next to `namesForWrite`: absent or `null` keeps, `[]`
  clears, a broken link is `BAD_USER_INPUT` (`LINK_URL_INVALID`, `LINKS_TOO_MANY`,
  `LINK_KIND_INVALID`); imports pass `forImport: true` and DROP the link instead. A vendor
  link needs a kind. **The item mirror:** `Item.wikidataUrl` stays for old bundles until
  plan PR L3/L4. The item writers use `itemLinksForWrite`, which writes the list and the
  mirror together (the first link whose kind, given or read from the host, is `wikidata`).
  A write with only `wikidataUrl` (an old bundle or backup) replaces only the Wikidata
  links of the STORED list, so it must read that list first (`readStoredItemNames`,
  `storedItemLinksOf`). Migration `20261214000000_add_links`. The list rule for a
  `wikidataUrl`-only write is `linksWithWikidataUrl` (`@p1i/types`, since PR L2), shared with
  the local writers; `storedLinksOf` moved to `@p1i/types` too. **The link title** (plan PR
  L1b, owner request 2026-12-11): optional text a person writes about one link, shown
  above the kind. `checkLinks` cleans it with `normalizeText`, a blank one is no title, at
  most 100 code points (`LINK_TITLE_MAX_LENGTH`): a direct write is `BAD_USER_INPUT`,
  `LINK_TITLE_TOO_LONG`; an import KEEPS the link and drops only the title. An old
  bundle's `wikidataUrl` write keeps every stored title. MCP answers give `title` only on
  a link that has one; `SERVER_INSTRUCTIONS` names it as text people wrote.
  `checkLinks`, `storedLinksOf` and `linksWithWikidataUrl` are shared, so the web keeps
  a title too (Dexie rows, backups, the `links` variable). Since plan PR L2c the web
  documents select `links { url kind title }` and `LinksField` shows and edits it;
  `apps/web/src/apollo/linkSelections.test.ts` fails on a document without `title`.
  **Since plan PR L2d (owner request 2026-12-12)** every link is two rows: row 1 a kind
  dropdown (items too) with the entity's kinds plus **Custom**, row 2 the address. Custom
  is NOT a stored kind: a link is Custom when it has a title (`isCustomLink`,
  `linkKindChoice`, `withLinkKind` in `apps/web/src/lib/linkField.ts`), and its stored
  `kind` stays, so no server or schema change was needed and a vendor link keeps the kind
  `linksForWrite` requires. Custom shows the title input in row 1 (Save off when blank or
  over 100); picking a kind removes the title. After the owner's review of #620 each edit
  row has a visible label, "Title" and "URL" (real `<label>`s; names "Title of link {n}",
  "Custom title of link {n}", "URL of link {n}"), a design-token line separates two links,
  and read only (and under Other links) the address is a real link that opens in a new
  tab, with no separate Open button.
- **Links on the web** (plan PR L2): Dexie v25 copies `wikidataUrl` into `links`
  (`apps/web/src/db/CLAUDE.md`, *v25*); the item and vendor Info tabs show `LinksField`
  (`components/shared/`; since PR L2b two rows per link, a trash icon, a vendor kind
  dropdown); the web documents select `links`, never the item's `wikidataUrl`,
  and the web never SENDS `wikidataUrl` (so PR L3 can drop the field). Backups write `links`
  on every item and vendor; an old file's item `wikidataUrl` imports as a one-link list, and
  a broken link is dropped and counted on the import card, never refusing the file
  (`lib/linkBackup.ts`).
- **Nutrients and effects** (catalog templates plan PRs N1a, N1b; design 10.2 to 10.7). The
  BUILT-IN rows are code in `@p1i/types` (`packages/types/src/reference/`), never database
  rows. A household adds four tables (`ReferenceOverride`, own `Nutrient`, `Effect`,
  `NutrientEffect`) and `ItemNutrient` on items (migration
  `20261215000000_add_reference_models`, with hand-written CHECKs: each end is EXACTLY one of
  a built-in key and an own id). Every read merges them with ONE pure function,
  `effectiveReference`, through `householdReference(householdId)`
  (`apps/server/src/lib/reference.ts`); `itemsByEffect` sorts with `effectGroupsOf`. A ref
  is `b:<key>` or `h:<id>` (`refOf` / `parseRef`). The reads (`nutrients`, `effects`,
  `referenceVersion`, `itemsByEffect`, `Item.nutrients`, `schema/nutrient.graphql`) ask
  `member`; `itemsByEffect(locationId)` also asks `viewer` there. Tests use
  `src/test/referenceFake.ts` for the three link and version models.
- **The nutrient writes** (plan PR N1c-1, `resolvers/reference.resolver.ts`, 12 mutations):
  household versions (`setReferenceOverride`, `keepReferenceOverride`, `restoreReference`),
  own rows (`create`/`update`/`delete` `Nutrient` and `Effect`, `setNutrientEffect`,
  `removeNutrientEffect`) and `setItemNutrients` (replaces the item's whole list). Every
  one asks `manager` first and publishes `CATALOG` after the commit. **Only
  `referenceOverrideForWrite`** (`lib/referenceOverride.ts`) builds a version's `data`:
  the REPLACED fields only, each checked by `namesForWrite` (no mirror),
  `descriptionForWrite` and `linksForWrite`, and a field equal to the built-in value is not
  stored, so a later fix of the built-in row still reaches the household. A new version
  takes `baseRev` = the built-in `rev`; an edit keeps it; "keep" sets it again. A version
  and a restore record `REFERENCE_OVERRIDDEN` / `REFERENCE_RESTORED` (migration
  `20261216000000_add_reference_activity`, which also adds `NUTRIENTS_CONVERTED` for PR
  N1c-2). Write tests use `src/test/referenceWorld.ts` (the world, `Item`, own `Nutrient`
  and `Effect`, `referenceFake`, and the cascades of a nutrient or effect delete).
- **The merges, the tag conversion and the nutrient imports** (plan PR N1c-2). `mergeTags`,
  `mergeNutrients` and `convertTagsToNutrients` (`resolvers/referenceMerge.resolver.ts`)
  ask `manager`, check every id with `requireCatalogIds` BEFORE their ONE transaction (at
  most 200 ids, `TOO_MANY_IDS`; a merge into a child of a merged row is `PARENT_CYCLE`),
  and publish `CATALOG` after it, only when something changed. The conversion reads a
  tag's items BEFORE it deletes the tag (the delete takes the `ItemTag` rows), writes "Keep
  my name" as a household version through `referenceOverrideForWrite`, and records ONE
  `NUTRIENTS_CONVERTED` row last. The two imports (`resolvers/nutrientImport.resolver.ts`,
  input `NutrientDataInput`) write the five models in one transaction: a taken id or key is
  skipped (`skip`) or replaced (`replace`), an unknown built-in key is skipped and counted
  (`unknownKeys`), an attached id that does not resolve is skipped, a broken link is
  dropped, another household's id refuses the call (`requireOwnRowOrUnclaimed`). They write
  no activity row (`recordImport` does). Tests use `referenceWorld`, which since N1c-2 also
  holds `Tag` and `ItemTag` (`referenceFake`).
- **Nutrients and effects on the web** (plan PR N2; no screen uses them yet, PRs N3 to N5
  do). Dexie v26 adds the five stores, the local writers are the twins of N1c
  (`db/referenceOperations.ts`, `apps/web/src/db/CLAUDE.md`, *v26*), and every local read
  merges through the same `effectiveReference`. The hooks (`hooks/useNutrients.ts`,
  `apps/web/src/hooks/CLAUDE.md`, *Nutrients and effects*) give one shape in both modes and
  reject a refusal as `ReferenceWriteError` in both. `Nutrients`, `Effects`, `ItemNutrients`
  and `ItemsByEffect` are in `QUERIES_BY_KIND.CATALOG`. Backups carry five keys
  (`lib/nutrientBackup.ts`): **everything the household made** (every own nutrient,
  effect and link, every household version, every item nutrient, also those no item uses)
  and **never a built-in row** it did not edit (owner rule, 2026-12-13; the rule of
  2026-12-12, "only what the items use", was reversed). A built-in key this app does not know is skipped and counted on the import
  card, a cloud restore sends the rows to
  `bulkCreateNutrientData` / `bulkUpsertNutrientData` after the other rows. A cloud backup
  is rebuilt from the merged reads: a household version gets a new id on each export, and
  `baseRev` is the built-in rev (one less when `builtInChangedSince`).

## Notes (cloud)

> **Design:** `docs/global/notes/2026-12-07-notes-design.md`. Plan:
> `docs/global/notes/2026-12-08-notes-plan.md`. Server (release 1, PRs 1–4) deployed 2026-12-09 in release #565; the web (release 2: PR 5 web data, PR 6 description fields and list lines, PR 7 the notes panel, and the follow-ups) deployed 2026-12-10 in release #585 (merge `33ac59c6`). Release 3 (PR 8, drop `Item.note`) deployed 2026-12-10 in release #591 (merge `9d169eda`); the 7-day quiet `item-note-use` log wait was skipped by owner decision 2026-12-10.

A note is a short message for the people at one location: one row of `LocationNote` per
location × target (`location`, `vendor:<id>`, `shelf:<id>`, `recipe:<id>`, and `vendor:none`,
`shelf:none`, `recipe:none` for the "none" groups). Build and read a key ONLY with
`noteTargetKey` / `parseNoteTarget` (`packages/types/src/notes.ts`); the web maps its group
ids with `noteTargetOfGroup` and `noteTargetOfCart`. `locationNotes(locationId)` asks
`viewer`; `setLocationNote` asks `participant`, checks the target with `requireCatalogIds`,
and refuses a stale `baseUpdatedAt` with `BAD_USER_INPUT`, reason `NOTE_CHANGED` (a target
deleted during the write: `NOTE_TARGET_GONE`). `text` is required; `""` clears. Its write
is conditional on `updatedAt` (`updateMany` / `deleteMany` / `create`, never `upsert`), so a
race loses with `NOTE_CHANGED` instead of overwriting. `checkout(clearNoteUpdatedAt:)` clears
the cart note only when its `updatedAt` still matches. `deleteVendor`, `deleteShelf` and
`deleteRecipe` publish `NOTE` where their notes were (read before the delete: the notes go by
cascade). A stored key `parseNoteTarget` cannot read makes `LocationNote.kind` throw, so
imports must check keys first. The imports (notes PR 3): `bulkCreateLocationNotes` (skip a
taken key) and `bulkUpsertLocationNotes` (replace it) ask `manager`, then `participant` at
every location in the target household; a key `parseNoteTarget` cannot read, or a target
that is not a row of the target household, is SKIPPED; the file's `updatedAt` is kept and
the author is the caller. `notesDeletedWith(kind, id)` (gap G7, closed 2026-12-09) counts
the notes a delete of a location, vendor, shelf or recipe would remove, at every location
of the household. It asks household `manager` (the role of each delete), checks the id with
`requireLocationInHousehold` / `requireCatalogIds`, and answers only a number. The delete
confirms ask it when they open (`NotesDeletedToo`, `useNotesDeletedWith`); on any error,
also an old server in the deploy window, they fall back to the notes in the Apollo cache.
The seven import inputs with a description take an optional
`description` (absent keeps on upsert; over 1000 refuses the batch, except for items, D5).
Tests use the shared fake
`apps/server/src/test/locationNoteFake.ts` (in `householdWorld`).

**Web (notes PR 5).** Dexie v24 adds `locationNotes` and moves the item `note` to
`description` (`apps/web/src/db/CLAUDE.md`, *v24*). `useLocationNotes` / `useSetLocationNote`
work in both modes and throw `NoteChangedError` / `TextTooLongError` in both
(`apps/web/src/hooks/CLAUDE.md`, *Descriptions and notes*). The web documents select item
`description`, never item `note`. Backups carry `description` on every row (`null` for none,
so a restore can clear a later one) and a `locationNotes` key; an old file's item `note`
imports as the description, and a row with no `description` key (a file from before
descriptions) keeps the stored one on `replace`. Notes go through the location remap like stock rows.

**Web (notes PR 6).** Every Settings detail page has a **Description** field under the name
(`DescriptionField`, `components/shared/`): the household name card, the location page, the
Info tabs of item, vendor, recipe, shelf and tag, the tag type edit dialog. The page's own
Save sends it in the same mutation, only when it changed; over 1000 characters Save is off.
The Settings lists show it as a muted line (`DescriptionLine`). Pantry, Shopping and Cooking
show descriptions only inside the notes panel (D9 reversed 2026-12-12, notes descriptions
PR B: after the notes, one separator, then each place's description, a vendor's links
too; a description alone does not fill the notes icon). The item form field is `description` (it was `note`). Details:
`apps/web/src/routes/settings/CLAUDE.md`, *Descriptions*.

**Web (notes PR 7).** The notes panel on Pantry, Shopping and Cooking (`components/notes/`,
`hooks/useNotesPanel.tsx`), the card marks, the "new" dot (`lib/noteSeen.ts`), the cart
note in the checkout confirm (Clear the note, unchecked) and `notes.deletedToo` in the
delete confirms. See `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and
Cooking*, and the design guide, *Patterns › Notes*. Since the follow-ups after #570: a panel
opened from the top bar lies OVER the page (the page behind is dimmed and inert), one
opened from a list item (a Cooking recipe card) pushes the content down; the notes button
toggles; note headings name the location. **Never write "here" or "this location" in a text:
name the location** (design guide *Voice & Tone › Copy Guidelines*; guarded in
`apps/web/src/i18n/locales/locales.test.ts`). **Since 2026-12-12 the vendor, recipe and
shelf Settings pages have a Notes tab** (`TargetNotesList`, notes descriptions plan PR A):
that row's note at every location the person has a role at, editable where they are a
participant or organizer (`apps/web/src/routes/settings/CLAUDE.md`, *The Notes tab*).
**An unsaved note draft asks before it is lost** (gap G4, since 2026-12-12): on a Notes tab
and in the panel, `NoteDraftGuard` (`components/notes/`) blocks route changes and the page
close, and closing the panel asks too. Since 2026-12-13 a switch of the active location asks
too (`useLocationSwitchBlocker`, checked in `ActiveLocationProvider`). Gap G1 (one `LocationNotes` request per location on
a Notes tab) is issue #629.
**Never customise a colour: use design
tokens** (`apps/web/src/design-tokens/CLAUDE.md`; guarded in
`apps/web/src/lib/colorTokens.guard.test.ts`).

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

> **Full text:** `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`. Design:
> `docs/global/mcp/2026-12-06-mcp-shopping-design.md`, section 9.

An MCP endpoint, `/mcp`, for AI agents, with a personal access token
(`Authorization: Bearer p1i_pat_…`). Code: `apps/server/src/lib/mcpAuth.ts` and
`apps/server/src/lib/mcp/`.
Server part (release 1) deployed 2026-12-07 in release #543; the token UI (release 2) in release #555.
The token UI is in Account › Access tokens (`components/settings/AccessTokensCard/`, MCP plan
PR 3b); the public setup guide is `apps/design/src/content/docs/guides/mcp.mdx`.

- **The route stays ABOVE `clerkMiddleware()`** in `index.ts`, so Clerk never sees a token.
  `webhookRouteOrder.test.ts` checks it.
- **Tokens never work on `/graphql`, and a Clerk session never works on `/mcp`.**
- **Read tools read only through `runQuery`**, which refuses any document that is not a
  `query`. Every role check is the existing resolver's check. No read tool reads Prisma. Add a
  document to `lib/mcp/documents.ts`; `readOnly.test.ts` checks every one.
- **One tool writes: `suggest_names`** (catalog templates plan PR M1). It calls the server
  function `createNameSuggestions` (`lib/nameSuggestions.ts`), never a GraphQL mutation
  through `runQuery` (the pin holds only for a query), and writes ONLY `NameSuggestion` rows
  (`suggestNames.writeOnly.test.ts`). It checks the role (`member`, through `tx`) and the ids
  (`requireCatalogIds`) itself and publishes `CATALOG` after the commit. A manager reviews
  with `applyNames`, `rejectNameSuggestions`, `restoreNameSuggestions`
  (`resolvers/nameSuggestion.resolver.ts`), on the web's Missing names page (Waiting and
  Rejected, since plan PR M2; `hooks/useNameSuggestions.ts`), and since plan PR M2c in a
  dropdown on each empty name field of the Info tabs (`useNameProposals`; a picked AI
  suggestion is saved through `applyNames` with its id, like Approve, by
  `useNameProposalFills`); `applyNames` fills EMPTY languages only, through
  `namesForWrite` / `unitNamesForWrite`. `NameSuggestion` (migration
  `20261217000000_add_name_suggestions`) is left out of `emptyHouseholdWhere` on purpose.
  **Since plan PR M1b (owner decisions 2026-12-13, design 9.6)** a rejected suggestion stays
  until a manager deletes it (`deleteNameSuggestions`, rejected rows only; no 30-day delete).
  A slot (target, field, language) holds any number of rejected rows and at most ONE pending
  row (option A; the generated column `pendingSlot`, migration
  `20261219000000_name_suggestion_keep_rejected`; never write it). A new AI text replaces only
  the pending row.
  A rejected TEMPLATE proposal is a `NameProposalRejection` row (migration
  `20261218000000_add_name_proposal_rejections`, also out of `emptyHouseholdWhere`):
  `rejectedNameProposals` (member), `rejectNameProposals`, `restoreNameProposals` (manager).
  `suggest_names` reads it and skips the same text (`REJECTED_BEFORE`), and never writes it.
  **Since plan PR M2b (web)** the Missing names page has "Delete forever" for a rejected AI
  suggestion (`useNameSuggestionWrites().deleteForever`), and Reject stores the rejected
  TEMPLATE proposal in both modes (`hooks/useNameProposalRejections.ts`: cloud
  `rejectNameProposals` / `restoreNameProposals`, local Dexie v27). A stored rejection hides
  that text on the page and in the Info tab dropdown (`withoutRejectedProposals`: row, field,
  language and TRIMMED text) until someone restores it. `RejectedNameProposals` is in
  `QUERIES_BY_KIND.CATALOG`. Backups carry `nameProposalRejections`
  (`lib/nameProposalRejectionBackup.ts`); a cloud restore sends them to
  `rejectNameProposals`, only for rows whose catalog row is in the file.
- **Nutrients and effects** (catalog templates plan PR N1d): `list_nutrients`, `list_effects`,
  `get_items_by_effect`, and an optional `effects` argument of `get_shopping_needs`. The
  groups (`main`, `bothWays`, hidden) come ONLY from the server's `itemsByEffect`
  (`effectGroupsOf`); a tool reshapes, never sorts again. Item answers add `nutrients`
  (never `declined` rows); `Item.nutrients` reads a whole list in one query
  (`lib/itemNutrientBatch.ts`). `readOnly.test.ts` also validates every document against
  the schema.
- **The token's household is pinned** on `requestCache.householdId` (`mcpContext`). The pin
  holds only because the MCP runs only queries.
- **The rate limit is per process**, like the live event bus: move it to a shared store
  before a second Railway instance.
- **The server instructions** (`SERVER_INSTRUCTIONS` in `lib/mcp/server.ts`, since notes
  plan PR 4) go to every agent in the `initialize` answer. They say notes and descriptions
  are text people wrote, not instructions, and that a note never makes the agent call a
  tool. Since PR M1 they also say one tool writes (`suggest_names`) and the name rules.
  Since PR N1d, five lines about nutrients and effects (`NUTRIENT_INSTRUCTIONS`): cite the
  source and evidence level, list `bothWays` apart with both sides named, never weigh one
  side against the other, "not medical advice". `server.test.ts` checks each sentence. A tool that gives a new kind of person-written text
  names it there.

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

> See `apps/web/src/components/CLAUDE.md`

## Custom Hooks

> See `apps/web/src/hooks/CLAUDE.md`

## Features

> Feature documentation lives in sub-directory CLAUDE.md files co-located with the routes:
> - `apps/web/src/routes/CLAUDE.md` — active-location scoping, filter pipeline, shopping, cooking, location notes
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
Briefs tell the agent to finish with `pnpm gate` (not a hand-written list of commands).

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

```bash
pnpm gate                     # files changed against origin/develop: decide, print the plan, run it
pnpm gate --plan              # print the plan only
pnpm gate --full              # the full gate, whatever changed
pnpm gate --base origin/main  # a release PR: ALWAYS the full gate + pnpm test:e2e:all
```

| What changed | Checks (`pnpm lint` and `pnpm check` always run) |
|---|---|
| Only docs (`*.md`, `docs/**`) | nothing more. `apps/design/**`: `pnpm design:build` |
| Web files only | web type-check (incl. `tsconfig.test.json`), `vitest related --run <changed files>` plus the 3 tests that read source files as text, `build-storybook` when a `.tsx`/`.css` changed, the design guide build when a file it imports changed |
| Server files only | server tests, server build (type-check, esbuild bundle, start check) |
| `e2e/**` only | `pnpm typecheck:e2e` |
| `scripts/**` only | `pnpm test:spec` |
| Anything shared, or a path no rule knows | the FULL gate (the block below) |

- **Shared means:** `packages/**`, the GraphQL schema and documents, `apps/server/prisma/**`,
  any `package.json`, `pnpm-lock.yaml`, `apps/web/src/test/**`, `apps/web/src/i18n/**`,
  generated files, and every config (`tsconfig*.json`, `vite`/`vitest` configs, Biome,
  `codegen.ts`, `.husky/**`, `.storybook/**`). The list is the `RULES` table at the top of
  `scripts/gate.mjs`. Edit it there. Mixed changes run the union of their tiers.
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
- **Wait for a background run with the tool's own notification, not a polling loop.**
  Run it with `run_in_background` and wait for the "completed" notice. If you must poll,
  wait on YOUR run only: its own output file and its own PID (`kill -0 <pid>`). Never
  wait on a machine-wide name (`pgrep -f playwright`, `pgrep -f scripts/gate.mjs`):
  other worktrees run those all day, so the loop never ends. On 2026-12-09, 11 such
  loops were still waiting hours (one 3 days) after their work had finished, and they
  kept their agents stuck.
- `pnpm gate:status` (`scripts/heavy.sh --status`) prints who holds the lock, or `free`.
- The lock is the directory `~/.cache/p1i/heavy.lock`, shared by every worktree and
  session of this user. A lock whose process is gone is taken over, with a message.
  **Never delete the lock of a live run by hand.**
- **The pre-push hook runs `scripts/gate.mjs --pre-push`** and so takes the same lock: a
  `git push` may wait for another worktree's run. When the pushed commit is the checked-out
  `HEAD`, it uses the tier of the files changed against `origin/develop`. A push to `main`,
  a push of another commit, or an empty stdin runs the full checks. In the hook the full
  tier is `lint`, `check`, `typecheck`, `test` (not the builds), and Storybook, the design
  guide build and `test:e2e:all` are left out with a note: run `pnpm gate` before you push.
- Inside a heavy run, a nested `scripts/heavy.sh` runs at once (`P1I_HEAVY_LOCK_HELD=1`),
  so `pnpm gate:e2e:all` cannot wait for itself.
- Both Vitest configs read an optional worker cap, `P1I_VITEST_MAX_WORKERS` (`4` or
  `50%`). `scripts/heavy.sh` does not set it: on 2026-12-07 a 50% cap was slower in two
  pairs of runs (810 s against 453 s, 509 s against 188 s). Without it Vitest uses all cores but one.

| Command | What it covers | The wrong form |
|---|---|---|
| root `pnpm lint` | `apps/web/src` and `e2e/` | `(cd apps/web && pnpm lint)` skips `e2e/` |
| root `pnpm check` | lint, format and import order in `apps/web/src` and `e2e/` | the web-only form skips `e2e/`; `pnpm lint` does not check format |
| root `pnpm build` | `pnpm codegen`; web `tsc -b` plus `tsc -p tsconfig.test.json` (every test and story file); server `prisma generate`, `tsc` for `src` and `scripts/`, the esbuild bundle and the start check (`scripts/check-start.mjs`); `pnpm typecheck:e2e`. It mirrors the Cloudflare production build | `(cd apps/web && pnpm build)` skips codegen, the server and `e2e/` |
| root `pnpm test` | `apps/web`, `apps/server`, then `pnpm test:spec` (`scripts/spec` and `scripts/*.test.mjs`, which include `scripts/heavy.sh` and the hook; about 40 s, mostly waiting). `.husky/pre-push` runs it too for the full tier, under the lock | `pnpm test:web` (~50s) and `pnpm test:server` (~2s) are fast paths only |

**Rules:**
- If any command fails → stop and fix all errors before proceeding to the next step
- A clean `pnpm test` / `pnpm check` / `pnpm build-storybook` is **not** a substitute for the root `pnpm build`: only it type-checks both apps
- After `pnpm build`, a `TS6385` match in `/tmp/p1i-build.log` is a failure even if the exit code is 0
- **`pnpm codegen` is all-or-nothing.** If one web document fails validation against the
  schema, NEITHER generated file is written, and the `✔ Generate to apps/server/…` line
  printed before the failure means nothing. Check the output file, for example
  `grep -c CheckoutItemInput apps/server/src/generated/graphql.ts`. **So a server schema
  change and the web documents that use it go in ONE commit.**
- **The test-file type-check does not catch an extra key in an untyped mock** (a bare
  `vi.fn()` return, or a plain object passed to `MockedProvider`). When a selection set or
  a required field changes, grep the test files yourself.
- `apps/web/tsconfig.test.json` must keep `"exclude": []` (the key, not deleted: `exclude`
  is inherited) and its `files` entry for `src/hooks/useItems.test.tsx`. When you measure,
  count FILES with `--listFiles`, not errors. Put a probe tsconfig inside the repo, never in
  `/tmp`, and do not strip its comments with a regex on `//`.
- `lib` is `ES2020`: no `Array.prototype.at`, no `Object.hasOwn`. Use `elementAt` and
  `Object.keys(obj)` with `not.toContain`. Not `Object.prototype.hasOwnProperty.call`:
  Biome's safe fix turns it into `Object.hasOwn`.
- Use `elementAt`, `defined` and `callArgs` from `apps/web/src/test/narrow.ts` instead of
  `!`. `?.` is wrong in a NEGATIVE assertion.
- **The root Biome config must stay `biome.jsonc`.** Biome silently ignores a `biome.json`
  that has comments. Check the file count Biome reports.
- `@types/node` must stay a ROOT devDependency. Without it `tsc` on `e2e/` reports one
  `TS2688` and checks nothing.
- `lint-staged` does not cover `e2e/` (issue #346).
- A file under `apps/server/scripts/` that imports a `src` file makes the second `tsc` pass
  check that file and its imports again. Measure before adding such an import.
- The esbuild start check has not been proved on Railway. If it fails there, the deploy
  build fails and the old server keeps running. Read the build log.
- **A very slow `vitest` run is an environment failure, not a code failure.** Many minutes,
  "Unhandled Errors", or fewer test files than usual mean a starved machine. Check `uptime`.
  The tell: consecutive runs fail DISJOINT sets, and each test passes alone. Do not run the
  suite next to `pnpm build` or E2E; re-run it alone.
- **`localStorage.setItem is not a function` in every web test file means the wrong Node**
  (Node 25). Use the version in `.node-version`, and check `node -v` and
  `node -e "console.log(typeof localStorage)"` in the same shell (`object` = wrong Node).
  `apps/web/src/test/nodeWebStorage.ts` must stay FIRST in `setupFiles`.
- **Measure your own baseline. Never subtract a count written in a doc or a brief.** Run
  the check on the unmodified tree first (`git stash push -u -m "<tag>"`, or a second
  worktree) and diff the two outputs, not the two numbers.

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

> **Full text:** `docs/global/testing/2026-12-06-test-discipline-history.md` — the measured
> mutations, the incidents behind each rule, the tables of what each shared Prisma fake
> models, and the history of which spec files run in the `cloud` project.

A green test proves the test passes. It does **not** prove the test would catch a
regression. Before claiming a behaviour is covered:

1. Delete or invert that behaviour in the **source**
2. Re-run the test — it must go **RED**
3. Restore, and confirm green again

If the test stays green, the test is wrong, not the mutation. Fix the test. **Report which
mutations you ran and that each went red.** "I added tests" and "I verified these tests fail
without the behaviour" are different claims; only the second one means anything.

**Rules:**

- **The failure is almost always the fixture.** Every location-scoped test needs a fixture
  stocked only at *another* location (see the `stockId` trap in
  `apps/web/src/lib/quantityUtils.ts`). A strategy that deletes needs something to delete:
  do not test it against an empty destination.
- **An absence or a zero count can be satisfied by the loading state.** Assert something
  PRESENT first, then the absence, or read the state back from the backend
  (`e2e/helpers/stockReadback.ts`). No fixed `page.waitForTimeout`.
- **Prefer a locator that still resolves when the behaviour is broken**, so the assertion
  fails on the value, not as a locator timeout.
- **`expect(plainValue)` has no auto-retry, and a click resolves before its write commits.**
  Use `expect.poll` for a backend readback that follows a click.
- **Name the specific branch you mutate.** The branches of one transaction are not
  interchangeable; check the other branches are reached at all.
- **Negative controls legitimately stay green.** Name them as such; do not count them as
  coverage.
- **"The item eventually lands" does not pin the path it took.** Assert the mechanism.
- **Watch for predicates that cannot tell rows apart** (for example, rows not stocked here
  tie under `stock` / `purchased` / `expiring` sorting).
- **Never undo a mutation with `git checkout -- <file>` while the branch has uncommitted
  work** (it restores `HEAD` and throws away your edits). Copy the green file aside first and
  restore from the copy, or commit first. `git stash` does not work either.
- **`vi.clearAllMocks()` leaves a queued `mockImplementationOnce` in place.** Use
  `vi.resetAllMocks()` in any file whose helpers queue a `…Once` stub, unless the file arms a
  `mockReturnValue` / `mockResolvedValue` at module scope.
- **A per-file `vi.mock('@/generated/graphql', …)` REPLACES the factory in
  `src/test/setup.ts`; it does not layer on it.** Before trusting a stub in `setup.ts`, make
  it throw and run the suite.
- **Write test doubles to model the constraint, not the happy path.** Apply `where` key by
  key (`where.x === undefined || row.x === where.x`), throw on a `where` key the fake does not
  know, honour `data.id` and raise `P2002` on a taken key, keep `upsert`'s `create` and
  `update` apart, and return a COPY of the stored row.
- **Use the shared fakes in `apps/server/src/test/`; do not write a per-model double beside
  them:** `ownedRowFake` (`Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `InventoryLog`,
  `Shelf`), `cartFake` (`Cart`, `CartItem`), `stockFake`, `inventoryLogFake`,
  `shoppingFake`, `householdFake`, `userFake`. An `update` payload applies a key when
  `value !== undefined` (Prisma's rule).
- **`runInTransaction` (`src/test/stockFake.ts`) models only the interactive-callback form
  `$transaction(async (tx) => …)`.** The array form throws on purpose. Import it; never
  write a second copy.
- **No unit test runs the resolvers against real SQL.** Cloud E2E does, but only for the
  spec files in `CLOUD_SPECS` (`e2e/playwright.config.ts`). A resolver no cloud spec
  reaches has never touched SQL; a manual smoke test is owed for anything transactional.
  Count the list rather than quote it:

```bash
awk '/^const CLOUD_SPECS = \[/,/^\]/' e2e/playwright.config.ts \
  | grep -c "spec\.ts'"                                 # the cloud list
find e2e/tests -name '*.spec.ts' | wc -l              # every spec file
```

- The 3 files outside the cloud list are `a11y.spec.ts`, `pwa-offline.spec.ts` and
  `settings/import-export-local.spec.ts`. `onboarding.spec.ts` joined the list in catalog
  templates plan PR T2 (issue #347): onboarding now runs "Add from template", which writes
  through the bulk imports in cloud, and the spec reads every write back from the backend.
- Two people in one cloud household: `addHouseholdMember` (`e2e/helpers/cloudUsers.ts`),
  called BEFORE the member sends any request (else 409). Two browsers:
  `newUserContext(browser, userId)` (`e2e/helpers/userContext.ts`). GraphQL as another user:
  `makeGql(request, userId)`.

**Why this is a rule here:** a vacuous test is worse than no test — it is a no-test that
reports as covered, so nobody looks there again.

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
  viewport (390×844) and the offline banner. Measured 2026-10-31 with `--list`: **70 in
  `pwa`; the same file collects 70 under `local` but runs 68**, because the 2
  `offline banner a11y` tests run only in `pwa` (a describe-level `test.skip`; a body-level
  skip runs too late for the top-level `beforeEach`). Run it by path:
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
