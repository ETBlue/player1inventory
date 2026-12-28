# E2E: cloud cleanup

> Full reference for part of `e2e/CLAUDE.md`, which keeps only the rules and an
> index. Moved here word for word on 2026-12-14. **Keep it current:** when you change what a
> section describes, update it here. "Above" and "below" may point to a sibling file in this
> folder.

## Every cloud spec uses `cleanupCloudData` — since 2026-09-25

`e2e/helpers/cloudTeardown.ts` exports `cleanupCloudData(request, userIds?)`. It is the
only version of the cloud teardown. Since the E2E speed plan (tasks S.3 and S.4,
2026-11-22), the rules are:

| Rule | Why |
|---|---|
| Call it from `beforeEach` ONLY, guarded on `baseURL === CLOUD_WEB_URL` (decision D7, owner answer P3-A) | each test starts clean whatever ran before it: a test that failed half way, an `afterEach` that failed, or a killed run. The `afterEach` call cleaned the same users a second time and added nothing |
| Pass EVERY user the test uses, in ONE list: `cleanupCloudData(request, [A, B, E2E_USER_ID])` | one request. A household whose members are all in the list is deleted too (decision D6), so a household a failed test left with no owner goes with it. A user left out keeps their households |
| One string (or no argument, which means `E2E_USER_ID`) sends the `x-e2e-user-id` header; a list sends the body `{ "userIds": [...] }` | the header form is the old one, kept for one user |
| `afterEach` still closes contexts and clears IndexedDB in local mode | only the cloud cleanup left it |

The helper does **not** guard itself — without the guard a local run would fire a cloud
cleanup. `household-member-cleanup.spec.ts` is the one spec that still cleans one person at
a time inside a test, because the order of those calls is its subject.

**`e2e/global-setup.ts` cleans what a killed run left behind.** It runs once per Playwright
invocation, and only when a cloud project is selected (`selectedProjects()` in
`e2e/helpers/selectedProjects.ts`). It calls `DELETE /e2e/cleanup` with
`{ "allE2eUsers": true }`, prints the counts on one line, and throws on any error, so a
broken cleanup stops the run before the first test. Playwright 1.58 starts the `webServer`
entries and waits for their URLs BEFORE `globalSetup`, so the API server is up. Every
spec's own `beforeEach` cleans the users that spec uses; `globalSetup` is the only thing
that cleans users of specs the run does not reach.

**The route is one SQL function, so one cleanup is one database round trip** (since task
S.2). The SQL is in `apps/server/src/lib/e2eCleanupSql.ts`: `e2e_cleanup_rows` (the
deletes, written once: 31 on 2026-12-14), `e2e_cleanup` (the listed users) and `e2e_cleanup_all` (every E2E
user). It is a function and not a Prisma `$transaction`, because Prisma sends each
statement on its own: the old route took about **1.33 s** on the Neon test branch, the
function about **56–68 ms**. The E2E server creates the three functions at start
(`CREATE OR REPLACE`, inside the `if (E2E_TEST_MODE)` block of `index.ts`), so a
production server never creates them. `verify:migration` drops the `public` schema and the
functions with it; the next E2E server start makes them again. **The functions stay in the
test database after a server stops.** So a mutation run leaves the mutated text there until
the next E2E server start.

Until 2026-09-25, 11 spec files hand-rolled the same request at 19 call sites:

```ts
await request.delete(`${CLOUD_SERVER_URL}/e2e/cleanup`, {
  headers: { 'x-e2e-user-id': E2E_USER_ID },
})
```

**The bodies were identical. The one difference: the hand-rolled version never checked
the response.** A cleanup that stops working — the server is down, or a new model joins
the schema but not the delete list — returned quietly there and the test carried on. Rows
from the last test survived into the next one, and the failure landed much later, in some
other test, looking like an unrelated bug. `cleanupCloudData` throws instead, so the
failure lands on the test that owns the cleanup.

Measured on 2026-09-25 by pointing the helper at a path that 404s
(`/e2e/cleanup-MUTATION-PROOF`) and running one cloud test:

| Version | What the run reported |
|---|---|
| `cleanupCloudData` | `[cloud] item-management.spec.ts:47 user can create an item` failed with `Error: cleanupCloudData: DELETE /e2e/cleanup returned 404 Not Found`, stack pointing at the `afterEach` call site |
| hand-rolled | no cleanup error at all — the run failed one test later, inside `ItemPage.save` on a `waitForURL` timeout, with a page snapshot naming nothing about cleanup |

The section right below this one is a real case of the same failure: `/e2e/cleanup` was
deleting no `Location` rows at all, and the symptom was `cooking.spec.ts` reading `0` on
the Stock tab where the test expected `6`.

**Note the error message hardcodes the literal path `/e2e/cleanup`** rather than printing
the URL it actually called. In the proof above that made the message disagree with the
404 body. It is cosmetic, but do not read the message as proof of which URL was hit.

### A cleanup in the MIDDLE of a test needs `forgetDeletedHousehold(page)` — since 2026-11-18

`/e2e/cleanup` deletes the user's household, and the next request makes a new one with a
new id. A page that already showed the app keeps the old id in `last-household-id`. On the
next page load `HouseholdChangeGuard` (households H5b) sees a different id, clears the
cache and **reloads the page**, about 1.4 s after it opened. Whatever the test started in
that time is lost, with no error on screen: an import never runs, an open menu closes.

So after a `cleanupCloudData` that runs mid-test, once a page has loaded, call
`forgetDeletedHousehold(page)` (`e2e/helpers/cloudTeardown.ts`). It removes only that key.
The four re-import tests of `settings/import-export-cloud.spec.ts` do this. The
`beforeEach` call needs nothing: each test has a fresh context.

## `/e2e/cleanup` deletes `Location` and `ItemStock` — since 2026-09-14

Before that date the endpoint deleted 12 models and missed both. The effect was not
visible in a single run, so it went unnoticed:

- `Location` rows stayed in the test database forever. `ensureDefaultLocation`
  (then in `apps/server/src/lib/defaultLocation.ts`) returned early when the user already
  had a default location, so it never recreated a clean default. Run 2 of a location test
  saw run 1's locations. (That file was deleted in households H3a task 3.5. A new user's
  first location now comes from `ensureHousehold` in `apps/server/src/lib/household.ts`.)
- `ItemStock` rows went away by accident, through the `ON DELETE CASCADE` on their
  `itemId`, not because the endpoint asked for them.

Both models are now in the delete list: the SQL function in
`apps/server/src/lib/e2eCleanupSql.ts` since E2E speed plan task S.2 (a `$transaction` of
`deleteMany` in `apps/server/src/lib/e2eCleanup.ts` before that).
(The route's handler lived inline in `apps/server/src/index.ts` until households task 2.6
moved it, so measurements below that name `index.ts` are about the same code.)

**The guard that keeps the delete lists in step** is
`apps/server/src/resolvers/purge-coverage.test.ts`. Since households H3a task 3.10, **two**
paths hand-maintain a list — `clearAllData` (`import.resolver.ts`, since households H6a the
body of `deleteHouseholdData` in `lib/household.ts`) and `/e2e/cleanup` (the `DELETE FROM`
statements of `lib/e2eCleanupSql.ts` since E2E speed plan task S.2). The third, `purgeUserData` (`purge.resolver.ts`), was removed in
that task: it had no web caller, and it deleted by `userId`. The guard reads the source
from disk, so a mock cannot satisfy it.

**It checks every model in the schema now**, not only models that declare a `userId`
(the rule until task 3.10). For each path, every schema model is either deleted or named
in that path's `kept` list. `clearAllData` keeps `household`, `householdMember`,
`locationMember` (they go with their location), `householdInvite` and `user`;
`/e2e/cleanup` keeps none (it kept `householdInvite` from H5b task G.1 until task G.6).

**The `itemStock` line still protects no DATA.** If someone deletes it, the rows still go:
both of `ItemStock`'s foreign keys cascade. Measured 2026-09-25 — with
`prisma.itemStock.deleteMany` removed from `index.ts`, `cleanup-endpoint.spec.ts` still
read back an empty `itemStocksForItem`. The guard now fails on the missing line, and the
spec fails on the missing `itemStocks` count, but the rows are not at risk either way.

## `purge-coverage.test.ts` is a SOURCE-TEXT check — what it cannot see

**Since E2E speed plan task S.2 (2026-11-22) the `/e2e/cleanup` half reads SQL text.** For
each model it looks for ONE `DELETE FROM "<Model>"` statement in `E2E_CLEANUP_INSTALL_SQL`
(`lib/e2eCleanupSql.ts`), and checks that the text of its `WHERE` is the one allowed SQL
form for that model (built from `MODEL_PATHS` plus `SQL_RELATIONS`; the other forms are in
`SQL_CLEANUP_EXCEPTIONS`). It also checks that `lib/e2eCleanup.ts` holds no `deleteMany`
and no `$transaction`, so a delete cannot move back out of the SQL unseen. It is still a
text check, so everything below still holds: it cannot see a VALUE. The history below is
about the Prisma version of the route.

Until task S.2 the guard asserted the string `prisma.location.deleteMany(` **appears** in the file. It
never starts the server, never calls the route, and never reads the `where` clause. So
this satisfies the guard, answers HTTP 200, and deletes nothing:

```ts
prisma.location.deleteMany({ where: { userId: someWrongValue } })
```

Measured 2026-09-25 with exactly that mutation on the `location` line of `/e2e/cleanup`:

| Check | Result |
|---|---|
| `purge-coverage.test.ts` | **5 passed** — it cannot see the filter |
| `cleanup-endpoint.spec.ts` | **failed**: `models that deleted nothing: {...,"locations":0}` |

That pair is the reason the spec below exists (issue #319).

**Since 2026-11-04 the guard reads the filter TEXT** (issue #320, households H3a tasks 3.2
and 3.10). Each model has one allowed parent path (`MODEL_PATHS` in the test), so
`{ userId: someWrongValue }`, `{}` and the old `{ userId }` scope all fail it now. It still
cannot see a VALUE: `{ where: { householdId } }` passes the text check even when
`householdId` is `undefined` at run time, and Prisma reads that as no filter at all. That is
why `clearAllData` throws before its transaction when the id is missing, and why the two
specs below run against real Postgres.

## `cleanup-endpoint.spec.ts` — the behavioural guard on `/e2e/cleanup`

`e2e/tests/cleanup-endpoint.spec.ts` (added 2026-09-25, one cloud test) seeds **one row of
every model `/e2e/cleanup` deletes** — all 37 since interchangeable groups plan PR G1b (the recipe group line is written by the real `updateRecipe(groupLines)`; from G1a to G1b the spec skipped it in a `NOT_SEEDABLE_UNTIL_G1B` list) — all 32 since vendor links plan PR V1b (the link
suggestion is sent through the real MCP tool `suggest_links`) — all 31 since catalog templates plan PR M1b (the
rejected template name is written by the real `rejectNameProposals`) — all 30 since PR M1 (the
name suggestion is sent through the real MCP tool `suggest_names` with the spec's own token) —
all 29 since catalog templates plan PR N1c-1 (the
five reference models `itemNutrients`, `nutrientEffects`, `referenceOverrides`,
`nutrients` and `effects` are written by their real mutations: `createNutrient`,
`createEffect`, `setNutrientEffect`, `setReferenceOverride`, `setItemNutrients`; from PR
N1b to N1c-1 there was no writer, and the spec skipped them in a `NOT_SEEDABLE_UNTIL_N1C`
list; with the `"ReferenceOverride"` delete made to match nothing, the spec fails with
`"referenceOverrides":0`, measured 2026-12-11) —
all 24 since notes plan PR 2 (a location note
written by the real `setLocationNote` on Home; the count `locationNotes` must be at least 1),
23 since MCP plan PR 2a (the access token is
made with the real `createAccessToken` for the user's own household, and the count
`accessTokens` must be at least 1), 22 since households H7b task M.5 (the
preference row is written by a real `markLocationVisited` on the user's own location, and
the count `locationPreferences` must be at least 1), 21 since households H6b task K.8 (the
ownership offer is a real `offerOwnership` from the user, the owner, to a second member who
joined through a second invite; it is in the user's own household and TO someone else, so
only the `householdId: owned` half of the offer filter can delete it), 20 since households
H6 task J.1 (the activity
row is written by the same `createInvite` call, read back through `householdActivity`, and
first run on real SQL in task J.8), 19 since households H5b task G.6 (the invite
is made with the real `createInvite` mutation), 18 since households H3a task 3.10, 15 since
households task 2.6, 14 before it —
calls the route, and asserts every returned count is at least 1, then reads the data back
and asserts empty. It is cloud-only and has no browser: it is in the `cloud` project's
`testMatch` and the `local` project's `testIgnore`, like `location-scoped-writes.spec.ts`.

**The seed test has a 90 s time limit** (`test.setTimeout(90_000)`, since 2026-12-15). Its seed
is many requests, one after another. On the local database it takes under a second. On Neon
(`cloud-neon`) it took about 35 s and failed twice at the default 30 s, in the release 2 gate.

**The route now returns per-model deleted counts** (31 keys on 2026-12-14; the list below is
older and stops at 24. The current list is `CLEANUP_MODEL_KEYS` in `apps/server/src/lib/e2eCleanup.ts`). `prisma.deleteMany` already returns
`{ count }`; `index.ts` used to throw those away and answer `{ ok: true }`. It now answers
`{ ok: true, deleted: { inventoryLogs, locationNotes, cartItems, carts, itemTags, itemVendors,
recipeItems, itemStocks, items, tags, tagTypes, vendors, recipes, shelves,
locationMembers, locationPreferences, locations, householdInvites, householdActivities,
ownershipOffers, accessTokens, householdMembers, households, users } }` — 24 keys since notes
plan PR 2 (`locationNotes`, right after the logs: before every table a note points at), 23
keys since MCP plan PR 2a (`accessTokens`), 22 since households H7b task M.1 (`locationPreferences`; this
list left it out until PR 2a), 21 keys since households H6b task K.1, 20 since
households H6 task J.1, 19 since households H5b task G.6, 18 since households H3a task 3.10.
Between K.1 and K.8 the spec reported `"ownershipOffers":0` and failed, because nothing
seeded an offer; it was not run in that window.

**The invite statement runs BEFORE `household` and BEFORE `user`.** `HouseholdInvite.householdId`
is `ON DELETE CASCADE`, so after the household delete the count would read 0.
`createdById` is RESTRICT (decision T26), so an invite the user made in a household they do
not own would make the `User` delete fail. That is why its filter is
`OR: [{ householdId: owned }, { createdById: userId }]`. An invite the user only USED is
not deleted: `usedById` is SET NULL. The route is mounted only under `E2E_TEST_MODE`, so production
is unaffected.

### Households — the 16th to 18th models, since 2026-11-04 (households H3a, task 3.10)

The route now deletes by the households the user **owns** (a `HouseholdMember` row with
role `owner`), not by `userId`:

1. everything in each owned household, every member's role rows in it, and the household;
2. the user's OWN `HouseholdMember` and `LocationMember` rows in households they do not
   own. Both tables have a RESTRICT foreign key to `User`;
3. the `User` row, last.

**It never deletes a household the user only belongs to.** Two-user specs run cleanup once
per user. If the first call emptied a household the user was only a member of, it would
delete the other user's data before that user's own cleanup ran. Pinned only by
`apps/server/src/lib/e2eCleanup.test.ts`: no E2E spec can make a second member before task
3.11 adds `POST /e2e/household-members`.

The same four places changed together as in task 2.6: `lib/e2eCleanup.ts`,
`cloudTeardown.ts`, `cleanup-endpoint.spec.ts` (comments only: its seed already makes a
household on the first request) and this file. 15 → 18.

**Rows that belong to no household are never deleted.** A row with a null `householdId` —
left on the shared test database by `main`'s server, which does not know the column —
survives every cleanup. See the plan's *Execution* notes for the one case that breaks
first sign-in.

### The `User` row — the 15th model, since 2026-10-31 (households H2, task 2.6)

`/e2e/cleanup` also deletes the user's own `User` row, **last**, with
`prisma.user.deleteMany({ where: { id: userId } })`. Four places changed together:

| Place | Change |
|---|---|
| `apps/server/src/lib/e2eCleanup.ts` | the `deleteMany`, the `users` key, and `forgetSeenToday(userId)` after the transaction |
| `e2e/helpers/cloudTeardown.ts` | `'users'` in `CLEANUP_MODEL_KEYS` |
| `e2e/tests/cleanup-endpoint.spec.ts` | seeds the row with `createCloudUser(request, E2E_USER_ID, …)` |
| this file | 14 → 15 |

**`purge-coverage.test.ts` allows the `User` row's filter in `/e2e/cleanup` only.** Its key
is `id`, because the row IS the user, so `{ where: { id: userId } }` is an exception for
the `user` model alone. `clearAllData` deletes a household's data and leaves the account, so
it lists `user` as kept. (Until task 3.10 the guard read only models with a `userId` field,
and so said nothing about `User`.)

What guards it instead:

| Check | What it catches |
|---|---|
| `apps/server/src/lib/e2eCleanup.test.ts` | the delete order in the SQL text (`"User"` last), the `users` key, the user ids sent as a bound value, and `forgetSeenToday` running once per user, AFTER the query. Reads the SQL text and mocks `$queryRaw`; it runs no SQL |
| the same file, last test | the server's `CLEANUP_MODEL_KEYS` and this directory's `CLEANUP_MODEL_KEYS` differ. It reads `cloudTeardown.ts` as text |
| `cleanup-endpoint.spec.ts` | a `where` that matches nothing reports `"users":0`. This is the only real-SQL check |

**`cleanup-endpoint.spec.ts` does not read the `User` row back.** Its `users` count is
its only check on that row. GraphQL has no query that returns a `User` row. Since households
task 2.7, the E2E-only route `GET /e2e/users/:id` (`readCloudUser` in
`e2e/helpers/cloudUsers.ts`) can read one, and `cloud-user-row.spec.ts` uses it.

**Why `forgetSeenToday` is needed, and why after the commit.** `ensureUser`
(`apps/server/src/lib/userRow.ts`) remembers, per server process, the users it saw today,
and makes no query for them. Without the call, the next GraphQL request the same day
would skip the check and the `User` row would never be created again. Called BEFORE the
commit, a request arriving in between could find the row that is about to go, and
remember it again. `forgetSeenToday` also removes the user's run in progress from
`ensureUser`'s `inFlight` map and bumps a counter, so a run that found the row before the
delete cannot write "seen today" back afterwards.

**Every cloud test now starts with no `User` row.** The first GraphQL request of the test
creates it again through `ensureUser`, named by its id. A spec that needs the row before
any request, or with another name, calls `createCloudUser` (`e2e/helpers/cloudUsers.ts`).

**Order matters for the counts, not only for the deletes.** Every child is deleted before
its parent, so each count is the number of rows that statement removed. Move the
`"Item"` delete above the `"ItemTag"` delete in `lib/e2eCleanupSql.ts` and the `ItemTag`
rows go by `ON DELETE CASCADE` instead, reporting 0 (measured in task S.2:
`cleanup-endpoint.spec.ts` fails with `itemTags: 0`).

**`cleanupCloudData` checks the KEYS, never the counts.** It runs in the `beforeEach` of
every cloud spec, where zero rows is normal and correct: after a passing test the next
`beforeEach` deletes that test's rows, and after a clean start it deletes nothing. A "count above zero" check there would fail every
clean run. So the helper asserts only that the body carries a numeric count for every key
in its own `CLEANUP_MODEL_KEYS` list, and throws naming the missing model otherwise. The
"at least 1" assertion lives in the spec, which seeds first.

**What the spec proves, and what it does not:**

| Failure | Caught by | Measured 2026-09-25 |
|---|---|---|
| Wrong `where` on a listed model | the spec only | `purge-coverage` 5 passed; spec failed with `"locations":0` |
| A model with a `userId` dropped from the list | both | `purge-coverage` 1 failed / 4 passed; spec failed with `no deleted count for shelves` |
| `ItemStock` dropped from the list | the spec only, and only on the reported COUNT | `purge-coverage` 5 passed; spec failed with `no deleted count for itemStocks`. The rows themselves still went, by cascade. |
| The seed silently writing nothing | the seed assertion, and the count assertion too | `createShelf` removed → failed at `expect(before.shelves).toHaveLength(1)`, before the route was called. The seed assertion is not the only guard here — a dead seed also makes every count 0. What it adds is that the failure names the seed instead of blaming the route. |

**Three models are never read back**: `ItemTag`, `ItemVendor` and `RecipeItem`. GraphQL
exposes them only through `Item.tagIds`, `Item.vendorIds` and `Recipe.items`, and all three
parents are gone by the time the readback runs. Their `deleted` counts are the only check
on them. `ItemStock`'s readback is weak for the cascade reason above; its count is what
speaks for it.

**`Location` is read back LAST, because reading it recreates one.** The `locations` query
calls `requireHousehold` (`apps/server/src/lib/authz.ts`), which runs `ensureHousehold`
(`apps/server/src/lib/household.ts`). For a user with no household, that is first sign-in:
it makes a household, one location and the user's `HouseholdMember` and `LocationMember`
rows. So the readback asserts exactly one location and that its id is neither of the two
the spec seeded. The next test's `beforeEach`, or the next run's `globalSetup`, deletes
that fresh row (an `afterEach` did until E2E speed plan task S.3).

**Between households H3a tasks 3.5 and 3.10, `afterEach` could not delete it.**
`/e2e/cleanup` did not delete `HouseholdMember` rows then, and that row's foreign key to
`User` is `ON DELETE RESTRICT`, so the cleanup's `user.deleteMany` failed with `P2003` and
the whole transaction rolled back. Task 3.10 added the household rows to the list, and the
first run after it deleted the households those earlier runs had left behind.

### The consequence: every cloud test now starts with zero locations

Deleting `Location` on cleanup means every cloud test starts with **zero** locations. A
cloud seed that writes stock therefore writes before anything has created a default
location.

**Until 2026-09-16 that write was dropped in silence** (issue #287).
`mirrorStockToDefaultLocation` ended with `if (!locationId) return`. The item was created,
`Item`'s legacy columns were set, and no `ItemStock` row was written. (That function lived in
`apps/server/src/lib/stockDualWrite.ts`, which **cloud locations PR 5 deleted** along with
`Item`'s five legacy columns. The file no longer exists; the consequence in this section's
heading — every cloud test starts with zero locations — is unchanged.) The pantry then showed the item below the "not stocked here"
divider with a quantity of 0, and nothing anywhere reported an error.

This caught `cooking.spec.ts` on 2026-09-14. Measured, not guessed: with `Location` removed
from the cleanup list again, the cloud cooking test **fails on run 1 and passes on run 2** —
run 1's app created the default location, and the old cleanup left it behind for run 2. So
that test had been passing on a leaked row, and would have failed on any genuinely fresh
database.

**The server no longer drops the write.** Today every stock write takes its location id
from the caller — `writeStock` in `apps/server/src/lib/itemStockWrite.ts`, and the
`ItemStock` bulk imports in `import.resolver.ts` — so there is no silent fallback to drop
it into.

Where the server makes or picks a location by itself today (households H3a task 3.5
deleted `ensureDefaultLocation` and `apps/server/src/lib/defaultLocation.ts`):

| Case | Code | What it does |
|---|---|---|
| first sign-in | `ensureHousehold` in `apps/server/src/lib/household.ts`, reached through `requireHousehold` in `apps/server/src/lib/authz.ts` | a user with no household gets one, plus one location ("Home" in English) at `order: 0`, and an `organizer` row on it. There is no `isDefault` column since households H3a task 3.14. The `locations` query is the usual first caller. |

**No import row is put in a location the server picks** (since households H4 task E.3).
Until then a fallback in `apps/server/src/lib/authz.ts` (decision H12) sent an import log
with no `locationId`, and a cart whose id named no usable location, to the caller's first
writable location. It is deleted. Now:

| Import row | Server answer |
|---|---|
| a log with no `locationId` | `BAD_USER_INPUT`, `extensions.reason` `IMPORT_NEEDS_LOCATION`, nothing in the batch is written |
| a cart id with no `:` (a bare id such as `no-vendor`) | `BAD_USER_INPUT`, nothing written |
| a cart id or log naming a location that does not exist, or one in another household | `FORBIDDEN`, nothing written |

A spec that imports into cloud must name a real location for every log and cart.
`cart-id-cross-user-leak.spec.ts` test 1 pins the bare-id refusal for two households, and
its test 2 is the old leak test moved onto a location-prefixed id (households H4 task E.6).

**Every bulk import mutation also asks the household role `manager` first** (households H4
task E.3, the import role gate). A spec that imports as a second person must make that
person a household `manager`, not a `member`. `shared-cart.spec.ts` imports as `IMPORTER`
(a `manager` with `participant` on Home) for this reason.

**`ensureCloudHomeLocation(request)` (`e2e/helpers/cloudSeed.ts`) is worth calling
first.** It runs the `locations` query (which runs first sign-in) and returns the FIRST
location in the answer: "Home", at `order` 0, on a clean account. `seedCloudFixture` needs
that location's id (to map the fixture's home key onto) and its name (to decide whether to
rename it). `cooking.spec.ts`, `item-logs.spec.ts`, `shopping.spec.ts` and
`item-list-state-restore.spec.ts` also call it, because their stock writes need a location
id.

It was `ensureCloudDefaultLocation` until households H3a task 3.15, and picked the row with
`isDefault: true`. Task 3.14 dropped that column from the server, so every spec that
selected `isDefault` failed GraphQL validation (`Cannot query field "isDefault" on type
"Location"`). Measured on the branch before task 3.15: **76 of 130** cloud tests failed,
**57** of them with that error and the other 19 on the old "My Home" name (in `locations.spec.ts` and `location-switcher.spec.ts`).

**A cloud location is never "the default" any more.** "First" means first in the server's
answer, which is sorted by `order`, then by `id`. The web app uses the same rule for its
fallback active location (`useActiveLocation`). The cloud import picks no location by
itself any more: since households H4 task E.4 a cloud backup keeps every location id, and
a local backup's `'local'` row goes where the user picks in "Import into which location?"
(`fetchCloudDefaultLocationId` is deleted).
