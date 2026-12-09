# Design: catalog names in two languages (English and Traditional Chinese)

Date: 2026-11-28. Owner answers recorded 2026-11-29 (second round D1 to D14, third round
D15 to D23, fourth round D24 to D27). Brainstorming: `2026-11-28-brainstorming-catalog-name-i18n.md`.
Plan: `2026-11-29-catalog-name-i18n-plan.md`. Issues: #450 (more languages), #454 (recipes, shelves and vendor and recipe
links in the template), #455 (aliases).

File names and line numbers are on `develop` at `0bc5b87a`.

## Summary

1. **Where it sits.** Every catalog row has one `name` today. A person who switches the app
   from English to 繁體中文 still sees the names they typed, in the language they typed
   them. This design gives each catalog name one value per language. The app shows the name
   in the app language, and falls back to the other language when that one is empty. It
   covers items, tags, tag types, vendors, recipes, shelves, and the package and measurement
   units of an item. Locations and households keep one name.
2. **Relations.**
   - It waits for PR B of the relations Save (`feature/item-relations-save-web`). Both
     change the item Tags, Vendors and Recipes tabs (decision 13 of the brainstorming log).
   - A web PR first moves the template names out of the locale files into the template
     data (decision D8). It also adds the built-in unit table and grows the template from
     20 to 84 items, each with units, amount per package, target unit and consume amount
     (decisions D19 to D22). Its only visible change is in local onboarding.
   - Then server first, then web, in two releases (decision 12). The server PR adds columns
     and optional GraphQL fields only, so today's web keeps working against it.
   - Issue #450 (six more languages) builds on this. It must need no migration.
   - A later cleanup PR removes the old `name` column (decision D10).
   - Household nicknames (aliases) are a separate future feature: issue #455 (decisions
     D10, D18).
   - Recipes, shelves, and vendor and recipe links in the template are issue #454
     (decision D15).
   - It blocks nothing else.
3. **What the user gets** once both releases are merged AND deployed:
   - A switch of the app language also switches every catalog name that has a name in that
     language. Item cards, tag and vendor badges, recipe cards, shelf tabs, the cart, cooking
     and the settings pages all follow.
   - A name with only one language still shows, in that language. No name is ever blank.
   - Every existing row from the onboarding templates gets its second name at once, by the
     migration. For example, 牛奶 gets "Milk", and "Costco" gets 好市多.
   - New onboarding writes both names.
   - The edit forms (the item Info page, and the tag, tag type, vendor, recipe and shelf edit
     forms) show the app language first, labelled "Name", and the other language folded
     under **Other languages**. The fold is closed, and its summary line shows the other
     name.
   - When a row has no name in the app language, the Name field is empty and shows the other
     name as a grey placeholder.
   - While a person types a name, a list suggests matching template entries (for example
     "Milk / 牛奶"). Picking one opens a dialog where the person chooses which names and
     tags to apply. For an item it also offers the units (package unit, measurement unit,
     amount per package) and the consume amount. Nothing is applied without that choice.
   - While a person types a unit, a list suggests units from a built-in table of 44
     common units, shown in both languages ("bottle · 瓶").
   - Onboarding offers 84 template items instead of 20, and each one is created with its
     units, amount per package and consume amount already set.
   - Search finds a row by any of its names. Typing "milk" in a TW app finds 牛奶.
   - Sorting by name in a TW app uses Zhuyin (ㄅㄆㄇ) order where the browser supports it.
   - The cart and cooking log rows of a deleted vendor or recipe show its name in the app
     language too.
   - After the server release alone: nothing visible. Old web bundles keep working.
4. **What the developer gets:**
   - **Less to remember.** One list of name languages, `NAME_LANGUAGES` in `@p1i/types`.
     Issue #450 adds a code to that list. No migration, no new column, no new GraphQL field.
   - **Fewer ways to get it wrong.** One helper decides what name to show
     (`displayName(names, lang)`), and one decides if a row matches a search
     (`namesInclude`, `namesEqual`). Today about 25 places call `.name.toLowerCase()` on
     their own, each with its own small rules. A guard test fails on a new raw `.name` read
     of a catalog row (decision D11).
   - **A rule with a name.** "Which language is this text?" is one function,
     `nameLanguageOf(text)`, shared by the server, Dexie and the import. The SQL migration
     has one copy of the same rule, checked by `verify-migration.ts`.
   - **One shape for names everywhere.** Catalog rows, log snapshots and the template data
     all use the same `names` map (`{ en, tw }`). The template names leave `en.json` and
     `tw.json`, so a template row is read in one place.
   - **No hidden writes.** There is no automatic template fill on write, so a save writes
     exactly what the person saw in the form.
   - **Costs.** About 280 lines in 95 web files read `.name` today (see *Where names are shown
     today*), and most catalog ones must move to the helper. Each of the 6 GraphQL types gets
     one more field to select. The old `name` column stays as a mirror until the cleanup PR,
     so there are two places that hold a name until then. The SQL migration holds a fixed
     copy of the template names and the unit names (about 176 pairs). Every edit form gets
     a bigger name field. Two new dialogs (apply a template, confirm new tags) and two
     suggestion lists (names, units) are new UI to test. The template grows from 64 rows
     to 132, plus a unit table of 44 rows, all kept by hand.

## Today

| Thing | Where | Shape |
|---|---|---|
| Item, Tag, TagType, Vendor, Recipe, Shelf name | `apps/server/prisma/schema.prisma` (`name String` on each); `packages/types/src/index.ts` | one string |
| Units | `Item.packageUnit`, `Item.measurementUnit` (both `String?`) | free text, one string each, typed in `ItemForm.tsx` (`:662-756`) |
| Default package unit | `DEFAULT_PACKAGE_UNIT = 'pack'` (`packages/types/src/index.ts:1`) | an English word shown in both languages (`ItemStockSummary.tsx:57`, `QuickUpdateDialog.tsx:116`, `GroupCard.tsx:84`) |
| Dexie version | `apps/web/src/db/index.ts:780` | **22**. This feature adds **23** |
| Dexie name indexes | `items: 'id, name, …'`, `tagTypes: 'id, name'`, `vendors: 'id, name'`, `recipes: 'id, name, …'`, `shelves: 'id, name, …'` | no query reads them: `git grep -n "orderBy('name')\|where('name')" -- apps/web/src` finds nothing |
| Prisma name indexes | `@@index([householdId, name])` on `TagType`, `Vendor`, `Item` | no resolver sorts or filters by name: `git grep -nP "orderBy.*name" -- apps/server/src ':!**/*.test.ts'` finds nothing |
| GraphQL | `name: String!` on `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`; `name` required on every create (`createTag(name: String!, …)`, `CreateItemInput.name: String!`, …) and on the import inputs (`apps/server/src/schema/import.graphql`: `ItemInput`, `TagInput`, `TagTypeInput`, `VendorInput`, `RecipeInput`, `ShelfInput`) | today's web bundle selects `name` in `items.graphql`, `tags.graphql`, `vendors.graphql`, `recipes.graphql`, `shelves.graphql`, `itemStocks.graphql`, `export.graphql`, `import.graphql` |
| Templates | `apps/web/src/data/template.ts`: 2 tag types, 23 tags, 20 items, 19 vendors (64 rows). Each row has `key`, `i18nKey`, and tag keys or a type key. No recipes, shelves, units, consume amounts or vendors per item | the text is in `en.json` / `tw.json` under `template.*` |
| Onboarding | `apps/web/src/hooks/useOnboardingSetup.ts` | local mode only; writes `i18next.t(key)` in the current language |
| Log name snapshots | `logParams.vendorName` (purchase), `logParams.recipes[].name` (cooking); written by the web in both modes (`lib/inventoryLogDisplay.ts` reads them); `apps/web/src/i18n/CLAUDE.md`, *Inventory log rows store data, not text* | one string, the name at write time. A row that still exists shows its CURRENT name |
| Shelf filter labels | `FilterConfig` = `{ tagIds, vendorIds, recipeIds }` | ids only. Labels come from the rows' names when the page shows them |
| "Already exists" checks | exact-match checks that hide **Create** (`NewItemDialog.tsx:90-104`, `useItemSearchTail.ts:60`, `CookingControlBar.tsx:87`, the item search on `settings/household/{tags,vendors,recipes,shelves}/$id/items.tsx`) and the import conflict check (`detectNamedConflicts`, `detectNamedTagConflicts` in `lib/importData.ts:1624-1690`) | no code refuses a duplicate name, on the server or in the web, and no message says "this name exists" |
| Edit forms | the item Info page (`ItemForm`); the tag, vendor and recipe edit PAGES (`settings/household/{tags,vendors,recipes}/$id/index.tsx`, with `TagInfoForm`, `VendorInfoForm`, `RecipeInfoForm`); the tag type edit DIALOG (`EditTagTypeDialog` with `TagTypeInfoForm`); the shelf page (`settings/household/shelves/$shelfId.tsx`) | one name field each |

## The data shape

### Options compared

| Option | Shape | Issue #450 (6 more languages) | Search all languages | Import and export | The old `name` column | Sort | Today's deployed web |
|---|---|---|---|---|---|---|---|
| **A. A JSON map per row** | `names Json` = `{"en":"Milk","tw":"牛奶"}` on each of the 6 models; `packageUnitNames`, `measurementUnitNames` on `Item` | add a code to `NAME_LANGUAGES`. No migration | in the web, in memory, the same as today. The server never searches names | one more key per row in the file. The allow-list mappers add it | stays, as a mirror, until the cleanup PR | in the web, by the shown name | keeps `name`; works |
| B. One column per language | `nameEn`, `nameTw`, … | a migration and a new GraphQL field for every language. Breaks decision 3 | the same | one key per language, in every mapper | could be dropped | the same | keeps `name`; works |
| C. A separate table | `CatalogName(householdId, model, rowId, lang, value)` or one table per model | no migration | the same, but every read needs a join or a second query; the Prisma fakes need a new model | a new collection in the file, with its own ids and ownership checks (`requireOwnRowOrUnclaimed` covers 9 models today) | stays | the same | keeps `name`; works |

### Chosen: A, a JSON map per row

- **It meets decision 3 directly.** The keys are language codes. The list of codes lives in
  one place. A new language adds a key, not a column.
- **Nothing searches or sorts names on the server.** So the reasons to want real columns or
  a table (SQL indexes, SQL `LIKE`) do not apply. Search stays in the web, where it is today.
- **Dexie stores an object on the row already** (for example `Recipe.items`). A JSON map is
  the same kind of value. No new store and no new index.
- **Import and export stay one row per catalog row.** A separate table would make the
  backup file and the 22 import mutations much bigger.
- **The Prisma column type is `Json`**, which the schema already uses (`InventoryLog.logParams`,
  `Shelf.filterConfig`, `HouseholdActivity.details`).

### The shared types and helpers (`packages/types/src/catalogNames.ts`, new)

```ts
export const NAME_LANGUAGES = ['en', 'tw'] as const      // the ONE list (issue #450 adds here)
export type NameLanguage = (typeof NAME_LANGUAGES)[number]
export type LocalizedNames = Partial<Record<NameLanguage, string>>
```

| Helper | What it does |
|---|---|
| `nameLanguageOf(text)` | `'tw'` when the text has at least one Han character (`/\p{Script=Han}/u`), else `'en'`. Decision 7. Used by the migration's rule (as SQL), the Dexie upgrade, the import of an old backup, and the server when an old bundle sends `name` only |
| `normaliseNames(input)` | trims each value, drops empty values and unknown codes, returns a `LocalizedNames`. The server refuses an unknown code with `BAD_USER_INPUT` before it calls this |
| `displayName(names, lang)` | `names[lang]`, else the first non-empty value in `NAME_LANGUAGES` order, else `''`. Decision 6. Never blank while any value exists |
| `mirrorName(names)` | the value written to the old `name` column: the first non-empty value in `NAME_LANGUAGES` order (`en`, then `tw`). Decision D2 |
| `namesFromLegacyName(name)` | `{ [nameLanguageOf(name)]: name }` |
| `namesInclude(names, query)` | `true` when any value contains the query, case-insensitive (`toLowerCase`, as today) |
| `namesEqual(names, text)` | `true` when any value equals the text, case-insensitive, trimmed |

The web's app language type (`Language` in `apps/web/src/lib/language.ts`) stays. A type
test checks that every app language is a `NameLanguage`, so the two lists cannot drift.

**`tw` is not a BCP 47 code** (that would be `zh-TW`). The name map uses `tw` on purpose,
to match the app language. Issue #450 should use the same short codes as the app for the new
languages, and record them in that issue.

### What happens to the old `name` column

- **It stays, `NOT NULL`, as a mirror, until a later cleanup PR** (decision D10). Every
  writer (server resolvers, Dexie operations, the import) writes `name = mirrorName(names)`
  in the same write as `names`. One exception, since 2026-11-30: a server write that sends
  only the old `name` mirrors the value it sent (see *As built: PR 2*, *Correction*).
- **Why it stays for now:** today's deployed web bundle selects `name` on six types, and
  sends `name` on every create and on the import inputs. Dropping it now is a breaking schema
  change (see *The old-bundle shim is removed* in the root `CLAUDE.md`). Old backup files
  carry only `name`. The Dexie and Prisma indexes on `name` stay valid.
- **The new UI never reads it** (decision D2). It reads `names`. The mirror exists only for
  old bundles, the deploy window and old backups.
- **The cleanup PR removes it.** It runs after the web release, when old bundles are gone,
  with its own deploy order (the web stops sending and selecting `name` first, then the
  server drops it).
- **It is NOT reused for aliases.** Household nicknames are a separate future feature with
  their own field (see *Aliases: a separate future feature* below).

### Units (decision D1)

Units are free text, one string per item, not a list of units. So two names for a unit
means two values per item:

- `Item.packageUnitNames Json` and `Item.measurementUnitNames Json`, the same
  `LocalizedNames` shape. `packageUnit` and `measurementUnit` stay as mirrors, the same rule
  as `name`, and go in the same cleanup PR.
- `ItemForm` (the item Info page) shows each unit field with the same **Other languages**
  fold.
- **A built-in table of common units** (decision D20), `templateUnits` in
  `apps/web/src/data/units.ts` (new, in the template PR). It holds **all common TW units,
  44 rows**. The full list is in *Appendix A*. Each row has a `key`, a `names` map and a
  group.
  - Where English has a real word, the row keeps it (瓶 bottle, 片 slice, 錠 tablet).
  - Every other TW measure word maps to EN **"piece"**: 14 rows (個, 顆, 粒, 根, 支, 條,
    塊, 隻, 尾, 朵, 球, 枚, 段, 艘). The owner said this is OK.
  - 串 and 把 both map to EN **"bunch"**. The same rules as "piece" apply to them.
  - So 16 rows share an EN name with another row. Their keys tell them apart
    (`piece-ke` is 顆, `bunch-ba` is 把).
- **One table for both unit fields.** Its suggestions show in the package unit field AND
  in the measurement unit field. The owner uses 個 and 顆 in both.
- **The suggestion list.** While a person types in a unit field, it shows matching units,
  matched in both languages (`namesInclude`). Each row shows both names, the app language
  first: "bottle · 瓶" in an EN app, "瓶 · bottle" in a TW app. For the shared rows this is
  what tells them apart: typing "piece" in an EN app lists 14 rows, "piece · 顆",
  "piece · 個", and so on.
- **A pick sets the unit in both languages at once**, from the table row. It needs no
  apply dialog: a unit has nothing but its names, and the pick is the person's own choice.
- **The one-time fill never fills TW from a shared EN name** (decision D20). The
  migration and the Dexie v23 upgrade fill the second unit name from the table:
  - TW → EN always fills. A stored 顆 gets "piece"; a stored 把 gets "bunch".
  - EN → TW fills only when the EN name belongs to ONE row. A stored "bottle" gets 瓶. A
    stored "piece" or "bunch" gets no TW name, because there is no single right answer.
  - Matching is the same as for names: whole names only, case-insensitive, trimmed
    (decision D14). So "ML" matches "mL".
  - 28 of the 44 rows have an EN name of their own. The script that prints the frozen list
    counts this from the table (see *The migration*).
- `DEFAULT_PACKAGE_UNIT = 'pack'` is shown when an item has no unit. It becomes an i18n key
  for display, so a TW user sees 包, not "pack". The stored value does not change. "pack"
  / 包 is also a row of the table.

## The GraphQL change (server PR)

Additive only, so today's web documents stay valid.

```graphql
type LocalizedName { lang: String!, value: String! }
input LocalizedNameInput { lang: String!, value: String! }

type Item    { …; names: [LocalizedName!]!; packageUnitNames: [LocalizedName!]!; measurementUnitNames: [LocalizedName!]! }
type Tag     { …; names: [LocalizedName!]! }
type TagType { …; names: [LocalizedName!]! }
type Vendor  { …; names: [LocalizedName!]! }
type Recipe  { …; names: [LocalizedName!]! }
type Shelf   { …; names: [LocalizedName!]! }
```

- **A list of pairs, not the `JSON` scalar and not one field per language.** A typed list
  gives typed codegen output in the web. One field per language (`nameEn`, `nameTw`) would
  need a schema change for each language of issue #450, and would make the schema a second
  list of languages.
- **Inputs:** an optional `names: [LocalizedNameInput!]` on every create and update of the 6
  models (`CreateItemInput`, `UpdateItemInput`, `createTag`, `updateTag`, `createTagType`,
  `updateTagType`, `createVendor`, `updateVendor`, `createRecipe`, `updateRecipe`,
  `createShelf`, `updateShelf`), on the 6 import inputs, and `packageUnitNames` /
  `measurementUnitNames` on the item inputs. `name` stays as it is (`String!` where it is
  required today), so no document breaks.
- **The rule on a write:**

  | The write sends | The server writes |
  |---|---|
  | `names` (the new web) | `names = normaliseNames(names)`, `name = mirrorName(names)`. The `name` it sent is ignored |
  | `name` only (an old bundle, an old backup sent by an old bundle) | the stored `names` with the key `nameLanguageOf(name)` set to `name`; the other keys stay; the mirror is the `name` that was sent (since 2026-11-30; see *As built: PR 2*, *Correction*) |
  | neither (an update of other fields) | nothing about names |
  | `names` with no non-empty value | `BAD_USER_INPUT`. A row always has at least one name |
  | `names` with an unknown code | `BAD_USER_INPUT` |

  The same table holds for the two unit maps, except that an empty unit map is allowed
  (a unit is optional today).
- **The server never fills a name from the templates.** It does not know them, and decision
  D6 removed every automatic fill on write.
- **No new mutation**, so the live guard list (`live-publish.guard.test.ts`) does not
  change. The writes already publish household `CATALOG`.
- **No new role check.** Names are catalog fields, so the writes keep
  `requireCatalogRole(ctx, 'manager')`. A household `member` sees names read-only, as today.
  Local mode has no roles.
- **The Prisma fakes** (`ownedRowFake`) must keep `names` as written. A plan task checks that
  `create` and `update` copy a JSON value (they `structuredClone` rows, so they should).

## The migration (server PR)

One migration, for example `2026112X000000_add_catalog_names`. It follows the named
exception "a constant default PLUS one backfill `UPDATE` from another column" in
`apps/server/prisma/CLAUDE.md` (the `isActive` model), with a second `UPDATE` for the
template fill. A plan task adds this second shape to that file.

1. `ALTER TABLE` each of `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`:
   `ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}'`. `Item` also gets `"packageUnitNames"`
   and `"measurementUnitNames"`, same shape.
2. **The sort (decision 7):** `UPDATE … SET "names" = jsonb_build_object(CASE WHEN "name" ~
   '[㐀-䶿一-鿿豈-﫿]' THEN 'tw' ELSE 'en' END, "name")`. The same for the two unit columns,
   only where the unit is not `NULL` and not `''`.
3. **The template fill (decision 7):** one `UPDATE … FROM (VALUES …)` per model kind
   (`TagType`, `Tag`, `Item`, `Vendor`), with the template pairs as a fixed list. It fills
   NAMES only. It never writes an item's units, amount per package, target unit or consume
   amount from the template.
   - **The unit fill** (decision D20) is two more `UPDATE … FROM (VALUES …)` on each of
     `"packageUnitNames"` and `"measurementUnitNames"`. The TW → EN list has all 44 unit
     pairs. The EN → TW list has only the 28 pairs whose EN name is used by one row; the
     script leaves out the 14 "piece" rows and the 2 "bunch" rows. So a stored "piece"
     keeps `{ en: 'piece' }` only.
   - **Whole names only** (decision D14): `lower(trim("name"))` must equal a template name
     in either language. "Organic Milk" does not match "Milk".
   - It sets only the language that is still missing.
   - **It sets it also when the two template names are the same** (decision D9). So "IKEA"
     gets `{ en: 'IKEA', tw: 'IKEA' }`, and "7-Eleven" gets the template's own value for each
     language.
   - See *Where the template fill runs* for where the list comes from.
4. **A `RAISE EXCEPTION` guard:** no row with a non-empty `name` may have `names = '{}'`. This
   is worth it here, unlike in the `isActive` model, because the `'{}'` default can hide a
   backfill that missed rows. The message names the table and the count.

**The regular expression is the one rule written twice** (SQL here, `\p{Script=Han}` in
`nameLanguageOf`). The ranges cover CJK Unified Ideographs (U+4E00–U+9FFF), Extension A
(U+3400–U+4DBF) and the compatibility block (U+F900–U+FAFF). `\p{Script=Han}` covers a few
more rare blocks; a name using only those would go to `en` in SQL and `tw` in JS. That is
accepted and written in the SQL comment. `verify-migration.ts` seeds rows BEFORE the last
deploy (`Milk`, `牛奶`, `Kirkland 牛奶`, `IKEA`, `7-ELEVEN`, `Organic Milk`, an empty unit, a
`NULL` unit, and the units `bottle`, `ML`, `顆`, `piece` and `bunch`) and reads them back
after it. `piece` and `bunch` must come back with no `tw` key; `顆` must come back with
`en: 'piece'`.

**It is additive.** The server that runs before the migration ignores the new columns. A
server that runs after it writes them.

### Where the template fill runs

The templates live in the web (`template.ts`). A SQL migration cannot read them.

| Option | Where | Good | Bad |
|---|---|---|---|
| **1. A fixed list inside the SQL migration** (chosen) | the migration file | runs once, for every household, at deploy time, with no role and no tab open; real SQL; checked by `verify-migration.ts` | a copy of about 176 pairs (132 template rows and 44 units), frozen on the day it was written. A later template change does not reach it, and does not need to: the suggestion list offers the new names to people who type them |
| 2. The web fills on load | each tab, after the web release | reads the live template data | needs a `manager` (a `member` cannot write); two tabs at once; many writes and `CATALOG` events; a household nobody opens is never filled |
| 3. Fill at display time only | `displayName` looks up a template when a language is missing | no writes | search, export and the form would not see the name; every display pays a lookup |
| 4. Move the template data into `@p1i/types` | shared code | one copy for web and server | the SQL migration still cannot import it; a big move for one migration |

**Chosen: option 1 for the server, and the Dexie upgrade for local mode.**

- **The frozen list (decision D8).** A short script reads the template data (the `names` map
  of each row, after the template PR) and the unit table, and prints the `VALUES` lists. For
  the EN → TW unit list it counts each EN unit name (case-insensitive) and leaves out every
  name used by more than one row. It runs ONCE, when the
  migration is written. Its output is pasted into the migration and committed. The plan
  records the command. A migration never changes after it ships, so there is **no test**
  that compares the migration with the template, and a later template change cannot make
  anything fail.
- **Local mode:** the Dexie v23 upgrade does the same sort and the same whole-name fill, with
  the same rules (decisions D9, D14, and D20 for units). It runs in the web, so it imports
  the template data and the unit table
  directly. It does not need `i18next`, which may not be ready when the database opens,
  because the names are now in the template data itself.
- **After the release there is no automatic fill** (decision D6). A new name gets a second
  language only when the person types it or picks a template suggestion. See *Template
  suggestions*.

## The template data (template PR, first)

**The template names move out of the locale files into the template data** (decision D8).
Each row gets a `names` map, the same shape as a catalog row:

```ts
// apps/web/src/data/units.ts (new)
export const templateUnits = [
  { key: 'bottle', group: 'container', names: { en: 'bottle', tw: '瓶' } },
  { key: 'piece-ke', group: 'piece', names: { en: 'piece', tw: '顆' } },
  // … 44 rows, see Appendix A
] as const satisfies readonly TemplateUnit[]
export type UnitKey = (typeof templateUnits)[number]['key']

// apps/web/src/data/template.ts
export interface TemplateItem {
  key: string
  names: LocalizedNames          // { en: 'Milk', tw: '牛奶' }
  tagKeys: string[]
  packageUnit?: UnitKey          // 'bottle'
  measurementUnit?: UnitKey      // 'ml'
  amountPerPackage?: number      // 936, in the measurement unit
  targetUnit: 'package' | 'measurement'
  consumeAmount: number          // in targetUnit
}
```

- `i18nKey` goes away on all four kinds (`TemplateTagType`, `TemplateTag`, `TemplateItem`,
  `TemplateVendor`).
- **Units are references to the unit table, not names maps.** A template item says `packageUnit: 'bottle'`. Code that
  needs the names (the apply dialog, onboarding) reads them from `templateUnits`.
  - Each unit's two names live in one place, so 84 items cannot hold 84 slightly different
    copies of "bottle / 瓶".
  - `UnitKey` is a union of the 44 keys, so a typo in a template item fails `tsc`.
  - The 16 rows that share an EN name need a key anyway to tell them apart. A names map
    `{ en: 'piece', tw: '顆' }` would work too, but it repeats the pair in every item.
  - The migration script, the Dexie upgrade and the unit suggestions all read the same
    table.
- **`targetUnit` is stored on every template item** (decision D21). Usually it follows from
  the units: an item with a measurement unit is consumed in that unit. But the owner's data
  has items that are not: 75% alcohol is 500 mL a bottle, consumed 0.25 bottle at a time.
  So the template states it, and never guesses it.
- **The template grows to 84 items** (decision D19): the 20 of today and 64 new ones, drawn
  from the owner's own data. Brand names and test rows were left out on purpose. The full
  list is in *Appendix C* and *Appendix D*.
- **Four new template tags** (decision D22), so 27 in all. New items map onto the 23
  existing tags where one fits. See *Appendix B*.
- **One-time move.** The PR that moves them checks once, in that PR, that every one of the
  64 rows of today keeps the same EN and TW names as before. Then it deletes the
  `template.*` keys from `en.json` and `tw.json`. No test stays behind to compare them.
  - Two of today's items have a TW name that differs from the owner's draft table: pork
    belly stays 豬五花 (draft: 五花肉) and cooking oil stays 油 (draft: 食用油). The move
    keeps today's names, as the owner asked.
- Onboarding reads the names, units and amounts from the template data (see *Onboarding*).
- **What a person sees change:** only local onboarding. It lists 84 items, and the items
  it creates have units and a consume amount. Nothing else changes. This PR needs no deploy
  order, because it touches no GraphQL document.
- It comes first, so the migration script of the server PR and the Dexie upgrade read the
  final shape.

### Why the template stays frontend data (owner agreed)

| Reason | Detail |
|---|---|
| Onboarding runs before sign-in, in local mode and offline | a server table would not be reachable there |
| No site-admin role exists | nobody could edit a server-side template without a release anyway |
| It is small | 132 rows and 44 units after decision D19 (64 rows before) |

- **If it grows a lot**, the first step is a separate JSON file, loaded when needed and
  cached by the service worker. It is still frontend data.
- **Move it to a database only when** one of these is true: it must change without a
  release; people who are not developers maintain it; or it reaches a few thousand rows.
- The `names` map shape makes that move a straight copy.

## Dexie (web PR)

- **Version 23.** `.stores()` is restated from v22 with no index change (no index on
  `names`). Search runs in memory, as today.
- **The upgrade:** for each row of `items`, `tags`, `tagTypes`, `vendors`, `recipes`,
  `shelves`: when `names` is missing, `names = namesFromLegacyName(name)`, then the
  whole-name template fill (the same rules as the migration). The same sort for the two unit
  fields on `items`, then the unit fill from `templateUnits`: TW → EN always, EN → TW only
  for an EN name of one row (never "piece" or "bunch"). Like the migration, it never writes
  units, amounts, target unit or consume amount from a template item. Idempotent: a row that
  has `names` is left alone.
- **`on('populate')` needs nothing**: a fresh database has no rows, and onboarding writes
  `names`.
- **`operations.ts`:** every create and update of the 6 models writes `names` and the
  mirror `name` together. A new test file, `upgradeV23.test.ts`.
- `packages/types/src/index.ts`: `names: LocalizedNames` on `Item`, `Tag`, `TagType`,
  `Vendor`, `Recipe`, `Shelf`; `packageUnitNames?`, `measurementUnitNames?` on `Item`. `name`
  stays, with a comment that it is a mirror for old bundles only.

## Display: one helper

- **`useDisplayName()`** (web hook) returns `(row) => displayName(row.names, language)`, with
  `language` read from i18next (`convertDetectedLanguage(i18n.language)` from
  `useTranslation()`), not from `useLanguage()`. `useLanguage()` reads the stored language
  once and changes the language on mount, so names would not follow a language change, and a
  display hook would write the language (found in the review of PR 1 task T.2). A non-React caller (a sort, a log label) passes the language.
- **Lists and cards show one name**: the app language, or the fallback. They never show the
  other language next to it.
- The Name Display Convention does not change: item, tag and recipe names keep `capitalize`;
  vendor names keep `normal-case`. `capitalize` has no effect on Chinese text.
- **Locations and households get no translated names.** They keep one `name`, shown as
  stored. They are not in `NAME_LANGUAGES` scope and the form is unchanged.

### Where names are shown today

Counts on `develop` at `0bc5b87a`, source files only (no tests, no stories, no generated
code). Run them again rather than quote them:

```bash
cd apps/web
git grep -nP '\bitem\??\.name\b'   -- 'src/**/*.ts' 'src/**/*.tsx' ':!**/*.test.ts' ':!**/*.test.tsx' ':!**/*.stories.tsx' ':!src/generated/**' | wc -l
# the same with '\btag\??\.name\b', '\b(tagType|type)\??\.name\b', '\bvendor\??\.name\b',
# '\brecipe\??\.name\b', '\bshelf\??\.name\b', and '\.name\b' for everything
```

| Pattern | Lines | Files |
|---|---|---|
| `item.name` | 40 | 20 |
| `tag.name` | 18 | 12 |
| `tagType.name` / `type.name` | 11 | 7 |
| `vendor.name` | 24 | 14 |
| `recipe.name` | 24 | 13 |
| `shelf.name` | 11 | 6 |
| every `.name` (catalog, location, household, user, lambdas like `a.name`) | 279 | 95 |
| `packageUnit` | 57 | 16 |
| `measurementUnit` | 65 | 15 |

The 130 catalog lines by variable name are the floor, not the total. Lambdas such as
`(a, b) => a.name.localeCompare(b.name)` and `(i) => i.name` hide more. The plan must go
through the 279 lines by hand.

**A guard test (decision D11)** then fails on a new `.name` read of the 6 catalog types
outside the helpers. It is a source-text test with an allow-list for locations, households
and people, which keep one name. It also covers `packageUnit` and `measurementUnit` reads.

## Search, "already exists", sorting and filters

| Today | After |
|---|---|
| `x.name.toLowerCase().includes(q)`: `PantryListView.tsx:123`, `RecipeDetailView.tsx:116`, `ShelfDetailView.tsx:176`, `VendorDetailView.tsx:102`, `NewItemDialog.tsx:80`, `useItemSearchTail.ts:59`, `cooking.tsx:190-228` (recipe titles and their items), `shopping/$vendorId.tsx:214`, the 4 Settings `$id/items.tsx` tabs | `namesInclude(x.names, q)`. All languages (decision 10) |
| exact match `x.name.toLowerCase() === q`: `NewItemDialog.tsx:91`, `useItemSearchTail.ts:61`, `CookingControlBar.tsx:87`, the 4 Settings `$id/items.tsx` tabs | `namesEqual(x.names, q)`. **Create** is hidden when the text equals ANY name of a row (decision 10). The row is shown as today, with its shown name only and no hint (decision D4) |
| import conflicts by name: `detectNamedConflicts`, `detectNamedTagConflicts` (`lib/importData.ts`) | a conflict when any incoming name equals any existing name, case-insensitive |
| sort `a.name.localeCompare(b.name, undefined, …)`: `ItemFilters.tsx:115`, `NewItemDialog.tsx:86`, `AddShelfDialog.tsx:161`, `TagInfoForm.tsx:169`, `useItemSearchTail.ts:65`, `sortUtils.ts:20`, `tagSortUtils.ts:8-40`, `cooking.tsx:178`, `items/$id/{tags,vendors,recipes}.tsx`, Settings `recipes/index.tsx:33`, `tags/index.tsx:501`, `vendors/index.tsx:46`, `shelves/$shelfId/filters.tsx:117`, `shopping/index.tsx:152` | sort by the SHOWN name, with one shared collator per app language (see below). Today most calls pass `undefined`, which is the browser's locale, not the app's |
| shelf filter labels, tag type labels in `ShelfFilterPicksDialog` (`FilterAxis.typeName`) | the shown name. `FilterConfig` stores ids only, so nothing stored changes |

**Search can find a row whose shown name does not contain the text.** "milk" in a TW app
finds 牛奶. The row shows 牛奶 only, with no "· Milk" hint (decision D4). This is accepted:
the person typed the other name on purpose.

### Sorting in a TW app (decision D12)

- The TW app sorts by **Zhuyin (Bopomofo) order**: `new Intl.Collator('zh-TW-u-co-zhuyin')`.
  The EN app keeps the `en` collation.
- One helper builds the collator for each app language once (for example
  `nameCollator(language)` in `lib/`), and every name sort above uses it.
  `lib/locationSort.ts:82` may use the same helper.
- **A browser without Zhuyin collation falls back** to the default `zh-TW` order (stroke
  count). The helper can see this: `resolvedOptions().collation` is not `'zhuyin'`. The sort
  still works; only the order differs.
- **The plan must check that it works in Safari and Chrome** (desktop and iOS Safari at
  least), and write down what each one gives.
- Rows that show an English fallback in a TW app sort among the Chinese names by the
  collator's rule for Latin text.

## The form

One new shared component, `LocalizedNameField` (`apps/web/src/components/shared/`), with a
story and a smoke test.

### In an edit form

```
Name
[ 牛奶            ]          ← the app language (TW here)
▸ Other languages · Milk     ← closed by default; the summary shows the other value
    English [ Milk ]
```

- **The fold is closed by default.** Its summary line shows the other value, for example
  "▸ Other languages · Milk" (decision D3). With no other value it shows "▸ Other languages".
- **The fold appears only in edit forms** (decision D3):
  - the item Info page (`ItemForm`), for the name and the two unit fields;
  - the tag, vendor and recipe edit pages (`TagInfoForm`, `VendorInfoForm`,
    `RecipeInfoForm`);
  - the tag type edit dialog (`EditTagTypeDialog` with `TagTypeInfoForm`);
  - the shelf page (`settings/household/shelves/$shelfId.tsx`).
  - The owner confirmed the last two (decision D17). Without a fold there, the second name
    of a tag type or a shelf could not be typed.
- **Create dialogs show only the app-language field**, with no fold: `NewItemDialog`,
  `AddNameDialog`, `NewVendorDialog`, `NewRecipeDialog`, `AddShelfDialog`, and the "New tag"
  from the item Tags tab. A person who wants the other name opens the edit form, or picks a
  template suggestion.

### A missing name in the app language (decision D5)

- When the row has no name in the app language but has one in the other language, the
  app-language field is **EMPTY**. It shows the other name as its **placeholder**, in the
  normal muted placeholder style, so it looks different from a value.
- Saving with the field still empty stores nothing for that language. The row keeps the
  name it had.
- The placeholder is not a value. It is not counted as "unsaved", and it is not sent.
- Example: a TW app, an item `{ en: 'Milk' }`. The Name field is empty with the grey
  placeholder "Milk". The fold summary shows "▸ Other languages · Milk".

### Which name is required (decision D5)

- **The app-language name is required only when the row has no name in ANY language.**
- So in an edit form, the field may stay empty when the other language has a name.
- In a create dialog there is only one field, so it is required there.
- The `items.form.name.error` text stays.

### Other rules

- **"Unsaved" counts every language.** The item Info tab's dirty check
  (`ItemForm.tsx:263-271`) compares the whole map.
- New i18n keys: `common.otherLanguages`, and one label per name language
  (`common.nameLanguages.en` = "English" / "英文", `common.nameLanguages.tw` =
  "Traditional Chinese" / "繁體中文"). The TW text is a draft for the owner.

## Template suggestions (replaces the automatic fill)

**There is no automatic template fill on write** (decision D6). The earlier design had
`fillFromTemplates` on write and in the quick-create dialogs. It is removed. Instead, the
person sees suggestions and chooses what to apply.

### The suggestion list

- While a person types in a name field, a list under the field shows the template entries
  of the SAME kind whose names match the text, in any language (`namesInclude` on the
  template row's `names`).
- Each entry shows the template name in the app language, with the other name after it
  (for example "牛奶 · Milk"). This is the one place a second name is shown next to the first:
  the person must see what they would apply.
- **Same kind only.** In an item name field, item templates only. An item named "Snacks" is
  never offered the tag "Snacks".
- Picking an entry does not change the field. It opens the apply dialog.
- The person can ignore the list and keep typing.
- `lib/templateSuggestions.ts` (web, new) builds the index from `template.ts` once.

### Which name fields get it

| Field | Suggestion list | Why |
|---|---|---|
| item name: `NewItemDialog`, the item Info page | yes | the templates hold 84 items (decision D19); this is where most names are typed |
| tag name: the tag edit page, `AddNameDialog` for tags, "New tag" from the item Tags tab | yes | the templates hold 27 tags (decision D22) |
| tag type name: `EditTagTypeDialog`, the create dialog for tag types | yes | the templates hold 2 tag types |
| vendor name: the vendor edit page, `NewVendorDialog` | yes | the templates hold 19 vendors |
| vendor name: the item Vendors tab's **New Vendor** dialog (`AddNameDialog`) | yes (added when built, plan task P.2; the owner may remove it) | the same vendor name as `NewVendorDialog`, like the item Tags tab's New Tag |
| recipe and shelf names | no | the templates hold no recipes or shelves (issue #454) |
| both unit fields on the item Info page | yes, from the built-in unit table | picking a unit sets both languages directly, with no dialog (see *Units*) |
| the pantry search box and its **Create** row (`useItemSearchTail`), the cooking search | no (decision D16) | a search box is for finding rows; a second list there would mix with the search results. The owner agreed |

### The apply dialog

> **Replaced by the template fill form** ([`2026-12-04-template-fill-form-design.md`](2026-12-04-template-fill-form-design.md), built 2026-12-04). There is no apply dialog any more: a pick fills the form, and a "Was: …" line shows the old value. This section is kept as the record of PR 6.


The dialog shows what would change, and the person chooses. Nothing is applied without
that choice.

| Choice | Shown as | Default |
|---|---|---|
| the name in each language | the current value (or "empty") and the template value, one row per language | checked for an empty language; unchecked for a language that already has a different value, except a value equal to the template's name in the OTHER language (a name in the wrong field), which starts checked (owner answer 2026-12-02) |
| the tags (item templates only) | each template tag, with its name in the app language; a tag the item already has is shown as "already added" | checked |
| **the units** (item templates only, decision D15): package unit, measurement unit and amount per package, as ONE group with one checkbox | three lines, each with the current value (or "empty") and the template value, for example "Package unit: empty → 瓶 · bottle", "Measurement unit: empty → 毫升 · mL", "Amount per package: empty → 936" | checked when each of the three fields is empty or already has the template value; unchecked when any of them already has a different value |
| **the consume amount** (item templates only, decision D15), with its `targetUnit` | the current value and the template value with its unit, for example "Consume amount: 1 package → 250 mL" | checked when the item still has the create defaults (`consumeAmount: 1`, `targetUnit: 'package'`) or already has the template value; unchecked when it has a different value |

- **The rule for every row is the same as for names:** checked when the item's field is
  empty, unchecked when it already has a different value. A row whose current value already
  equals the template value is shown as "already set" and changes nothing.
- **Why the units are one group.** The three fields depend on each other. The amount per
  package is counted in the measurement unit, so 936 with 公克 instead of 毫升 would be
  wrong. Applying one without the others could make a wrong item.
- **What "empty" means for the consume amount.** Every item has a consume amount (the
  default is 1, `targetUnit: 'package'`). So the dialog treats the create defaults as
  "empty". A person who set exactly 1 package on purpose sees the row checked, and can
  uncheck it.
- **The consume row depends on the unit group when the template consumes in the
  measurement unit** (`targetUnit: 'measurement'`). If the item does not already have the
  template's measurement unit, the consume row can only be checked while the unit group is
  checked. Checking the consume row checks the unit group too. Otherwise the item could get
  "consume 250 mL" with no measurement unit, which `ItemForm` does not allow today.
- **A picked unit is written in both languages**, from `templateUnits` (the same as a pick
  from the unit suggestion list).
- **Units and consume amount apply only to items.** Tag, tag type and vendor templates
  offer names only.
- **Not in this work:** vendors, recipes and shelves in the template, and their choices in
  the dialog. That is issue #454.
- **A typed name is never overwritten silently.** The name row shows the typed value and
  the template value side by side, so the person decides. (The old question "may the fill
  overwrite a typed name?" no longer exists.)
- **Apply** writes the choices into the form. In a create dialog they are part of the
  create. In an edit form they become unsaved changes, saved with **Save** as usual.
  - `NewItemDialog` has no unit or consume fields today. When the person applies them
    there, the dialog keeps them and passes them to the create.
  - On the item Info page, a changed `targetUnit` is the same change as the person moving
    the "track in" switch by hand, with the same checks and the same stock conversion on
    save. The plan checks this path (see *Risks*).
- **Cancel** changes nothing.

### Tags that do not exist yet

> **Replaced by the template fill form** ([`2026-12-04-template-fill-form-design.md`](2026-12-04-template-fill-form-design.md), built 2026-12-04). There is no second dialog any more: Add Item shows a missing template tag as a "new" badge with a note, and Create makes it before the item. This section is kept as the record of PR 6.


- A chosen template tag "exists" when a household tag matches it by `namesEqual` on either
  template name. When more than one tag matches, the one under the template's tag type wins.
- When some chosen tags do not exist, a **second dialog** lists them and asks to confirm
  creating them. Each one is created with its tag type and its parent tag as the template
  defines them. A missing tag type or parent is created too, from the template.
- The new tags get both template names.
- If the person cancels the second dialog, the missing tags are left out. The rest of the
  choices still apply.
- Creating tags needs the catalog `manager` role in cloud, the same as any tag write. A
  `member` sees the catalog read-only and gets no suggestion list.

As built (plan task P.4):

- A missing template tag has a checkbox, checked by default, labelled "(not in this
  household yet)". Apply with none of them chosen applies at once.
- The second dialog (`CreateTemplateTagsDialog`) opens on top of the apply dialog. It lists
  the chosen tags, then the parent tags and tag types they need ("Also created").
- A parent the household has (matched the same way as a chosen tag) is used, not created
  again. A created tag goes in its parent's type, so a tag tree stays in one type; a tag
  with no parent goes in the household type whose name matches the template type, else a
  new type.
- The creates run in order: types first, then each parent before its child. They use the
  normal `useCreateTagType` / `useCreateTag` hooks, so local and cloud work the same.
- **A create that fails half way** stops the run. The tags made before it stay in the
  household (nothing is rolled back, the same as a tag made from the item Tags tab). The
  item gets the chosen ones among them, the rest of the choices still apply, and a toast
  says "Some tags could not be created. The item gets only the tags that were created."
- **Where tags are offered:** only in the pantry Add dialog (`NewItemDialog`). The item
  Info tab offers no tag rows: `ItemForm` has no tag field, and the Tags tab saves tags on
  its own (owner answer 2026-12-02: OK as built). No other caller offers tags.

### Follow-up, out of scope

Units and consume amounts are now IN this work (decision D15). Still out: recipes and
shelves in the template, and links from template items to template vendors and recipes,
with their choices in the apply dialog. That is issue #454.

## Onboarding (decision 8)

`useOnboardingSetup.ts` writes `names` from the template data (`row.names`, both languages)
for each tag type, tag, item and vendor. A name that is the same in both languages (IKEA) is
stored in both languages (decision D9). The chosen language still decides what the
onboarding pages show. Onboarding stays local mode only (its own comment says so).

**Items now also get their units and amounts from the template** (decision D15).

| Field | Today (`useOnboardingSetup.ts`, step 3) | After |
|---|---|---|
| `name` | `i18next.t(templateItem.i18nKey)` | template PR: `names[language]`; web PR 1: `names` (both) and the mirror `name` |
| `tagIds` | from `tagKeys` | the same |
| `packageUnit`, `measurementUnit` | not set | template PR: the unit's name in the app language, from `templateUnits`; web PR 1: `packageUnitNames` / `measurementUnitNames` (both languages) and the mirror strings |
| `amountPerPackage` | not set | from the template, when it has one |
| `targetUnit` | always `'package'` | from the template |
| `consumeAmount` | not passed; `createItem` gives the default 1 | from the template |
| `targetQuantity` | `1` | `1` package: `1` when `targetUnit` is `'package'`, `amountPerPackage` when it is `'measurement'` (decision D25) |
| `refillThreshold`, `packedQuantity`, `unpackedQuantity` | `0` | the same |

- **The comment on the `createItem` call must change.** Today it says there is no
  `consumeAmount` on purpose, because `createItem` owns the default (1). That reason no
  longer holds: the value now comes from the template item, not from a second copy of the
  default.
- **Why `targetQuantity` must change with `targetUnit`.** `targetQuantity` is counted in the
  target unit (`lib/quantityUtils.ts` divides it by `amountPerPackage` for a measurement
  item). Today's `1` means one package. For rice tracked in grams, `1` would mean 1 g. So
  decision D25 keeps "one package" for every item.
- **The item list on the onboarding page grows from 20 to 84** (`TemplateItemsBrowser`).
  It already has a tag filter and a search box. Its search reads the shown name today, so
  it moves to `namesInclude` like every other search.

## Import and export

- **Export:** the allow-list mappers in `lib/importData.ts` (`toItemInput`, `toTagInput`,
  `toTagTypeInput`, `toVendorInput`, `toRecipeInput`, `toShelfInput`) forward `names`, and
  the item one also the two unit maps. `sanitiseCloudPayload` (`lib/exportData.ts:96`) uses
  the same mappers, so a cloud backup carries them too. `name` is still written, as the
  mirror, so an old bundle can read a new file.
- **Import:** a row with `names` uses them. A NEW row without (an old backup) gets
  `namesFromLegacyName(name)` only. An existing row that an upsert updates with `name` only
  keeps its stored other language (`namesWithLegacyName(stored, name)`; the server reads
  the stored maps once per batch, see *As built: PR 2*). There is no template fill on
  import (decision D6). The
  same in local mode and before a cloud send. The server applies its own "`name` only" rule
  as a second line, for a client that skipped it.
- **The file `version` stays 1.** The new keys are optional, and the reader of both shapes
  is the import code above.

## Logs, cooking and shopping

- **Log snapshots store the whole names map** (decision D13). A purchase log gets
  `logParams.vendorNames`; a cooking log gets `logParams.recipes[].names`. Both are
  `LocalizedNames`, copied from the row when the log is written.
  - `vendorName` and `recipes[].name` are still written, so an old bundle can read a new
    log. They are NOT the row's mirror `name`: they hold the name the screen SHOWED when the
    log was written, so since PR 4 the name in the writer's app language (W.6, D.3).
  - An old log has only the string. The reader turns it into a map with
    `namesFromLegacyName`.
- **Display:** a vendor or recipe that still exists shows its CURRENT name, in the reader's
  language, as today. A deleted one shows `displayName(snapshot, language)`, so it also
  follows the app language.
- The web writes `logParams` in both modes (the server stores it as given), so this is a web
  change. The plan checks the server writes no snapshot of its own.
- **Cooking** (`routes/cooking.tsx`): recipe cards and their item rows show shown names;
  search matches all languages of the recipe and its items.
- **Shopping** (`routes/shopping/`): vendor tabs, cart rows and the vendor filter show shown
  names; the cart search matches all languages.

## Aliases: a separate future feature

Household nicknames for a row ("the good milk", "阿嬤的醬油") are NOT part of this work
(decision D10). They are issue #455 (decision D18).

- A separate field, for example `aliases: string[]`, with no language.
- Used ONLY for search.
- Shown nowhere: not in lists, not on cards, not in the suggestion list.
- The old `name` column is not reused for them. It is removed in the cleanup PR.

## Live updates

Nothing new. Every write that changes a name already publishes household `CATALOG`, and the
web refetches the catalog queries in `QUERIES_BY_KIND`. The new `names` selections are in
the same documents, so they update live. A language switch is a local re-render, not a
server event.

## Release order

1. **Template PR** (`feature/catalog-name-i18n-template`, web only): the `names` map on
   every template row, the `template.*` locale keys deleted, the one-time check that every
   row of today keeps the same names. It also grows the template: the unit table
   (`data/units.ts`, 44 rows), 4 new template tags, 64 new template items, and units,
   amount per package, `targetUnit` and consume amount on all 84 items. Onboarding reads
   all of it. No deploy order. Merge into `develop`.
2. **Server PR** (`feature/catalog-name-i18n-server`): the migration (with the frozen
   `VALUES` list printed once from the template data), `@p1i/types` helpers, GraphQL fields
   and inputs, resolvers (6 models and the 22 import mutations where they write a name),
   fakes, tests, `verify-migration.ts`. Merge into `develop`, release.
3. **Wait** until Railway shows the new deployment of that commit as active.
4. **Web PR 1** (`feature/catalog-name-i18n-web`): Dexie v23, the operations, the GraphQL
   documents, the display helper in every display site, the guard test, search, the Zhuyin
   sort, exact match, import and export, onboarding names, the log snapshot maps. The forms
   still have one field, which writes the app language.
5. **Web PR 2** (`feature/catalog-name-i18n-form`): `LocalizedNameField` in every edit form
   (with the placeholder and the required rule), the two unit fields and their suggestions
   from the unit table, the template suggestion list, the apply dialog (names, tags, the
   unit group and the consume amount) and the "create these tags" dialog, `DEFAULT_PACKAGE_UNIT` translated, E2E specs (a cloud spec that switches the
   language and checks a card and a search; a local one for the onboarding, the upgrade and
   a template suggestion applied).
6. **Later, a cleanup PR** removes `name`, `packageUnit` and `measurementUnit` (decision
   D10), with its own deploy order.

The template PR may join web PR 1 if the plan prefers, but then the server PR's script must
read the locale files instead. Web PR 1 and 2 may be one PR if the plan finds them small
enough. Both come after PR B of the relations Save.

## Risks and known gaps

| Risk or gap | Why | What limits it |
|---|---|---|
| A name in the wrong language after the sort | the rule is by script. A Japanese name with kanji goes to `tw`; "Kirkland 牛奶" goes to `tw`; a pinyin name goes to `en` | the person can move it in the form. Issue #450 will need a better rule for Japanese |
| A typed name in the wrong language field | a TW user types "Milk" in the Name field; it is stored as `tw` | the suggestion list offers "牛奶 · Milk", and the apply dialog fixes both names. Its name row starts CHECKED when the name equals the template's other-language name (`tw: 'Milk'`, or `en: '牛奶'`; case and spaces at the ends do not count), so Apply moves it to the right field (owner answer 2026-12-02, plan task P.4) |
| An old bundle renames a row after the server release | it sends `name` only; the server writes that one language and keeps the other, so the two names can say different things | the window is short (the service-worker prompt), and the edit form shows both names |
| The mirror `name` is a second source | a writer that forgets the mirror leaves the old column stale | one helper (`mirrorName`) and a test per writer; the new UI never reads `name`; the cleanup PR removes it |
| The SQL regex and `\p{Script=Han}` differ on rare blocks | written twice | `verify-migration.ts` cases; the difference is in the SQL comment |
| The frozen template list in the migration | it does not follow later template edits, and no test checks it (decision D8) | a migration never changes after it ships; the suggestion list offers new names |
| An old backup imported after the release gets one language only | no template fill on import (decision D6) | the person can pick a suggestion in the edit form |
| A missed display site keeps showing the mirror | 279 `.name` lines to go through | the guard test (decision D11) |
| Search finds a row whose shown name does not contain the query | "milk" finds 牛奶, with no hint (decision D4) | accepted by the owner |
| Zhuyin collation is missing in a browser | `zh-TW-u-co-zhuyin` depends on the browser's ICU data | it falls back to stroke order; the plan checks Safari and Chrome |
| A bigger edit form | two more fields per name, and per unit | the fold keeps the other language closed; create dialogs have one field |
| No machine translation | decision 11 | the templates and the unit table give the common names. A separate decision later |
| No E2E in this doc | docs only | the plan adds the specs named in *Release order* |
| An EN unit name shared by several TW units never gets a TW name by itself | "piece" belongs to 14 TW units and "bunch" to 2, so the fill has no single right answer (decision D20) | the unit suggestion list shows "piece · 顆", so the person picks the right one in the edit form |
| Applying a template's `targetUnit` in the item Info page converts stock | it is the same change as moving the "track in" switch by hand | the plan tests that path with stock at more than one location |
| The template amounts come from one household | 936 mL milk, 300 g chicken breast and so on are the owner's own packs | the apply dialog shows every value before it is applied, and the person can uncheck the group |
| The template is kept by hand | 132 rows and 44 units, with unit keys, tag keys and amounts | `UnitKey` and the tag keys are checked by `tsc` or by a test of the template data; amounts are not checked |

## As built: PR 6 (template suggestions)

Built on `feature/catalog-name-i18n-suggestions`, from `develop` at `1967380b` (PR 5 merged as
#471). **Merged (#473, merge `9c744a71`) and deployed in release #476 (merge `73766876`).** (This said "Not
merged, not deployed" until 2026-12-03.) Owner decision: PR 3 to PR 6 and #460 ship in ONE
release. Plan: `2026-11-29-catalog-name-i18n-plan.md`, tasks P.1 to P.5; each task has an *As
built / corrections* block there.

**What was built:**

| Part | Task | What |
|---|---|---|
| the index | P.1 | `lib/templateSuggestions.ts`: `suggest(kind, text)` gives the template entries of one kind (`item`, `tag`, `tagType`, `vendor`) whose names contain the text, in any language; `suggestionText` makes the row text ("牛奶 · Milk") |
| the list | P.2 | `components/shared/TemplateSuggestions` (`useTemplateSuggestions`) on the shared combobox `components/shared/SuggestionList` (the unit list moved onto it too). In every field of *Which name fields get it*, plus the item Vendors tab's New Vendor dialog. `NewItemDialog` shows templates as a "Suggested names" group in its own inline list instead, so two lists never compete for one field's keys. Not for a household `member` (two guards, each tested) |
| the apply dialog | P.3 | `lib/applyTemplate.ts` (pure: `templateRows`, `defaultChoices`, `applyChoices`, the D26 link) and `components/item/ApplyTemplateDialog` (`ApplyTemplateDialog`, `ApplyItemTemplateDialog`). Apply writes into the form; Cancel changes nothing; the focus goes back to the name input |
| missing tags | P.4 | `lib/templateTagCreate.ts` (`templateTagPlan`, `runTemplateTagPlan`) and `components/item/CreateTemplateTagsDialog`: a second dialog that creates the chosen missing tags with their parents and types, in order. Also D29 (a name in the wrong field starts checked) |
| E2E, a11y, docs | P.5 | 2 tests and 2 cloud axe scans in `e2e/tests/catalog-names.spec.ts` (local and cloud, backend readback), 4 axe scans in `a11y.spec.ts`; the P.4 review fixes |

**Details worth knowing:**

- **One create rule for every create** (D28): the create dialogs AND the 6 search-create
  paths store the typed text under the app language. An applied template adds its other
  language only while the field text still equals the applied name (`fieldNames` /
  `namesFromField` in `lib/nameField.ts`).
- **The item Info tab offers no tag rows** (D30). Only `NewItemDialog` does.
- **A name in the wrong field** (D29): `en: '牛奶'` or `tw: 'Milk'` with the Milk template
  starts checked, and Apply moves it.
- **Create tags runs once.** The run is guarded by a ref, not by the `creating` state: two
  presses before React renders again both read the same state, so the state guard let the
  creates run twice (found and fixed in P.5). Escape during the run does nothing.
- **The suggestion list is in the page flow, not a popover** (fixed 2026-12-02, after the
  PR 6 E2E gate). As a Radix Popover in a portal it lay on top of the button under the
  field: in the New Vendor dialogs, "Costco" typed and then **Add Vendor** / **New Vendor**
  pressed the row "Costco · 好市多" instead (2 E2E tests failed in `local` and `cloud`), and
  the PR 5 gap was the same bug for the unit list over the Add dialog's **Create**. Now the
  list (`SuggestionList`, both lists) sits in the flow under the field and pushes the content
  below it down, so it covers nothing. Two rules came with it: a window capture listener
  takes Escape while the list shows (Radix dialogs listen on the document, in the capture
  phase), so the first Escape still closes only the list; and a blur while a pointer is down
  closes the list only after the release, because closing it on `mousedown` moved the button
  up before the `mouseup`, and the click missed (measured: all 3 E2E tests red). The
  `@radix-ui/react-popover` dependency is removed. Cost: opening the list moves the fields
  below it, and the list no longer flips above the field.

**What the user gets** once merged and deployed (with PR 3 to PR 5 and #460): while typing an
item, tag, tag type or vendor name, a list suggests template entries ("牛奶 · Milk"). A pick
opens a dialog that shows every value and lets the person choose the names, the tags, the
unit group and the consume amount. Missing tags can be created from the template after a
second confirmation. Nothing changes without that choice.

**What the developer gets:** one index, one pure rule (`applyChoices`) tested without the UI,
and one shared combobox for both suggestion lists. **Cost:** two dialogs and a list to keep
tested.

**Known gaps:**

- Cloud: `useCreateTag` does not wait for its list refetch. A second template pick right
  after a create could, for a moment, list a just-made tag as "not in this household yet".
  Low risk; not changed.
- The TW drafts of PR 5 and PR 6 need the owner's check on the screen (D23). The list is in
  the plan, task P.5.
- `TagInfoForm`, `TagTypeInfoForm`, `VendorInfoForm` and `NewVendorDialog` have the focus
  return wiring but no focus test (`AddNameDialog`, `ItemForm` and `NewItemDialog` have one).

## Decisions (owner answers, 2026-11-29)

The earlier draft ended with 14 open questions. The owner answered all of them. They are
numbered D1 to D14 here so they do not mix with decisions 1 to 13 of the brainstorming log.
D15 to D23 are the third round (2026-11-29), which also closed open points 1 and 2. D24 to
D27 are the fourth round (2026-11-29): the owner approved the four open points that were left
as written ("move on"). D28 to D30 are owner answers given while PR 5 and PR 6 were built
(2026-12-01 and 2026-12-02).

| # | Question | Answer | Why |
|---|---|---|---|
| D1 | How do units get two names? | **A.** Each item stores `packageUnitNames` and `measurementUnitNames`, plus a built-in unit table | units are free text per item; a household unit list would be a much bigger change |
| D2 | What goes into the old `name` column? | **A.** The first non-empty name in `NAME_LANGUAGES` order (`en`, then `tw`). The new UI never reads it | the same on every device; it exists only for old bundles, the deploy window and old backups |
| D3 | How does "Other languages" look? | **A.** Closed by default; the summary shows the other value ("▸ Other languages · Milk"). Only in edit forms. Lists and cards show the current language only | the other name is visible without opening it, and create dialogs stay small |
| D4 | The text equals the OTHER language's name. What does the list say? | **B.** Show the row as today, with no hint | keeps lists simple; the match is what the person typed |
| D5 | Which name is required, and what shows when the app language is empty? | **A, as a placeholder.** The empty app-language field shows the other name as a muted placeholder. Saving it empty stores nothing for that language. The app-language name is required only when the row has no name in ANY language | the placeholder is not saved, so it must not look like a value (the owner first said "default value", then changed it) |
| D6 | When does a template fill the other language? | **Replaced.** No automatic fill on write. A suggestion list while typing, and an apply dialog where the person chooses names and tags | nothing changes without the person's choice |
| D7 | May the fill overwrite a typed name? | **No longer exists.** The apply dialog shows the typed value and the template value, and the person chooses | follows from D6 |
| D8 | A test that compares the migration's list with the template? | **No test.** Template names move into the template data as a `names` map. The migration's `VALUES` list is printed once by a script and committed | a migration never changes after it ships |
| D9 | A template with the same name in both languages (IKEA, 7-Eleven)? | **B.** Store it in both languages. No exceptions | one rule everywhere; no special case in the fill or onboarding |
| D10 | When is the old `name` column removed? | **A.** In a later cleanup PR. Not reused as an alias. Aliases are a separate future feature (`aliases: string[]`, no language, search only, shown nowhere) | a nickname has no language, so it does not belong in the name map or the old column |
| D11 | A guard against raw `.name` reads of catalog rows? | **A.** Yes, a source-text test with an allow-list for locations, households and people | 279 lines to move; review alone would miss some |
| D12 | Sorting by name in a TW app? | **B.** Zhuyin order (`Intl.Collator('zh-TW-u-co-zhuyin')`), falling back to the default `zh-TW` (stroke) order where a browser lacks it. The plan checks Safari and Chrome | Zhuyin is the order TW users know from dictionaries and phone keyboards |
| D13 | Log snapshots of a vendor or recipe name? | **B.** Store the whole names map | a deleted vendor or recipe then also follows the app language |
| D14 | Should the migration match a name that only CONTAINS a template name? | **A.** Whole names only (case-insensitive, trimmed) | "Organic Milk" is not "Milk"; a partial match would write wrong names |
| D15 | What else does the apply dialog offer for an item template? | The **units** (package unit, measurement unit, amount per package, as one group) and the **consume amount** with its `targetUnit`. Each row is checked when the item's field is empty, unchecked when it already has a different value. Items only. Vendors, recipes and shelves stay out: issue #454 | the template now holds these values, and they are most of the work of setting up an item |
| D16 | Template suggestions in search boxes? (open point 1) | **No.** Not in the pantry search box, its **Create** row or the cooking search | a second list would mix with the search results |
| D17 | The "Other languages" fold on the tag type edit dialog and the shelf page? (open point 2) | **Yes**, on `EditTagTypeDialog` and on the shelf page too | without it the second name of a tag type or shelf cannot be typed |
| D18 | Aliases? | **Issue #455.** Search only, shown nowhere, not the old `name` column | the same as D10, now with an issue |
| D19 | How big is the template? | **84 items** (20 of today and 64 new), drawn from the owner's own data. Brand names and test rows left out on purpose | a template of real pantry items saves typing for most new items |
| D20 | Which units are in the built-in table? | **All common TW units, 44 rows.** Keep a real EN word where English has one; every other TW measure word is EN **"piece"** (串 and 把 are both "bunch"). EN suggestions show "piece · 顆". The one-time fill never fills TW from a shared EN name; TW → EN still fills. One table for both unit fields | the owner: "mapping all of them to piece in EN is ok". The owner uses 個 and 顆 in both fields |
| D21 | Does a template item store `targetUnit`? | **Yes**, on every item | the owner's data has items with a measurement unit that are consumed by the package (75% alcohol: 500 mL a bottle, consume 0.25 bottle) |
| D22 | Which tags do new template items get? | They map onto the 23 template tags of today. **4 new template tags** where none fits (*Appendix B*). The owner's own tags are not copied | the template stays a small, general tag tree |
| D23 | Who checks the TW labels of the new screens? | **The owner, on the UI, after the implementation** | a label reads differently on the screen than in a doc |
| D24 | The tags of the new template items, and the 4 new template tags (*Appendix B*, *Appendix D*)? (open point 3) | **As written.** Pork floss, fish floss and seaweed crisp under **Prepared Food** (調理包與罐頭), castella under **Sweets**, and the preservation tag of each item as in *Appendix D* | the owner approved the mapping as proposed |
| D25 | `targetQuantity` of an item made by onboarding? (open point 1) | **One package.** `1` when `targetUnit` is `'package'`, `amountPerPackage` when it is `'measurement'` | `targetQuantity` is counted in the target unit, so `1` would mean 1 g for rice tracked in grams |
| D26 | What counts as an "empty" consume amount in the apply dialog? (open point 2) | **The create defaults** (`consumeAmount: 1`, `targetUnit: 'package'`) count as empty. When the template consumes in the measurement unit and the item does not already have that unit, the consume row can be checked only while the unit group is checked, and checking it checks the unit group | every item has a consume amount, so "no value" never happens; without the link an item could get "consume 250 mL" with no measurement unit |
| D27 | The EN names of the new items? (open point 4) | **Short, as in the drafts**, in title case ("King Oyster", not "King Oyster Mushroom") | the same style as today's template |
| D28 | Do the 6 creates from a search row (the four Settings Items tabs, the pantry shelf view, the cart page) store the typed name under the app language, like the create dialogs? (owner answer 2026-12-01) | **Yes. One create rule for every create.** The typed text is stored under the APP language, whatever its script | one rule is easier to learn and to test; built in PR 5 (#471) |
| D29 | A name row whose current value equals the template's name in the OTHER language (`en: '牛奶'`, `tw: 'Milk'`)? (owner answer 2026-12-02) | **Checked by default.** It is a name in the wrong field, so Apply moves it. Same case and space rule as `namesEqual` | a TW user who typed "Milk" gets both names right with one press |
| D30 | The item Info tab's apply dialog has no tag rows. OK? (owner answer 2026-12-02) | **OK as built.** Only `NewItemDialog` offers tags | `ItemForm` has no tag field; the item Tags tab saves tags on its own |

## Open points

None. The second round's points 1 to 5 are closed by D16, D17, D20, D23 and D18. The four
points left after the third round are closed by D24 to D27 (fourth round, 2026-11-29).

## As built: PR 1 (template)

Built on `feature/catalog-name-i18n-template`, 2026-11-29. **Merged (#456, merge `0d78841b`) and
deployed in release #459.** (This said "Not merged, not deployed" until 2026-12-03.)
Plan: `2026-11-29-catalog-name-i18n-plan.md`, tasks T.1 to T.6.

**What was built:**

| Part | What |
|---|---|
| `packages/types/src/catalogNames.ts` | `LocalizedNames`, `NAME_LANGUAGES`, `nameLanguageOf`, `normaliseNames`, `displayName`, `mirrorName`, `namesFromLegacyName`, `namesWithLegacyName`, `namesInclude`, `namesEqual` and the name pair helpers (T.1) |
| `apps/web/src/data/units.ts` | the 44 template units of *Appendix A*, each `{ key, names: { en, tw } }` (T.1) |
| `apps/web/src/data/template.ts` | template names moved out of the locale files into `names: { en, tw }` (T.2); 4 new tags (27 in all) and 64 new items (84 in all), each with units, `amountPerPackage`, `targetUnit` and `consumeAmount` (T.3) |
| onboarding | `useOnboardingSetup` writes each item's name, units and amounts in the app language, read from i18next; `targetQuantity` is one package (D25) (T.4) |
| `apps/web/src/lib/catalogNameFill.ts` | the one-time fill index for PR 2 (the migration) and PR 3 (the Dexie upgrade): 6 lists, 204 rows (2 + 27 + 84 + 19 + 44 + 28), `fillMissingName`, and `catalogNameFillSql()`, printed by `apps/web/scripts/print-catalog-name-fill.ts` (T.5) |
| E2E | `e2e/tests/onboarding.spec.ts`: *user gets units and amounts from a template item* (TW onboarding, 牛奶 gets 瓶, 毫升 and 936). Local only (issue #347) (T.6) |

**What the user gets** once merged and deployed: onboarding offers 84 items in place of 20,
and each new item arrives with its units, amount per package and consume amount, in the
language the user chose. No existing data changes. Names are still one string per row; the
two-language data shape comes in PR 2 and PR 3.

**Review fixes** (each found by a review between tasks):

- `namesInclude` gave `false` for an empty query. Today's searches use
  `''.includes('')`, which is `true`, and three list pages search without checking for an
  empty query first. An empty query now matches every row (`93400058`).
- The two template browsers read the language from `useLanguage()`. That hook calls
  `i18n.changeLanguage` on mount, which saves a language choice the user never made, and
  the names did not follow the Storybook language toolbar. They now read i18next
  (`1e3330d9`), and a test for each browser checks that no choice is saved (`d77e4a13`).
- The template test accepted `amountPerPackage: 0` on a measurement item. Onboarding would
  then write a target of 0. The test now requires an amount above 0 (`adbf3388`).
- `fillMissingName` fills a language only when exactly ONE pair matches, so a stored
  "piece" gets no TW name from either unit list (T.5).
- The review of T.5 compared the planned migration with the planned Dexie upgrade on 2,464
  inputs. They differed only on whitespace: SQL `btrim(x)` removes only the ASCII space,
  JS `trim()` removes 25 characters. The plan's migration shape now uses one trim that
  removes the same 25 characters, written as `U&''` escapes (not `E'\v'`, which Postgres
  reads as the letter `v`); the sort stores the trimmed name; the plan says which unit list
  goes in which statement. A new test checks that `catalogNameFillSql()` prints every row
  of every list (`7a907c39`).

**Commits:**

| Sha | Task | Subject |
|---|---|---|
| `81c436f7` | T.1 | feat(types): add the catalog name helpers and the unit table |
| `93400058` | T.1 review | fix(types): match every row for an empty query in namesInclude |
| `6bc906d7` | T.2 | feat(items): move the template names into the template data |
| `1e3330d9` | T.2 review | fix(onboarding): read the template name language from i18next |
| `f85bbc87` | T.3 | feat(items): grow the template to 84 items with units and amounts |
| `0f26211e` | T.3 review | docs(items): read the display language from i18next in the i18n design |
| `d77e4a13` | T.3 review | test(onboarding): check the template browsers write no language |
| `dbac7f99` | T.4 | feat(onboarding): write units and amounts from the template |
| `adbf3388` | T.4 review | test(items): require an amount per package above 0 on measurement items |
| `63431a48` | T.5 | feat(items): add the one-time fill index for the server and Dexie fills |
| `7a907c39` | T.5 review | docs(items): fix the migration trim and the unit lists in the plan |
| `c6de388a` | T.6 | test(onboarding): check that a template item gets its units and amounts |
| `4f9972b8` | T.6 | docs(items): record what PR 1 of catalog name i18n built |

**Test counts**, measured 2026-11-29 on the branch with `pnpm test` after T.6: web **4612**
tests in **419** files, server **3048** in **95**, `scripts/spec` **80**. `pnpm test:e2e:all`, all four rows
green: `local` 221 passed and 13 skipped (4m52s), `cloud` 251 passed and 8 skipped (4m49s),
`cloud-neon` 40 passed (12m01s), `pwa` 77 passed (1m45s).

## As built: PR 2 (server)

Built on `feature/catalog-name-i18n-server`, from `develop` at `0d78841b` (PR 1 merged),
2026-11-29. **Merged (#458) and deployed in release #459 (merge `eb697c3e`).** (This said
"Not merged, not deployed" until 2026-11-30.) Plan: `2026-11-29-catalog-name-i18n-plan.md`,
tasks S.1 to S.7.

**What was built:**

| Part | What |
|---|---|
| Prisma schema (S.1) | `names Json @default("{}")` on `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`; `packageUnitNames` and `measurementUnitNames` on `Item`. Each old `name` (and unit) column is now a mirror for old bundles. `ownedRowFake` stores a copy of each JSON value |
| migration (S.2) | `20261130000000_add_catalog_names`: 8 JSONB columns `NOT NULL DEFAULT '{}'`, the sort `UPDATE`s (by script, with one trim of the 25 JS `trim()` characters), the template fill from frozen lists (printed on `develop` at `0d78841b`), and a guard that fails and names the table when a row with a name still has `{}`. In the `last` group of `migrationDeploys.ts`. `apps/server/prisma/CLAUDE.md` names the new shape |
| `verify-migration.ts` (S.2) | `seedCatalogNames` (raw SQL, before the last deploy) and `assertCatalogNames` (after it). 7 early reads got a `select` (see below) |
| the write rule (S.3) | `apps/server/src/lib/catalogNames.ts`: `namesForWrite` and `unitNamesForWrite`. They return the map AND its mirror, so a resolver writes both in one `data`. Refusals: `BAD_USER_INPUT` with `extensions.reason` `UNKNOWN_NAME_LANGUAGE` or `NAME_REQUIRED` |
| GraphQL (S.4) | `LocalizedName` and `LocalizedNameInput` in `schema.graphql`; `names` on the 6 types, `packageUnitNames` / `measurementUnitNames` on `Item`; optional inputs only. `name` is unchanged, so no web document breaks. Five new type resolvers (`Item`, `Tag`, `TagType`, `Vendor`, `Shelf`) and one new field on `Recipe` answer the maps as pairs in `NAME_LANGUAGES` order |
| 13 create/update writers (S.4) | the 12 the plan counted, plus `applyUnitSwitch` (see below) |
| 12 imports (S.5) | `names` (and the two unit maps on `ItemInput`) on the 6 import inputs. No payload spreads `name` or `names` into Prisma any more |
| E2E (S.6) | `e2e/tests/catalog-names-api.spec.ts`, 7 cloud tests, no browser (see `e2e/CLAUDE.md`) |

**Decisions made while building** (all decided; recorded here so they are not re-opened):

| Point | Rule |
|---|---|
| a unit's old-style value | `null` or `''` CLEARS the unit (`{}` and a `null` mirror). Only an absent key leaves it. Today's web clears a unit by sending `packageUnit: null` / `measurementUnit: null` on `updateItem` (`2d1e532c`) |
| `null` for `names` or `name` | means "not sent". A row always has a name, so a blank `name` keeps the stored map |
| a refused `names` in an import | an unknown code, or a map with no non-empty value, refuses the WHOLE batch with `BAD_USER_INPUT` before the first write. Nothing is written. This is the same as other broken-file refusals (for example a log with no location); only a reference that does not resolve is skipped |
| an import upsert with `name` only | the existing row keeps its stored other language. The stored maps are read in ONE scoped `findMany` per batch, only for existing rows that send an old-style value. A NEW row gets the one-name map (`namesFromLegacyName`). *Import and export* above now says this |
| `applyUnitSwitch` | a 13th writer. It shares `buildItemUpdateData` with `updateItem`, so it uses the same rule and reads the stored maps inside its transaction |
| a missed lookup in the imports | five upserts read the stored map through `namesOfRow`, which throws instead of writing a row with no names (`c405e419`) |

**Bug fixed:** clearing a unit never worked in cloud. The server read `packageUnit: null` as
"not sent" and kept the old unit. This is the same bug class as issue #335. Since `2d1e532c`
`null` clears it in `createItem`, `updateItem`, `applyUnitSwitch` and the item imports.

**Correction, 2026-11-30: the mirror of a write that sends only the old field.** PR 2
wrote `mirrorName(map)` (EN first) in every case. That was wrong for a write that sends
only `name`, `packageUnit` or `measurementUnit`. Today's deployed web sends only those
fields and reads the mirror back. So a TW user who saved the Info tab of 牛奶
(`{ en: 'Milk', tw: '牛奶' }`) saw "Milk", and the unit 瓶 turned into "bottle". Since the
fix (branch `fix/catalog-name-mirror-language`), such a write mirrors the trimmed value
that was SENT. The map still keeps the other language. A write with `names` still mirrors
`mirrorName(map)` (decision D2), and a blank old name still keeps the stored map and its
first name. Bug doc: `2026-11-30-bug-name-mirror-turns-english.md`.

**`verify-migration.ts`: the early calls.** The final Prisma client asks for `names` on every
read of the 6 models. Of the 45 calls on them, **9** run before the last deploy, all in
`assertLocationMigrationsBeforeDrop` and `assertDropUserScope`. 2 already had a `select`;
the other 7 got one. No Prisma `create` on these models runs before the last deploy. (The
plan said "lines 844–905, the seed and the counts, are early". That was wrong; see the plan.)

**The `verify:migration` run** (main session, 2026-11-29, `TEST_*` databases only, with the
owner's consent):

| Run | Result |
|---|---|
| clean | exit 0, "Migration verified.", 356 `ok` lines, 0 failures |
| mutation 1: the `"Item"` EN-from-TW fill deleted | exit 1: `FAIL: "牛奶" is sorted to tw and gets the template EN (read: {"tw":"牛奶"})` |
| mutation 2: `('piece','個')` added to the `packageUnit` EN → TW list | exit 1: `FAIL: packageUnitNames: "piece" gets NO tw ... (read: {"en":"piece","tw":"個"})` |
| mutation 3: the `"Vendor"` sort `UPDATE` deleted | exit 1, `P3018` in `migrate deploy`: `Vendor: 2 rows with a name have no names after the backfill` (the 2 fixture vendors that are not template names) |
| clean again, after restoring by copy (`cmp` identical) | exit 0, 356 `ok` |

After that, `e2e:db:migrate` applied the migration to the local E2E database, and
`e2e:db:status` said up to date, 24 migrations.

**What the user gets** once merged and deployed: nothing visible, except one fix: a unit can
now be cleared in cloud. Existing rows get their `names`, and template rows their second
name, ready for PR 3. Old web bundles keep working.

**What the developer gets:** one write rule for every catalog writer
(`lib/catalogNames.ts`), tested once; names in one JSON column per row with one shape; issue
#450 can add a language with no migration; a second named migration shape (default plus
backfill plus guard). **Cost:** a frozen list of name pairs in one migration; the mirror
columns until the cleanup PR; 6 more GraphQL fields and 5 more type resolvers.

**Known gaps:**

- Two old-bundle renames of the SAME tag, tag type, vendor, recipe or shelf at the same
  moment can lose one language. The read of the stored map and the write are not one locked
  transaction for those five models. (`updateItem` and `applyUnitSwitch` read inside their
  transaction.)
- The other four nullable item fields still cannot be cleared in cloud (`null` is read as
  "not sent"). Issue #457.
- The stored-map read of an import upsert is proven on real SQL for tags only
  (`catalog-names-api.spec.ts` test 7). The unit fakes ignore `select`, so they cannot
  prove it for the other models.

**Commits:**

| Sha | Task | Subject |
|---|---|---|
| `7888acee` | S.1 | feat(server): add the names columns to the Prisma schema |
| `2f29f974` | S.2 | feat(server): add the add_catalog_names migration |
| `b5201542` | S.2 | test(server): verify add_catalog_names against real SQL |
| `ff306e5a` | S.2 review | docs(server): correct the guard notes of the add_catalog_names shape |
| `284e1daf` | S.3 | feat(server): add the shared write rule for catalog names |
| `51c0f088` | S.4 | feat(server): write and answer catalog names in two languages |
| `1ee4e4d0` | S.5 | feat(server): write catalog names in two languages from the imports |
| `aab2e949` | S.6 | test(e2e): check catalog names in two languages against real SQL |
| `2d1e532c` | review | fix(server): clear an item unit when the update sends it as null |
| `c405e419` | review | refactor(server): make a missed name lookup in the imports throw |

**Test counts**, measured 2026-11-29 on the branch with `pnpm test` after S.7: web **4612** tests in
**419** files (unchanged since PR 1: PR 2 is server only), server **3239** in **98** (3048 in
95 after PR 1), `scripts/spec` **80**.
`pnpm test:e2e:all` on 2026-11-29: `local` 221 passed and 13 skipped (4m54s), `cloud` 257
passed, 1 failed and 8 skipped (4m54s), `cloud-neon` 40 passed (12m05s), `pwa` 77 passed
(1m45s). The one `cloud` failure was
`item-list-state-restore.spec.ts` › *user can navigate to item detail and back with scroll
position restored when filter panel is open* (`Expected: >= 2692, Received: 481` for the
restored `scrollTop`). PR 2 changes no web code and not that spec. Run alone three times
after the gate, at load average about 3.3, the spec file passed 4 of 4 each time. The load
average was between 14 and 23 just before the gate started. So it is very likely a phantom
failure from a loaded machine, but the error is a value assertion, not a timeout, so the
error text alone does not prove that.

## As built: PR 3 (web data)

Built on `feature/catalog-name-i18n-web-data`, from `develop` at `eb697c3e` (PR 2 merged and
deployed), rebased onto `develop` twice on 2026-11-30 (it now holds the mirror fix #460).
**Merged (#464, merge `dc4cdd2f`) and deployed in release #476 (merge `73766876`).** Plan:
`2026-11-29-catalog-name-i18n-plan.md`, tasks W.1 to
W.7. Each task has an *As built / corrections* block there; this section is the summary.

**What was built:**

| Part | Task | What |
|---|---|---|
| types | W.1 | `names?`, `packageUnitNames?`, `measurementUnitNames?` on the 6 types in `packages/types`. OPTIONAL for now: required gave 1216 `tsc` errors, mostly in fixtures. PR 4 makes them required |
| the read boundary | W.1 | `withNames` / `withItemNames` (`apps/web/src/lib/catalogRows.ts`) on every local read; `namesFromWire` in the cloud deserializers, with the new `deserializeTag` and `deserializeTagType`. A row with no usable map gets `namesFromLegacyName(name)`, so no screen can get a blank name |
| Dexie v23 | W.2 | the same sort and template fill as the cloud migration, only for rows with no map. `upgradeV23.test.ts` |
| local writers | W.3 | `apps/web/src/lib/catalogNameWrites.ts`, the twin of the server rule, used by the 6 creates and the 6 updates. The mirror is the value that was SENT (the mirror fix), and `mirrorWithMap` for a write with a map and its own name |
| documents and cloud writers | W.4 | `names { lang value }` and the unit maps in every catalog document; mutation results deserialized; the write hooks send a map only from `newNames` (`lib/catalogNameInput.ts`) |
| onboarding, import, export | W.5 | onboarding writes both template languages, with the name in the app language as the mirror; the backup file stores the MAP in both modes (`lib/catalogNameBackup.ts`); a cloud import sends the map only when it keeps the row's mirror; name conflicts compare every name |
| log snapshots | W.6 | `vendorNames` and `recipes[].names` in `logParams`; a deleted vendor or recipe shows its name in the reader's language. The server needed no change |
| docs and E2E | W.7 | `apps/web/src/db/CLAUDE.md`, `apps/web/src/hooks/CLAUDE.md`, `e2e/CLAUDE.md`, root `CLAUDE.md`. No E2E seed changed: a seed may write `name` only |

**Decisions made while building** (recorded so they are not re-opened):

| Point | Rule |
|---|---|
| the mirror of a write with only the old field | the trimmed value that was SENT, in both modes. With `mirrorName(map)` a TW user's save of 牛奶 showed "Milk" (`2026-11-30-bug-name-mirror-turns-english.md`) |
| a stored map in a save | never sent. A hook sends a map only when the caller passes a new one in `newNames`; a map inside `updates` is dropped in both modes |
| a cloud import of a TW-mirrored row | sends `name` only, so the server keeps the mirror. Known gap below |
| a local write with a map AND its own name (onboarding) | the name is the mirror when it is one of the map's names (`mirrorWithMap`). The server has no such case |
| the old single name in a log row | the name the screen SHOWED, not `mirrorName(map)` |

**What the user gets** once merged and deployed: almost nothing visible, on purpose. The
screens still show the mirror `name`. A new local database and every old one get their
names maps (Dexie v23). Onboarding writes both names of every template row. A backup file
carries both names. A log row of a vendor or recipe that is later deleted shows its name in
the reader's language. One small change: an old log row of a deleted vendor or recipe shows
its stored name trimmed.

**What the developer gets:** one shape for names in Dexie, Apollo, backups and log
snapshots; one local write rule, tested once, that matches the server's; a read boundary
that turns any row without a map (an E2E seed, an old backup, an old cache entry) into a row
with one. PR 4 can read `names` everywhere. **Cost:** four new small modules in
`apps/web/src/lib/` (`catalogRows`, `catalogNameWrites`, `catalogNameInput`,
`catalogNameBackup`), and a `newNames` field on 6 update hooks that no caller uses yet.

**Known gaps:**

- A cloud import of a TW-mirrored row (stored `{ en: 'Milk', tw: '牛奶' }`, name 牛奶) sends
  `name` only. Into a new household it comes back as `{ tw: '牛奶' }`; on `replace` the
  file's other language is never applied. The copy after sign-in has the same gap, so a TW
  user who onboards locally and then signs in copies the template rows in TW only. The owner
  chose to close it in PR 4 task D.5.
- `names` is optional in the types until PR 4.
- The mirror fix (#460) was merged into `develop` but not released when PR 3 was built. PR 3's
  local writers already follow it. The production server follows it since release #476 (merge `73766876`).
- `useCreateVendor` with a map mirrors the EN name first. No caller passes a map in PR 3;
  PR 5 must not ship before PR 4.

**Commits:**

| Sha | Task | Subject |
|---|---|---|
| `8212e4be` | W.1 | feat(web): read catalog names as a map at the data boundary |
| `2753df5e` | W.1 review | fix(web): fill catalog name maps in the import read and for empty maps |
| `d9b8e7a1` | W.2 | feat(web): fill catalog name maps in a Dexie v23 upgrade |
| `293f9bf7` | W.3 | refactor(web): drop the second unit fill call in the Dexie v23 upgrade |
| `6cd53d99` | W.3 | feat(web): write catalog name maps in the local writers |
| `38d63551` | W.3 review | fix(web): mirror the old name or unit that was sent in local writes |
| `41be8ca8` | W.4 | feat(web): select catalog name maps and send them only when passed |
| `9dcba125` | W.4 review | test(web): pin the local name map drop in every catalog update hook |
| `de7936bd` | W.5 | feat(web): carry catalog name maps through onboarding, import and export |
| `95ace650` | W.5 review | test(web): pin the local replace name fill and a TW Info tab save |
| `2bd24d2d` | W.6 | feat(web): keep the names map of a vendor or recipe in log snapshots |
| `44d5a4af` | W.6 review | test(web): pin the log language, a names snapshot story and the no-vendor map |

The docs commits of each task are left out of the table.

**Counts after PR 3**, measured 2026-11-30 on the branch after task W.7. Count them again
rather than quote them:

| Count | Value |
|---|---|
| tests (`pnpm test`) | web **4748** in **426** files (4612 / 419 after PR 2), server **3269** in **98** (it grew on `develop` from other PRs, not from PR 3), `scripts/spec` **80** |
| Dexie version | **23** (22 before) |
| `names` in `apps/web/src/generated/graphql.ts` | **121** |
| live guard fields | **78** in `publishes`, **7** in `publishesNothing` (unchanged) |
| migration folders | **24** (unchanged: PR 3 has no migration) |
| server bundle | **300.0 KiB**, 15 `.graphql` files copied |
| cloud spec files | **46 of 50** in `e2e/tests/` (unchanged) |
| E2E files that open a catalog Dexie store | **8**: 7 seed one, `onboarding.spec.ts` only reads (the plan said 7 at `6525925b`); none changed |

`pnpm test:e2e:all` on 2026-11-30, after task W.7, **all four rows green** at a load average
between about 30 and 60 (a shared machine): `local` 222 passed and 13 skipped (7m57s),
`cloud` 259 passed and 8 skipped (12m20s), `cloud-neon` 41 passed (12m20s), `pwa` 77 passed
(2m07s).

## As built: PR 4 (web display)

Built on `feature/catalog-name-i18n-web-display`, from `develop` at `dc4cdd2f` (PR 3 merged),
rebased onto `develop` at `fb1f6859` on 2026-11-30 (it holds the PR format #465 and the Back
plan #466). **Merged (#469, merge `00268bbf`) and deployed in release #476 (merge `73766876`).** Owner
decision: PR 3 and PR 4 ship in the SAME
release, with the mirror fix #460. Plan: `2026-11-29-catalog-name-i18n-plan.md`, tasks D.1
to D.6; each task has an *As built / corrections* block there.

**What was built:**

| Part | Task | What |
|---|---|---|
| display helpers | D.1 | `hooks/useDisplayName.ts` (`useAppLanguage`, `useDisplayName`, `useUnitName`); `lib/nameCollator.ts` (`compareNames`: `en`, or Zhuyin `zh-TW-u-co-zhuyin`; `sensitivity: 'base'`, `numeric: true`). `lib/locationSort.ts` uses it, so TW location names now sort in Zhuyin order |
| the guard (D11) | D.2 | `lib/catalogNameReads.guard.test.ts`: every `.name` / `.packageUnit` / `.measurementUnit` read in app code must be in `HELPER_FILES` or `NOT_CATALOG` (with a reason). Its temporary work list `NOT_MOVED_YET` (227 reads in 62 files) was emptied and deleted by D.5 |
| names on every screen | D.3 | cards, badges, menus, pantry views, settings, the item page, shopping, cooking, the filter picks dialog and the import conflict dialog show `displayName(row)` |
| search, exact match, sort | D.4 | `lib/catalogNameRows.ts`: `rowNameIncludes`, `rowNameEquals`, `compareRowsByName` / `sortRowsByName` (shown name, then id). The sort helpers take the language as a required argument |
| units and the name field | D.5 | every shown unit through `useUnitName()`; each edit form's one name field edits the app-language name and saves the whole map in `newNames` (`lib/nameField.ts`); `useApplyUnitSwitch` takes `newNames`; a cloud restore sends every row's map |
| review fixes, E2E, docs | D.6 | two `newNames` call sites pinned by tests, the translated default unit beside `ItemForm`'s fields, `e2e/tests/catalog-names.spec.ts`, the browser check below |

**The browser check (decision D12)**, measured 2026-11-30 through Playwright 1.58.2 with the
collator options of `lib/nameCollator.ts`:

| Browser | `resolvedOptions().collation` | TW order of 雞蛋, 牛奶, 米, 麵包, 蘋果, 豆漿, Milk, Item 10, Item 2 |
|---|---|---|
| Chromium 145 (headless shell) | `zhuyin` | 蘋果, 米, 麵包, 豆漿, 牛奶, 雞蛋, Item 2, Item 10, Milk |
| WebKit 26.0 (Playwright's build) | `zhuyin` | the same |
| Node 22.17.1 (unit tests) | `zhuyin` | the same rule (`nameCollator.test.ts`) |
| real Safari on macOS and on an iPhone | **not checked**; a manual check for the owner | |

Both browsers gave stroke order for plain `zh-TW` (牛奶, 米, 豆漿, 雞蛋, 蘋果, 麵包), so the
Zhuyin key really changes the order. The `en` collator gave Bread, Item 2, Item 10, milk.
**Correction to *Sorting in a TW app*:** a name with Latin letters (an English fallback)
does not sort among the Chinese names. It sorts AFTER them, and numbers by value.

**What the user gets** once merged and deployed (with PR 3):

- every catalog name shows in the app language, else the other one; switching the language
  switches them;
- search finds a row by any of its names; Create is hidden when the text equals any name;
- a TW app sorts names in Zhuyin order. **This changes a visible order:** TW location names
  sorted by stroke count before. Numbers in names sort by value in both languages ("Item 2"
  before "Item 10");
- units show in the app language, and an item with no package unit shows 包 in TW;
- the name field of each edit form edits the app-language name and keeps the other one;
- a `replace` restore from a file whose map has only TW removes the stored EN name in cloud
  (the file's whole map is applied, as decided for every row).

**What the developer gets:** one hook decides what name to show, one collator per language,
and a guard test that fails on a new raw `.name` read of a catalog row. **Cost:** the guard
is a source-text scanner with named blind spots, and its `NOT_CATALOG` list must be kept by
hand.

**Known gaps:**

- An item stored as `{ en: 'pack' }` (written by a web bundle from before PR 3, which sends
  `packageUnit` only) shows "pack" in a TW app: `useUnitName` does not look up the unit
  table.
- A cloud edit form sends the whole maps, so it can write back an older other-language name
  that another member changed after the page loaded (N1). Before D.5 only `name` was sent.
- Creates (dialogs, search Create, the item tabs' New buttons) still save the typed text in
  the language of its script. Whether they use the app-language field in PR 5 or a later
  follow-up is an open owner decision.
- `names` is still optional in the types (the plan made it required in PR 4).
- Real Safari (macOS and iOS) is not checked.

## As built: PR 5 (web form)

Built on `feature/catalog-name-i18n-form`, from `develop` at `0295794d` (PR 4 merged as #469).
**Merged (#471, merge `1967380b`) and deployed in release #476 (merge `73766876`).** Owner decision: PR 3 to PR 6 and #460 ship in ONE release.
Plan: `2026-11-29-catalog-name-i18n-plan.md`, tasks F.1 to F.5; each task has an *As built /
corrections* block there.

**What was built:**

| Part | Task | What |
|---|---|---|
| the field | F.1 | `components/shared/LocalizedNameField/`: the app-language input, then a closed **Other languages** `<details>` fold with one input per other language; the summary shows the other name (D3). Required only when no language has a name (D5). The placeholder (the other name) is not a value |
| the edit forms | F.2 | `ItemForm` (name), `TagInfoForm`, `VendorInfoForm`, `RecipeInfoForm`, `TagTypeInfoForm`, the shelf Info page. Each dirty check compares the whole map (`sameNames`) |
| the create paths | F.2 | owner decision 2026-12-01: every create shows the app-language field only (`fold={false}`) and stores the typed text under the APP language. 17 paths: the create dialogs (`NewItemDialog`, `NewVendorDialog`, `NewRecipeDialog`, `AddShelfDialog`, `AddNameDialog` for the item tabs' New buttons, the Add Tag and New Tag Type dialogs) and 6 creates from a search row (the four Settings Items tabs, the pantry shelf view, the cart page). Before, a create sent `name` only and the server or the local writer guessed the language from the script |
| the unit fields | F.3 | Package Unit (`StockSettingsFields`, so the Info tab AND the quick edit dialog) and Measurement Unit (`ItemForm`) are `LocalizedNameField`s with `UnitSuggestions`: the 44 rows of the unit table whose names contain the text, as "app name · other name"; a pick sets both languages. `NewItemDialog`'s package unit too (`fold={false}`) |
| the unit switch | F.4 | no code change: PR 4 task D.5 already sends the maps through `newNames`, and the server's `applyUnitSwitch` writes them with `unitNamesForWrite`. Tests added |
| E2E, a11y, docs | F.5 | 5 tests in `e2e/tests/catalog-names.spec.ts`, 4 axe scans in `a11y.spec.ts`; the recipe Items tab waits for the recipe (the flaky search test) |

**Details worth knowing:**

- **The unit list is a Radix Popover in a portal** (`@radix-ui/react-popover`, a new
  dependency; replaced by an in-flow list in PR 6, see *As built: PR 6*). So the quick edit dialog's accordion (`overflow-hidden`) does not cut it off,
  and opening it never moves the fields below. The popover is its own Radix layer: inside a
  dialog, the first Escape closes the list and the second the dialog. The focus stays on the
  input (an ARIA combobox). No row is highlighted until an arrow key, so Enter on typed text
  still submits the form.
- **The IME guard.** A key pressed while an IME composes (Zhuyin, Pinyin: `isComposing`, or
  `keyCode` 229) is left to the IME, in the unit list and in `NewItemDialog`'s name field,
  where Enter creates. Without it, the Enter that ends a Zhuyin word created the item.
- **`fold={false}` and a hidden language.** In a field with no fold, typing after a pick
  keeps only the app language, so "tin" typed after picking "bottle · 瓶" is not saved as
  `{ en: 'tin', tw: '瓶' }`.
- **The fold inputs' accessible names say the field**: "Name (Traditional Chinese)",
  「名稱（英文）」 (`common.nameInLanguage`), because the item Info tab has three folds. Tests
  must query a name field exactly (`/^name$/i`): `/name/i` also matches the fold inputs.

**What the user gets** once merged and deployed (with PR 3, PR 4 and #460):

- every edit form shows the app-language name first and the other language folded under
  **Other languages**, with the other name in the summary line; a name can be typed in both
  languages;
- the two unit fields suggest units from the built-in table ("bottle · 瓶"); a pick fills
  both languages, on the Info tab and in the pantry's quick edit dialog;
- a new tag, vendor, recipe, shelf or item stores the name under the app language, whatever
  script was typed: "Milk" typed in a TW app is the TW name.

**What the developer gets:** one field component for 6 forms, the create dialogs and 3 unit
fields, with one rule for "required" and one for "dirty". **Cost:** one more component and
a popover dependency; the item Info tab is taller (three folds).

**Known gaps:**

- In the pantry Add dialog the open unit list can cover the footer's **Create** button; a
  press there picks a list row instead (owner may want the list above the field there).
  **Fixed in PR 6 (2026-12-02):** the list is in the page flow now; see *As built: PR 6*.
- Whether the 6 creates from a search row should follow the "store under the app language"
  rule was not yet confirmed by the owner. They follow it. (Confirmed 2026-12-01: D28.)
- The TW drafts 其他語言, 英文, 繁體中文, 「{{label}}（{{language}}）」 and 「建議單位」 need the
  owner's check on the screen (D23).
- No form-level test that a household member's fold input is read only (the component test
  covers it).
- `routes/items/$id/unitSuggestions.test.tsx` prints React `act(...)` warnings.
- `ImportCard/index.test.tsx` › *user in a TW app sees the TW name of a conflicting item*
  failed twice in whole web runs under load (`Unable to find role="dialog"` after the
  1000 ms default wait). It passed 8 of 8 alone, 6 of 6 as a whole file and 20 of 20 with
  10 copies at once, so the cause is not proved; not changed.
  **Fixed 2026-12-10:** the test before it left a real `clear` import running; see
  `docs/features/settings/2026-12-10-bug-importcard-flaky-test.md`.

## Appendix A: the unit table (decision D20)

44 rows. `Shared EN` marks a row whose EN name another row also uses: the one-time fill
never fills its TW name from EN. The keys are proposals.

| Group | Key | EN | TW | Shared EN |
|---|---|---|---|---|
| container | `pack` | pack | 包 | |
| container | `bag` | bag | 袋 | |
| container | `bottle` | bottle | 瓶 | |
| container | `can` | can | 罐 | |
| container | `box` | box | 盒 | |
| container | `case` | case | 箱 | |
| container | `tub` | tub | 桶 | |
| container | `cup` | cup | 杯 | |
| container | `bowl` | bowl | 碗 | |
| container | `tray` | tray | 盤 | |
| container | `basket` | basket | 籃 | |
| group | `bunch-chuan` | bunch | 串 | yes |
| group | `bunch-ba` | bunch | 把 | yes |
| group | `set` | set | 組 | |
| group | `dozen` | dozen | 打 | |
| group | `roll` | roll | 捲 | |
| weight | `g` | g | 公克 | |
| weight | `kg` | kg | 公斤 | |
| weight | `catty` | catty (600 g) | 台斤 | |
| weight | `tael` | tael (37.5 g) | 兩 | |
| volume | `ml` | mL | 毫升 | |
| volume | `l` | L | 公升 | |
| volume | `tsp` | tsp | 茶匙 | |
| volume | `tbsp` | tbsp | 湯匙 | |
| measure word | `slice` | slice | 片 | |
| measure word | `sheet` | sheet | 張 | |
| measure word | `tablet` | tablet | 錠 | |
| measure word | `capsule` | capsule | 膠囊 | |
| measure word | `clove` | clove | 瓣 | |
| measure word | `serving` | serving | 份 | |
| piece | `piece-ge` | piece | 個 | yes |
| piece | `piece-ke` | piece | 顆 | yes |
| piece | `piece-li` | piece | 粒 | yes |
| piece | `piece-gen` | piece | 根 | yes |
| piece | `piece-zhi-stick` | piece | 支 | yes |
| piece | `piece-tiao` | piece | 條 | yes |
| piece | `piece-kuai` | piece | 塊 | yes |
| piece | `piece-zhi-animal` | piece | 隻 | yes |
| piece | `piece-wei` | piece | 尾 | yes |
| piece | `piece-duo` | piece | 朵 | yes |
| piece | `piece-qiu` | piece | 球 | yes |
| piece | `piece-mei` | piece | 枚 | yes |
| piece | `piece-duan` | piece | 段 | yes |
| piece | `piece-sou` | piece | 艘 | yes |

- The "piece" keys use the pinyin of the TW word. 支 and 隻 are both *zhī*, so their keys
  add `stick` and `animal`.
- The weights in brackets ("catty (600 g)") are part of the EN name shown, so an EN user
  knows the size. The plan may move them to a separate note field instead.
- 16 rows are shared (14 "piece", 2 "bunch"). 28 rows have an EN name of their own.

## Appendix B: template tags (decision D22)

The 23 template tags of today stay as they are (`template.ts`, names from `en.json` and
`tw.json`). Two of them already cover new items: **Fruits** (水果) and **Mushrooms** (菇類),
both under Produce. Four new tags:

| Key | EN | TW | Tag type | Parent | Used by |
|---|---|---|---|---|---|
| `bakery` | Bakery | 麵包糕點 | category | `food-and-dining` | bread, buns, bagel, donut, frozen waffles |
| `supplements` | Supplements | 保健食品 | category | `health-and-beauty` | the 7 vitamins and supplements |
| `medical-supplies` | Medical Supplies | 醫療用品 | category | `health-and-beauty` | face masks |
| `household-supplies` | Household Supplies | 生活用品 | category | `household` | AAA batteries |

So the template holds 27 tags. The TW names are drafts (decision D23).

## Appendix C: the 20 template items of today, with units

Columns: package unit, measurement unit and amount per package; then `targetUnit` and the
consume amount in that unit. "–" means none. Unit keys are from *Appendix A*. Names are
today's names from `en.json` / `tw.json`; tags are today's `tagKeys`.

| Key | EN | TW | Tags | Package | Measurement | Per package | Target | Consume |
|---|---|---|---|---|---|---|---|---|
| `rice` | Rice | 米 | room-temperature, grains | `bag` 袋 | `g` 公克 | 3000 | measurement | 300 |
| `eggs` | Eggs | 雞蛋 | refrigerated, produce | `box` 盒 | `piece-ke` 顆 | 10 | measurement | 2 |
| `milk` | Milk | 牛奶 | refrigerated, drinks | `bottle` 瓶 | `ml` 毫升 | 936 | measurement | 250 |
| `chicken-breast` | Chicken Breast | 雞胸肉 | frozen, meat | `pack` 包 | `g` 公克 | 300 | measurement | 150 |
| `pork-belly` | Pork Belly | 豬五花 (draft: 五花肉) | frozen, meat | `pack` 包 | `g` 公克 | 300 | measurement | 300 |
| `tofu` | Tofu | 豆腐 | refrigerated, produce | `box` 盒 | – | – | package | 1 |
| `spinach` | Spinach | 菠菜 | refrigerated, vegetables | `bunch-ba` 把 | – | – | package | 1 |
| `tomato` | Tomato | 番茄 | room-temperature, vegetables | `piece-ke` 顆 | – | – | package | 1 |
| `potato` | Potato | 馬鈴薯 | room-temperature, vegetables | `piece-ke` 顆 | – | – | package | 1 |
| `carrot` | Carrot | 紅蘿蔔 | refrigerated, vegetables | `piece-tiao` 條 | – | – | package | 0.5 |
| `apple` | Apple | 蘋果 | room-temperature, fruits | `piece-ke` 顆 | – | – | package | 1 |
| `instant-noodles` | Instant Noodles | 泡麵 | room-temperature, grains | `pack` 包 | – | – | package | 1 |
| `soy-sauce` | Soy Sauce | 醬油 | room-temperature, seasonings | `bottle` 瓶 | `ml` 毫升 | 500 | measurement | 15 |
| `cooking-oil` | Cooking Oil | 油 (draft: 食用油) | room-temperature, seasonings | `bottle` 瓶 | `ml` 毫升 | 1000 | measurement | 15 |
| `salt` | Salt | 鹽 | room-temperature, seasonings | `pack` 包 | `g` 公克 | 1000 | measurement | 5 |
| `bottled-water` | Bottled Water | 瓶裝水 | room-temperature, drinks | `bottle` 瓶 | – | – | package | 1 |
| `toothpaste` | Toothpaste | 牙膏 | room-temperature, oral-health | `piece-tiao` 條 | – | – | package | 0.1 |
| `shampoo` | Shampoo | 洗髮精 | room-temperature, cleansing | `bottle` 瓶 | – | – | package | 0.1 |
| `dish-soap` | Dish Soap | 洗碗精 | room-temperature, cleaning-and-sanitizing | `bottle` 瓶 | – | – | package | 0.1 |
| `toilet-paper` | Toilet Paper | 衛生紙 | room-temperature, kitchen-supplies | `bag` 袋 | `roll` 捲 | 12 | measurement | 1 |

**Two TW names differ from the owner's draft.** The template keeps today's names, as the
owner asked: `pork-belly` stays 豬五花, `cooking-oil` stays 油. The other 18 match.

## Appendix D: the 64 new template items

Same columns as *Appendix C*. Names are the owner's approved drafts (EN in title case). The
keys and the tags were this design's proposal; the owner approved them (decision D24).

| Key | EN | TW | Tags | Package | Measurement | Per package | Target | Consume |
|---|---|---|---|---|---|---|---|---|
| `onion` | Onion | 洋蔥 | room-temperature, vegetables | `piece-ke` 顆 | – | – | package | 0.5 |
| `garlic` | Garlic | 蒜頭 | room-temperature, vegetables | `piece-ke` 顆 | `clove` 瓣 | 10 | measurement | 2 |
| `cabbage` | Cabbage | 高麗菜 | refrigerated, vegetables | `piece-ke` 顆 | – | – | package | 0.25 |
| `daikon` | Daikon | 白蘿蔔 | refrigerated, vegetables | `piece-tiao` 條 | – | – | package | 0.5 |
| `sweet-potato` | Sweet Potato | 地瓜 | room-temperature, vegetables | `piece-tiao` 條 | – | – | package | 1 |
| `eggplant` | Eggplant | 茄子 | refrigerated, vegetables | `piece-tiao` 條 | – | – | package | 1 |
| `zucchini` | Zucchini | 櫛瓜 | refrigerated, vegetables | `piece-tiao` 條 | – | – | package | 0.5 |
| `green-pepper` | Green Pepper | 青椒 | refrigerated, vegetables | `piece-ke` 顆 | – | – | package | 1 |
| `sweet-pepper` | Sweet Pepper | 甜椒 | refrigerated, vegetables | `piece-ke` 顆 | – | – | package | 0.5 |
| `cherry-tomato` | Cherry Tomato | 小番茄 | refrigerated, vegetables | `box` 盒 | – | – | package | 0.25 |
| `baby-corn` | Baby Corn | 玉米筍 | refrigerated, vegetables | `pack` 包 | – | – | package | 0.5 |
| `mung-bean-sprouts` | Mung Bean Sprouts | 綠豆芽 | refrigerated, vegetables | `pack` 包 | – | – | package | 0.5 |
| `leafy-greens` | Leafy Greens | 青菜 | refrigerated, vegetables | `bunch-ba` 把 | – | – | package | 1 |
| `edamame` | Edamame | 毛豆 | frozen, vegetables | `pack` 包 | – | – | package | 0.2 |
| `king-oyster` | King Oyster | 杏鮑菇 | refrigerated, mushrooms | `pack` 包 | – | – | package | 0.25 |
| `enoki` | Enoki | 金針菇 | refrigerated, mushrooms | `pack` 包 | – | – | package | 0.5 |
| `shiitake` | Shiitake | 香菇 | refrigerated, mushrooms | `box` 盒 | – | – | package | 0.25 |
| `shimeji` | Shimeji | 鴻喜菇 | refrigerated, mushrooms | `pack` 包 | – | – | package | 0.5 |
| `wood-ear` | Wood Ear | 木耳 | refrigerated, mushrooms | `box` 盒 | `serving` 份 | 10 | measurement | 2 |
| `banana` | Banana | 香蕉 | room-temperature, fruits | `bunch-chuan` 串 | `piece-gen` 根 | 6 | measurement | 1 |
| `guava` | Guava | 芭樂 | refrigerated, fruits | `piece-ke` 顆 | – | – | package | 0.5 |
| `pineapple` | Pineapple | 鳳梨 | room-temperature, fruits | `piece-ke` 顆 | – | – | package | 0.2 |
| `watermelon` | Watermelon | 西瓜 | room-temperature, fruits | `piece-ke` 顆 | – | – | package | 0.2 |
| `jujube` | Jujube | 棗子 | refrigerated, fruits | `pack` 包 | `piece-ke` 顆 | 5 | measurement | 1 |
| `soy-milk` | Soy Milk | 豆漿 | refrigerated, drinks | `bottle` 瓶 | `ml` 毫升 | 2000 | measurement | 200 |
| `chicken-thigh` | Chicken Thigh | 雞腿肉 | frozen, meat | `slice` 片 | – | – | package | 1 |
| `sliced-bread` | Sliced Bread | 吐司 | room-temperature, bakery | `piece-tiao` 條 | `slice` 片 | 10 | measurement | 2 |
| `bagel` | Bagel | 貝果 | room-temperature, bakery | `piece-ge` 個 | – | – | package | 1 |
| `pineapple-bun` | Pineapple Bun | 菠蘿麵包 | room-temperature, bakery | `piece-ge` 個 | – | – | package | 1 |
| `red-bean-bun` | Red Bean Bun | 紅豆麵包 | room-temperature, bakery | `piece-ge` 個 | – | – | package | 1 |
| `scallion-bun` | Scallion Bun | 蔥花麵包 | room-temperature, bakery | `piece-ge` 個 | – | – | package | 1 |
| `donut` | Donut | 甜甜圈 | room-temperature, bakery | `piece-ge` 個 | – | – | package | 1 |
| `castella` | Castella | 蜂蜜蛋糕 | room-temperature, sweets | `box` 盒 | – | – | package | 0.25 |
| `frozen-waffles` | Frozen Waffles | 冷凍鬆餅 | frozen, bakery | `box` 盒 | `slice` 片 | 4 | measurement | 1 |
| `frozen-udon` | Frozen Udon | 冷凍烏龍麵 | frozen, grains | `pack` 包 | `piece-kuai` 塊 | 3 | measurement | 1 |
| `instant-rice` | Instant Rice | 即食飯 | room-temperature, grains | `bowl` 碗 | – | – | package | 1 |
| `oats` | Oats | 燕麥片 | room-temperature, grains | `pack` 包 | `g` 公克 | 1000 | measurement | 40 |
| `almonds` | Almonds | 杏仁果 | room-temperature, snacks | `pack` 包 | – | – | package | 0.1 |
| `cashews` | Cashews | 腰果 | room-temperature, snacks | `pack` 包 | – | – | package | 0.1 |
| `macadamia` | Macadamia | 夏威夷豆 | room-temperature, snacks | `pack` 包 | – | – | package | 0.1 |
| `pork-floss` | Pork Floss | 肉鬆 | room-temperature, prepared | `can` 罐 | – | – | package | 0.1 |
| `fish-floss` | Fish Floss | 魚鬆 | room-temperature, prepared | `can` 罐 | – | – | package | 0.1 |
| `seaweed-crisp` | Seaweed Crisp | 海苔酥 | room-temperature, prepared | `can` 罐 | – | – | package | 0.1 |
| `strawberry-jam` | Strawberry Jam | 草莓果醬 | refrigerated, sweets | `bottle` 瓶 | – | – | package | 0.05 |
| `olive-oil` | Olive Oil | 橄欖油 | room-temperature, seasonings | `bottle` 瓶 | `ml` 毫升 | 500 | measurement | 15 |
| `sweet-chili-sauce` | Sweet Chili Sauce | 甜辣醬 | room-temperature, seasonings | `bottle` 瓶 | – | – | package | 0.1 |
| `curry-sauce` | Curry Sauce | 咖哩醬 | room-temperature, seasonings | `pack` 包 | – | – | package | 1 |
| `herbal-jelly-tea` | Herbal Jelly Tea | 仙草茶 | refrigerated, drinks | `bottle` 瓶 | `ml` 毫升 | 946 | measurement | 200 |
| `sports-drink` | Sports Drink | 運動飲料 | room-temperature, drinks | `bottle` 瓶 | – | – | package | 0.25 |
| `vitamin-c` | Vitamin C | 維他命C | room-temperature, supplements | `bottle` 瓶 | `tablet` 錠 | 100 | measurement | 1 |
| `vitamin-d3` | Vitamin D3 | 維他命D3 | room-temperature, supplements | `bottle` 瓶 | `capsule` 膠囊 | 120 | measurement | 1 |
| `b-complex` | B Complex | 維他命B群 | room-temperature, supplements | `bottle` 瓶 | `capsule` 膠囊 | 60 | measurement | 1 |
| `fish-oil` | Fish Oil | 魚油 | room-temperature, supplements | `bottle` 瓶 | `capsule` 膠囊 | 120 | measurement | 1 |
| `probiotics` | Probiotics | 益生菌 | room-temperature, supplements | `bottle` 瓶 | `capsule` 膠囊 | 60 | measurement | 1 |
| `multivitamin` | Multivitamin | 綜合維他命 | room-temperature, supplements | `bottle` 瓶 | `tablet` 錠 | 100 | measurement | 1 |
| `zinc` | Zinc | 鋅 | room-temperature, supplements | `bottle` 瓶 | `tablet` 錠 | 120 | measurement | 1 |
| `alcohol-75` | 75% Alcohol | 75%酒精 | room-temperature, cleaning-and-sanitizing | `bottle` 瓶 | `ml` 毫升 | 500 | **package** | 0.25 |
| `aaa-batteries` | AAA Batteries | 4號電池 | room-temperature, household-supplies | `pack` 包 | `piece-ke` 顆 | 4 | measurement | 1 |
| `face-masks` | Face Masks | 口罩 | room-temperature, medical-supplies | `box` 盒 | `slice` 片 | 50 | measurement | 1 |
| `zipper-bags` | Zipper Bags | 夾鏈袋 | room-temperature, kitchen-supplies | `box` 盒 | `piece-ge` 個 | 25 | measurement | 1 |
| `floss-picks` | Floss Picks | 牙線棒 | room-temperature, oral-health | `pack` 包 | `piece-zhi-stick` 支 | 50 | measurement | 1 |
| `body-wash` | Body Wash | 沐浴乳 | room-temperature, cleansing | `bottle` 瓶 | – | – | package | 0.1 |
| `face-wash` | Face Wash | 洗面乳 | room-temperature, cleansing | `piece-tiao` 條 | – | – | package | 0.1 |
| `lotion` | Lotion | 乳液 | room-temperature, personal-care | `bottle` 瓶 | – | – | package | 0.1 |

- `alcohol-75` is the one item with a measurement unit that is consumed by the package
  (decision D21).
- Every row's names are whole names, so the one-time fill and the suggestion list match
  them the same way as the 20 of today. No two template items share a name in either
  language.
