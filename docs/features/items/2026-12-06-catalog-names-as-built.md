# Catalog names (cloud): as built

> Moved verbatim from the root `CLAUDE.md` on 2026-12-06, to make that file shorter. The
> rules stay in the root `CLAUDE.md` in short form. This file keeps the full text: history,
> measurements, per-phase tables and examples. Counts and dates below were true when written.
> Measure again before you quote them. Words like "above" and "below" point inside the old
> root `CLAUDE.md`; most of those sections are now in this file or in its sibling files listed
> in the root `CLAUDE.md`.

## Catalog names (cloud)

> Design: `docs/features/items/2026-11-28-catalog-name-i18n-design.md` (decisions D1–D30,
> and an *As built* section per PR). Plan: `docs/features/items/2026-11-29-catalog-name-i18n-plan.md`.
> **Status (2026-12-03):**
>
> | PR | State |
> |---|---|
> | PR 1, template | merged into `develop` (#456, merge `0d78841b`) and deployed in release #459 |
> | PR 2, server | merged (#458) and **deployed** in release #459 (merge `eb697c3e`) |
> | the mirror fix (`bebb9602`, `2026-11-30-bug-name-mirror-turns-english.md`) | merged into `develop` (#460, merge `f66c0401`) and **deployed** in release #476 (merge `73766876`). Since then a TW user's save of only `name` keeps the typed name in the mirror |
> | PR 3, web data | merged into `develop` (#464, merge `dc4cdd2f`) and **deployed** in release #476 (merge `73766876`). Its documents select `names`, so it needs PR 2's server, which is live |
> | PR 4, web display | merged into `develop` (#469, merge `00268bbf`) and **deployed** in release #476 (merge `73766876`) |
> | PR 5, web form | merged into `develop` (#471, merge `1967380b`) and **deployed** in release #476 (merge `73766876`) |
> | PR 6, suggestions | merged into `develop` (#473, merge `9c744a71`) and **deployed** in release #476 (merge `73766876`), with PR 3 to PR 5 and #460 (owner decision: one release) |
>
> Since PR 3 the web reads and writes the maps in both modes. Since PR 4 every screen SHOWS
> them in the app language, search matches every name, and a TW app sorts names in Zhuyin
> order. See `apps/web/src/db/CLAUDE.md` (Dexie v23, the local writers, `withNames`, the
> local mirror rule) and `apps/web/src/hooks/CLAUDE.md`, *Catalog names* (the deserializers,
> `newNames`, "never send a stored map", and *Showing, searching and sorting names*).

| Part | What |
|---|---|
| where names live | one `names` JSON map per row (`{ en?, tw? }`) on `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`; `packageUnitNames` and `measurementUnitNames` on `Item`. GraphQL answers each map as a list of `LocalizedName` pairs, in `NAME_LANGUAGES` order |
| the write rule | `apps/server/src/lib/catalogNames.ts`: `namesForWrite` and `unitNamesForWrite`. EVERY catalog writer (13 create/update writers, `applyUnitSwitch` included, and the 12 imports) runs its input through one of them and spreads the answer into the Prisma `data`. `names` given: an unknown code or an empty name map is `BAD_USER_INPUT` (`extensions.reason` `UNKNOWN_NAME_LANGUAGE` or `NAME_REQUIRED`). Only `name`: the stored map keeps its other language. For a unit, `null` or `''` clears it; only an absent key leaves it |
| the mirror | the old `name`, `packageUnit` and `measurementUnit` columns stay, for old web bundles. A write with `names` writes `mirrorName(map)` (EN first). A write with ONLY the old field writes the trimmed value it sent (since 2026-11-30): today's web reads the mirror back, so an EN mirror turned a TW user's 牛奶 into "Milk" (`docs/features/items/2026-11-30-bug-name-mirror-turns-english.md`). A blank old name keeps the stored map and mirrors `mirrorName(map)`. The new UI will not read the mirror; a cleanup PR removes it. Never write a map without its mirror |
| the migration | `20261130000000_add_catalog_names`: a constant default (`'{}'`) PLUS backfill `UPDATE`s PLUS a guard that fails and names the table when a row with a name still has `{}`. A named shape in `apps/server/prisma/CLAUDE.md` |
| imports | a refused `names` refuses the whole batch; nothing is written. An upsert with `name` only reads the stored maps once per batch, so the other language stays |
| E2E | `e2e/tests/catalog-names-api.spec.ts`, 7 cloud tests, no browser |
| interchangeable groups (plan PR G1a, 2026-12-27) | `ItemGroup` has `name` + `names` and `unit` + `unitNames`. `createItemGroup` and `updateItemGroup` build them with `namesForWrite` and `unitNamesForWrite('unit', 'unitNames', …)`, and the description with `descriptionForWrite`. `catalogNames.ts` gained `'unit'` in `UnitField` and `'unitNames'` in `NamesField`. The unit default 份 is a web default; the server writes none |
| web (PR 3) | Dexie v23 fills the maps once; local reads go through `withNames`, local writes through `lib/catalogNameWrites.ts`; every GraphQL document selects `names { lang value }` and the unit maps; the write hooks send a map only from `newNames`; onboarding writes both template languages; a backup file stores the MAP in both modes; log rows store `vendorNames` / `recipes[].names` |
| web (PR 4) | every screen shows `useDisplayName()` / `useUnitName()`; search and exact match read every name (`lib/catalogNameRows.ts`); sorts use `compareNames` (`lib/nameCollator.ts`: Zhuyin in TW, numbers by value), then the id; each edit form's one name field edits the app-language name and saves the whole map in `newNames`; a cloud restore sends every row's map. The guard `lib/catalogNameReads.guard.test.ts` fails on a new raw `.name` / unit read (decision D11) |
| E2E (PR 4) | `e2e/tests/catalog-names.spec.ts`: the name follows the app language, search by the other name, a one-language name, and (local only) a Dexie v22 database opened at v23 |
| web (PR 5) | every edit form's name, and the item's two units, are a `LocalizedNameField` (`components/shared/`): the app-language name, then a closed **Other languages** fold. The unit fields suggest units from the built-in table (`UnitSuggestions`; since PR 6 an in-flow list under the field, not a popover, so it never covers the button below); a pick sets both languages. Every create (17 paths, 6 of them from a search row) shows the app-language field only and stores the typed text under the app language |
| E2E (PR 5) | `catalog-names.spec.ts` (+5): type the other language in the fold, pick a unit in the quick edit dialog and on the Info tab, a pick with the unit switch, a cloud axe scan; `a11y.spec.ts` (+4): the item Info tab with the fold and the unit list open, the tag page with the fold open, light and dark |
| web (PR 6) | **Since the template fill form (`docs/features/items/2026-12-04-template-fill-form-design.md`) a pick fills the form at once, and the three dialogs below are deleted; see `apps/web/src/components/CLAUDE.md`, *A template fills the form*.** While typing an item, tag, tag type or vendor name, a list suggests template entries (`lib/templateSuggestions.ts`, `TemplateSuggestions` on the shared `SuggestionList`; in `NewItemDialog` a "Suggested names" group of its own list). Not for a household `member`. Until then a pick opened `ApplyTemplateDialog` (the pure rule `lib/applyTemplate.ts`): names, tags (only in `NewItemDialog`), the unit group and the consume amount, each a checkbox. Missing tags are created after a second dialog, `CreateTemplateTagsDialog` (`lib/templateTagCreate.ts`: types first, each parent before its child). See `apps/web/src/components/CLAUDE.md` |
| E2E (PR 6) | `catalog-names.spec.ts` (+2, +2 cloud axe scans): apply the Milk template in a TW app, create the missing template tags; `a11y.spec.ts` (+4): the template dialogs and the tag name suggestion list, light and dark. **Rewritten for the template fill form** (task F.12; `e2e/CLAUDE.md`): Add Item is filled and its "new" tags (in one dropdown menu per tag type since design B14) make the tags; +2 tests (the Info tab "Was" lines, Create on a phone); the scans cover the filled Add Item and the Info tab |

**Counts after catalog names PR 3**, measured 2026-11-30 on `feature/catalog-name-i18n-web-data`
after task W.7. Count them again rather than quote them (the commands are in the H6b table
above):

| Count | Value |
|---|---|
| live guard fields | **78** in `publishes`, **7** in `publishesNothing` (unchanged) |
| `.graphql` schema files | **15** (unchanged) |
| migration folders | **24** (unchanged: PR 3 has no migration) |
| Dexie version | **23** (`grep -n "version(" apps/web/src/db/index.ts \| tail -1`) |
| server bundle | **300.0 KiB**, 15 `.graphql` files copied |
| tests | web **4748 / 426 files**, server **3269 / 98**, `scripts/spec` **80** |
| cloud spec files | **46 of 50** in `e2e/tests/` |

(After PR 2, on 2026-11-29: web 4612 / 419, server 3239 / 98, server bundle 299.9 KiB; the
rest the same.)

**Counts after catalog names PR 4**, measured 2026-11-30 on `feature/catalog-name-i18n-web-display`
after task D.6 (rebased onto `develop` at `fb1f6859`, which held web 4819 / 431): web
**4945 / 445 files**, server **3269 / 98**, `scripts/spec` **80**, server bundle **300.0 KiB**,
cloud spec files **48 of 52**, Dexie version **23** (unchanged; PR 4 has no migration).

**Counts after catalog names PR 5**, measured 2026-12-01 on `feature/catalog-name-i18n-form`
after task F.5: web **5209 / 463 files** (5208 / 462 before F.5), server **3270 / 98**,
`scripts/spec` **80**, server bundle **300.0 KiB**, cloud spec files **49 of 53**, live guard
fields **78** and **7**, `.graphql` schema files **15**, migration folders **24**, Dexie
version **23** (unchanged; PR 5 has no migration).

**Counts after catalog names PR 6**, measured 2026-12-02 on `feature/catalog-name-i18n-suggestions`
after task P.5: web **5376 / 479 files** (5209 / 463 after PR 5; 5373 / 479 before P.5),
server **3270 / 98**, `scripts/spec` **80**, server bundle **300.0 KiB**, cloud spec files
**49 of 53**, migration folders **24**, Dexie version **23** (unchanged; PR 6 has no migration
and no server change).

## Catalog names: root `CLAUDE.md` text of 2026-12-14

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. A newer full text (2026-12-15) is at the end of this file.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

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

## Name display convention: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


Entity names are displayed in title case using Tailwind's `capitalize` class (`text-transform: capitalize`). This is purely visual — stored values are unchanged, so search and comparison logic is unaffected.

**Which name shows** (catalog names PR 4): an item, tag, tag type, vendor, recipe or shelf shows `useDisplayName()(row)`, the name in the app language, else the other one; a unit shows `useUnitName()`. Never `row.name`: that is the mirror, kept for old bundles. See `apps/web/src/hooks/CLAUDE.md`, *Catalog names*.

**Applies to:** item names, tag names, recipe names — in list cards, detail page headers, name input fields, and tag type dropdowns.

**Vendor, location and household names are excluded** — all three are user-specified and may use intentional casing (e.g. "iHerb", "7-Eleven", "my Garage", "the Lin home"). Their displays render names as stored. Vendor badges (in `ItemCard` and the item vendors tab) explicitly add `normal-case` to override the Badge component's built-in `capitalize`. Location names carry no `capitalize` anywhere — `LocationSwitcher` (both variants and its dropdown), `LocationList` (row label and drag overlay), and the location page's heading and `LocationNameField` (since 2026-12-07) all render them as stored. Household names (cloud only, since households H3a task 3.13) carry none either: `HouseholdLabel` (the sidebar 🏠 link, the household sidebar heading, the mobile settings accordion trigger) and `HouseholdNameCard` render them as stored. The household page title is "General" since 2026-11-23, not the name. Three tests check that no ancestor has `capitalize` (`Sidebar.cloud.test.tsx`: the 🏠 link; `routes/settings/household/index.cloud.test.tsx`: the sidebar heading and, since 2026-11-23, the name card's text for a manager instead of the page title).

**Already covered by Badge base class:** tag badges and recipe badges. Vendor badges override with `normal-case`.

## Catalog names: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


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
| `categories` on `Vendor` | `vendorCategoriesForWrite` (`lib/vendorCategories.ts`, vendor categories plan PR VC1a) | Built-in keys only, stored in the built-in order with no repeats. Absent or `null` keeps, `[]` clears. A direct write with an unknown key is `VENDOR_CATEGORY_INVALID`; imports pass `forImport: true` and drop the key |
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
