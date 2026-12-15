# Test discipline: full text and history

> Moved verbatim from the root `CLAUDE.md` on 2026-12-06, to make that file shorter. The
> rules stay in the root `CLAUDE.md` in short form. This file keeps the full text: history,
> measurements, per-phase tables and examples. Counts and dates below were true when written.
> Measure again before you quote them. Words like "above" and "below" point inside the old
> root `CLAUDE.md`; most of those sections are now in this file or in its sibling files listed
> in the root `CLAUDE.md`.

### Component Development

**Always create Storybook stories for new components:**
- Every new component should have a corresponding `.stories.tsx` file
- Include multiple stories showing different states and variants
- Use realistic data that demonstrates the component's purpose

**Smoke tests:** every `.stories.tsx` has a matching `.stories.test.tsx` using `composeStories` + React Testing Library. Assert a key UI element (role, text, heading) — not `container.firstChild` or `'Loading...'`.

**A story that renders its own static markup instead of the component satisfies that
rule and proves nothing.** `ImportCard`'s `index.stories.tsx` carried three such stories
until 2026-10-13 — `ImportingProgress`, `ImportError` and `ImportDone`, each a
hand-written `<div>` with a `render:` function that never mounted `ImportCard`. Their
smoke tests asserted text inside those fixtures, so they passed against any version of
the component. Measured: deleting the whole 23-line `phase === 'error'` branch from
`ImportCard.tsx` left the story test **4 of 4 green**, "ImportError renders Retry
button" included.

Two tells, both visible by reading the file:

| Tell | What it means |
|---|---|
| the story has a `render:` returning markup, not the component | the smoke test is testing the story |
| the markup's classes differ from the component's | the fake has drifted, so it is not a visual reference either |

Those three had drifted: `text-sm` where the component uses `text-xs`, and `bg-muted`
on the progress track where the component uses `bg-background-elevated`. `bg-muted`
matched no token in `design-tokens/theme.css` and was the only one in `apps/web/src`,
so the track rendered with no background at all.

**A component phase reachable only through a module it imports gets a `.test.tsx`, not a
story.** A story cannot `vi.mock`. Storybook 10.2.6 does support `sb.mock`, but it is
declared repo-wide in `.storybook/preview.tsx` and still needs a `play` function to drive
the component into the phase. For `ImportCard`'s error phase that was judged too much
machinery, so the three fakes were deleted and the coverage lives in `index.test.tsx`.

**Never `export` a fixture from a `.stories.tsx`.** CSF treats **every** named export as a story, so an exported plain object becomes a sidebar entry that fails to render when opened. Keep fixtures module-local (`const`, no `export`). `stock.stories.tsx` exported three (`CLOUD_ITEM`, `CLOUD_LOCATIONS`, `CLOUD_STOCKS`) and produced three broken entries — `pages-item-stock--cloud-item`, `--cloud-locations`, `--cloud-stocks`. If a fixture really must be shared, put it in a separate module (like `@/test/cloudFixtures.ts`) or list it in the meta's `excludeStories`.

`pnpm build-storybook` compiles such a file without complaint, so it proves nothing here. The sidebar is built from `apps/web/storybook-static/index.json`; check that file for the story ids:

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


### Proving a Test Works (Mutation Check)

A green test proves the test passes. It does **not** prove the test would catch a
regression — and that is the only reason the test exists. Before claiming a behaviour
is covered:

1. Delete or invert that behaviour in the **source**
2. Re-run the test — it must go **RED**
3. Restore, and confirm green again

If the test stays green, the test is wrong, not the mutation. Fix the test.

**The failure is almost always the fixture, not the assertion.** A fixture that cannot
distinguish the right implementation from a wrong one passes against both. Location
scoping is the canonical example in this repo:

```ts
// VACUOUS — passes against code that ignores location entirely
// Given 3 items, all stocked in the active location
expect(card).toHaveTextContent('3 in vendor')
```

With one location, "count items stocked here" and "count every item" return the same
number. **Every location-scoped test needs a fixture stocked only at *another*
location** — see the `stockId` trap in `apps/web/src/lib/quantityUtils.ts`.

**An EMPTY destination is the same failure.** Cloud-parity PR C's first version of
`e2e/tests/settings/data-mode-migration.spec.ts` could not tell the `clear` import strategy
from `replace`. The mutation check — press "Overwrite conflicts" instead of "Clear & import" —
passed in 17.5s. The cause was the fixture: the cloud account was empty before the migration,
so `clear` deleted nothing, `replace` collided with nothing, and both left the same account
behind. The fix was to seed one item and one location in cloud that the local payload never
names. `clear` deletes them; `replace` keeps them. **A strategy that deletes needs something
to delete.**

**An absence or a zero count can be satisfied by the loading state.** Two E2E specs, two
different assertions, one hole. Measured 2026-10-12 (issue #323):

| Spec | Assertion | Mutation | Result |
|---|---|---|---|
| `e2e/tests/settings/shelves.spec.ts` | `expect(getByText('My Test Shelf')).not.toBeVisible()` | cloud `deleteShelf` made a no-op returning `true` | **passed** in 11.1s |
| the same spec before that work, running in `local` only | the same assertion | local `deleteShelf` in `apps/web/src/db/operations.ts` made a no-op | **passed** |
| `e2e/tests/settings-global-pages.spec.ts` | two `toHaveCount(0)` checks | — | same shape, caught by reading it |

The page renders an empty list while its refetch is still in flight. The first paint
satisfies the absence check, and the test is over before the real data arrives.

**The fix: assert something PRESENT first, then assert the absence.** That proves the list is
rendered. Better still, read the state back from the backend — `readShelves` in that spec,
`e2e/helpers/stockReadback.ts` for `ItemStock`. A fixed `page.waitForTimeout` also works and
goes stale, so do not use it.

**This was not caused by moving the spec into cloud.** The local-only version had the same
hole and nobody had seen it. Writing the mutation check is what found it.

**The obvious locator is often the weak one.** `settings-global-pages.spec.ts` wanted
`getByRole('checkbox', { name: 'Remove Milk' })`. With the behaviour broken that element does
not exist, so the mutation failed as a locator timeout — which proves much less than a value
difference. The locator now matches either label, `/^(Add|Remove) Milk$/`, and the same
mutation fails as `Expected: checked / Received: unchecked`. **Prefer a locator that still
resolves when the behaviour is broken, so the assertion fails on the value.**

**`expect(plainValue)` has no auto-retry, and a click resolves before the mutation commits.**
`expect(locator)` retries; `expect(someArray)` does not. And `.click()` resolves when the
click is dispatched, not when the write it starts has landed. So a backend readback placed
right after a click **fails against correct code**: measured 2026-10-12 in `cloud` with the
resolver unmodified, test 6 of `unified-item-search.spec.ts` reported `Expected value:
"item-milk" / Received array: []`. **Use `expect.poll` for a backend readback that follows a
click.** A "before" readback, asserting an id is not there yet, stays a plain `expect` — it is
a negative control, and the state it reads holds from the seed onward.

**The branches of one transaction are not interchangeable.** A task brief for issue #323 said
to "drop one of its `createMany` calls" to prove the new spec covers `applyShelfFilterPicks`.
Measured 2026-10-12 in `cloud`:

| Line commented out | Result |
|---|---|
| `tx.itemTag.createMany` (`apps/server/src/resolvers/shelf.resolver.ts:116`) | **2 tests red** |
| `tx.itemVendor.createMany` (same file, line 123) | **all 10 pass** |

So "one of" can be satisfied by the choice that proves nothing. **Name the specific branch,
and check that the other branches are reached at all.** Here they are not — see the
`applyShelfFilterPicks` gaps listed later in this section.

**Negative controls legitimately stay green.** "No divider renders when every group is
stocked here" *should* pass when the partition is deleted — removing code does not add
a divider. Those are fine, but they are not evidence. Name them as such rather than
counting them toward coverage.

**Report which mutations you ran and that each went red.** "I added tests" and "I
verified these tests fail without the behaviour" are different claims; only the second
one means anything.

**Never undo a mutation with `git checkout -- <file>` while the branch has uncommitted
work.** That command restores the file to `HEAD`, which on a multi-task branch is a
*previous task's* commit — so it silently throws away every edit you have made since. It
happened on 2026-10-28, task 5 of issue #327: the restore reverted the task's own four
resolver edits mid-run and produced **14 failing tests** that looked catastrophic and were
an artefact of the restore, not of the code.

**The safe way: copy the finished, green files aside first, then restore from the copies.**

```bash
cp apps/server/src/resolvers/import.resolver.ts /tmp/green-import.resolver.ts   # before the mutation
# …break the line, run the test, see it red…
cp /tmp/green-import.resolver.ts apps/server/src/resolvers/import.resolver.ts   # restore
```

Committing before each mutation check also works. `git stash` does not: it stashes the
whole tree, including the mutation you are trying to isolate.

**`vi.clearAllMocks()` leaves a queued `mockImplementationOnce` in place.** It clears call
records only. So when a mutation stops the code that would have consumed that queued stub,
the stub survives into a **later** test and makes that test fail for an unrelated reason.
Measured in task 6 of issue #327: one extra red test that read as a second failure and was
an artefact of the first.

**Use `vi.resetAllMocks()` in any file whose helpers queue a `…Once` stub.** It drops the
queue, and since Vitest 2 `mockReset` restores the implementation handed to `vi.fn(impl)`,
so a wrapped fake delegate keeps its real behaviour. It is unsafe only in a file that arms a
`mockReturnValue` / `mockResolvedValue` at **module scope**, which `resetAllMocks` would
wipe — check for that before switching.

**Write test doubles to model the constraint, not the happy path.** A fake that cannot
distinguish the right implementation from a wrong one passes against both, exactly like a
weak fixture. The server suite has hit this six times:

- a `findFirst` fake hardcoding `i.userId === where.userId` leaves an ownership guard green
  even when `userId` is dropped from the resolver. The fix is to model Prisma's own
  semantics: `where.userId === undefined || i.userId === where.userId`
- a `createMany` fake that silently dedupes hides the `P2002` real Postgres would throw,
  leaving a read-then-union unpinned
- a `cartItem` fake that walks `where` key by key **ignores a key it does not know**. PR 3c
  moved two resolvers onto the relation filter `where: { itemId, userId, cart: { locationId } }`,
  and both fakes dropped `cart` on the floor — one was a plain `vi.fn()` told to resolve to a
  number. Every test would have passed against a resolver with no location scope at all. The
  fix is `src/test/cartItemFake.ts`, one shared matcher that resolves `cart` by following
  `CartItem.cartId` to its `Cart` row and reading that row's `locationId` column
- an `upsert` fake that **ignores its `update` payload**. `shoppingFake.cart.upsert`
  returned an existing row untouched, under a comment claiming `update: {}` was the only
  payload any resolver passes. `bulkUpsertShoppingCarts` passes a real one, so every
  column that upsert writes was unpinned — a wrong `locationId` in `update` was dropped
  on the floor and the test passed either way. Found in PR 4a task 4; it now applies the
  payload key by key, Prisma's own semantics
- a `create` fake that **invents an id and throws away columns it was handed**.
  `stockFake`'s `location` and `itemStock` stores and `inventoryLogFake` all did this. It
  is harmless for resolvers that generate their own ids, and wrong for the 22 bulk import
  mutations, which must preserve the payload's ids: no test could see an id being lost, a
  `P2002` on a primary key already taken, or an `upsert` whose `update` moved a row. Found
  in PR 4a tasks 3, 5 and 6. All three now honour `data.id`, enforce the primary key, and
  keep `create` and `update` apart
- **no fake at all.** Nine models' ownership was untestable. **Five of the nine —
  `Item`, `Tag`, `TagType`, `Recipe` and `Shelf` — had no Prisma double anywhere in
  `apps/server/src/test/`**, and `createMany({ skipDuplicates: true })` was modelled for one
  model only (`shoppingFake.cart.createMany`). The doubles that covered the other four could
  not be reused: `shoppingFake.vendor.create` ignores `data.id` and generates
  `vendor-${++seq}` (line 106), `cartItemFake` exports **no client at all** — only the
  `cartItemMatches` matcher (since 2026-11-04 the export is `filterCartItems`) — and `inventoryLogFake` has no `findFirst`. A missing fake does
  not report as missing. It reports as "no test for this model", which reads like a gap in
  coverage rather than a gap that cannot be closed. Fixed 2026-10-28 (issue #327) by
  `apps/server/src/test/ownedRowFake.ts`

**`ownedRowFake` is the shared double for the account-scoped models** — `Item`, `Tag`,
`TagType`, `Vendor`, `Recipe`, `InventoryLog` and `Shelf` (and it was for `Cart` and
`CartItem` until households H3b; see `cartFake` below). One generic
stateful store, `createOwnedRowFake<Row extends { id: string; userId: string }>`. Use it;
do not write a per-model double beside it. What it models, each for a failure listed above:

| It does | Because |
|---|---|
| applies `where` **key by key** (`where.x === undefined \|\| row.x === where.x`), with `id` and `userId` as a string or `{ in: [...] }` | a hardcoded `row.userId === where.userId` keeps a scoping test green after the resolver drops the scope |
| **throws** on a `where` key it does not understand | the `cartItemFake` failure above — a dropped relation filter was ignored silently |
| `create` and `createMany` honour `data.id` and raise `P2002` on a taken id | the 22 bulk import mutations must preserve the payload's ids |
| `createMany({ skipDuplicates: true })` skips a taken id; **without** the flag it raises `P2002` | four `bulkCreate*` write this way, and only `shoppingFake.cart.createMany` modelled it before |
| `create` and `createMany` require a `userId` | it is NOT NULL on all nine models |
| `upsert` keeps `create` and `update` apart and applies `update` key by key | this is what makes a `userId` left in `update` visible as a row that changed owner |
| `findUniqueOrThrow` raises `P2025` | four closing reads use it |
| `update` and `delete` act on one row and raise `P2025` when none matches; `updateMany` returns a count | the catalog writes in `tag.resolver.ts` / `vendor.resolver.ts` (added 2026-11-04) |
| an optional `columns` list of extra `where` keys (plain value, `null`, or `{ in }`); any other key still throws | `Tag` is filtered by `typeId` and `parentId`, `CartItem` by `cartId` |
| an optional `relations` hook | `Item`'s `include: { tags, vendors }` and `Recipe`'s `include: { items }` resolve out of junction stores the test file owns |

**It applies an `update` payload with `value !== undefined`, not `'key' in data`** — Prisma's
own rule, and the opposite of what the design doc for issue #327 specified. `'key' in data`
is wrong for this codebase: `bulkUpsertRecipes` passes
`lastCookedAt: … : undefined`, Prisma treats an explicit `undefined` as "not mentioned", and
`'key' in data` would write `undefined` over a stored column — making a **correct** resolver
fail its test. Decided in task 2 of that branch and confirmed by mutation in task 5.

`ownedRowFake.test.ts` pins each row of that table directly, because several are unreachable
from the resolvers and an unreachable guard invites deletion as dead code — the reasoning
`stockFake.test.ts` records.

**`cartFake` is the shared double for `Cart` and `CartItem`** — since households H3b task B.2
(`apps/server/src/test/cartFake.ts`, pinned by `cartFake.test.ts`). Use it for any cart test;
do not put carts back on `ownedRowFake`. Its header says why `ownedRowFake` does not fit:
`Cart` has no scope column any more, and `CartItem` needs a relation filter, a compound
unique key and `{ increment }`. What it models:

| It does | Because |
|---|---|
| raises `P2002` on a second `(cartId, itemId)` row, in `create`, `createMany`, `upsert`, `update` and `updateMany` | without it, a test of "two adds make one row with the sum" passes against code that never merges |
| `upsert` on `{ cartId_itemId }`, with `quantity: { increment }` or a plain number | `addToCart` and the two cart item imports write this way |
| **throws** on a `userId` `where` key, on both models | `CartItem.userId` means "added by" and is never a scope (H3b rule 13). `cartItemFake.ts`'s `filterCartItems` refuses it too |
| keeps both stores in one state object, registered with `runInTransaction` | a rollback restores carts and rows together |

**The Prisma fake models `$transaction` rollback, and only one of its two forms.**
`src/test/stockFake.ts` exports `runInTransaction`, which snapshots every registered store
with `structuredClone`, keeps the writes when the callback returns, and restores the
snapshot when it throws. Import it; do not write a second copy, because a second copy that
silently does nothing would leave every atomicity test reporting as covered.

**Every shared fake returns a COPY of the stored row, never the row itself** — since
2026-11-15 (commit "test(server): make the shared Prisma fakes return copies"). Prisma
returns a new object for every call. Before that date `stockFake`, `inventoryLogFake`,
`shoppingFake` and `ownedRowFake` returned the LIVE row, so "the row read before a write"
and "the row after it" could be one object, and a value computed from the wrong one still
came out right (found in households H3b task B.6). They now use `structuredClone`, so `Date`
fields are copied too. `cartFake`, `userFake` and `householdFake` already returned copies.
Pinned in `stockFake.test.ts`, `ownedRowFake.test.ts` and `fakeCopies.test.ts`. A test that
changes a returned row changes nothing in the store; to change the store, write to
`fake.state` directly.

Only the **interactive callback** form is modelled — `$transaction(async (tx) => …)`. The
array form, `$transaction([p1, p2])`, throws a clear error on purpose: JavaScript evaluates
the array before `$transaction` is called, so the fake's writes have already landed, and a
snapshot taken then would report a rollback that never happened. **No source file uses the
array form today.** The last user was the `/e2e/cleanup` route
(`apps/server/src/lib/e2eCleanup.ts`); since E2E speed plan task S.2 (2026-11-22) it makes
one `$queryRaw` call to a SQL function instead. Check with
`git grep -n '\$transaction(\[' -- apps/server/src`: measured 2026-11-23, it finds only
`src/test/stockFake.ts` and `src/test/stockFake.test.ts`, the fake's own refusal and its
test. (This said "one place: `/e2e/cleanup`" from 2026-11-04, households H3a task 3.10, and
"four resolvers: import, purge, location, `index.ts`" before that.)

Note also that **no *unit* test executes the resolvers against real SQL** — every server
test runs against a hand-written stateful Prisma fake. Cloud **E2E** does hit real
Postgres (`E2E_TEST_MODE=true` routes `prisma.ts` at the local E2E database, or at
`TEST_DATABASE_URL`, a dedicated Neon branch, with `E2E_DATABASE=neon`; see `e2e/CLAUDE.md`,
*The local E2E database*), but only for the spec files in `CLOUD_SPECS` in
`e2e/playwright.config.ts` (the `cloud` project's `testMatch`) — that list is opt-in and covers **48 of the 52 spec files in
`e2e/tests/`** (measured 2026-11-30, after the quick edit plan task Q.9 added
`quick-edit-stock-settings.spec.ts`; 47 of 51 earlier that day, after the settings link and
Back plan task B.9 added `settings-link-back.spec.ts`; 46 of 50 on 2026-11-29, after catalog
names PR 2 task S.6 added `catalog-names-api.spec.ts`; 45 of 49 on 2026-11-28, after the item relations Save task B.8
added `item-relations-save.spec.ts`; 44 of 48 on 2026-11-27, after the "Active here" switch
task W.6 added `item-stock-active.spec.ts`; 40 of 44 on 2026-11-22, after households H7b task M.5 added
`location-sort.spec.ts`; 39 of 43 on 2026-11-21, after households H7a task L.6 added
`household-switch.spec.ts`; 38 of 42 on 2026-11-20, after households H6b task K.8 added
`household-ownership.spec.ts`; 37 of 41 earlier that day, after households H6a task J.8 added
`household-activity-purges.spec.ts`; 36 of 40 on 2026-11-19, after households H5c task H.8 added
`location-people.spec.ts`; 35 of 39 on 2026-11-18, after households H5b task G.10 added
`household-invites.spec.ts`; 34 of 38 on 2026-11-17, after households H5 task F.8 added
`shared-household.spec.ts`; 33 of 37 earlier that day, after households H4 task E.6 added
`settings/import-households.spec.ts`; 32 of 36 on 2026-11-16, after households H3c-2 task D.5 added
`live-pantry.spec.ts`; 31 of 35 after H3c-1 task C.6 added `live-cart.spec.ts`; 30 of 34 on 2026-11-15, after households H3b task B.9 added
`shared-cart.spec.ts`; it was 29 of 33 on 2026-11-04, after households H3a task 3.11 added
`cloud-roles.spec.ts` and `household-member-cleanup.spec.ts`).
**Count it rather than quote it.** This line said "20 files today (of 27 spec files)" until
2026-10-12, by which point both numbers were wrong by 3:

```bash
awk '/^const CLOUD_SPECS = \[/,/^\]/' e2e/playwright.config.ts \
  | grep -c "spec\.ts'"                                 # the cloud list
find e2e/tests -name '*.spec.ts' | wc -l              # every spec file
```

Measured 2026-11-30: **48** and **52** (46 and 50 on 2026-11-29, 44 and 48 on 2026-11-27, 40 and 44 on 2026-11-23). **The `awk` range changed on 2026-11-23** (E2E speed
plan task S.8). The cloud list moved out of the `cloud` project into `const CLOUD_SPECS`, so
the `cloud` and `cloud-neon` projects can share it. The command this block gave before,
`awk "/name: 'cloud'/,/name: 'pwa'/" … | grep -c "spec\.ts'"`, prints 0 since then.

**The command this block used to give printed 0, and had done so since 2026-10-30.** It
was `awk "/name: 'cloud'/,0" … | grep -m1 testMatch | grep -o "'\*\*/[^']*\.spec\.ts'" | wc -l`.
It only worked while the whole `testMatch` array sat on one line. The Biome sweep of `e2e/`
(issue #346, commit `e015378d`) put one entry per line, so the line holding `testMatch`
holds no spec name. Measured: the old command gives 25 on the commit before the sweep and 0
on the sweep itself.
The command after it counted every spec name between the `cloud` and `pwa` project headers.
That worked until the list moved into `CLOUD_SPECS` (see above).

The 4 files outside the `cloud` project today are `a11y.spec.ts`, `pwa-offline.spec.ts`,
`settings/import-export-local.spec.ts` and `onboarding.spec.ts`. The first three cannot run
there. **`onboarding.spec.ts` could be listed and must not be** — see issue #347:
`useOnboardingSetup` writes to Dexie in both modes, so a cloud run of its template test
would reach zero resolvers and still pass its URL assertion.

**A resolver exercised by no cloud spec has never touched SQL at all**, and a manual smoke
test is owed for anything transactional.

Nine of the 26 counted on 2026-10-31 cover location or stock surfaces. Three were added 2026-09-14 (issue #284):
`settings/locations.spec.ts`, `location-switcher.spec.ts` and
`location-not-stocked-here.spec.ts` — 22 cloud test cases. They give the first real-SQL
coverage of `createLocation`, `updateLocation`, `deleteLocation`, `reorderLocations`, the
`locations` query with `ensureDefaultLocation` (replaced by `requireHousehold` and first
sign-in, `apps/server/src/lib/household.ts`, in households H3a task 3.5), `upsertItemStock`,
`addItemToLocation` and the `itemStocks` / `PantryData` read.

The fourth is `location-scoped-writes.spec.ts`, added 2026-09-23 — 4 cloud test cases, and
the first real-SQL coverage of the four location-scoped WRITE resolvers PRs 3b and 3c
shipped: `checkout` (cart.resolver.ts), `consumeRecipes` (recipe.resolver.ts), and
`removeItemFromLocation` + `applyUnitSwitch` (itemStock.resolver.ts). It replaces the three
manual smoke tests those PRs owed. It is the only cloud spec with no browser at all — it
calls GraphQL through `makeGql` and asserts server state the same way, because what it
tests is which `locationId` a row is written to. It is therefore in the `local` project's
`testIgnore` as well as the `cloud` project's `testMatch`.

> This paragraph used to end "and `InventoryLog` exposes no `locationId` field to read
> back". That was true until cloud-locations PR 4a task 2, which added `locationId: ID!` to
> the `InventoryLog` GraphQL type. The spec still needs no change, and its reason for
> having no browser still stands — but a new test may now assert a log's location through
> GraphQL instead of through server state.

Five more joined on 2026-09-24, also issue #284 — `recipes-group.spec.ts`,
`vendors-group.spec.ts`, `shelves.spec.ts` (2 cloud test cases each),
`item-stock-input.spec.ts` (3) and `item-stock-pager.spec.ts` (4 of its 5). They give the
first real-SQL coverage of the group views' badge and total maths — `getOutOfStockCount`,
`getLowStockCount` and the packed totals in `RecipeGroupView`, `VendorGroupView` and
`ShelfGroupView` — and of the Stock-tab number inputs and all-locations pager against real
per-location `ItemStock` rows. **The three group specs seed one location, so they are not
location coverage**: with one location "count stock here" and "count all stock" give the
same answer. `item-stock-pager.spec.ts` seeds several and is.

`cleanup-endpoint.spec.ts` joined on 2026-09-25 (issue #319) — 1 cloud test case, no
browser, like `location-scoped-writes.spec.ts`. It is not resolver coverage: its subject is
the `DELETE /e2e/cleanup` route, whose handler is in `apps/server/src/lib/e2eCleanup.ts`
(`index.ts` only mounts it). It seeds one row of all 21 models that route deletes (14
before households task 2.6 added the `User` row, 15 before households H3a task 3.10 added
the three household tables, 18 before households H5b task G.6 added `HouseholdInvite`, 19
before households H6 task J.1 added `HouseholdActivity`, 20 before households H6b task K.1
added `OwnershipOffer`; the offer is seeded by a real `offerOwnership` since task K.8), calls it, and asserts every returned deleted count is at least
1. `purge-coverage.test.ts` guards the same route but only as SOURCE TEXT. Since issue #320
it checks the filter's TEXT against one allowed form per model, but it still cannot see a
value, so a filter whose variable is wrong or `undefined` passes it. See `e2e/CLAUDE.md`
for the measured before/after.

`cart-id-cross-user-leak.spec.ts` joined on 2026-10-03 (cloud locations PR 4b task 1) — 1
cloud test case, no browser, like the two above. **It is a labelled negative control, not
coverage.** It reproduces issue #327 against real Postgres: two users each create a cart
with the bare id `'no-vendor'`, and the second user's cart items end up in the first user's
cart row. `Cart.id` is a global primary key, so that collision is real with or without 4b
and the spec is green either way — the proof of 4b's client-side fix is a unit test in
`apps/web/src/lib/importData.test.ts`. It is the **first cloud spec to use two users**:
`makeGql(request, userId)` and `cleanupCloudData(request, userId)` now take an optional user
id, defaulting to `E2E_USER_ID`, so the 18 existing call sites are untouched.
**That paragraph is history.** The import ownership guard (#327) made the spec real coverage,
and since households H4 task E.6 it holds 3 tests: a bare cart id is refused with
`BAD_USER_INPUT` for both households (#361), another household's location-prefixed cart id
is refused with `FORBIDDEN` and its cart items are skipped, and each household's own
prefixed id is written. See the header of the spec.

`settings/import-export-cloud.spec.ts` grew from **2 to 6** cloud test cases in PR 4b task
8, and `settings/import-export-local.spec.ts` from 3 to 4. Before that, **neither
`verifyRelations` copy asserted a location or a quantity**, so every imported item could
land in the wrong location and both specs still passed. They now read each location's
quantities back through `e2e/helpers/stockReadback.ts` and assert them in one shared module,
`e2e/helpers/backupAssertions.ts`. Their fixtures seed **three** locations with three
different quantities, which is what lets those assertions fail. This is the first real-SQL
coverage of the four bulk mutations 4a added — `bulkCreate`/`bulkUpsertLocations` and
`bulkCreate`/`bulkUpsertItemStocks`. A cart row's `locationId` **column** is read through
`cartItemCountByItem(itemId, locationId:)`, because the `Cart` GraphQL type exposes no
`locationId` field.

Three more joined on 2026-10-12 (issue #323) — `settings/shelves.spec.ts` (1 cloud test
case), `settings-global-pages.spec.ts` (2 collected, 1 run until households H3a task 3.15 —
its second test skipped cloud because the sidebar was the same markup in both modes; since
task 3.13 the 🏠 label shows the household name in cloud, so both run there now) and `unified-item-search.spec.ts` (10). The `cloud` project
went 108 → **121** collected and 22 → **25** files. They give the first real-SQL coverage of
four resolvers in `apps/server/src/resolvers/shelf.resolver.ts`: `shelf(id:)` (line 17),
`updateShelf(itemIds:)` (38), `deleteShelf` (50) and **`applyShelfFilterPicks`** (85).

`applyShelfFilterPicks` is the one that mattered. It is a `prisma.$transaction` doing
`deleteMany` plus `createMany` on the composite-key `ItemTag` and `ItemVendor` join tables, a
`recipeItem.create` and a `findUniqueOrThrow`, and its own comment describes a Postgres
`READ COMMITTED` deadlock it skips the delete+recreate to avoid. The Prisma fake models only
the interactive-callback form of `$transaction`, so real SQL was the only way to run it.
**It passed first contact with Postgres** — 2 tests in 29.9s, with no adjustment to the spec
or the resolver.

**Only its tag branch is covered. Write the claim that way.** Three gaps, all measured on
2026-10-12:

| Gap | Evidence |
|---|---|
| `tx.itemVendor.createMany` (line 123) is reached by no test | commenting it out leaves all 10 cloud tests passing — every filter shelf in the spec uses tag axes only, so `addVendorIds` is always empty |
| `tx.recipeItem.create` (line 137) is reached by no test | no filter shelf in the spec has a recipe axis |
| the `READ COMMITTED` deadlock its comment guards against is unproven | `workers: 1` and `fullyParallel: false` make the run a serial single writer, so nothing races a concurrent `updateItem` on the same item |

`settings-global-pages.spec.ts` reaches no new resolver. What its cloud run adds is the path
the stock takes: in local the quantities come out of Dexie on the item's own row, in cloud
they arrive in a separate `itemStocks(locationId:)` field and are joined in the browser, and
`showStock={false}` has to suppress both. A narrow gain, said plainly.

`cloud-user-row.spec.ts` joined on 2026-10-31 (households H2, task 2.7) — 3 cloud test
cases, no browser. The `cloud` project went 121 → **124** collected and 25 → **26** files;
`local` stayed at 183 in 23 files. It is the first real-SQL coverage of the `User` row: a
first GraphQL request creates it (`ensureUser`), the `user.deleted` event sets `deletedAt`
(`handleClerkEvent`), and a later request does not clear it. GraphQL has no `User` type yet,
so it reads the row back through `GET /e2e/users/:id`, an E2E-only route
(`apps/server/src/lib/e2eUsers.ts`). Each test uses its own user id, so the server's
"seen today" memory cannot turn a request into a no-op. **Its "later request" test marks
the user deleted BEFORE the first request, on purpose:** in the order request, delete,
request, the second request makes 0 queries and could not clear `deletedAt` even if the
code tried. The test checks `lastSeenAt` went from `null` to set, which proves the request
reached the row.

`purge-two-households.spec.ts` joined on 2026-11-04 (households H3a, task 3.10, decision
H10) — 1 cloud test case, no browser. The `cloud` project went 124 → **125** collected and
26 → **27** files; `local` stayed at 183 in 23 files. It is the first real-SQL coverage of
`clearAllData` (`import.resolver.ts`): two users each get their own household and one row
of every model it deletes, one clears, and every row of the other's must survive, read
back through the other's GraphQL. Proved by mutation: `tx.shelf.deleteMany({})` makes it
fail. Both users are alone in their household, so it says nothing about a shared one.
Households H6a task J.8 added 2 tests to it: `deleteAllLocations` and
`removeAllLocationItems`, each with two households of two locations each, and a tag with
a tag type. The other household, and the other location for `removeAllLocationItems`,
must keep every row. These are the first real-SQL runs of the two purges and of
`deleteHouseholdData`'s `tag` before `tagType` order. The mutation table is in the H6
plan, task J.8.

**A second E2E-only route puts two people in one household:** `POST /e2e/household-members`
(`apps/server/src/lib/e2eHouseholds.ts`, households H3a task 3.11, decision H9). Invites
are H5, so until then it is the only way a cloud spec can share a household. Like
`GET /e2e/users/:id`, `index.ts` mounts it inside `if (E2E_TEST_MODE)`, and
`apps/server/src/webhookRouteOrder.test.ts` fails if it is moved outside that block. **It
checks no signature and no session: it adds anybody to anybody's household, with no check
of who asks.** That is why it must only exist in E2E mode. It refuses a member who is
already in a household, so a spec must add the member BEFORE the member sends any GraphQL
request (otherwise it answers 409). The helper is `addHouseholdMember` in
`e2e/helpers/cloudUsers.ts`.

Two specs use it, both joined on 2026-11-04 (task 3.11), both cloud only with no browser.
The `cloud` project went 125 → **130** collected and 27 → **29** files; `local` stayed at
183 in 23 files.

- `cloud-roles.spec.ts`, 3 tests: the first real-SQL check of roles with two people. A
  household `member` cannot create a tag and a `manager` can; a location `viewer` can read
  stock but not change it and a `participant` can; a location with no role is refused for
  both read and write. Proved by mutation: `requireLocationRole` ignoring `role` turns the
  viewer test red.
- `household-member-cleanup.spec.ts`, 2 tests: `/e2e/cleanup` run by the owner and by the
  member, in both orders. The member's cleanup leaves the owner's household alone; the
  owner's cleanup removes the member's role rows too. After that the member gets
  `NO_HOUSEHOLD`, the first real-SQL test that reaches it.

`live-cart.spec.ts` joined on 2026-11-16 (households H3c-1, task C.6) — 3 cloud test
cases, with a browser, a real WebSocket and real Postgres. The `cloud` project now collects
**146** tests in **31** files; `local` **184** in 23, `pwa` **73** in 2 (measured with
`--list` on 2026-11-16). It is the first E2E test of a socket: a member's `addToCart`
reaches the open cart page without a reload, another household's change never reaches the
tab, and a change made while the socket is closed shows after the reconnect. It is in the
`local` project's `testIgnore`. It does **not** use a real Clerk token on the socket; that
is a manual check in the H3c-1 deploy runbook. See *Live updates (cloud)* above.

`live-pantry.spec.ts` joined on 2026-11-16 (households H3c-2, task D.5) — 5 cloud test
cases, with a browser, a real WebSocket and real Postgres. The `cloud` project now collects
**151** tests in **32** files; `local` **184** in 23, `pwa` **73** in 2 (measured with
`--list` on 2026-11-16). It checks that the pantry shows a change to stock, an item name, the
location list, a checkout and an item delete without a reload. Test 5 is the first real-SQL
run of `deleteItem`'s `inventoryLog.findMany({ distinct: ['locationId'] })` read, which finds
the locations to send `LOG` to before the cascade deletes the rows. See *Live updates
(cloud)* above.

`settings/import-households.spec.ts` joined on 2026-11-16 (households H4 task E.6) — cloud
only, with a browser. The `cloud` project now collects **160** tests in **33** files; `local`
**184** in 23, `pwa` **73** in 2 (measured with `--list` on 2026-11-17). It is the first real-SQL
coverage of `importCheck`, the import role gate, "Import into which location?" and the
skipped-location message, and the first spec where the BROWSER is a second person in someone
else's household. One person in TWO households is still impossible there, so issue #381 has no
real-SQL test until H5. See `e2e/CLAUDE.md` for its tests.

`shared-household.spec.ts` joined on 2026-11-17 (households H5 task F.8) — 3 cloud test
cases, with a browser, cloud only (in `local`'s `testIgnore`). The `cloud` project now
collects **168** tests in **34** files; `local` **189** in 23, `pwa` **73** in 2 (measured
with `--list` on 2026-11-17, task F.9). **It is the first spec with two BROWSERS that are
two different people.** The project's own `page` is still `E2E_USER_ID`, because
`VITE_E2E_TEST_USER_ID` is one value in the web build. Since F.8 the E2E build also reads
`localStorage['e2e-user-id']` (`getE2ETestUserId` in `apps/web/src/lib/e2eUser.ts`; a
production build never reads it), and `newUserContext(browser, userId, extraLocalStorage?)`
in `e2e/helpers/userContext.ts` makes a context that sets it. Its three tests: a household
`member` sees the catalog read-only; a location `viewer` sees a cart row the owner adds in the
owner's browser, live, and gets no Done; a location a member creates shows to the owner as
**No access** and never in the switcher. The 409 order of `addHouseholdMember` still
applies: add a person to the household BEFORE their context opens a page. See
`e2e/CLAUDE.md` for the mutation table.

`household-invites.spec.ts` joined on 2026-11-18 (households H5b task G.10) — 8 cloud test
cases, with up to three browsers, cloud only (in `local`'s `testIgnore`). The `cloud` project
now collects **177** tests in **35** files; `local` **189** in 23, `pwa` **73** in 2 (measured
with `--list` on 2026-11-18, task G.11). It is the first real-SQL run of `createInvite`,
`revokeInvite`, `invitePreview`, `joinHousehold`, `setHouseholdRole`, `removeMember`,
`leaveHousehold` and `createHousehold`, and the first real-SQL test of one person in two
households (the issue #381 test H4 owed). A person joins through the real flow, starting
as a brand-new visitor in LOCAL mode (`newUserContext(…, { cloudMode: false,
skipOnboarding: false })`). Nothing failed on real SQL that the fakes had accepted. Tests
7 and 8 are the axe scans of the join page, the Members page, its dialogs and the
no-household screen, light and dark: `a11y.spec.ts` does not run in cloud. Dialog scans
use `checkDialogA11y` (`e2e/helpers/axe.ts`), which leaves out only filled buttons, only
from `color-contrast`, because of the known `opacity-90` defect of `buttonVariants`. See
`e2e/CLAUDE.md` for the test table and the twelve mutation checks.

The warning above still holds for everything else — most resolvers are named by no cloud
spec.

> The former wording here — "cloud E2E is gated on `TEST_CLOUD_MODE` (issue #260), which is
> set nowhere" — was true until PR 0 of cloud locations replaced those guards with the
> `baseURL !== CLOUD_WEB_URL` convention. `grep -rn TEST_CLOUD_MODE` now returns nothing
> outside historical docs. It survived here long enough to be copied into several task
> briefs during PR 2, which is the failure mode the section directly below this one
> describes.

**"The item eventually lands" does not pin the path it took.** An assertion on the end
state passes just as well when a bypass short-circuits the flow. Assert the mechanism — the
dialog is visible *and* its radio pre-checked — not only the outcome.

**Watch for predicates that cannot tell rows apart.** `joinItemStock` gives an item not
stocked here `targetQuantity: 0` and no entry in any `useItemSortData` map, so such rows
**tie** under `stock` / `purchased` / `expiring` sorting (only `name` orders them) and all
render `0/0`. Two assertions were vacuous for exactly this reason.

**A per-file `vi.mock` factory REPLACES the one in `src/test/setup.ts`. It does not layer on
it.** 29 test files under `apps/web/src` define their own
`vi.mock('@/generated/graphql', …)`. Each returns a whole module object, so every key
`setup.ts` set is gone unless that file sets it again. A guard added to a `setup.ts` stub can
therefore look like a safeguard for the whole suite and be reached by no test that matters.

Measured on 2026-10-08 on the `useCheckoutMutation` stub in `setup.ts`, by making it throw and
running `pnpm test:web`:

| What was made to throw | Result |
|---|---|
| the **hook** itself | **30 tests fail** in 3 files — `routes/shopping/$vendorId.test.tsx` (24), `routes/shopping/$vendorId.stories.test.tsx` (5), `routes/shopping/index.test.tsx` (1) |
| the **mutate function it returns**, when called | **2289 passed / 249 files — fully green**, and the probe never fired |

So the hook is reached, because those three pages cannot render without it. The function it
hands back is called by **no test in the suite**. The tests that do run a cloud checkout live
in `apps/web/src/hooks/useShoppingCart.test.ts`, and that file's own factory supplies its own
`useCheckoutMutation`, so it never sees `setup.ts`'s stub.

**Before trusting a stub in `setup.ts`, make it throw and run the suite.** A stub nothing
reaches is not coverage. The two mutations above give opposite answers about the same stub, so
which layer you break decides what you learn.

**Why this is a rule here:** PR D shipped four tests that kept passing after the
behaviour they nominally covered was deleted. A vacuous test is worse than no test — it
is a no-test that reports as covered, so nobody looks there again.

### `lint-staged` Can Silently Revert Your Fix Inside Its Own Commit

`.husky` runs `lint-staged`, which runs `pnpm --filter web check --write --unsafe` on every
staged `.ts`/`.tsx` file. **That rewrites your code after you staged it and before it is
committed.**

It has already reverted a real fix. On 2026-09-19, during the PWA offline work, Biome
removed the `offline` dependency from a `useEffect` dependency array. That dependency was
the whole point of the fix — without it the offline banner never re-read its sync time.
The change was staged correctly, and the commit that claimed to make the fix did not
contain it. The full `pnpm test` caught it. Nothing else would have.

**After committing, verify with `git show`, not `git status`.** A clean working tree only
says the tree matches the commit. It does not say the commit contains what you wrote.

```bash
git show <sha> -- path/to/file.ts | grep 'the line you added'
```

The fix there was to make the value load-bearing in a way the rule cannot argue with: read
`offline` inside the effect body, so removing it from the dependency list is no longer
something Biome wants to do.

This failure looks exactly like an agent claiming a change it never made. It is not.

### Explanatory Comments Are Claims, Not Facts

**Treat any explanatory code comment or agent self-report as unverified until you run the
thing it describes.** Across the four unified-item-search PRs, **twelve false comments**
were caught — every one a plausible causal claim nobody checked against source (a barrel-mock
claim, a "defensive no-op", a `sortTail` rationale, "`mutate` is unaffected", "the dialog
recomputes which axes are met", a comment citing a test that could not fail for the reason it
named). One agent report also **fabricated a quote from its own requirements doc** to justify
a deviation.

When you write a comment asserting *why* something behaves as it does, verify it first. When
you read one, do not trust it as evidence.

### A11y Testing

**Biome lint (`pnpm lint`):** 37 a11y rules enabled in `apps/web/biome.json` — catches static violations (missing alt text, invalid ARIA, bad roles) at write time.

**axe-playwright (`e2e/tests/a11y.spec.ts`):** Runtime a11y checks via `axe-core` targeting WCAG AA (`wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`), set through `AXE_OPTIONS` in the spec file. **That filter only started working on 2026-10-11** — see *The WCAG filter had never applied* below. Covers **70 tests in `pwa`, and the same file collects 70 under `local` but runs 68** (counts measured 2026-10-31 with `--list`, after households H1 added the household and user settings scans; 66 / 64 before): 16 top-level page scans, 13 in `test.describe('detail page a11y')`, 28 in `test.describe('dark mode a11y')`, 11 mobile-viewport scans at 390×844 in `test.describe('mobile viewport a11y')`, and 2 in `test.describe('offline banner a11y')`. **Those last 2 run only in `pwa`** (since 2026-09-24, issue #302). They set `baseURL: PWA_WEB_URL`, so under `local` they ran against the same server with the same code — an exact duplicate — and they were the only reason a `--project=local` run needed the PWA preview server at all. A describe-level `test.skip` now skips them outside `pwa`. It has to be at describe level: the file's top-level `beforeEach` also calls `page.goto('/')`, so a body-level skip runs too late and the hook still hits port 5176. Run with `pnpm test:e2e a11y.spec.ts` — select it by path, not `--grep`. Dark mode is triggered by `page.addInitScript(() => localStorage.setItem('theme-preference', 'dark'))` in a `test.describe('dark mode a11y')` block.

When adding a new page/route, add a corresponding test to `e2e/tests/a11y.spec.ts` for both light and dark mode.

**The WCAG filter had never applied — found and fixed 2026-10-11 (issue #322 task 3).**
`AXE_OPTIONS` was passed at the TOP level of `checkA11y`'s third argument. That argument is
axe-playwright's own `AxeOptions` wrapper, and it forwards only `axeOptions.axeOptions` to
axe (`axe-playwright/dist/index.js:111`), so the object was dropped and **axe ran with its
own defaults**. The comment above the constant claimed the level was "explicitly set", and
this section repeated it. Both were wrong. The 63 `TS2559` errors that said so were
invisible because nothing type-checked `e2e/`.

**The scans had been STRICTER than documented, not laxer. No violation was missed.** Axe's
default set is a superset of the four tags: it also runs `best-practice` rules. So the fix
NARROWS the gate, which is why it was measured first rather than just applied.

Measured 2026-10-11 over **130 scans** — 64 in `local`, 66 in `pwa` — by running axe three
times per scanned page (defaults, the WCAG tags, and the delta rules alone) and taking the
union of `passes` + `violations` + `incomplete` + `inapplicable` rule ids:

| Quantity | Count |
|---|---|
| rule ids evaluated with axe defaults | **89** |
| rule ids evaluated with the four WCAG tags | **62** |
| stopped running | **28** |
| started running | **1** (`target-size`) |
| of the 28, how many report a violation or an incomplete on any scanned page | **0** |

The 28 that stopped are all tagged `best-practice` and none carries a WCAG tag:
`accesskeys`, `aria-allowed-role`, `aria-dialog-name`, `aria-text`, `aria-treeitem-name`,
`empty-heading`, `empty-table-header`, `frame-tested`, `heading-order`,
`image-redundant-alt`, `label-title-only`, `landmark-banner-is-top-level`,
`landmark-complementary-is-top-level`, `landmark-contentinfo-is-top-level`,
`landmark-main-is-top-level`, `landmark-no-duplicate-banner`,
`landmark-no-duplicate-contentinfo`, `landmark-no-duplicate-main`, `landmark-one-main`,
`landmark-unique`, `meta-viewport-large`, `page-has-heading-one`,
`presentation-role-conflict`, `region`, `scope-attr-valid`, `skip-link`, `tabindex`,
`table-duplicate-name`.

**One rule STARTED running: `target-size` (wcag22aa, SC 2.5.8).** Axe ships it
`enabled: false`, so the default run skipped it. A tag filter overrides `enabled` —
`matchTags` returns true on a tag match without consulting `rule.enabled` (axe.js:19848) —
so naming `wcag22aa` turns it on. It passed all 130 scans. A comment in the spec had claimed
`target-size` "still polices" the known-bad destructive confirm button; that was false until
this fix, because the rule was not running at all.

**To widen the gate again, add `'best-practice'` to `WCAG_AA_TAGS` in `e2e/helpers/axe.ts`.** (It sat in `a11y.spec.ts` until households H5 task F.4 moved it into that helper, so the cloud-only scans of the View only switcher in `location-switcher.spec.ts` use the same rules. `a11y.spec.ts` does not run in the `cloud` project.)
Nothing else needs to change. That is the one line to edit, recorded here so the narrowing
is reversible rather than forgotten.

Two shapes, one source of truth: `WCAG_AA_TAGS` feeds both `AXE_RUN_OPTIONS` (a bare axe
`RunOptions`, for `getViolations`) and `AXE_OPTIONS` (the same thing nested, for
`checkA11y`). The two dialog scans in `checkA11yExcludingContrastOn` use the first and now
run the same rule set as the other 63; before this fix they also ran axe's defaults, so all
65 agreed by accident.

## Proving a test works: root `CLAUDE.md` text of 2026-12-14

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. A newer full text (2026-12-15) is at the end of this file.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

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

## Component development: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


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

## Proving a test works: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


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

## E2E test format: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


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

## A11y testing: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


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

## lint-staged can silently revert your fix: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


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
