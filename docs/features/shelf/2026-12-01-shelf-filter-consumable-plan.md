# Plan: a Consumable rule on filter shelves

Date: 2026-12-01. Design: `2026-12-01-shelf-filter-consumable-design.md` (decisions C1 to
C23). Brainstorming: `2026-12-01-brainstorming-shelf-filter-consumable.md`.

Two PRs, in two releases, because the web selects a field and sends an argument that
today's server does not know (root `CLAUDE.md`, *When the web needs a server change
first*; `docs/global/ai-sop/2026-11-30-git-flow.md`, *Two releases when the web needs the
server first*).

| PR | Branch | From | Into | Release |
|---|---|---|---|---|
| A, server | `feature/shelf-filter-consumable` (this branch: the three docs, then tasks A.1 to A.6) | `origin/develop` at `1967380b` | `develop` | its own release, first |
| B, web | `feature/shelf-filter-consumable-web` | `origin/develop` AFTER step 4 of *Deploy PR A* | `develop` | after Railway shows PR A active |

**Read the design first**, especially C6 (absent vs `null`), C10 (the order inside the
transaction), C11 and C12. Answer the owner questions at the end before task B.5; the tasks
below follow the recommended answers.

**Every task:**

- TDD: write the failing test, see it red, write the code, see it green.
- Run the gate from the root `CLAUDE.md`, *Verification Gate*, at the end of each task:
  root `pnpm lint`, root `pnpm build 2>&1 | tee /tmp/p1i-build.log`,
  `(cd apps/web && pnpm build-storybook)`, root `pnpm check`, the `TS6385` grep, root
  `pnpm test`. Measure the test counts before you start (do not quote this file or any
  other doc).
- Run each mutation check named in the task: break the named line, see the named test go
  RED, restore from a copy (`cp file /tmp/green-…` first; never `git checkout --` with
  uncommitted work), see it green.
- Commit per task, by path, scope in the message, plain English. After the commit, check
  the commit holds your change with `git show <sha> -- <file>` (`lint-staged` rewrites
  staged files).
- Report in the shape of root `CLAUDE.md`, *Pull Requests and Agent Reports*, including
  *What the plan got wrong*.

## PR A: server

### A.1 The shared type

- `packages/types/src/index.ts`:
  - `export type ConsumableRule = 'consumable' | 'notConsumable'`;
  - `FilterConfig.consumable?: ConsumableRule`, with a comment ("no key: any item; read
    through `consumableRuleOf`");
  - `export function consumableRuleOf(value: unknown): ConsumableRule | undefined`: the value
    when it is one of the two strings, else `undefined`. Callers pass `fc?.consumable`.
- Tests: `packages/types` has no `test` script, so `pnpm test` would skip a test file there.
  Put them in `apps/server/src/lib/consumableRule.test.ts` (importing from `@p1i/types`):
  both values, `undefined`, `null`, `''`, `'Consumable'`, `true`, `1`.
- Do NOT change the web's `ConsumableFilter` here (that is B.1). The web builds unchanged:
  every web copier names its keys, so a new optional key changes no web type check. Check it
  with the root `pnpm build`.
- Mutation: make `consumableRuleOf` accept any string → the `'Consumable'` and `''` cases
  go red.

### A.2 Schema, `createShelf`, `updateShelf`, the field resolver

- `apps/server/src/schema/shelf.graphql`: the enum `ConsumableRule`, `consumable:
  ConsumableRule` on `type FilterConfig` and `input FilterConfigInput` (with the description
  "Absent: updateShelf keeps the stored rule. null: no rule."), exactly as design section 3.
  Leave `ApplyShelfFilterPicksInput` for A.3, so this commit stays one concern.
- Root `pnpm codegen`, then check the output, not the log:
  `grep -c "ConsumableRule" apps/server/src/generated/graphql.ts apps/web/src/generated/graphql.ts`
  (both must be above 0).
- `apps/server/src/resolvers/shelf.resolver.ts`:
  - `shelfResolvers` gains `FilterConfig: { consumable: (fc) => consumableRuleOf((fc as
    { consumable?: unknown }).consumable) ?? null }` (C8). Add `'FilterConfig'` to the `Pick`
    type, and register it in `resolvers/index.ts` beside `Shelf: shelfResolvers.Shelf`
    (`:62`). Without that line the resolver never runs.
  - one private helper, `filterConfigForWrite(input, stored)`:
    - `consumable` key absent in `input` → the stored rule (if any) is copied in;
    - `consumable: null` → the key is left out;
    - a value → that value.
    `createShelf` calls it with `stored` = `undefined`; `updateShelf` with
    `existing.filterConfig` (the scoped read it already makes, `:91`).
  - Comment above the helper: why absent and `null` differ (C6: old bundles and today's
    web send no key).
- Tests: new file `apps/server/src/resolvers/shelf-filter-consumable.resolver.test.ts`,
  with a `createOwnedRowFake<Row>({ model: 'Shelf', … })` store, the way
  `catalog-names.resolver.test.ts:91-137` builds one. Through `ApolloServer.executeOperation`:
  1. `createShelf(filterConfig: { consumable: notConsumable })` → the answer and the stored
     row carry `notConsumable`;
  2. `createShelf(filterConfig: { consumable: null, tagIds: [...] })` → the stored JSON has
     no `consumable` key (`Object.keys`, not `?.`);
  3. `updateShelf(filterConfig: { tagIds: [...] })` on a shelf stored with `consumable` →
     the rule is kept;
  4. `updateShelf(filterConfig: { consumable: null })` → the key is gone;
  5. `updateShelf(filterConfig: { consumable: consumable })` → changed;
  6. `updateShelf(name: "X")` with no `filterConfig` → the rule is kept (it was already);
  7. a stored row with `consumable: 'bogus'` → `shelves` answers `consumable: null` and no
     error.
- Mutation checks:
  - `updateShelf` writes `data.filterConfig = filterConfig` (no helper) → test 3 red;
  - the helper copies `null` through → test 4 red (key present);
  - delete the `FilterConfig` field resolver → test 7 red (`Enum "ConsumableRule" cannot
    represent value: "bogus"`).

### A.3 `applyShelfFilterPicks(consumable)`

- `schema/shelf.graphql`: `consumable: Boolean` on `ApplyShelfFilterPicksInput`, with the
  description from design section 3.
- `resolvers/shelf.resolver.ts`, `applyShelfFilterPicks` (`:154-247`), inside the
  transaction, right after the `item` read and its `NOT_FOUND` (`:171-177`), BEFORE the tag
  writes (C10):
  ```ts
  const consumable = input.consumable ?? item.consumable
  if (input.consumable != null && input.consumable !== item.consumable) {
    await tx.item.update({ where: { id: itemId }, data: { consumable: input.consumable } })
    if (input.consumable === false) {
      await tx.recipeItem.deleteMany({ where: { itemId } })
    }
  }
  ```
  and the recipe check (`:214`) reads `consumable === false`, not `item.consumable`. Update
  the comment block above the resolver and the one at `:209-213`.
- `apps/server/src/lib/consumable.ts`: the comment table gains
  "`applyShelfFilterPicks` with `consumable: false` | the item's `RecipeItem` rows are
  deleted, in its transaction".
- Tests: in `apps/server/src/resolvers/recipe-consumable.resolver.test.ts`, describe
  `applyShelfFilterPicks and non-consumable items` (`:315`). Its fakes already model
  `item.consumable` and `recipeItem.deleteMany`; add `item.update` if the store lacks it
  (`ownedRowFake` has `update`). Cases:
  1. `consumable: false` on a consumable item in two recipes, with one tag → the item is
     `false`, both links are gone, the tag is added;
  2. `consumable: true` plus `addRecipeId` on a NON-consumable item → the item is `true`
     and the link exists;
  3. `consumable: false` plus `addRecipeId` on a consumable item → `BAD_USER_INPUT`,
     `extensions.reason` `NOT_CONSUMABLE`; the item is still `true`, its old links and tags
     are unchanged (the transaction rolled back);
  4. `consumable: false` on an item that is already `false` → no `item.update` call and no
     `recipeItem.deleteMany` call (spy);
  5. `consumable: null` and absent → the flag and the links are unchanged;
  6. `publishHouseholdChange` called once with `['CATALOG']` after test 1, and not after
     test 3.
- `live-publish.guard.test.ts`: no change (`applyShelfFilterPicks` stays in `publishes`
  with `CATALOG`). Count both lists before and after; they must not move.
- Mutation checks:
  - delete the `tx.recipeItem.deleteMany` line → test 1 red;
  - the recipe check back to `item.consumable === false` → test 2 red (`NOT_CONSUMABLE`)
    and test 3 green (a negative control; say so);
  - move the flag write AFTER the recipe block → test 2 red;
  - write the flag with the global `prisma.item.update` instead of `tx` → test 3 red (the
    flag stays `false` after the refusal).

### A.4 Imports keep the rule

- `resolvers/import.resolver.ts`: `ImportedFilterConfig` (`:707-711`) gains
  `consumable?: string | null`. `householdShelfRefs` (`:807-818`) already spreads `...fc`;
  make it leave the key out when it is `null`, the same as `createShelf` (C7). No other
  change is expected; if you find another copier, list it in your report.
- Tests in `import-ownership.resolver.test.ts`, describe `shelf imports drop the ids of
  other households` (`:925`):
  1. `bulkCreateShelves` with `consumable: notConsumable` → stored;
  2. `bulkUpsertShelves` over a stored `consumable` with a file that has no key → no key
     (the file wins, C7);
  3. `consumable: null` → no key.
- Mutation: `householdShelfRefs` builds `filterConfig` from the three id arrays only (no
  `...fc`) → test 1 red.

### A.5 E2E on real SQL

- New spec `e2e/tests/shelf-filter-consumable-api.spec.ts`: cloud only, no browser, every
  call through `makeGql`, the shape of `catalog-names-api.spec.ts`. Add it to `CLOUD_SPECS`
  AND to the `local` project's `testIgnore` in `e2e/playwright.config.ts`. NOT in
  `NEON_SPECS` (`e2e/neonSpecs.ts`): no lock race, no socket, one write at a time.
  `beforeEach`: `cleanupCloudData(request)`, as in `catalog-names-api.spec.ts:72-75` (a
  cloud-only file needs no `baseURL` guard).
  1. `createShelf` with `consumable: notConsumable`, read back through `shelf(id:)`;
  2. `updateShelf` with `filterConfig: { tagIds: [] }` (no key) keeps it; then
     `consumable: null` clears it (read back each time);
  3. `applyShelfFilterPicks(consumable: false)` on an item in a recipe: read back the item
     (`consumable: false`) and the recipe (`items` no longer holds it);
  4. `consumable: false` plus `addRecipeId`: `NOT_CONSUMABLE`, and the item, its tags and
     the recipe are unchanged (the first real-SQL check of the rollback);
  5. `bulkCreateShelves` with the rule, read back.
- Mutation checks (in `cloud`): A.2's helper removed → test 2 red; the `recipeItem.deleteMany`
  removed → test 3 red.
- `e2e/CLAUDE.md`: a short section for the spec (tests, why not in `NEON_SPECS`, the
  mutation results), and the new `CLOUD_SPECS` count, measured with
  `awk '/^const CLOUD_SPECS = \[/,/^\]/' e2e/playwright.config.ts | grep -c "spec\.ts'"`.

### A.6 Docs and the gate

- Design doc: an *As built: PR A* section (what changed from the design, the measured
  counts).
- `docs/INDEX.md`: the shelf-filter-consumable row says PR A built.
- Root `CLAUDE.md`: no rule changes; no new mutation, no new authorization helper.
- Gate (all six commands), then `pnpm test:e2e:all`. No migration, so no
  `e2e:db:migrate` is needed; check `globalSetup` does not stop the run.

### Deploy PR A

1. Merge PR A into `develop`.
2. Release PR `develop` → `main`, merged with "Create a merge commit" (owner's OK).
3. Check that Railway started a deploy of that commit, and wait until it is active.
4. Bring `develop` level with `main` (`git push origin origin/main:develop` when nothing
   merged into `develop` since the release; else the rebase in the git flow doc, with the
   owner's OK). Check `git log origin/develop..origin/main --oneline` prints nothing.
5. On the deployed server, a quick check: the GraphQL schema has `ConsumableRule` (any
   introspection client, or open a shelf in today's web: it still works).

## PR B: web

Branch from `origin/develop` after step 4. **Do not merge before Railway shows PR A active.**

### B.1 `shelfUtils` and the types

- `apps/web/src/lib/filterUtils.ts:98`: `export type ConsumableFilter = 'all' |
  ConsumableRule`.
- `apps/web/src/lib/shelfUtils.ts`:
  - `matchesFilterConfig`: the clause from design section 4, through `consumableRuleOf`;
  - `FilterAxis.kind` gains `'consumable'`; `deriveFilterAxes` puts the consumable axis
    FIRST (option id = the rule, name `''`, depth 0, `metBy` when the item has the value);
  - `FilterPicks.consumable?: boolean`; `defaultPicksFor` fills it;
  - `isFilterConfigSatisfiable`: `false` for `notConsumable` with any `recipeIds` (C15);
  - `countSelectedFilters`: +1 for a rule (C22);
  - new `buildFilterConfig(base, patch)` (C21): empty arrays left out as today; `consumable`
    from the patch when the patch has the key (`undefined` there means "Any"), else from
    `base`.
- Tests in `lib/shelfUtils.test.ts`: the clause for both rules and no rule, with ONE
  consumable and ONE non-consumable item in each fixture (a fixture of only consumable
  items cannot tell "consumable only" from "no rule"); the axis is first, met and open; the
  "agrees with matchesFilterConfig" block gains a consumable-met and a consumable-unmet row;
  `defaultPicksFor`; satisfiable; count; `buildFilterConfig` keeps `consumable` on a tag
  patch and clears it on `{ consumable: undefined }`.
- Mutation checks: delete the clause → the consumable-only tests red; `metBy` inverted →
  the "agrees" rows red; drop `consumable` in `buildFilterConfig` → its test red;
  satisfiable rule removed → its test red.

### B.2 GraphQL documents and every copier

- `apollo/operations/shelves.graphql`: `consumable` in the `filterConfig` selection of
  `GetShelves`, `GetShelf`, `CreateShelf`, `UpdateShelf`; the `ApplyShelfFilterPicks` answer
  selects `id consumable`. `apollo/operations/import.graphql`: the two shelf answers select
  it too (only to keep the selections alike). Root `pnpm codegen`, then
  `grep -c "consumable" apps/web/src/generated/graphql.ts` before and after (it must grow).
- Copiers (design section 8 and the table in section 12):

| File | Change | Test (must fail if the key is dropped) |
|---|---|---|
| `hooks/useShelves.ts` `toGqlFilterConfig` (`:110-124`) | always sends `consumable: consumableRuleOf(fc.consumable) ?? null` (C6: the web knows the whole rule, so "Any" must be an explicit `null`). Export it | new `hooks/useShelves.test.ts`: a rule goes out; no rule goes out as `null`, key present |
| `lib/importData.ts` `toShelfInput` (`:1486-1525`) | keeps `consumable` through `consumableRuleOf` (`undefined` when not valid) | `lib/importData.test.ts`, `describe('toShelfInput')`: a rule is kept; `'bogus'` is dropped |
| `lib/exportData.ts` (cloud export, `:152`, through `toShelfInput`) | none beyond the line above | `lib/exportData.test.ts`: a cloud shelf with a rule keeps it in the payload |
| `lib/deserialization.ts` `deserializeShelf` (`:131-156`) | `consumable: null` from GraphQL becomes no key | `lib/deserialization.test.ts`: `null` → no key (`Object.keys`), a rule → kept |

- Mutation check: for each row, drop the key in that copier → its test red. Report all four.
- `e2e/helpers/fixture.ts`: `FixtureFilterConfig` gains `consumable?`. Both seeders pass
  the object whole (`cloudSeed.ts:236`, `localSeed.ts:190-192`), so no seeder change.
  `unified-item-search.spec.ts`'s `readShelf` selects `filterConfig { … consumable }` if a
  B.7 test reads it.

### B.3 The local write

- `db/operations.ts` `applyShelfFilterPicksBatch` (`:702`), `ShelfFilterPicksInput`
  (`:679`): `consumable?: boolean`; the flag in the same `writeItemUpdate` call; when
  `false`, `removeItemFromRecipes(input.itemId, now)` (`:98`); the recipe check reads
  `input.consumable ?? isConsumable(item)`. The same order as A.3.
- Tests in `db/operations.consumable.test.ts`, the same six cases as A.3 (minus the event).
- Mutation checks: no `removeItemFromRecipes` → case 1 red; the check back to
  `isConsumable(item)` → case 2 red.

### B.4 The hook

- `hooks/useApplyShelfFilterPicks.ts`: `ApplyShelfFilterPicksVars.consumable?: boolean`;
  local passes it to the batch; cloud sends `input.consumable: vars.consumable ?? null`.
- Tests: `hooks/useApplyShelfFilterPicks.test.tsx` (local: the batch gets it) and
  `.cloud.test.tsx` (the variables carry it; `null` when not given). Use a typed mock
  (`vi.mocked(...)`), so a wrong key is a type error.
- Mutation: the cloud branch drops the field → the cloud test red.

### B.5 Settings: the Filters tab, the Info tab, `AddShelfDialog`

- `routes/settings/household/shelves/$shelfId/filters.tsx`:
  - `updateFilterConfig` (`:46-81`) becomes a call to `buildFilterConfig`;
  - the Consumable section first (C17), counts from `useItems()` with
    `filterItemsByConsumable`;
  - Recipes while Not consumable (C18): unselected badges `aria-disabled`, the note with an
    id, `aria-describedby` on each badge, `toggleRecipe` refuses an add;
  - the `AlertDialog` (C19), from `components/ui/alert-dialog.tsx`.
- `routes/settings/household/shelves/$shelfId/index.tsx` (`:83-95`): `buildFilterConfig(base,
  {})`.
- `components/shelf/AddShelfDialog/AddShelfDialog.tsx`: `ConsumableFilterDropdown` after the
  recipe dropdown; `RecipeFilterDropdown` gets a `disabled?: boolean` prop (its trigger
  button disabled, with the note); the same `AlertDialog`; `handleSubmit` uses
  `buildFilterConfig`.
- i18n: the `settings.shelves.filters.*` keys of design section 11 in `en.json` and
  `tw.json`. `i18n/locales/locales.test.ts` checks both files have the same keys.
- Tests:
  - `filters.test.tsx`: choose Not consumable → `updateShelf` called with the rule and the
    tag ids kept; with recipes selected → the dialog; Cancel → no write; confirm → ONE write
    with the rule and no `recipeIds`; a disabled badge does not add; a selected old recipe
    can still be removed; a member sees the group disabled.
  - `$shelfId/index.test.tsx`: a rename keeps `consumable` (fixture with a rule).
  - `AddShelfDialog` tests (add `AddShelfDialog.test.tsx` if none): submit carries the rule;
    the recipe dropdown is disabled; the question.
  - `RecipeFilterDropdown`: the `disabled` prop.
- Stories: `filters.stories.tsx` gains "Not consumable" (Recipes disabled);
  `AddShelfDialog.stories.tsx` gains the dropdown; `RecipeFilterDropdown` a `Disabled`
  story. Smoke tests assert a real element (the note text, the radio).
- Mutation checks: `index.tsx` back to its key-by-key copy → its rename test red; the
  confirm writes twice (rule, then recipes) → the "ONE write" test red; `toggleRecipe`
  without the guard → the add test red.

### B.6 The picks dialog and `ShelfDetailView`

- `components/shelf/ShelfFilterPicksDialog/ShelfFilterPicksDialog.tsx`: the consumable axis
  (design section 6), new prop `recipeCount?: number`, the recipe line with
  `aria-describedby`, `consumable` in `handleConfirm`'s `FilterPicks`. Keys
  `items.searchTail.filterPicks.consumableAxis`, `.markConsumable`, `.markNotConsumable` in
  both locale files.
- `components/pantry/ShelfDetailView.tsx`: `blockedNote` (C16 and C11), `applyFilterPicks`
  passes `consumable`, `handleCreateFromSearch` (C14), `recipeCount` for the dialog.
- Tests:
  - `ShelfFilterPicksDialog.test.tsx`: the row is first and picked; Add sends
    `consumable: false`; the recipe line shows for N > 0 and not for 0; the met line.
  - `ShelfDetailView.test.tsx`: the #437 note on a non-consumable item stays for a
    recipe-only shelf and goes for a Consumable + recipe shelf; the measurement note on a
    Not consumable shelf; a created item on a Not consumable shelf is written with
    `consumable: false` and shows in the shelf; the "Doesn't match" note for Not consumable
    + recipe.
- Stories: `ShelfFilterPicksDialog.stories.tsx` gains `MarkNotConsumable` (with the recipe
  line) and `MarkConsumable`.
- Mutation checks: C16's rule removed → its test red; the dialog does not send `consumable`
  → its test red; `handleCreateFromSearch` without the flag → its test red.

### B.7 E2E (local and cloud)

- New spec `e2e/tests/shelf-filter-consumable.spec.ts`, runs in `local` AND `cloud`: add it
  to `CLOUD_SPECS`, not to `local`'s `testIgnore`, not to `NEON_SPECS`. Seeds with
  `helpers/fixture.ts` (`items[].consumable`, `shelves[].filterConfig`, a recipe). Every
  write is read back from the backend with `expect.poll` (IndexedDB in `local`, GraphQL in
  `cloud`); a screen that shows a pick proves nothing. Fixture: Milk (consumable, in
  recipe Breakfast), Mug (consumable, in recipe Breakfast, packed 2 with half a pack
  opened), Cups (not consumable), Flour (consumable, `targetUnit: 'measurement'`,
  `measurementUnit: 'g'`).
  1. Settings › Filters: a shelf with the Breakfast recipe filter; choose Not consumable;
     the question shows; confirm; the stored rule is `notConsumable` and `recipeIds` is
     empty; the shelf page shows Cups and not Milk (assert Cups first, then Milk absent).
  2. A Not consumable shelf; search Mug; Add to shelf; the dialog shows "Mark as not
     consumable" checked and "It will be removed from 1 recipe"; Add; Mug is not consumable
     and Breakfast no longer holds it (read back); Mug shows on the shelf.
  3. A Consumable + Breakfast shelf; search Cups; the row shows **Add to shelf** (not the
     #437 note); Add; Cups is consumable and in Breakfast. In `cloud` this is the first
     real-SQL run of C10's order through the UI.
  4. A Not consumable shelf; search Flour: the row shows the Info tab note, no button.
  5. A Not consumable shelf; create "Plates" from the search; the stored item is not
     consumable and shows on the shelf.
  6. Axe, light: the Filters page with Not consumable and Recipes disabled, the question
     (`checkDialogA11y`), `AddShelfDialog` with the Consumable dropdown open, and the picks
     dialog with the recipe line (`checkDialogA11y`).
  7. Axe, dark: the same.
- `a11y.spec.ts` does not run in `cloud`, so tests 6 and 7 are the cloud scans. No change
  to `a11y.spec.ts` is needed.
- Mutation checks (each in `local` and `cloud`): `matchesFilterConfig` without the clause →
  test 1 red (Milk shows); the dialog not sending `consumable` → test 2 red (Mug still
  consumable); C16 removed → test 3 red (no button).
- `e2e/CLAUDE.md`: a section for the spec, the new `CLOUD_SPECS` count, and the
  `FixtureFilterConfig.consumable` field.

### B.8 Docs and the gate

- `apps/web/src/components/CLAUDE.md`: `ShelfFilterPicksDialog` (the consumable axis,
  `recipeCount`), `AddShelfDialog`, `RecipeFilterDropdown.disabled`.
- `apps/web/src/routes/settings/CLAUDE.md`: the Filters tab's Consumable section and block.
- `apps/web/src/routes/CLAUDE.md`: filter shelves match on Consumable; the `blockedNote`
  rules.
- Design doc: *As built: PR B*. `docs/INDEX.md`: ✅ when both are released.
- Gate (all six), then `pnpm test:e2e:all`.

### Deploy PR B

1. Check Railway shows PR A's deploy active (step 3 above).
2. Merge PR B into `develop`; release with the next batch.
3. After the web deploy, open a shelf's Filters tab in production and check the Consumable
   section loads (a validation error here means PR A is not live).

## Owner questions

1. **Opened stock (C12).** Marking an item not consumable from a shelf changes the flag
   only. The item page and the quick edit dialog also drop opened stock and round the
   target and refill up to whole packs at every location. **A (recommended):** accept it;
   the card already counts whole packed pieces, and the next stock save writes 0 opened.
   **B:** do the full conversion in the picks write (a much bigger server change:
   `applyUnitSwitch`-style stock rows in `applyShelfFilterPicks`, and a confirm that lists
   every location, like the quick edit dialog).
2. **A measurement item (C11).** On a Not consumable shelf, a consumable item tracked in
   grams shows "This item is tracked in a measurement unit. To make it not consumable, use
   the item's Info tab." in place of **Add to shelf**. **A (recommended):** yes, the same
   rule as the quick edit dialog. **B:** offer the button and change only the flag (the
   item stays tracked in grams, a state only a hand-edited file can make today).
3. **The row in the picks dialog (C13).** The design shows it as a one-option radio,
   already picked, so it cannot be turned off (like a one-vendor axis). **A
   (recommended):** keep it. **B:** a checkbox the person can uncheck; then Add would add
   the tags but the item would still not show on the shelf.
4. **Wording.** The settings section and `AddShelfDialog` reuse the item filter's labels
   "All", "Consumable", "Not consumable". The brief said "Not consumable only". **A
   (recommended):** reuse the existing labels (one set of words across the app). **B:**
   new labels "Any", "Consumable only", "Not consumable only".
