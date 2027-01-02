# E2E: seeding, readback and migration helpers

> Full reference for part of `e2e/CLAUDE.md`, which keeps only the rules and an
> index. Moved here word for word on 2026-12-14. **Keep it current:** when you change what a
> section describes, update it here. "Above" and "below" may point to a sibling file in this
> folder.

## A seed that writes an item must also write its stock — in BOTH modes

The pantry lists **stocked** items, not catalog items. `getStockedItems` filters on
`ItemStock`, so an item with no stock row at the active location is an orphan: in the
catalog, absent from the pantry. A seed that writes only the item is not a smaller seed,
it is a broken one — and the failure lands much later, on a locator timeout for a card
that never rendered.

Both halves of a dual-mode seed need their own fix, and a fix to one half looks like it
worked because the other project's four failures are reported separately:

| Mode | Writes | What to add |
|---|---|---|
| local | `db.transaction('items', 'readwrite')` | `await splitInlineStock(page)` from `helpers/locationSeed.ts`, after the item write |
| cloud | `createItem` over GraphQL | `upsertItemStock` after each `createItem`, with the location id from `ensureCloudHomeLocation(request)` (`helpers/cloudSeed.ts`) |

`splitInlineStock` touches IndexedDB only and does **nothing** for the cloud branch.

**The cloud half is not a server bug.** The `createItem` resolver
(`apps/server/src/resolvers/item.resolver.ts`) is a single `prisma.item.create` on
purpose — creating a catalog item and stocking it are two operations. The app's
`useCreateItem` hook runs `createItem` then `upsertItemStock` unless `catalogOnly`. A
seed that skips the second call is doing half of what the app does.

Keep the cloud seed parallel. 40 sequential round trips blow the test timeout. Await each
item's own `createItem` before its `upsertItemStock`; different items are independent:

```ts
await Promise.all(names.map(async (name) => {
  const { createItem } = await gql(CREATE_ITEM, { name })
  await gql(UPSERT_STOCK, { itemId: createItem.id, locationId, input: { /* … */ } })
}))
```

This cost 8 failing tests on `main` for weeks — `item-list-state-restore.spec.ts`, 4
local and 4 cloud (issue #280, fixed 2026-09-23). `settings/vendors.spec.ts` already
calls `splitInlineStock`. `settings/recipes.spec.ts` seeds items without stock and is
correct as written, because it asserts only on catalog views (the recipe-detail Items tab
reads `useItems()`), never on the pantry.

## Seeding a fixture that runs in both modes

A spec that seeds data and runs in both the `local` and `cloud` projects describes its
fixture **once, as plain data**, and lets each mode translate it:

| File | Role |
|---|---|
| `e2e/helpers/fixture.ts` | the `Fixture` type — `locations`, `vendors`, `tagTypes?`, `tags?`, `items`, `stocks`, `shelves`, `recipes`. `tagTypes` and `tags` are optional, and so are `items[].tagIds` and `shelves[].filterConfig` — see the two sections on them below |
| `e2e/helpers/localSeed.ts` | `seedLocalFixture(page, fixture)` — writes it to IndexedDB |
| `e2e/helpers/cloudSeed.ts` | `seedCloudFixture(request, fixture)` — writes it through GraphQL |

Both return the same `Record<locationKey, realLocationId>` map.

`e2e/tests/location-not-stocked-here.spec.ts` is the working example.

**A cloud-only spec uses `seedCloudFixture` on its own.**
`e2e/tests/location-scoped-writes.spec.ts` does that. It has no local twin and no
browser: it calls the four location-scoped write mutations through `makeGql` and reads
the result back the same way, because the behaviour it tests is which `locationId` the
server writes a row to. It is listed in the `cloud` project's `testMatch` AND in the
`local` project's `testIgnore` (`e2e/playwright.config.ts`), so it runs in exactly one
project. `settings/import-export-cloud.spec.ts` is configured the same way.

**Entity ids are the same in both modes.** `ItemInput`, `VendorInput`, `ShelfInput` and
`RecipeInput` all declare `id: ID!`, so the bulk import mutations accept the local
fixture's own fixed ids.

**Location ids are the exception.** The import schema has no `LocationInput` until PR 4
of cloud locations, so `createLocation(name:)` returns a server-generated cuid. That is
why `Fixture` references locations by a symbolic `key` (`'HOME'`, `'OFFICE'`) and never
by an id. A spec that hardcoded `'local'` — the local default-location sentinel — would
name nothing at all in cloud mode.

**`seedCloudFixture` reconciles stock; it does not assume — and that is why it needed no
change across two PRs that inverted what the server does.**

`bulkCreateItems` used to call `mirrorStockToDefaultLocation`, so every seeded item arrived
with a stock row at the default location whether the fixture asked for one or not. **That is
no longer true.** Cloud locations PR 4b task 6 deleted the call, and PR 5 removed the five
inline stock fields from `ItemInput` altogether — so `bulkCreateItems` now writes **no stock
row at all**, and step 3 of the seed leaves every item stocked nowhere.

The helper still reads the real stock rows back rather than predicting them, which is
exactly why it is correct under both behaviours. **Do not replace that read-back with an
assumption about what the server did.** It reads, and then:

- `upsertItemStock` for every `(item, location)` pair the fixture lists
- `removeItemFromLocation` for every pair in the database that the fixture does not list

Reconciling against what the database actually holds is what kept this working across both
changes. **Checked at PR 5, as this paragraph used to ask:** with no mirror running, the
reconcile finds nothing to remove and creates every row the fixture lists. No edit to the
loop was needed in 4b or in PR 5 — which is the whole argument for reading state back
instead of predicting it.

**The cloud list (`CLOUD_SPECS`) is 71 files of 74 spec files** (measured 2026-12-14; 60 of 64 on 2026-12-07 after MCP plan PR 3b added `account-tokens.spec.ts`; 59 of 63 after MCP plan PR 2b added `mcp-shopping-api.spec.ts`; 58 of 62 after MCP plan PR 2a added `access-tokens-api.spec.ts`; 57 of 61 after MCP plan PR 1c added `stock-checked-api.spec.ts`; 56 of 60 on `develop` at `7b21bf95` before it, so the 53 below was already stale; 53 of 57 on 2026-12-05 after bulk edit items PR B task B.9 added `bulk-edit-items.spec.ts`; 52 of 56 earlier that day after PR A task A.7 added `bulk-update-items-api.spec.ts`; 51 of 55 on 2026-12-03 after shelf PR B task B.7 added `shelf-filter-consumable.spec.ts`; 50 of 54 on 2026-12-02 after shelf PR A task A.6 added `shelf-filter-consumable-api.spec.ts`; 49 of 53, unchanged by catalog names PR 5, on 2026-12-01) (`e2e/playwright.config.ts`,
measured 2026-12-01 after catalog names PR 4 task D.6 added `catalog-names.spec.ts` (rebased onto `develop`);
48 of 52 on 2026-11-30 after the quick edit plan task Q.9 added `quick-edit-stock-settings.spec.ts`;
47 of 51 earlier that day after the settings link and Back plan task B.9 added `settings-link-back.spec.ts`;
46 of 50 on 2026-11-29 after catalog names PR 2 task S.6 added `catalog-names-api.spec.ts`;
45 of 49 on 2026-11-28 after the item relations Save task B.8 added `item-relations-save.spec.ts`;
44 on 2026-11-27 after the "Active here" switch task W.6 added `item-stock-active.spec.ts`;
40 on 2026-11-23, 40 after households H7b task M.5, 39 on 2026-11-21 after households H7
task L.6; 38 after H6b task K.8, 37 on 2026-11-20
after households H6 task J.8; 36 on 2026-11-19, 35 on 2026-11-18, 29
on 2026-11-04 and 13 on 2026-09-23). **Count the array rather than reusing that 44** — it
grows most weeks:

```bash
awk '/^const CLOUD_SPECS = \[/,/^\]/' e2e/playwright.config.ts | grep -c "spec\.ts'"
```

It gave **71** on 2026-12-14 (48 on 2026-11-30, 45 on 2026-11-28, 44 on 2026-11-27, 40 on 2026-11-23). The `awk` range matters: the file holds more than one such
list (`local`'s `testIgnore`, `CLOUD_SPECS`, `pwa`'s `testMatch`), and a grep over the
whole file counts them all (56 instead of 37 on 2026-11-20). **The range changed on
2026-11-23** (E2E speed plan task S.8): the cloud list moved into `const CLOUD_SPECS`, so
`cloud` and `cloud-neon` share it. The command this section gave before,
`awk "/name: 'cloud'/,/name: 'pwa'/" … | grep -c "spec\.ts'"`, prints 0 since then.

**The command this section used to give printed 0 from 2026-10-30.** It ended
`| grep -m1 testMatch | grep -o "'\*\*/[^']*\.spec\.ts'" | wc -l`, so it only counted the
spec names on the same line as `testMatch`. The Biome sweep (commit `e015378d`, issue #346)
put one entry per line. Measured: 25 on the commit before the sweep, 0 on the sweep.

The five added on 2026-09-24 are `recipes-group.spec.ts`,
`vendors-group.spec.ts`, `shelves.spec.ts`, `item-stock-input.spec.ts` and
`item-stock-pager.spec.ts`. The 19th file is
`cleanup-endpoint.spec.ts`, added 2026-09-27 for issue #319. The 20th is
`cart-id-cross-user-leak.spec.ts`, added 2026-10-03 by cloud locations PR 4b — the first
cloud spec with **two** users, and a labelled negative control rather than coverage.

Files 21 and 22 arrived on 2026-10-08 with cloud-parity PR C (issue #334). They are the first
E2E coverage of the `clear` and `replace` import strategies — before them only `skip` had ever
run end to end, in either project:

| File | What it covers | Projects |
|---|---|---|
| `settings/import-strategies.spec.ts` | `clear` and `replace` through `ImportCard`'s conflict dialog. 3 tests. `clear` is the only strategy that calls `clearAllData` (cloud) or the eleven `db.<table>.clear()` calls (local). The third test runs in `cloud` only: `replace` brings back a cart's description and links, and a cart row with no such keys keeps the stored ones | `local` **and** `cloud` |
| `settings/data-mode-migration.spec.ts` | `clear` through `DataModeCard`'s switch-to-cloud flow — no file, no conflict. 1 test, no page in `local` could ever run it | `cloud` only (also in `local`'s `testIgnore`) |

Files 23, 24 and 25 arrived on 2026-10-12 with issue #323. All three already ran in `local`
and now run in both:

| File | Tests in `cloud` | What the cloud run adds |
|---|---|---|
| `settings/shelves.spec.ts` | 1 (more since; count with `--list`) | first real-SQL coverage of `shelf(id:)` (`apps/server/src/resolvers/shelf.resolver.ts:17`) and `deleteShelf` (`:50`). Since location items tab plan PR W4: *user can put two items on a selection shelf with one Save* runs `updateShelf(itemIds:)` from the Items tab's top bar Save and reads `shelves { itemIds }` back. `settings/recipes.spec.ts` presses the Items tab Save (`RecipeDetailPage.saveItems`) after each tick and amount change, then reloads |
| `settings-global-pages.spec.ts` | 2 collected, 1 run (2 run since households H3a task 3.15) | no new resolver. Its second test skipped cloud until task 3.15, because the sidebar was the same markup in both modes. Since task 3.13 the 🏠 label shows the household name in cloud, so the test now runs there: it renames the household first and checks the label shows that name |
| `unified-item-search.spec.ts` | 10 | first real-SQL coverage of **`applyShelfFilterPicks`** (`:85`) and of `updateShelf(itemIds:)` (`:38`) |

**`applyShelfFilterPicks` was the target worth the work, and issue #323 never names it.** It
is a `prisma.$transaction` doing `deleteMany` plus `createMany` on the composite-key
`ItemTag` and `ItemVendor` join tables, a `recipeItem.create` and a `findUniqueOrThrow`, and
its own comment describes a Postgres `READ COMMITTED` deadlock it skips the delete+recreate
to avoid. **It passed first contact with Postgres** — 2 tests in 29.9s, no adjustment to the
spec or the resolver. No drama to expect here.

**Three gaps, so do not write "`applyShelfFilterPicks` is covered".** Write "it runs against
real SQL, and its tag branch is covered by mutation". All three measured 2026-10-12:

1. **`tx.itemVendor.createMany` (line 123) is reached by no test.** Commenting it out leaves
   all 10 cloud tests passing. Both filter shelves in the spec use tag axes only, so
   `addVendorIds` is always empty.
2. **`tx.recipeItem.create` (line 137) is reached by no test.** No filter shelf in the spec
   has a recipe axis.
3. **The `READ COMMITTED` deadlock is unproven.** `workers: 1` and `fullyParallel: false`
   make the run a serial single writer, so nothing races a concurrent `updateItem` on the
   same item.

**`onboarding.spec.ts` joined `cloud` in catalog templates plan PR T2 (2026-12-12, issue
#347).** Until then it had to stay out: `useOnboardingSetup` wrote Dexie in both modes, so
in cloud its template test reached zero resolvers and still passed. Since T2 onboarding runs
"Add from template" (`lib/addFromTemplate.ts`), which sends the bulk imports in cloud, and
the spec reads every write back from the BACKEND (`readItems`, `readStocksForItem`): a cloud
run that wrote Dexie again would find no item on the server. The same PR added
`catalog-templates.spec.ts` (local, cloud): the first real-SQL run of the imports with
client-made ids from the web, and of `updateVendor` giving an existing store the template
links.
Since catalog templates plan PR T4 it also runs a go bag pack: the `createLocation` mutation
from the web, then `bulkCreateItemStocks` at the new location's server id, read back with
`readLocations` and `readStocksForItem` (water target 1200 mL at the new location only).
Since sub-locations PR W4 it also runs the go bag as a new location with My Home picked in its Parent location field: the
`createLocation` mutation with `parentId`, then `updateLocation` with the three warning
switches. It reads the locations back with its own query (`parentId` and the switches;
`readLocations` reads only `id` and `name`), or `readRows` in local.
`a11y.spec.ts` scans the pack settings, the pack box and the pack preview, light and dark.

The `local` project is 40 spec files: 74 files under `e2e/tests/` minus the 34 in its
`testIgnore` (measured 2026-12-14). It was 23 on 2026-11-20: 41 files under `e2e/tests/` minus the 18 in its
`testIgnore` (measured 2026-11-20, after households H6 task J.8; 40 minus 17 on 2026-11-19,
after households H5c task H.8; 39 minus 16 on
2026-11-18, and 33 minus 10 on 2026-11-04). Count them with `find e2e/tests -name '*.spec.ts' | wc -l` and
`awk "/testIgnore: \[/,/\],/" e2e/playwright.config.ts | grep -c "spec\.ts'"`.

File 26 is `cloud-user-row.spec.ts`, added 2026-10-31 by households H2 task 2.7. It is
cloud-only and has no browser, so it is also in `local`'s `testIgnore`. Its 3 tests act as
three new user ids, one per test, built from `E2E_SECOND_USER_ID`. All of them are cleaned
up with one `cleanupCloudData(request, ALL_USERS)` call in `beforeEach` (since E2E speed
plan task S.4; until then one call per id in both hooks).

File 27 is `purge-two-households.spec.ts`, added 2026-11-04 by households H3a task 3.10
(decision H10). It is cloud-only and has no browser, so it is also in `local`'s
`testIgnore`. Its 1 test makes two users, A and B, each with their own household and one
row of every model `clearAllData` deletes, built from `E2E_SECOND_USER_ID`
(`…-purge-a`, `…-purge-b`). A clears; every one of B's rows must survive, read back through
B's GraphQL, and A must be left with one new "Home". **It is the only real-SQL check that
`clearAllData`'s relation filters match the right rows.** Proved by mutation on
2026-11-04: `tx.shelf.deleteMany({})` in `clearAllData` made it fail with
`"shelves": Array []` where B's one shelf was expected. It cannot check a SHARED household:
that needs a second member, which E2E can add only from task 3.11.

Files 28 and 29 arrived on 2026-11-04 with households H3a task 3.11. Both are cloud-only,
have no browser, and are in `local`'s `testIgnore`. Both put a second person into one
household with `addHouseholdMember` (`e2e/helpers/cloudUsers.ts`), which calls the E2E-only
route `POST /e2e/household-members` (`apps/server/src/lib/e2eHouseholds.ts`, decision H9).

| File | Tests | What it proves on real SQL |
|---|---|---|
| `cloud-roles.spec.ts` | 3 | a household `member` cannot create a tag and a `manager` can; a location `viewer` can read stock but not change it and a `participant` can; a location with no role is `FORBIDDEN` for read and write |
| `household-member-cleanup.spec.ts` | 2 | `/e2e/cleanup` with two people in one household, in both orders: the member's cleanup leaves the owner's household and every row in it (even rows the member wrote); the owner's cleanup takes the member's role rows with the household |

**Use `addHouseholdMember` in this order, or it answers 409:**

1. The OWNER sends one GraphQL request first. That request makes the household.
2. Add the member BEFORE the member sends any GraphQL request. A request would make the
   member a household of their own, and the route refuses a person who is already in a
   household. (Since households H5b a person can be in two households, through an
   invite, and `ensureHousehold` picks one by a fixed rule: `User.activeHouseholdId`,
   else the oldest membership. This route still refuses, because it sets no
   `activeHouseholdId` and specs rely on the member's first request reading THIS
   household. For a person in two households, use `createInvite` and
   `joinHousehold` in `e2e/helpers/cloudUsers.ts`, which call the real mutations.)

The route sets the member's first sign-in claim (`User.householdSetupAt`). So after the
owner's cleanup removes the member's row, the member's next request gets `NO_HOUSEHOLD`. It
does NOT make them a new household. `household-member-cleanup.spec.ts` checks that.

Neither file makes a vendor or a cart. Until H3b a second member could not share a cart.
Since H3b carts are shared by location role, and `shared-cart.spec.ts` (households H3b task
B.9) is the spec for that: three people in one household (`organizer`, `participant`,
`viewer` on "Home"), one shared cart, and no browser. It is in the `cloud` project's
`testMatch` and the `local` project's `testIgnore`. Its two "at the same time" tests send
two requests with `Promise.all`; whether the two transactions really overlap in Postgres is
up to timing, so read the mutation results in the commit that added it before you rely on
them.

Proved by mutation on 2026-11-04, each against `--project=cloud` and undone from a copy:

| Mutation | Red test |
|---|---|
| `requireLocationRole` ignores `role` (`lib/authz.ts`) | the viewer test, `Received promise resolved instead of rejected` |
| `requireHouseholdRole` ignores `role` | the tag test, the same message |
| `/e2e/cleanup` reads the user's member rows without `role: 'owner'` | member-first cleanup, 8 counts differ |
| `/e2e/cleanup` deletes member rows by `{ userId }` only | owner-first cleanup, `householdMembers` 1 where 2 was expected |

**`settings/import-households.spec.ts` joined on 2026-11-16 (households H4 task E.6).**
Cloud only, with a browser, in `local`'s `testIgnore`. It is the first spec where the
BROWSER is a second person in someone else's household: `E2E_USER_ID` is added to an
owner's household with `addHouseholdMember` before the page sends its first request. Its
tests: a household `member` sees "Only the owner or a manager can import data." and no file
button, and the server refuses them; a `manager` gets no "Clear & import"; a file naming
another household's item writes nothing (its new VENDOR is what makes that able to fail,
because vendors go out before items); "Import into which location?" puts a local backup's
default rows into the picked location, or into a "New location"; a location the importer
only views is skipped and named; and a "Clear & import" of a cloud backup leaves no empty
"Home" (decision 6). One person in TWO households is still impossible through
`addHouseholdMember` (409). Since households H5b it is possible through a real invite:
`household-invites.spec.ts` test 4 does it with `createInvite` and `joinHousehold`.

**A browser context can be any user — since households H5 task F.8.** The project's own
`page` is still `E2E_USER_ID`, because `VITE_E2E_TEST_USER_ID` is one value in the web
build. A spec that needs a page as someone else calls
`newUserContext(browser, userId, extraLocalStorage?, options?)` (`e2e/helpers/userContext.ts`). It
makes a new context with `data-mode: cloud`, `e2e-skip-onboarding: true` and
`e2e-user-id: <userId>` in `localStorage`, and `baseURL: CLOUD_WEB_URL`: a context made
with `browser.newContext` does not inherit the project's `use` settings. The caller closes
it.

`options` (since households H5b task G.10) leaves out the first two keys, to act as a
brand-new visitor:

| Option | Default | `false` means |
|---|---|---|
| `skipOnboarding` | `true` | no `e2e-skip-onboarding`, so an empty catalog sends pages to `/onboarding`, as for a real new person |
| `cloudMode` | `true` | no `data-mode` key, so the app starts in LOCAL mode, as it does on a first visit |

| Part | Where | What it does |
|---|---|---|
| `getE2ETestUserId()` | `apps/web/src/lib/e2eUser.ts` | the key's value when the build-time flag is set and the key is not empty; else the build-time id; `undefined` with no flag |
| readers | `main.tsx` (once, then passed to `createApolloClientForE2E` and `LiveUpdatesRunner`), the account details card in `AccountPanel` | the HTTP header, the socket and the screen use one id |
| production guard | `getE2ETestUserId` returns before it reads `localStorage` when the flag is empty | pinned by `e2eUser.test.ts`; a production build has no `"e2e-user-id"` string at all (grep `apps/web/dist/assets/*.js`, measured 2026-11-17: 0 files; the same build with the flag set: 1 file) |

**Grep the production bundle for the QUOTED key, `"e2e-user-id"`, quotes included.**
Without the quotes the text `e2e-user-id` also matches the header name `x-e2e-user-id`,
which sits in code the production build keeps but never runs. Then the grep finds 1 file
and looks like a failed guard. The command:

```bash
grep -l '"e2e-user-id"' apps/web/dist/assets/*.js | wc -l   # 0 in a production build
```

**The 409 order still applies.** Add the person to a household BEFORE their context
opens a page: the first page load is their first GraphQL request.

**Clean up the build-time user too.** If the override ever stops working, every context
falls back to `E2E_USER_ID` and writes rows as that user. `shared-household.spec.ts`
calls `cleanupCloudData(request)` for that reason, after its own two users.

`shared-household.spec.ts` is the first spec that uses it: 3 tests, cloud only (in
`local`'s `testIgnore`). A household `member` sees the tags page read-only while the owner
sees New Tag Type; a location `viewer` sees a cart row the owner adds in the owner's
browser, live, and gets no Done; a location a member creates shows to the owner on the
settings list as No access with Delete, and never in the switcher. Proved by mutation
2026-11-17, each in `cloud`:

| Mutation | Red test |
|---|---|
| `permissionsFor` gives `canEditCatalog: true` | test 1, the read-only note not found |
| the cart page shows Done without `canEditHere` | test 2, `toHaveCount(0)` received 1 |
| `householdLocations` returns `visibleLocations` for every role | test 3, the Shed row not found |
| `getE2ETestUserId` ignores the key | all 3 |

**`household-invites.spec.ts` joined on 2026-11-18 (households H5b task G.10).** Cloud
only, with up to three browsers, in `local`'s `testIgnore`. It is the first real-SQL run of
`createInvite`, `revokeInvite`, `invitePreview`, `joinHousehold`, `setHouseholdRole`,
`removeMember`, `leaveHousehold` and `createHousehold`. Page objects: `e2e/pages/JoinPage.ts`
and `e2e/pages/MembersPage.ts`.

| Test | What it proves |
|---|---|
| 1 | a brand-new visitor (`cloudMode: false`, `skipOnboarding: false`) opens a link made in the owner's browser, is NOT sent to `/onboarding`, presses Sign in to join and then Join, and lands on `/` in the owner's household. Their own empty household is deleted (read back as the cleanup's `households: 0`). Both browsers then see each other's changes live: the owner's Members page gets the new member (`LOCATION`), the joiner's pantry gets the owner's quantity (`STOCK`) |
| 2 | a used, a revoked, a made-up and a too-short link all show "no longer valid", and `invitePreview` sends no name for them |
| 3 | a removed person invited again as viewer is ONLY a viewer (View only, no quick update, `myRole: viewer`) |
| 4 | a person in two households acts in the one joined last; an import cannot write a stock row for the target household's item at their other household's location (`FORBIDDEN`), or put that household's item in a cart (row skipped). No browser |
| 5 | a member leaves, sees the no-household screen, and creates a household; their role on the owner's Home is gone (T11) |
| 6 | the owner makes a member a manager; the manager may remove a member, not the owner, sets no roles, and may not invite a manager. The server refuses a manager's `setHouseholdRole` and `removeMember` of the owner with `FORBIDDEN`. Then the manager makes a member invite and the owner removes them: the invite is gone from the open list and joining with it gives `INVITE_INVALID` (owner decision O20). The revoke sets `revokedAt` and deletes nothing, so the cleanup order for `createdById` (RESTRICT) is unchanged: the manager's cleanup deletes the revoked invite before their `User` row |
| 7, 8 | axe scans, light and dark: join page, Members page, invite dialog (form and link), Remove and Leave confirms, no-household screen and its Create dialog |

Proved by mutation on 2026-11-18, each in `cloud`, restored from a copy:

| Mutation | Red test, failure |
|---|---|
| `shouldRedirectToOnboarding` without its `/join/` line | 1: the local "Joining a household uses cloud sync…" text not found (the visitor was on `/onboarding`) |
| `joinHousehold` without the empty-household `deleteMany` (T21) | 1: `householdMembers` Expected 1, Received 2 |
| `removeMember` without T11 AND join without T20 AND `createMany({ skipDuplicates })` instead of `create` | 3: `Expected substring: "View only" / Received string: "Home"` |
| T11 and T20 both removed (no `skipDuplicates`) | 3: the join itself fails on the unique key; the test times out waiting for `/` |
| T11 alone, or T20 alone | 3 **stays green**: each one removes the old role on this path, so one is enough |
| T11 alone (the leave and remove `locationMember.deleteMany`) | 5: `locationMembers` Expected 1, Received 2 (added by the review of G.10: the leaver's cleanup counts their new Home's organizer row, plus any row left on the owner's Home) |
| `requireLocationInHousehold` removed from `requireOwnItemStockRefs` (issue #381 gap 1) | 4: `Received promise resolved instead of rejected`. The import names the TARGET household's item, so only the location check can refuse it |
| the household rule back to "first membership, no order, no active household" | 4: `household.id` is the person's own household |
| `invitePreview` names the household of a used or revoked link | 2: `householdName` `"Olivia Owner's Household"` where `null` was expected. Only the API check sees it: the page shows no name for INVALID |
| `memberActions` gives a manager Remove on every row | 6: `Remove Olivia Owner` Expected 0, Received 1 |
| `createInvite` lets a manager invite a manager | 6: `Received promise resolved instead of rejected` |
| `leaveHousehold` deletes nothing | 5: the member list still holds the newcomer |

**Two traps it hit, both about what a page can see:**

- **The switcher shows the ACTIVE household's locations only**, so it cannot show that a
  person's OTHER household was deleted. Test 1 reads the cleanup's counts instead. A
  person's other household cannot be read through GraphQL at all once they act elsewhere.
- **A filled button inside a dialog fails contrast at rest** (the `opacity-90` on
  `buttonVariants`). Measured: primary 4.19:1 in light, destructive 3.92:1 light and
  3.56:1 dark. Dialog scans use `checkDialogA11y` (`e2e/helpers/axe.ts`), which excludes
  only those `button` elements (not a Badge, Switch or bar with the same class) and only
  from `color-contrast`, like `a11y.spec.ts`. Whole-page scans
  use `checkA11y` with nothing excluded, and they pass.

**`location-people.spec.ts` joined on 2026-11-19 (households H5c task H.8).** Cloud only,
with up to two browsers, in `local`'s `testIgnore` (local mode has no people; since
2026-12-07 its location page shows the name only, before that the URL redirected). It is the first real-SQL run of `locationPeople`, `setLocationRole`,
`removeLocationRole` and `leaveLocation`, and of their household-level `LOCATION` event.
Page object: `e2e/pages/LocationPeoplePage.ts`. 9 tests, **9 passed in 3.8 min** (load
average 2.7 at the start). Tests 1 to 4 carry `test.setTimeout` (90 s, 60 s, 60 s, 60 s):
measured with `--timeout=120000` at load 2.1 to 2.8 they took 43.0 s, 29.8 s, 28.0 s and
29.6 s. Tests 6 and 7 carry 60 s too, since households H5c task H.9: a later run measured
them at 24.4 s and 25.5 s, too close to 30 s under the load of the full gate. Tests 5, 8
and 9 keep the 30 s default.

The household: OWNER owns it ("Home" from first sign-in). CLEO and BEN join through
`createInvite(…, [])` + `joinHousehold` with NO location role (plan decision T44). CLEO then
makes "Garage", so CLEO is its only organizer and OWNER has No access there.

| Test | What it proves |
|---|---|
| 1 | an owner gives BEN (no location role, the "No location roles" mark on Members) a role from Home's page; BEN's empty screen turns into Home's pantry with no reload |
| 2 | Review Focus 1: an organizer (household `member`) gets no picker and no Remove on an organizer row, their own too, and only Participant and Viewer in Add person and in a row picker. The server refuses CLEO's forged `setLocationRole(…, organizer)`, a demote of OWNER, and a remove of OWNER with `FORBIDDEN` |
| 3 | Review Focus 2: BEN, active on Home, loses Home in OWNER's browser. BEN's tab moves to Garage (View only) with no reload, shows "You no longer have access to Home." once, and no Home card stays. Then losing Garage shows the empty screen |
| 4 | Review Focus 5: CLEO, the only organizer, leaves Garage (the confirm warns); CLEO's list and switcher lose Garage; OWNER's list shows No access and No organizer; OWNER gives themselves Organizer and the note goes |
| 5 | an owner who leaves their ACTIVE location stays on its page; the tab's active id moves to Home through the leave's own `GetLocations` read; the lost-access message shows (O27-A names leaving) |
| 6 | Review Focus 4: an owner with No access opens Garage's page and sees CLEO. Until the people and the Add person button are on screen, every GraphQL REQUEST of the tab that names Garage is `LocationPeople` (it checks requests, not responses). After OWNER gives themselves Viewer, `itemStocks(Garage)` answers (the positive control of the `FORBIDDEN` before) |
| 7 | Review Focus 3, as far as E2E can: `removeMember(BEN)` and `setLocationRole(BEN)` sent together; then BEN rejoins with no role and has no location. A `race order` annotation says which write went first. Then remove-then-set is `FORBIDDEN`. No browser |
| 8, 9 | axe, light and dark: the Members page with the "No location roles" mark and its link, Settings › Locations with the name links, the people page with No organizer, Add person, the Remove and Leave confirms. These were owed by H.5 and H.6: `a11y.spec.ts` does not run in `cloud` |

Proved by mutation on 2026-11-19, each in `cloud`, run as `location-people.spec.ts:<line>`,
restored from a copy and checked with `diff -q`:

| Mutation | Red test, failure |
|---|---|
| `canChangeLocationRole` lets an organizer give organizer (`packages/types`, so web AND server) | 2: the Organizer option `toHaveCount(0)`, Received 1 |
| the server's `setLocationRole` skips the rule (the page unchanged) | 2: the forged organizer call, `Received promise resolved instead of rejected` |
| `setLocationRole` publishes nothing | 1: BEN's switcher `Switch location (current: )`, the empty screen stayed |
| `removeLocationRole` publishes nothing | 3: BEN's switcher still `Switch location (current: Home)` |
| the lost-access `toast.info` removed | 3: the toast not found |
| the toast called twice | 3: strict mode, the toast text resolved to 2 elements |
| the fallback effect never moves the tab (`if (locations.length > 0) return`) | 3: BEN's switcher `Switch location (current: )` |
| `leaveLocation` deletes nothing | 4: the Garage row of CLEO's list, Expected 0, Received 1 |
| the role hooks do not read `GetLocations` again | 5: the stored active id is still Garage's |
| `locationPeople` refuses an owner with No access | 6: CLEO's picker not found (the page shows no access) |
| the people page also reads `PantryData` for its location | 6: the operations naming Garage were `LocationPeople` plus one more |
| `removeMember` keeps the role rows (T11) AND `locationPeople` without the H18 filter | 7: Home's people listed BEN right after the removal (line of the first readback) |
| `removeMember` keeps the role rows AND the join keeps old role rows (T20) | 7: BEN's `locations` after the rejoin was not empty |

Three mutations stayed **green**, and each one is a measured limit, not coverage:

- **`removeMember` keeps the role rows (T11) alone**: green. The H18 filter hides the left row
  before the rejoin, and the join's own delete (T20) removes it at the rejoin. The two
  double mutations above are what pin T11, H18 and T20 here.
- **the H18 filter alone**: not run as its own mutation, because no real write leaves a role
  row for a non-member. Without the T11 mutation the filter changes nothing on real SQL.
- **the role hooks skip `GetLocations`, measured on test 4**: green. CLEO's leave ends in a
  navigation to the list, and the list mounts new `useLocations` readers, whose
  `cache-and-network` reads `GetLocations` again. Test 5 was added for this: an owner stays
  on the page, so nothing new mounts.

**Two traps it hit:**

- **Settings pages have no location switcher.** The settings layout shows the household
  sidebar. Test 4 first looked for the switcher on Settings › Locations and timed out. A
  check of the active location on a settings page reads `active-location-id:cloud` from
  `localStorage` instead; the switcher is checked after a `goto('/')`.
- **A navigation can do the work you meant to test.** See the third green mutation above.
  A check that the tab "moved by itself" must not navigate first.

**`household-activity-purges.spec.ts` joined on 2026-11-20 (households H6 task J.8).** Cloud
only, two browsers, in `local`'s `testIgnore`. The first real-SQL run of the Activity page
and of both danger zones. Page objects: `e2e/pages/ActivityPage.ts`,
`e2e/pages/HouseholdPage.ts` (new) and the danger-zone methods of `LocationPeoplePage.ts`.
7 tests. OWNER owns the household; BEA joins as a `member` with no location role. Activity
Rice is stocked at Home, has one log there, and carries a tag with a tag type.

| Test | What it proves |
|---|---|
| 1 | the owner gives BEA a role in one tab; a SECOND tab of the owner shows "You gave Bea Member the Participant role on Home" live, with no reload |
| 2 | BEA, a member, has no Activity link in the sidebar, and the URL shows "Only the owner and managers can see the activity." |
| 3 | Clear household: the confirm is disabled before typing, for a lower-case name and for a name with a space at the end; after it, no item and one new "Home" |
| 4 | BEA, a member who organizes Home, removes all items: Home has no stock row, the pantry is empty, and the item's log tab still shows the log |
| 5 | Delete household: the owner sees the no-household screen; BEA sees it after a reload (no live event reaches BEA: the household has no members after the commit) |
| 6, 7 | axe, light and dark: the Activity page, the household page with its danger zone, the Clear household confirm and the Remove all items confirm |

`purge-two-households.spec.ts` gained 2 tests in the same task: `deleteAllLocations` and
`removeAllLocationItems(Home)`, each with two households of Home and Garage.

**Every purge mutation on this database must stay inside the spec's own users.** The test
database is shared. A purge whose scope is simply dropped deletes EVERY household's
locations or stock. So the J.8 mutations widened the scope to this spec's users instead
(for example `{ household: { members: { some: { userId: { startsWith:
'e2e-test-user-2-purge-' } } } } }`). The mutation table is in the H6 plan, task J.8.

**`household-ownership.spec.ts` joined on 2026-11-20 (households H6b task K.8).** Cloud only,
up to two browsers, in `local`'s `testIgnore`. The first real-SQL run of `offerOwnership`,
`acceptOwnershipOffer`, `declineOwnershipOffer`, the hand-over in `handleClerkEvent` (through
`POST /e2e/users/:id/deleted`), and the O37-A delete in `leaveHousehold`. Page objects:
`e2e/pages/MembersPage.ts` (the transfer methods are new; since issue #542 `openTransfer` picks "Transfer ownership…" in the row's role menu, and `expectTransferOffered(name, offered)` opens the menu, checks the option and closes it) and `e2e/pages/OwnershipBanner.ts`
(new). 9 tests:

| Test | What it proves |
|---|---|
| 1 | the owner transfers to MIA on the Members page; MIA's open tab shows the banner with no reload; MIA accepts; the owner is a manager and MIA the owner, on the owner's open page too |
| 2 | MIA declines from the banner; the offer is gone, the owner still owns, and the owner's open page offers Transfer again |
| 3 | the owner's account is deleted; MIA (manager) gets the hand-over banner with no reload; BEN (member) gets none and sees "This household has no owner."; MIA accepts; `hasOwner` is true again |
| 4 | BEN, Garage's only organizer, deletes their account: `hasOrganizer` false, "No organizer" on the list, BEN gone from Members and from Garage's people |
| 5 | the only live person deletes their account: the household goes with a tag WITH a tag type, an item, stock, a cart row and a log (T64, the `NoAction` order on real SQL) |
| 6 | two managers accept the hand-over together through `makeGql`: exactly one wins and the household has one owner. The loser gets `OFFER_GONE` when its first read came before the winner's commit (it then waited at the lock), or `FORBIDDEN` when it came after. Both are accepted; any other answer fails. The `loser answer` annotation says which ran. Only an `OFFER_GONE` run exercises the row lock |
| 7 | owner decision O37-A: the last live person leaves a household with no owner; the confirm warns, and the household is deleted |
| 8, 9 | axe, light and dark: the transfer confirm, the Members page with a waiting offer, the banner with a transfer offer and with a hand-over offer |

Every test except 8 and 9 also checks that ANOTHER household (OTTO's) is untouched.

**GHOST: a member whose account is already deleted.** Since K.4 a `user.deleted` event
removes the person from every household, so no real event leaves a deleted account in a
household. Tests 5 and 7 need one: without it the "only person" counts give the same answer
with or without their `deletedAt` filter. The spec marks GHOST deleted while GHOST is in no
household, and THEN GHOST joins through a real invite. The E2E server checks no Clerk
session, so a deleted account can still send requests here.

**The cleanup trap.** A household whose owner's account was deleted has no owner row until
someone accepts the hand-over, so an owner rule alone cannot delete it. Since E2E speed plan
task S.4, `beforeEach` makes ONE cleanup call with every user of the spec, and
`/e2e/cleanup` also deletes a household whose members are ALL in the list (decision D6). So
a test that fails part way needs no rescue. `rescueOrphans` (accept any open offer, send
GHOST's deletion again) and the rule "each test ends with an owner" are gone. Proved by
failure injection in tests 3 and 7: the next test's one call deleted the household with no
owner. With D6 removed the household stayed and the next test still passed, so read the
cleanup's counts, not the next test's result.

**A tab whose live update is checked is opened with `openLive`.** A tab's FIRST socket
connect refetches nothing (`connects > 1` in `apps/web/src/apollo/liveUpdates.ts`), so an
event sent before the subscription is registered is lost for good. Until the review of K.8,
the owner's tab in tests 1 and 2 and BEN's tab in test 3 only loaded the page; test 3 sent
the `user.deleted` event about one second after BEN's page showed. `openLive` warms each
such tab up, waits for the warm-up's `CATALOG` refetches (`MyOwnershipOffers`, and
`GetHousehold` on the Members page) in that tab AND in the tabs already open, and the test
ends with `stillSameDocument` on that tab.

**Where to read the result back.** Test 5 and test 7 read `User.activeHouseholdId` through
`GET /e2e/users/:id`. It is `onDelete: SetNull`, so it goes null only when the household row is
deleted; a leave writes no `User` row (decision T16), and a hand-over keeps it.
`Household.ownerGoneAt` has no GraphQL field and no E2E route, so no test reads it.

**Timing.** Measured on 2026-11-20 with each test run alone: tests 4, 5 and 7 took 48.7 s,
42.1 s and 48.7 s, hooks included (the hooks clean 7 users twice). So 1, 3, 4, 5, 7, 8 and 9
carry 90 s, 2 and 6 carry 60 s. The first run failed test 5 at the 30 s default; alone, with
a longer budget, it passed.

Proved by mutation on 2026-11-20, each in `cloud`, restored from a copy and checked with
`diff -q`. The table is in the H6 plan, task K.8. One stayed green on purpose:
`countedOrganizerIn` without `deletedAt: null` leaves test 4 green, because the hand-over
already deleted BEN's role rows. That is a negative control, not coverage.

**`household-switch.spec.ts` joined on 2026-11-21 (households H7 task L.6).** Cloud only,
one browser, in `local`'s `testIgnore`. The first real-SQL run of `myHouseholds`,
`setActiveHousehold`, `createHousehold(alsoWhenMember: true)`, the `x-household-id` compare
in `requireHousehold` (`HOUSEHOLD_CHANGED`, owner decision O21) and the copy into a chosen
household (owner decision O22-A). Page object: `e2e/pages/HouseholdSwitcher.ts` (new); it is
the one place that matches the text of the one-time "household changed" message, by its
role (`status`) and the two household names, not by the whole sentence. The sentence did
change once (owner decision O56-A, task L.7) and no spec needed an edit. 6 tests:

| Test | What it proves |
|---|---|
| 1 | PAT, owner of A and a member of B, picks B in the **Switch to…** dialog on `/settings/household` (the pick alone leaves PAT in A, read on the server) and presses **Switch**; the page loads `/settings/household` again (it loaded `/` until 2026-11-23); the stored active location is gone at the start of that load, and so is the saved cache copy; the cart page shows B's row and not A's (a negative control); A's cart row is still in A |
| 2 | PAT, in A only, uses **Create new** on Settings › Tags; the server makes the household and PAT acts in it; the page loads Settings › Tags again (`/` until 2026-11-23); A and its item are still there |
| 3 | O21: a tab that shows A, after PAT moved to B through `makeGql` ("another device"), creates a tag type; the server answers `HOUSEHOLD_CHANGED`; no tag type in A or B; the tab reloads into B and shows the message |
| 4 | O22-A: PAT copies offline data with `skip` from a page that showed A, picks B (manager) in "Copy into", and **Move there and copy**; after the reload "Import into which location?" asks; the item lands in B only, and the page did reload with PAT active in B |
| 5, 6 | axe, light and dark: the page with the dialog closed, the open switch dialog alone (`checkDialogA11y`, Switch off and then on; a dialog since 2026-12-10, a menu before), focus on the checked row, Cancel switches nothing and puts focus back on the trigger, and the Create new dialog |

**No test covers O57-B** (a household joined on this device is offered in "Copy into" when
the role allows it). The spec joins through `joinHousehold` in `e2e/helpers/`, an API call,
so `migration-skip-households` is never set on the page. Unit tests in
`components/app-shell/PostLoginMigrationDialog/index.test.tsx` cover it.

**Every test seeds PAT's own household with one row BEFORE the join.** `joinHousehold`
deletes the joiner's household when it is empty (decision T21). The join makes the joined
household active, so the seed ends with `setActiveHousehold(A)` through `makeGql`, which
sends no `x-household-id` and so is never refused.

**Two things E2E cannot see on its own, and how test 1 gets round them:**

- **Nothing writes `Player1InventoryCloudCache` in E2E.** The E2E build does not mount
  `ApolloWrapper` (the only saver), and its client uses a fresh `createCache()`, not
  `cloudCache`. So "the saved copy is gone after the switch" is true with or without
  `clearCache()`. Test 1 writes the copy itself (one snapshot row for PAT, plus
  `cloud-cache-user-id`, which makes `restoreCache` keep the row at every load), the state a
  production device is in.
- **`ActiveLocationProvider` rewrites the stored active location** as soon as the new
  household's locations load. A read after the page has loaded sees the new id whether
  `switchToHousehold` removed the old one or not. An init script records the value at the
  START of each page load (`window.__bootActiveLocation`), before the app runs.

**A whole-page axe scan with the menu open failed `aria-hidden-focus`** on the app root
`.h-dvh` (measured 2026-11-21, 1 node, light and dark), the same Radix modal-portal effect
`location-switcher.spec.ts` records. Since 2026-12-10 Switch to… is a dialog: the spec scans
the page with the dialog closed, then `[role="dialog"]` alone with `checkDialogA11y`.

**Read a refused write back AFTER the server answered it.** Test 3 waits for the
`CreateTagType` response (`operationResponse`) before it reads the tag types. A read right
after the click finds nothing whether the write was refused or not.

Proved by mutation on 2026-11-21, each in `cloud`, run as `household-switch.spec.ts:<line>`,
restored from a copy and checked with `cmp`. The table is in the H7 plan, task L.6. Two
measured limits:

- **`runStoredCopy` called before the move stays GREEN in test 4.** A `skip` copy stops at
  "Import into which location?" before it writes anything, and the reload throws it away.
  Only a `clear` copy into another household writes at once, and that needs the owner of
  the target; no test here runs one. The unit test pins it.
- **The cart page check of test 1 is a negative control**: with both `clearCache()` and the
  active-location removal taken out of `switchToHousehold` (and the two checks for them
  turned off), it stays green, because the page reloads and the cart page filters by the
  active location.

**`location-sort.spec.ts` joined on 2026-11-22 (households H7 task M.5).** Cloud only, in
`local`'s `testIgnore`, up to two browsers. The first real-SQL run of `LocationPreference`,
the personal `order` in `locations` and `householdLocations`, `reorderLocations` writing the
person's own order, `dataUpdatedAt` set by `publishChange`, `markLocationVisited`,
`myLocationSort` and `setLocationSort`. Page object: `e2e/pages/settings/LocationsPage.ts`
(new). The fixture is three locations, Cellar, Attic and Dock, with "Home" deleted, so the
shared order (Cellar, Attic, Dock) and the name order (Attic, Cellar, Dock) differ, and each
test expects a third order. 7 tests:

| Test | What it proves |
|---|---|
| 1 | Mia (owner) and Bea (member), two browsers: Mia drags her own order; Bea's list keeps the shared order |
| 2 | stock changed at Cellar, then at Dock (last by name and by shared order) gives Dock, Cellar, Attic under **Last updated** |
| 2b | (2026-12-30) the same stock, but the pantry is opened first and the test waits for `BootstrapCarts`: Dock still comes first. Opening Cellar made its empty carts, which moved its date until the [fix](../../features/locations/2026-12-30-bug-last-updated-order.md). Test 2 was flaky on Neon for this reason |
| 3 | the location picked last on the pantry comes first under **Last visited**, read after a new page load |
| 4 | **Name** sorts the list and the switcher |
| 5 | the sort chosen in one browser shows in a second browser of the same person; the test polls `myLocationSort` on the server |
| 6, 7 | axe, light and dark: the page, and the open **Sort by** list |

A local test, `user can sort locations by name in local mode` (owner decision O54-B), is in
`settings/locations.spec.ts` and skipped in cloud: after a reload the list is still by name,
and the switcher agrees.

Three traps the spec found:

- **The settings pages have no location switcher.** They show the household sidebar. Test 3
  makes the pick on the pantry.
- **A `true` answer from `markLocationVisited` writes `lastVisitedAt` into the cache**, so
  the same page sorts right even when the server stored nothing. Test 3 reads the order
  after a new page load.
- **`allTextContents()` on the switcher rows right after the click once gave `[]`.** The
  page object waits for each expected row first.

"Last updated" does not move while a page is open (owner decision O58-A): the location lists
refetch only on `LOCATION`. Test 2 makes its stock changes BEFORE it opens the page.

Proved by mutation on 2026-11-22, each in `cloud`, restored from a copy: all red. The table
is in the H7 plan, task M.5. No existing test of `settings/locations.spec.ts` or
`location-switcher.spec.ts` needed a change: the only cloud reorder test reads the person's
own order back after a reload.

**`DataModeCard`'s Switch flow renders in E2E mode — since households H4 task E.6.** A
production change made for a test, like `PostLoginMigrationDialog`'s below. The cloud
section used to be left out in E2E mode because its Sign Out flow calls `useClerk()`.
`useClerk()` moved into `CloudModeSectionWithClerk`, so the E2E build renders the Switch
button and the cloud → local copy, without Sign Out. `settings/data-mode-migration.spec.ts`
uses it to check that the copy puts the cloud ACTIVE location into local "My Home".

**Cloud test counts, measured, not quoted. Measure your own — do not subtract any number
below.** The one-line command:

```bash
pnpm test:e2e --project=cloud --list | tail -3
```

What the number has been, so you can see how fast it moves rather than reuse a figure:

| Date | Branch | Collected in `cloud` |
|---|---|---|
| 2026-09-24 | — | 97 |
| 2026-10-04 | `feature/cloud-locations-pr4b` | 103 |
| 2026-10-08 | `feature/cloud-item-note-wikidata`, before its E2E commit | 104 |
| 2026-10-08 | `feature/cloud-item-note-wikidata`, after it | 105 |
| 2026-10-08 | `feature/import-strategy-coverage` (cloud-parity PR C) | 108 |
| 2026-10-12 | `feature/cloud-spec-coverage` (issue #323) | 121 |
| 2026-10-31 | `feature/households-h2`, after `cloud-user-row.spec.ts` | 124 |
| 2026-11-04 | `feature/households-h3a`, after `purge-two-households.spec.ts` | 125 |
| 2026-11-04 | `feature/households-h3a`, after task 3.11's two specs | 130 |
| 2026-11-11 | `feature/households-h3a`, after task 3.15 | 133 |
| 2026-11-16 | `feature/households-h3c-2`, after `live-pantry.spec.ts` | 151 |
| 2026-11-17 | `feature/households-h4`, after task E.6 and the O9 follow-up | 160 |
| 2026-11-17 | `feature/households-h5`, after task F.8 | 168 |
| 2026-11-18 | `feature/households-h5b`, after task G.10. G.10 added 8 (`household-invites.spec.ts`); the other 1 came from an earlier H5b task and is not attributed here | 177 |
| 2026-11-19 | `feature/households-h5c`, after task H.8 (`location-people.spec.ts`, 9). `local` still collects 189 in 23 files | 186 |
| 2026-11-20 | `feature/households-h6a`, after task J.8 (`household-activity-purges.spec.ts`, 7; `purge-two-households.spec.ts`, 2 more). `local` still collects 189 in 23 files | 195 |
| 2026-11-20 | `feature/households-h6b`, after task K.8 (`household-ownership.spec.ts`, 9). `local` still collects 189 in 23 files | 204 (38 files) |
| 2026-11-21 | `feature/households-h7a`, after task L.6 (`household-switch.spec.ts`, 6). `local` still collects 189 in 23 files | 210 (39 of 43 files) |
| 2026-11-22 | `feature/households-h7b`, after task M.5 (`location-sort.spec.ts`, 7; 1 more in `settings/locations.spec.ts`, which runs in `local` only). `local` collects 190 in 23 files, `pwa` 73 in 2 | 218 (40 of 44 files) |
| 2026-11-27 | `feature/item-stock-active-web`, after task W.6 (`item-stock-active.spec.ts`, 4). `local` collects 226 in 27 files, `pwa` 77 in 2 | 252 (44 of 48 files) |
| 2026-11-29 | `feature/catalog-name-i18n-server`, after task S.6 (`catalog-names-api.spec.ts`, 7, cloud only). `local` collects 234 in 28 files | 266 (46 of 50 files) |
| 2026-12-14 | `docs/trim-e2e-routes-claude-md`, same spec files as `develop` at `9ff0db483`. `local` collects 430 in 40 files, `pwa` 107 in 2 | 497 (71 of 74 files) |
| 2026-11-30 | `feature/quick-edit-stock-settings`, after task Q.10, on `develop` with catalog names PR 3 and the settings link and Back plan (`settings-link-back.spec.ts`, 5). Q.9 added `quick-edit-stock-settings.spec.ts`, 11 (9 run in `local`). `local` collects 254 in 30 files, `pwa` 79 in 2 | **284** (48 of 52 files) |

H5a added 9 tests and removed 1. All of them RUN only in `cloud`; the six in the two
shared spec files are also collected (and skipped) in `local`, which went 184 → 189: 3 in `location-switcher.spec.ts` (task
F.4, the View only badge and two axe scans), 3 in `settings/locations.spec.ts` (task F.7,
delete the last location and two axe scans of the empty screen) replacing the old
"last location is refused" test, and 3 in `shared-household.spec.ts` (task F.8).

Task 3.15 added 3: the cloud last-location test in `settings/locations.spec.ts` (skipped
in `local`, so `local` collects 184 and runs 178), and the same-household restore test in
`settings/import-export-cloud.spec.ts`, once per strategy (`skip`, `replace`). Its
sidebar test in `settings-global-pages.spec.ts` was collected before and now runs in cloud
instead of skipping.

Attribution for the steps that are known: 4b added 5 (1 for the leak spec, 4 because
`import-export-cloud.spec.ts` went 2 → 6). Cloud-parity PR A added 1 to
`location-scoped-writes.spec.ts`, taking it 4 → 5. Cloud-parity PR B added 1,
`user can clear a saved note and wikidata URL` in `item-management.spec.ts`. Cloud-parity PR C
added 3 — 2 in `settings/import-strategies.spec.ts` and 1 in
`settings/data-mode-migration.spec.ts` — and 2 of those 3 also run in `local`, which collected
**179** across its 23 files on the same branch. Issue #323 added **13**: 1 + 2 + 10 for the
three files it moved into `cloud`, and **`local` stayed at 179**, because all three already
ran there and the only skip it added is a runtime one. The step from 97
to 98 happened between 2026-09-24 and 4b and cannot be attributed from here.

**Runtime passed/skipped is a different number from the collected total, and only one of them
moves when you remove a skip.** `test.skip(condition, 'reason')` **inside a test body** is a
RUNTIME skip: Playwright has already collected the test, so `--list` counts it either way.
Removing such a skip **cannot** change the collected total. It moves the passed/skipped split
instead. A brief in cloud-parity PR B predicted a collected-count change from removing one and
was wrong for exactly this reason.

So when you want to know the effect of removing a skip, measure the split, not `--list`:

```bash
pnpm test:e2e --project=cloud e2e/tests/<file>.spec.ts   # read "N passed, M skipped"
```

Measured for PR B on `item-management.spec.ts` in `cloud`: **10 passed / 1 skipped** before,
**12 passed / 0 skipped** after. Two of that +2 come from different causes — one test started
running, and one test is new — which is why the collected total moved by 1 and the passing
count by 2.

**Moving the skip up to describe level does not change this.** A describe-level
`test.skip(condition, reason)` is still a runtime skip, so its tests are still collected.
`a11y.spec.ts`'s `offline banner a11y` block is the example: it carries
`test.skip(() => test.info().project.name !== 'pwa', …)` at describe level, and the measured
result is that the file **collected 66 under `local` and ran 64** then (104 collected on 2026-12-14; root `CLAUDE.md`,
*A11y Testing*). Describe level changes only **when inside the run** the skip fires — early
enough to stop the file's top-level `beforeEach`, which a body-level skip is too late for.
Nothing in this repo removes a test from the `--list` total by condition.

### `consumeAmount` and `targetUnit` — both helpers default to the product values

`FixtureItem` (`e2e/helpers/fixture.ts`) takes both as optional fields. **An omitted
field gives the same item in both modes:**

| Field omitted | Both helpers seed | Matches |
|---|---|---|
| `consumeAmount` | `1` | `createItem` (`consumeAmount ?? 1`), Prisma `@default(1)`, Dexie v16 + v17 |
| `targetUnit` | `'package'` | `createItem` (`targetUnit ?? 'package'`) |

**The field exists on `FixtureItem` so a spec can ask for something else** — a
`'measurement'` item, or a step other than 1. It is not there to paper over a difference
between the modes; there is none.

`seedLocalFixture` used to omit the key entirely, which produced `undefined` — a state
the app never creates. `createItem` defaults to 1, the Dexie v16 upgrade backfills
`undefined` to 1, and v17 backfills 0 and every non-finite value to 1. `seedCloudFixture`
already hardcoded `1` and `'package'`, so **cloud was right and local was the odd one
out.** Fixed 2026-09-24.

**Do not seed `consumeAmount: 0`.** `ItemForm.tsx` line 342 is
`consumeAmount <= 0 ? t('validation.positiveNumber') : undefined`, so a 0 opens the form
with a validation error. For about 24 hours (2026-08-23 to 2026-08-24) both create paths
did default to 0, meaning "unconfigured". The designer reversed that on 2026-08-24 — a new
item must be valid by nature — and the Dexie v17 upgrade migrates those rows to 1.

`consumeAmount` also drives `quantityStep` (`ItemForm.tsx` line 355), which becomes the
`step` attribute of three number inputs (Unpacked line 802, Target Quantity line 921 while
`targetUnit === 'measurement'`, Refill When Below line 956).

Do **not** write that `step` makes a decimal-input test pass. `step` affects validity and
the spinner, not the text the browser keeps while the field has focus. The rounding
`consumeAmount` drives is `roundToStep`, passed as `normalizeOnBlur` (`ItemForm.tsx` lines
277-280 and 806-809), and it runs only on blur.

**`item-stock-input.spec.ts`'s decimal test reaches that rounding since 2026-09-25 (issue
#318).** It used to type `2.5`, assert the text while the field was still focused, and
stop. That version was green at `consumeAmount: 0` and at `1`, and green under both source
mutations measured on 2026-09-24 — including the whole pre-`2fe372a1` shape, the bug the
file exists to guard. It now presses `Tab` as well and asserts the field settles to `3`,
because `roundToStep(2.5, 1)` is `3` — `roundToStep` rounds to the step's decimal places,
not to a multiple of it (`apps/web/src/lib/quantityUtils.ts` line 14).

Measured 2026-09-25 in the `cloud` project, with `normalizeOnBlur` unwired at the Unpacked
call site (`ItemForm.tsx` line 809):

| Spec version | Result |
|---|---|
| before issue #318 | **3 passed** — the rounding never ran, so nothing could see it go |
| after | **1 failed**: `expect(locator).toHaveValue(expected) failed / Expected: "3" / Received: "2.5"` |

So that test now depends on the fixture's `consumeAmount: 1`. It is still not a `step`
test.

### `amountPerPackage` — a spec that asserts a packed total must set it

`FixtureItem` (`e2e/helpers/fixture.ts`) carries an optional `amountPerPackage`, added
2026-10-08 for issue #336 and threaded through **both** seeders:
`seedCloudFixture` writes `item.amountPerPackage ?? null`, and `seedLocalFixture` omits the
key when the field is `undefined` (`Item.amountPerPackage` is optional in Dexie, so an
explicit `undefined` is not the same as an absent key).

**Set it whenever a spec asserts a packed total.** `getPackedTotal`
(`apps/web/src/lib/quantityUtils.ts`) returns the plain sum `packedQuantity +
unpackedQuantity` when `amountPerPackage` is unset or 0, and `packedQuantity +
unpackedQuantity / amountPerPackage` when it is set. **So a fixture that omits it cannot
tell the conversion from the plain sum, and a test of the conversion passes against code
that does not convert.** A non-zero `unpackedQuantity` is needed too, for the same reason.

`e2e/tests/location-scoped-writes.spec.ts` was the first spec to use it. It needed a
**second** fixture, `PACKED_FIXTURE`, rather than an edit to the shared `FIXTURE`: `FIXTURE`
has no `amountPerPackage` and `unpackedQuantity: 0` at both locations, and editing it would
have changed the numbers the file's other tests assert.

The field is **global item configuration**, so `ItemStockInput` has no place for it. It has
to be written with the item.

**Local fixtures set it too now** (checked 2026-12-14): `bulk-edit-items.spec.ts`,
`catalog-names.spec.ts`, `consumable-items.spec.ts`, `quick-edit-stock-settings.spec.ts` and
`shelf-filter-consumable.spec.ts` run in both modes. Until then this was a known gap.

### `tagTypes`, `tags` and `items[].tagIds` — three keys, one order

Added 2026-10-12 for issue #323 task 2, and threaded through **both** seeders. All three are
**optional**: 13 fixture literals existed when they were added and none of them has a tag, so
making them required would have added `tagTypes: []` to 13 specs that say nothing about tags.

**Write them in this order: tag types, then tags, then items.** Each step drops ids the
previous step has not created yet, and it drops them in silence:

| Step | What it drops |
|---|---|
| `bulkCreateTags` | any tag whose `typeId` is not already a `TagType` row |
| `bulkCreateItems` | any id in `tagIds` that is not already a `Tag` row (`apps/server/src/resolvers/import.resolver.ts` line 476) |

Both seeders already do this, so a fixture only has to fill the keys in.
`seedCloudFixture` used to hardcode `tagIds: []` when it called `bulkCreateItems`; it now
sends `item.tagIds ?? []`.

**A spec that cares about a tag link must assert the LINK, not that the item rendered.** An
item whose `tagIds` were dropped still appears on a tag's Items tab — in the unassigned
group. `settings-global-pages.spec.ts` asserts
`getByRole('checkbox', { name: /^(Add|Remove) Milk$/ })` is **checked** for exactly this
reason.

### `shelves[].filterConfig` — nothing validates the ids inside it

Added 2026-10-12 for issue #323 task 3, in both seeders. The same change named the inline
shelf type `FixtureShelf`. **No translation is needed:** `FilterConfig`
(`packages/types/src/index.ts`) and `FilterConfigInput`
(`apps/server/src/schema/shelf.graphql`) declare the same three optional string arrays.
Since shelf consumable PR B (task B.2) `FixtureFilterConfig` also has an optional
`consumable` (`'consumable'` or `'notConsumable'`; no key means any item). Both seeders pass
the whole object, so the rule reaches Dexie and the server unchanged. A spec that seeds a
rule should read it back before it touches the page, as `shelf-filter-consumable.spec.ts`
does in its `seedFixture`.

**Every id in it must already exist when the shelf is written, and nothing checks that.**
`bulkCreateShelves` stores `filterConfig` as an opaque JSON column, so an id naming no row is
written without complaint in **both** modes. A filter shelf whose axis names a missing entity
renders an inert `groupNote` instead of an action button — `canJoinFilterShelf` is false
(`apps/web/src/components/shelf/ShelfDetailView/ShelfDetailView.tsx` line 219). So a wrong id
does not fail the seed — it quietly removes the button the spec is about to press.

**Assert the seed as a precondition.** `unified-item-search.spec.ts` reads the shelf back and
checks `filterConfig.tagIds` before it touches the page. Measured 2026-10-12, both halves of
the threading fail there with `Expected value: "tag-snacks" / Received array: []` —
`seedCloudFixture` sending `filterConfig: null`, and `seedLocalFixture` omitting the key.
Without that assertion the cloud run failed much later, as
`locator.click: Test timeout of 30000ms exceeded` — a missing element, which says far less
than a missing id.

### `consumable` and `measurementUnit` — two more optional item fields (2026-11-25)

Added for `consumable-items.spec.ts` (consumable items PR 2), in both seeders.
`consumable` omitted gives `true` in both modes (the product default); `measurementUnit`
omitted leaves the field unset. A `targetUnit: 'measurement'` item needs a
`measurementUnit`, or its Info tab opens with the "measurement unit" error.

`consumable-items.spec.ts` runs in `local` and `cloud`: turning the switch off shows one
square per piece on the pantry after a new page load (the item is seeded CONSUMABLE, so the
squares prove the save); a gram item shows the converted amounts dialog and ends as whole
packs; the Not consumable filter on a cart keeps only the non-consumable item and survives a
reload; and axe scans, light and dark, of the pantry with a count bar, the open Consumable
menu, the Info tab with the switch off and the converted amounts dialog. Since 2026-12-02 (shelf plan,
task E.5) the Flour test reads the Info tab dialog's number fields ("New target quantity at My Home"
4, "New refill threshold at My Home" 1), types 2 as the refill point, and reads `[2, 0, 4, 2]`
back; the axe scan of that dialog runs twice, with the fields and with a field error.

Since 2026-11-26 (the Amount field) it also checks, in both projects: the gram item's switch
drops the 250 g opened stock and stores `[packed 2, unpacked 0, target 4, refill 1]` (read
back with `readStocksForItem`); the quick edit dialog and the Stock tab show one "Amount"
field; and an Amount saved on the Stock tab writes `unpackedQuantity: 0`.
`FIXTURE_CUPS_NOT_CONSUMABLE` seeds Cups with half a pack open on purpose, as an old row.

Since 2026-11-26 (only consumable items in a recipe) it also checks: turning Consumable off
for Cups, which is in a recipe and has no stock to convert, opens "Mark as not consumable?"
with "It will be removed from 1 recipe", and afterwards the recipe holds Tissue only (read
back from IndexedDB or the `recipe` query; `readRecipeItemIds` in the spec). A cloud-only
test, with no browser, checks that `updateRecipe` with a non-consumable item is refused
with `NOT_CONSUMABLE` and changes nothing. **The cooking test's fixture differs by mode
now:** `seedLocalFixture` writes the recipe's old link to Cups straight to IndexedDB, but
`seedCloudFixture` imports through `bulkCreateRecipes`, which skips a non-consumable item.
So in cloud the recipe arrives with Tissue only. A fixture can no longer give a cloud
recipe a non-consumable item at all.

### A cloud stock seed is a restock — since 2026-11-26

`seedCloudFixture` (and every spec that calls `upsertItemStock`) writes stock through the
same mutation the Stock tab uses. Since 2026-11-25 that mutation writes a `stockCount` log
row dated NOW when the amount changes, and since 2026-11-26 such a row with `delta > 0`
is the item's last purchase date (`docs/features/items/2026-11-26-expiry-from-last-restock-design.md`).
So in cloud every seeded item with stock was "bought" at seed time. Local seeds write no
log, so the two modes differ here.

A spec that needs an OLD purchase date in cloud seeds the stock with `bulkCreateItemStocks`
(an import writes no log) and the purchase with `bulkCreateInventoryLogs` (it keeps a date
in the past). `expiry-from-restock.spec.ts` does this. It runs in `local` and `cloud`: a
Quick update that raises Yogurt's amount moves its "Expires in" from 10 to 30 days and its
place in the Purchased sort, with no reload.

### `isActive` — the "Active here" switch on a stock row (2026-11-27)

Added for `item-stock-active.spec.ts` (the "Active here" switch, PR 2). `FixtureStock.isActive`
is optional. `seedLocalFixture`, `seedCloudFixture` and `splitInlineStock` (`locationSeed.ts`)
write it only when the fixture sets it. `readStocksForItem` / `readStockAt` return it.

**Trap: with no `isActive`, the two modes seed DIFFERENT rows.** A stock row with target 0
and no `isActive` key is:

| Mode | What the seed writes | What the app reads |
|---|---|---|
| `local` | a Dexie row with no `isActive` key. The seed writes IndexedDB directly, so the Dexie v22 upgrade never runs on it | INACTIVE: `isStockActive` falls back to the old rule, target 0 = off |
| `cloud` | `upsertItemStock` with no `isActive` | ACTIVE: the server opens a new row with `isActive ?? true` (owner answer Q1) |

A row with a target above 0 and no key is active in both modes. So a spec that cares whether
a target-0 row is active MUST set `isActive`. Existing fixtures leave it out on purpose:
they were written for the old rule, and in `local` they still read the old way. The three
backup fixtures in `e2e/fixtures/` have no `isActive` either, on purpose: they prove that an
old file still imports with the old meaning.

`readStockAt` in `local` gives `isActive: undefined` for such a seeded row until a write
touches it. Cloud always answers a boolean (`ItemStock.isActive: Boolean!`).

**`item-stock-active.spec.ts`** runs in `local` and `cloud` (it is in `CLOUD_SPECS`). In
cloud it is the first real-SQL run of `ItemStock.isActive` through `upsertItemStock` and
`itemStocksForItem`. 4 tests. "Active here" is a switch in both places (`ActiveHereSwitch`,
below Refill), so one helper, `switchIn`, finds it in the quick edit dialog and on the Stock
tab. (For a few hours on 2026-12-04 the dialog had a checkbox and a `checkboxIn` helper.)

| Test | What it proves |
|---|---|
| quick edit dialog | Rice (3 of 5) turned off goes to the inactive section and still reads `3 / 5 pack`; the target stays editable at 5; Salt, active with target 0, stays in the active section and reads `2 / 0 pack`; turned on again, Rice is back with target 5. The stored row is read back each time |
| Stock tab, two locations | Rice turned off on the Office page of the Stock tab: Office's row is off with target 5, My Home's row is still on, and the My Home pantry shows Rice active. After a new page load the Office page shows the switch off |
| axe, light and dark (2 tests) | the pantry with the inactive section, the quick edit dialog with the switch off (`checkDialogA11y`) and the Stock tab with the switch off |

What lets it fail: Rice keeps a TARGET while it is off, so the old rule (target 0 =
inactive) would keep it in the active section. Salt has target 0 and is active, so the old
rule would put it in the inactive section. Salt's row sets `isActive: true` on purpose,
because of the trap above. The Stock tab test turns the switch off at ONE of two locations,
so code that wrote or read it for the whole item would turn both off.

**It is NOT in `NEON_SPECS` (`e2e/neonSpecs.ts`).** That list holds the files where the Neon
pooler, the 52 ms per query or a lock race can change the result. This spec makes one
`upsertItemStock` at a time and waits for each, so it has none of the three. It runs on Neon
only in the checkpoint gate (`pnpm test:e2e:all:neon`).

### Catalog names in E2E seeds and backups (catalog names PR 3, 2026-11-30)

**A seed may write `name` only.** 8 files open a catalog Dexie store: 7 seed it
(`a11y.spec.ts`, `item-list-state-restore.spec.ts`, `item-logs.spec.ts`, and
`settings/recipes`, `shelves`, `tags`, `vendors.spec.ts`), and `onboarding.spec.ts` only reads
the rows onboarding wrote. The seeds write rows with no `names`. That
is fine: every local read goes through `withNames` (`apps/web/src/lib/catalogRows.ts`), which
builds the map from `name`, so a row with only `name` shows that name on every screen. Add
`names` to a seed only when the test checks a second language. PR 3 changed no seed. Since
catalog names PR 4 task D.6, `FixtureItem.names` (optional) lets a fixture seed a map:
`seedLocalFixture` writes it as given with `name` as the mirror; `seedCloudFixture` sends it
as `names` pairs, and the server writes its own mirror (`mirrorName(map)`, EN first). So in
cloud you cannot choose the mirror of a row whose map has an EN name. Count the files with the command in the plan's *Counts* table (it found 7 at
`6525925b`; it finds 8 on 2026-11-30, `onboarding.spec.ts` being new).

**Two round-trip tests check both names** (task W.5):

| Spec | Test | What it pins |
|---|---|---|
| `settings/import-export-local.spec.ts` | *user can export and re-import an item with both names, and sees its name in the app language* | the file stores the map, and a local import keeps both names and the TW mirror. The pantry (EN app) shows "Milk", not the mirror 牛奶 (since PR 4 task D.3) |
| `settings/import-export-cloud.spec.ts` | *user can export and re-import cloud items with both names, also an item whose mirror is TW* | both items come back with both names. Until PR 4 task D.5 a TW-mirrored item came back as `{ tw: '牛奶' }` only, and this test pinned that gap. Since D.5 its mirror is the EN name. First run in Playwright in the D.6 gate |

### Location order is assigned differently in the two modes — keep the default first

| Helper | How it assigns `order` |
|---|---|
| `seedLocalFixture` | `order: index` for **every** location, default included (`localSeed.ts` line 50) |
| `seedCloudFixture` | never creates the fixture's home entry (the one marked `isDefault`) — it maps it onto the location first sign-in made at `order: 0` ("Home", `ensureHousehold` in `apps/server/src/lib/household.ts`; before households H3a task 3.5 it was `ensureDefaultLocation`), renames it to the fixture's name, and `continue`s past `isDefault` entries in its creation loop. `createLocation` appends `maxOrder + 1`. |

So only the relative order of the **non-default** locations follows the array in cloud.
Moving the default entry elsewhere in the array is **invisible in cloud** and changes the
page order in local. Measured on 2026-09-24 with `item-stock-pager.spec.ts`: default moved
to the middle gave cloud **4 passed, 1 skipped — unchanged**, and local **1 failed**
(`Previous location` expected disabled, received enabled — the pager opened on page 2).

A fixture that does not list the default first therefore makes the two modes test
different page orders, and only local reports it. **Keep the default location first.**

### `e2e/helpers/stockReadback.ts` — mode-aware stock readback

A cloud run has no IndexedDB. `readRows(page, 'itemStocks')` returns `[]` there, so any
assertion built on it is vacuous — it passes against every implementation.

Use `readStocksForItem(page, request, baseURL, itemId)` or
`readStockAt(page, request, baseURL, itemId, locationId)` instead. Local reads IndexedDB
and filters by `itemId`; cloud queries `itemStocksForItem(itemId)`, the same query the
Stock-tab pager uses (`apps/web/src/hooks/useItemStocks.ts`). Both return the same
`StockRow` shape, because the Dexie row and the GraphQL type use the same key names.

Reach for it in any dual-mode spec that asserts on stock rows rather than on rendered
text. `item-stock-input.spec.ts`, `item-stock-pager.spec.ts` and the two import/export
specs are the users today.

`readLocations(page, request, baseURL)` joined it on 2026-10-04 (cloud locations PR 4b
task 8) and branches the same way: local reads the `locations` store, cloud runs the
`locations` query. **Look a location up by NAME, never by id.** The ids differ between the
modes on purpose — the local default is the `'local'` sentinel, a cloud location is a
server-generated cuid, and the import remap rewrites the payload's default onto whichever
one the destination holds.

Each row carries `isHome`, not `isDefault` (since households H3a task 3.15). Local: the row
Dexie flags `isDefault`. Cloud: the FIRST row of the `locations` answer, because cloud has
no default location. So in cloud "exactly one home" is always true; what a cloud assertion
can still check is that the first location has the expected name.

**Since households H4 the cloud import has no remap** (task E.4, decision T16). A cloud
backup keeps every location id, and a local backup's `'local'` row goes where the user
picks in "Import into which location?" (`SettingsPage.chooseImportLocation`). So after a
cloud backup is restored into a NEW household, the household's own fresh "Home" and the
backup's first location both sit at `order` 0, and which one is "first" is decided by
`id`. **Look such a location up by name**, and pass the fresh "Home" to
`expectFixtureLocations` / `expectFixtureStockPerLocation` as an extra location.

### `e2e/helpers/backupAssertions.ts` — the import/export location checks, written once

`import-export-local.spec.ts` and `import-export-cloud.spec.ts` each have their own
`verifyRelations`. The two had **already drifted** — the local copy grew a seventh check for
the shelf that the cloud copy never got — and **neither asserted a location or a quantity at
all**. So every imported item could land in the wrong location, or in NO location, and both
specs still passed. Cloud locations PR 4b made that dangerous: its task 6 deleted
`mirrorStockToDefaultLocation`, the server mirror that used to stock every imported item at
the caller's default location and so hid exactly this failure.

The new checks therefore live in **one** module, not a third copy:

| Export | What it asserts |
|---|---|
| `expectFixtureLocations` | three locations (plus any `extraLocationNames`), and which one holds the backup's default rows, found by name. With no extra location it also checks that the home row (local: the `isDefault` row; cloud: the first location) has that name |
| `expectFixtureStockPerLocation` | one stock row per location, each with its own quantities |
| `expectStockNotCollapsedOntoDefault` | the two non-default rows are not sitting on the home location |

**Both fixtures describe the same three locations under the same names, with the same three
different quantities.** `e2e/fixtures/local-backup.json`'s default id is the `'local'`
sentinel; `cloud-backup.json`'s is `aaaaaa000000000000000010`. Only the ids differ, so a
fixture resolves a location by name. A local backup's `'local'` goes where the user picks;
a cloud backup keeps its own ids (households H4, decision T16).

**Do not make those quantities equal, and do not drop to one location.** With one location,
"the location the payload named" and "the caller's default" are the same id; with equal
numbers, "each row kept its own location" and "every row landed on the default" give the
same answer. Either way no assertion in this module can fail.

**A LOCAL backup's default-location NAME does not survive a `skip` import, in either
mode.** `ImportCard` runs the **`skip`** strategy whenever the payload raises no
conflict, and `skip` means "add what is missing, change nothing that is already there". The
backup's default row (`'local'`) is put on a location the destination already holds (in
cloud, the one picked in "Import into which location?"), so that row is always the one
`skip` leaves alone: local filters it out by `existingIds`, cloud does not send it as a new
location. A CLOUD backup restored into a new household keeps its default's name, because
since households H4 its location comes back under its own id. Measured 2026-10-04 — a backup whose default was
called "Fixture Home" came back as `[ "Fixture Cabin", "My Home", "Fixture Office" ]` in
both projects. That is why `destinationDefaultLocationName(baseURL)` exists and why the
default's expected name is a parameter rather than a constant in the fixture.

**The destination's name differs by mode since households H3a.** Local starts with
"My Home" (Dexie's `on('populate')`); cloud starts with "Home" (first sign-in, and again
after `clearAllData`). `homeLocationName(baseURL)` in `e2e/constants.ts` gives the right
one, and `destinationDefaultLocationName` in `helpers/backupAssertions.ts` returns it.
Until task 3.15 this was one constant, `DESTINATION_DEFAULT_LOCATION_NAME = 'My Home'`,
because the old server also said "My Home".

**`clear` and `replace` differ from `skip` — in LOCAL mode only.** `importLocations`
(`apps/web/src/lib/importData.ts`) branches on `strategy === 'skip'` and on nothing else, so
both other strategies `bulkPut` the whole location list and the local default row takes the
backup's name. Cloud keeps "Home" whatever the strategy, because `bulkCreateLocations`
skips a row whose id is already taken. So a dual-mode spec running `clear` or `replace` must
branch on `baseURL === CLOUD_WEB_URL` for the expected default name:

| strategy | local expects | cloud expects |
|---|---|---|
| `skip` | `destinationDefaultLocationName(baseURL)` ("My Home") | `destinationDefaultLocationName(baseURL)` ("Home") |
| `replace`, `clear` | `FIXTURE_DEFAULT_LOCATION_NAME` | `destinationDefaultLocationName(baseURL)` ("Home") |

`settings/import-strategies.spec.ts` does that branch in `expectedDefaultLocationName`.

**Until 2026-10-08 this section said no test covered `clear`, and that the UI reached it
"only through the conflict dialog". Both were wrong by then.** Two specs cover it —
`settings/import-strategies.spec.ts` in both projects, `settings/data-mode-migration.spec.ts`
in cloud — and `DataModeCard`'s `enableStrategyDialog` reaches `clear` with no conflict and no
file at all. The old note also gave the button as "clear and import"; it reads
**"Clear & import"** (`settings.import.conflictDialog.clear`).

**"Clear & import" is the same visible string in two different dialogs.** Since households H1
they open from different places — `ConflictDialog` from `ImportCard` on `/settings/household`,
`DataModeCard` from `AccountPanel` (the desktop sidebar's Account view, or the mobile
`/settings` accordion) — but on desktop both can be on screen at once.
Scope by role, not by text alone: `ConflictDialog` is a Radix `Dialog` (`role="dialog"`),
`DataModeCard`'s three dialogs are Radix `AlertDialog`s (`role="alertdialog"`, string
`settings.dataMode.enableStrategyDialog.clearAndImport`).

**Reading a cart row's `locationId` COLUMN needs `cartItemCountByItem(itemId, locationId:)`.**
The `Cart` GraphQL type (`apps/server/src/schema/cart.graphql`) exposes `id` and
`lastPurchasedAt` and nothing else, so there is no `locationId` field to select. That query
resolves through `where: { itemId, userId, cart: { locationId } }`, so it reads the column
rather than parsing the id string — which is the whole difference between "the client sent
the right id" and "Postgres wrote the right column".

**A cloud seed must write stock of its own.** `import-export-cloud.spec.ts`'s own
`seedCloudFixture` wrote items and no `ItemStock` rows, and relied on the server mirror. With
that mirror gone both of its tests failed on `getByRole('heading', { name: 'Fixture Item',
level: 3 })`, "element(s) not found" — the item was in the catalog and in no location. See
"A seed that writes an item must also write its stock" above; the same rule applies to a
spec's private seed, not only to `helpers/cloudSeed.ts`.

## Driving a local → cloud migration from a cloud spec

`e2e/tests/settings/data-mode-migration.spec.ts` (cloud-parity PR C, issue #334) is the only
spec that seeds LOCAL IndexedDB data while running in the `cloud` project and then watches the
app copy it up. Three things it had to get right are measured facts, not preferences.

### Seed local data only AFTER a local-mode boot

`main.tsx` calls `db.open()` **only** when the mode it read from `localStorage` is `local`. In
cloud mode Dexie never runs, so the app database does not exist. Measured 2026-10-08 on port
5174 (`CLOUD_WEB_URL`), reading `indexedDB.databases()`:

| Point in the flow | Databases present |
|---|---|
| cloud-mode boot | `Player1InventoryCloudCache@10` only |
| after `data-mode=local` + `reload()` | `Player1Inventory@180` **and** `Player1InventoryCloudCache@10` |

`180` is IDB version 18 × 10, Dexie's schema v18 with all **11** stores. Seed before that boot
and `indexedDB.open('Player1Inventory')` creates an empty database with **no object stores**,
so the seed helper throws `NotFoundError: One of the specified object stores was not found` —
the same error the stale-codegen section above describes, from a different cause.

The order is therefore: `page.goto('/')` → write `data-mode=local` → `page.reload()` →
`seedLocalFixture(page, …)`.

### The stored copy asks first (owner decision O22-A, 2026-11-18)

After the reload the copy no longer starts by itself. `PostLoginMigrationDialog` first asks
"Copy your offline data into {household}?", naming the household, once `GetHousehold` and
`GetLocations` have both loaded. The spec waits for that heading, checks the "shared" line is
absent (the E2E user owns its household), and presses **Copy into this household**. The stored strategy is
`clear`, so since households H6 task K.0 (owner decision O40) a second confirm opens: its own
**Copy into this household** is disabled until the household name is typed exactly. The spec reads the name
with `query { household { name } }`, checks the cloud seed is still there, types it and
confirms. Only then does "Copying local data to cloud…" show.

**`ImportCard`'s "Clear & import" asks for the household name too, in cloud.** Use
`SettingsPage.chooseClearAndImport(householdName)`: it presses the button, checks the typed-name
confirm (`role="alertdialog"`) is disabled, types the name and confirms. Pass `null` in local
mode, which has no household and still imports on the first press.

### Do NOT set `data-mode` in `page.addInitScript`

`addInitScript` re-runs on **every** document load. `DataModeCard.doEnableSwitch` writes
`data-mode=cloud` and then reloads, so an init script would overwrite that value on the way
through and send the flow straight back to local mode. Use `page.evaluate` plus
`page.reload()`, which runs once.

`e2e-skip-onboarding` is fine in an init script — it has to survive every reload, which is the
opposite requirement.

### The persisted Apollo cache cannot affect an E2E run

Two independent reasons, both checked in source rather than assumed:

- `createApolloClientForE2E` (`apps/web/src/apollo/client.ts`, line 143 on 2026-11-16) builds its client with a
  fresh `createCache()`. It never touches the module-level `cloudCache` that `restoreCache`
  writes into, so nothing a previous run persisted reaches an E2E client.
- `localStorage['cloud-cache-user-id']` is never written in E2E. Its only writer is
  `setLastSignedInUserId`, called from `ApolloWrapper.tsx` (line 108 on 2026-11-16) — and `main.tsx` renders
  `ApolloWrapper` only on the non-E2E cloud branch.

So a cloud spec does not need to clear the Apollo cache, and a failure that looks like stale
cloud data is something else.

## `PostLoginMigrationDialog` mounts in E2E test mode — a production change made for a test

Since cloud-parity PR C (2026-10-08), `__root.tsx` mounts `PostLoginMigrationDialog` whenever
`mode === 'cloud'`, E2E or not. It used to be gated behind `!isE2ETestMode`. **Say this
plainly: shipped code changed so that a test could reach a path.** `CloudAuthGuard` is still
gated off — it calls `useAuth()` and would redirect the run to `/sign-in`.

Why it was needed: `PostLoginMigrationDialog` is the only mount site of
`usePostLoginMigration`, and that hook is what runs the `clear` import after
`DataModeCard.doEnableSwitch('clear')` writes `migration-strategy`. With the old gate,
`DataModeCard` wrote the key in E2E and nothing ever read it, so path 2 could not be driven at
all. The hook's Clerk `useAuth()` call moved into a component shim
(`PostLoginMigrationDialogWithClerk` / `PostLoginMigrationDialogE2E`), so the hook itself
imports nothing from `@clerk/react`.

**The risk, and why it is contained.** `usePostLoginMigration` can run `clearAllData`, which
deletes every cloud row for the account. That destructive path now sits in every cloud spec's
component tree. It cannot fire by accident, and this was checked in PR C task 1 rather than
assumed:

| Check | Result |
|---|---|
| What the `cloud` project seeds into each context | an inline `storageState` object with exactly **one** entry, `{ name: 'data-mode', value: 'cloud' }` (`e2e/playwright.config.ts`). Nothing is written back to it |
| `grep -rnE "storageState\|globalSetup\|browser.newContext\|newPage\(\)" e2e/` | in PR C: one config line and one comment. No `globalSetup`, no hand-made context, no spec that saves state. **Two have joined since**, and neither seeds the key: `newUserContext` (`e2e/helpers/userContext.ts`, households H5 task F.8) writes `data-mode`, `e2e-skip-onboarding`, `e2e-user-id` and the keys its caller passes; `e2e/global-setup.ts` (E2E speed plan task S.3) opens only an API request context, with no browser and no storage |
| Scope of Playwright's `page` / `context` fixtures | test-scoped, so a `localStorage` key written by one test is gone before the next starts |

The hook needs a `migration-strategy` key to act, and nothing seeds one.

**The one case this does not cover** is a test that puts `migration-strategy` into
`localStorage` during its own run and keeps using the same page.
`settings/data-mode-migration.spec.ts` does exactly that on purpose — it clicks through
`DataModeCard`, which writes the key — so it clears IndexedDB, `localStorage` and
`sessionStorage` in its own `afterEach` even though a fresh context would have done it.
