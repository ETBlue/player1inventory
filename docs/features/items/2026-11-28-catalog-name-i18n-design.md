# Design: catalog names in two languages (English and Traditional Chinese)

Date: 2026-11-28. Owner answers recorded 2026-11-29. Brainstorming:
`2026-11-28-brainstorming-catalog-name-i18n.md`. Plan: not written yet. Issue for more
languages: #450.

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
   - A small web PR first moves the template names out of the locale files into the
     template data (decision D8). It changes nothing a person sees.
   - Then server first, then web, in two releases (decision 12). The server PR adds columns
     and optional GraphQL fields only, so today's web keeps working against it.
   - Issue #450 (six more languages) builds on this. It must need no migration.
   - A later cleanup PR removes the old `name` column (decision D10).
   - Household nicknames (aliases) are a separate future feature (decision D10).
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
     tags to apply. Nothing is applied without that choice.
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
     copy of the template names. Every edit form gets a bigger name field. Two new dialogs
     (apply a template, confirm new tags) and one suggestion list are new UI to test.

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
  in the same write as `names`.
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
- **A small built-in table of common units** (in the web, for example pack/包, bottle/瓶,
  box/盒, bag/袋, can/罐, piece/個, g/公克, kg/公斤, ml/毫升, L/公升). While a person types
  in a unit field, it shows matching units as suggestions, matched in both languages.
  Picking one sets the unit in both languages at once. It needs no apply dialog: a unit has
  nothing but its names, and the pick is the person's own choice. The exact list is a plan
  task, written with the owner.
- `DEFAULT_PACKAGE_UNIT = 'pack'` is shown when an item has no unit. It becomes an i18n key
  for display, so a TW user sees 包, not "pack". The stored value does not change.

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
  | `name` only (an old bundle, an old backup sent by an old bundle) | the stored `names` with the key `nameLanguageOf(name)` set to `name`; the other keys stay; then the mirror |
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
   (`TagType`, `Tag`, `Item`, `Vendor`), with the template pairs as a fixed list.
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
`NULL` unit) and reads them back after it.

**It is additive.** The server that runs before the migration ignores the new columns. A
server that runs after it writes them.

### Where the template fill runs

The templates live in the web (`template.ts`). A SQL migration cannot read them.

| Option | Where | Good | Bad |
|---|---|---|---|
| **1. A fixed list inside the SQL migration** (chosen) | the migration file | runs once, for every household, at deploy time, with no role and no tab open; real SQL; checked by `verify-migration.ts` | a copy of 64 pairs, frozen on the day it was written. A later template change does not reach it, and does not need to: the suggestion list offers the new names to people who type them |
| 2. The web fills on load | each tab, after the web release | reads the live template data | needs a `manager` (a `member` cannot write); two tabs at once; many writes and `CATALOG` events; a household nobody opens is never filled |
| 3. Fill at display time only | `displayName` looks up a template when a language is missing | no writes | search, export and the form would not see the name; every display pays a lookup |
| 4. Move the template data into `@p1i/types` | shared code | one copy for web and server | the SQL migration still cannot import it; a big move for one migration |

**Chosen: option 1 for the server, and the Dexie upgrade for local mode.**

- **The frozen list (decision D8).** A short script reads the template data (the `names` map
  of each row, after the template PR) and prints the `VALUES` list. It runs ONCE, when the
  migration is written. Its output is pasted into the migration and committed. The plan
  records the command. A migration never changes after it ships, so there is **no test**
  that compares the migration with the template, and a later template change cannot make
  anything fail.
- **Local mode:** the Dexie v23 upgrade does the same sort and the same whole-name fill, with
  the same rules (decisions D9, D14). It runs in the web, so it imports the template data
  directly. It does not need `i18next`, which may not be ready when the database opens,
  because the names are now in the template data itself.
- **After the release there is no automatic fill** (decision D6). A new name gets a second
  language only when the person types it or picks a template suggestion. See *Template
  suggestions*.

## The template data (template PR, first)

**The template names move out of the locale files into the template data** (decision D8).
Each row gets a `names` map, the same shape as a catalog row:

```ts
export interface TemplateItem {
  key: string
  names: LocalizedNames          // { en: 'Milk', tw: '牛奶' }
  tagKeys: string[]
}
```

- `i18nKey` goes away on all four kinds (`TemplateTagType`, `TemplateTag`, `TemplateItem`,
  `TemplateVendor`).
- **One-time move.** The PR that moves them checks once, in that PR, that every row keeps
  the same EN and TW names as before. Then it deletes the `template.*` keys from `en.json`
  and `tw.json`. No test stays behind to compare them.
- Onboarding reads the names from the template data (see *Onboarding*).
- Nothing a person sees changes. This PR needs no deploy order, because it touches no
  GraphQL document.
- It comes first, so the migration script of the server PR and the Dexie upgrade read the
  final shape.

### Why the template stays frontend data (owner agreed)

| Reason | Detail |
|---|---|
| Onboarding runs before sign-in, in local mode and offline | a server table would not be reachable there |
| No site-admin role exists | nobody could edit a server-side template without a release anyway |
| It is tiny | 64 rows |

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
  fields on `items`. Idempotent: a row that has `names` is left alone.
- **`on('populate')` needs nothing**: a fresh database has no rows, and onboarding writes
  `names`.
- **`operations.ts`:** every create and update of the 6 models writes `names` and the
  mirror `name` together. A new test file, `upgradeV23.test.ts`.
- `packages/types/src/index.ts`: `names: LocalizedNames` on `Item`, `Tag`, `TagType`,
  `Vendor`, `Recipe`, `Shelf`; `packageUnitNames?`, `measurementUnitNames?` on `Item`. `name`
  stays, with a comment that it is a mirror for old bundles only.

## Display: one helper

- **`useDisplayName()`** (web hook) returns `(row) => displayName(row.names, language)`, with
  `language` from `useLanguage()`. A non-React caller (a sort, a log label) passes the language.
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
| item name: `NewItemDialog`, the item Info page | yes | the templates hold 20 items; this is where most names are typed |
| tag name: the tag edit page, `AddNameDialog` for tags, "New tag" from the item Tags tab | yes | the templates hold 23 tags |
| tag type name: `EditTagTypeDialog`, the create dialog for tag types | yes | the templates hold 2 tag types |
| vendor name: the vendor edit page, `NewVendorDialog` | yes | the templates hold 19 vendors |
| recipe and shelf names | no | the templates hold no recipes or shelves |
| unit fields on the item Info page | yes, from the built-in unit table | picking a unit sets both languages directly, with no dialog (see *Units*) |
| the pantry search box and its **Create** row (`useItemSearchTail`), the cooking search | no | a search box is for finding rows; a second list there would mix with the search results. Open point 1 |

### The apply dialog

The dialog shows what would change, and the person chooses. Nothing is applied without
that choice.

| Choice | Shown as | Default |
|---|---|---|
| the name in each language | the current value (or "empty") and the template value, one row per language | checked for an empty language; unchecked for a language that already has a different value |
| the tags (item templates only) | each template tag, with its name in the app language; a tag the item already has is shown as "already added" | checked |

- **In this work the dialog offers names and tags only**, because that is all the template
  holds. Tag, tag type and vendor templates offer names only.
- **A typed name is never overwritten silently.** The name row shows the typed value and
  the template value side by side, so the person decides. (The old question "may the fill
  overwrite a typed name?" no longer exists.)
- **Apply** writes the choices into the form. In a create dialog they are part of the
  create. In an edit form they become unsaved changes, saved with **Save** as usual.
- **Cancel** changes nothing.

### Tags that do not exist yet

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

### Follow-up, out of scope

Grow the template with units, consume amounts, vendors and recipes, and add those choices to
the apply dialog. That is its own design, later.

## Onboarding (decision 8)

`useOnboardingSetup.ts` writes `names` from the template data (`row.names`, both languages)
for each tag type, tag, item and vendor. A name that is the same in both languages (IKEA) is
stored in both languages (decision D9). The chosen language still decides what the
onboarding pages show. Onboarding stays local mode only (its own comment says so).

## Import and export

- **Export:** the allow-list mappers in `lib/importData.ts` (`toItemInput`, `toTagInput`,
  `toTagTypeInput`, `toVendorInput`, `toRecipeInput`, `toShelfInput`) forward `names`, and
  the item one also the two unit maps. `sanitiseCloudPayload` (`lib/exportData.ts:96`) uses
  the same mappers, so a cloud backup carries them too. `name` is still written, as the
  mirror, so an old bundle can read a new file.
- **Import:** a row with `names` uses them. A row without (an old backup) gets
  `namesFromLegacyName(name)` only. There is no template fill on import (decision D6). The
  same in local mode and before a cloud send. The server applies its own "`name` only" rule
  as a second line, for a client that skipped it.
- **The file `version` stays 1.** The new keys are optional, and the reader of both shapes
  is the import code above.

## Logs, cooking and shopping

- **Log snapshots store the whole names map** (decision D13). A purchase log gets
  `logParams.vendorNames`; a cooking log gets `logParams.recipes[].names`. Both are
  `LocalizedNames`, copied from the row when the log is written.
  - `vendorName` and `recipes[].name` are still written, as mirrors, so an old bundle can
    read a new log.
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
(decision D10). They need their own issue.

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
   every template row, onboarding reads it, the `template.*` locale keys deleted, the
   one-time check that every row keeps the same names. No deploy order. Merge into
   `develop`.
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
   (with the placeholder and the required rule), the two unit fields, the unit table and its
   suggestions, the template suggestion list, the apply dialog and the "create these tags"
   dialog, `DEFAULT_PACKAGE_UNIT` translated, E2E specs (a cloud spec that switches the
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
| A typed name in the wrong language field | a TW user types "Milk" in the Name field; it is stored as `tw` | the suggestion list offers "牛奶 · Milk", and the apply dialog fixes both names |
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

## Decisions (owner answers, 2026-11-29)

The earlier draft ended with 14 open questions. The owner answered all of them. They are
numbered D1 to D14 here so they do not mix with decisions 1 to 13 of the brainstorming log.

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

## Open points

1. **Suggestions in search boxes.** The pantry search box can create an item from its
   **Create** row (`useItemSearchTail`). This design gives it no template suggestions
   (see *Which name fields get it*). Should it get them later?
2. **Tag type and shelf edit forms.** The owner named the item Info page and the tag,
   vendor and recipe edit forms for the fold. This design also puts the fold in the tag type
   edit dialog and the shelf page, because decision 4 gives those names two languages too,
   and without a fold the second name cannot be typed. Please confirm.
3. **The unit table's list** is still to be written with the owner (a plan task).
4. **The TW labels** of the new i18n keys are drafts.
5. **An issue for aliases** must be filed (decision D10).
