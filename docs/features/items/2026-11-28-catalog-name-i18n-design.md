# Design: catalog names in two languages (English and Traditional Chinese)

Date: 2026-11-28. Brainstorming: `2026-11-28-brainstorming-catalog-name-i18n.md`. Plan: not
written yet. Issue for more languages: #450.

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
   - Server first, then web, in two releases (decision 12). The server PR adds a column and
     optional GraphQL fields only, so today's web keeps working against it.
   - Issue #450 (six more languages) builds on this. It must need no migration.
   - It blocks nothing else.
3. **What the user gets** once both releases are merged AND deployed:
   - A switch of the app language also switches every catalog name that has a name in that
     language. Item cards, tag and vendor badges, recipe cards, shelf tabs, the cart, cooking
     and the settings pages all follow.
   - A name with only one language still shows, in that language. No name is ever blank.
   - Every existing row from the onboarding templates gets its second name at once, by the
     migration. For example, 牛奶 gets "Milk", and "Costco" gets 好市多.
   - New onboarding writes both names.
   - The name field of every catalog form has the app language first, labelled "Name", and
     the other language folded under **Other languages**.
   - Typing a template name (for example "Milk") fills the other language (牛奶).
   - Search finds a row by any of its names. Typing "milk" in a TW app finds 牛奶.
   - After the server release alone: nothing visible. Old web bundles keep working.
4. **What the developer gets:**
   - **Less to remember.** One list of name languages, `NAME_LANGUAGES` in `@p1i/types`.
     Issue #450 adds a code to that list. No migration, no new column, no new GraphQL field.
   - **Fewer ways to get it wrong.** One helper decides what name to show
     (`displayName(names, lang)`), and one decides if a row matches a search
     (`namesInclude`, `namesEqual`). Today about 25 places call `.name.toLowerCase()` on
     their own, each with its own small rules.
   - **A rule with a name.** "Which language is this text?" is one function,
     `nameLanguageOf(text)`, shared by the server, Dexie and the import. The SQL migration
     has one copy of the same rule, checked by `verify-migration.ts`.
   - **Costs.** About 280 lines in 95 web files read `.name` today (see *Where names are shown
     today*), and most catalog ones must move to the helper. Each of the 6 GraphQL types gets
     one more field to select. The old `name` column stays as a mirror for some time, so
     there are two places that hold a name until it is removed. The SQL migration holds a
     fixed copy of the template names. Every catalog form gets a bigger name field.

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
| Templates | `apps/web/src/data/template.ts`: 2 tag types, 23 tags, 20 items, 19 vendors. No recipes, shelves or units | the text is in `en.json` / `tw.json` under `template.*` |
| Onboarding | `apps/web/src/hooks/useOnboardingSetup.ts` | local mode only; writes `i18next.t(key)` in the current language |
| Log name snapshots | `logParams.vendorName` (purchase), `logParams.recipes[].name` (cooking); `apps/web/src/i18n/CLAUDE.md`, *Inventory log rows store data, not text* | one string, the name at write time. A row that still exists shows its CURRENT name |
| Shelf filter labels | `FilterConfig` = `{ tagIds, vendorIds, recipeIds }` | ids only. Labels come from the rows' names when the page shows them |
| "Already exists" checks | exact-match checks that hide **Create** (`NewItemDialog.tsx:90-104`, `useItemSearchTail.ts:60`, `CookingControlBar.tsx:87`, the item search on `settings/household/{tags,vendors,recipes,shelves}/$id/items.tsx`) and the import conflict check (`detectNamedConflicts`, `detectNamedTagConflicts` in `lib/importData.ts:1624-1690`) | no code refuses a duplicate name, on the server or in the web, and no message says "this name exists" |

## The data shape

### Options compared

| Option | Shape | Issue #450 (6 more languages) | Search all languages | Import and export | The old `name` column | Sort | Today's deployed web |
|---|---|---|---|---|---|---|---|
| **A. A JSON map per row** | `names Json` = `{"en":"Milk","tw":"牛奶"}` on each of the 6 models; `packageUnitNames`, `measurementUnitNames` on `Item` | add a code to `NAME_LANGUAGES`. No migration | in the web, in memory, the same as today. The server never searches names | one more key per row in the file. The allow-list mappers add it | stays, as a mirror | in the web, by the shown name | keeps `name`; works |
| B. One column per language | `nameEn`, `nameTw`, … | a migration and a new GraphQL field for every language. Breaks decision 3 | the same | one key per language, in every mapper | could be dropped | the same | keeps `name`; works |
| C. A separate table | `CatalogName(householdId, model, rowId, lang, value)` or one table per model | no migration | the same, but every read needs a join or a second query; the Prisma fakes need a new model | a new collection in the file, with its own ids and ownership checks (`requireOwnRowOrUnclaimed` covers 9 models today) | stays | the same | keeps `name`; works |

### Recommendation: A, a JSON map per row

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
| `mirrorName(names)` | the value written to the old `name` column: the first non-empty value in `NAME_LANGUAGES` order. See open question 2 |
| `namesFromLegacyName(name)` | `{ [nameLanguageOf(name)]: name }` |
| `namesInclude(names, query)` | `true` when any value contains the query, case-insensitive (`toLowerCase`, as today) |
| `namesEqual(names, text)` | `true` when any value equals the text, case-insensitive, trimmed |

The web's app language type (`Language` in `apps/web/src/lib/language.ts`) stays. A type
test checks that every app language is a `NameLanguage`, so the two lists cannot drift.

**`tw` is not a BCP 47 code** (that would be `zh-TW`). The name map uses `tw` on purpose,
to match the app language. Issue #450 should use the same short codes as the app for the new
languages, and record them in that issue.

### What happens to the old `name` column

- **It stays, `NOT NULL`, as a mirror.** Every writer (server resolvers, Dexie operations,
  the import) writes `name = mirrorName(names)` in the same write as `names`.
- **Why it stays:** today's deployed web bundle selects `name` on six types, and sends
  `name` on every create and on the import inputs. Dropping it is a breaking schema change
  (see *The old-bundle shim is removed* in the root `CLAUDE.md`). Old backup files carry
  only `name`. The Dexie and Prisma indexes on `name` stay valid.
- **The new web never reads it for display.** It reads `names`.
- **Removing it later** is a separate PR, after the web release and after old bundles are
  gone. Open question 10.

### Units

Units are free text, one string per item, not a list of units. So two names for a unit
means two values per item:

- `Item.packageUnitNames Json` and `Item.measurementUnitNames Json`, the same
  `LocalizedNames` shape. `packageUnit` and `measurementUnit` stay as mirrors, the same rule
  as `name`.
- `ItemForm` shows each unit field with the same **Other languages** fold.
- **A small built-in table of common units** (in the web, for example pack/包, bottle/瓶,
  box/盒, bag/袋, can/罐, piece/個, g/公克, kg/公斤, ml/毫升, L/公升) does for units what the
  templates do for names: typing one fills the other language. The exact list is a plan
  task, written with the owner.
- `DEFAULT_PACKAGE_UNIT = 'pack'` is shown when an item has no unit. It becomes an i18n key
  for display, so a TW user sees 包, not "pack". The stored value does not change.

This is the recommendation of open question 1. The other options are there too.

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
   (`TagType`, `Tag`, `Item`, `Vendor`), with the template pairs as a fixed list, matched by
   `lower(trim("name"))` against either language. It sets only the language that is still
   missing, and only when the two template names differ (ignoring case). See *Where the
   template fill runs*.
4. **A `RAISE EXCEPTION` guard:** no row with a non-empty `name` may have `names = '{}'`. This
   is worth it here, unlike in the `isActive` model, because the `'{}'` default can hide a
   backfill that missed rows. The message names the table and the count.

**The regular expression is the one rule written twice** (SQL here, `\p{Script=Han}` in
`nameLanguageOf`). The ranges cover CJK Unified Ideographs (U+4E00–U+9FFF), Extension A
(U+3400–U+4DBF) and the compatibility block (U+F900–U+FAFF). `\p{Script=Han}` covers a few
more rare blocks; a name using only those would go to `en` in SQL and `tw` in JS. That is
accepted and written in the SQL comment. `verify-migration.ts` seeds rows BEFORE the last
deploy (`Milk`, `牛奶`, `Kirkland 牛奶`, `IKEA`, `7-ELEVEN`, an empty unit, a `NULL` unit) and
reads them back after it.

**It is additive.** The server that runs before the migration ignores the new columns. A
server that runs after it writes them.

### Where the template fill runs

The templates live in the web (`template.ts` plus `en.json` / `tw.json`). A SQL migration
cannot read them.

| Option | Where | Good | Bad |
|---|---|---|---|
| **1. A fixed list inside the SQL migration** (recommended) | the migration file | runs once, for every household, at deploy time, with no role and no tab open; real SQL; checked by `verify-migration.ts` | a copy of 64 pairs, frozen on the day it was written. A later template change does not reach it, and does not need to: the web fill (decision 9) covers new names |
| 2. The web fills on load | each tab, after the web release | reads the live locale files | needs a `manager` (a `member` cannot write); two tabs at once; many writes and `CATALOG` events; a household nobody opens is never filled |
| 3. Fill at display time only | `displayName` looks up a template when a language is missing | no writes | search, export and the form would not see the name; every display pays a lookup |
| 4. Move the template names into `@p1i/types` | shared code | one copy for web and server | the SQL migration still cannot import it; a big move of the onboarding and the locale files for one migration |

**Recommendation: option 1 for the server, and the web's own code for everything after.**

- The list is produced from `en.json` / `tw.json` at writing time, by a short command the
  plan records, and pasted into the SQL. The plan's test reads the migration file once and
  compares its list with the locale files, then it is marked as frozen (a later template
  change must not make that test fail; open question 8).
- **Local mode:** the Dexie v23 upgrade does the same sort and fill. It runs in the web, so it
  imports the template table and the two locale JSON files directly (not through `i18next`,
  which may not be ready when the database opens).
- **After the release:** the web does the fill on every create and every save (decision 9),
  in both modes, from the live locale files. See *The template fill on write*.

## Dexie (web PR)

- **Version 23.** `.stores()` is restated from v22 with no index change (no index on
  `names`). Search runs in memory, as today.
- **The upgrade:** for each row of `items`, `tags`, `tagTypes`, `vendors`, `recipes`,
  `shelves`: when `names` is missing, `names = namesFromLegacyName(name)`, then the template
  fill. The same for the two unit fields on `items`. Idempotent: a row that has `names`
  is left alone.
- **`on('populate')` needs nothing**: a fresh database has no rows, and onboarding writes
  `names`.
- **`operations.ts`:** every create and update of the 6 models writes `names` and the
  mirror `name` together. A new test file, `upgradeV23.test.ts`.
- `packages/types/src/index.ts`: `names: LocalizedNames` on `Item`, `Tag`, `TagType`,
  `Vendor`, `Recipe`, `Shelf`; `packageUnitNames?`, `measurementUnitNames?` on `Item`. `name`
  stays, with a comment that it is a mirror.

## Display: one helper

- **`useDisplayName()`** (web hook) returns `(row) => displayName(row.names, language)`, with
  `language` from `useLanguage()`. A non-React caller (a sort, a log label) passes the language.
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
through the 279 lines by hand, and a lint-style test can then fail on a new
`.name` read of a catalog type outside the helper (open question 11).

## Search, "already exists", sorting and filters

| Today | After |
|---|---|
| `x.name.toLowerCase().includes(q)`: `PantryListView.tsx:123`, `RecipeDetailView.tsx:116`, `ShelfDetailView.tsx:176`, `VendorDetailView.tsx:102`, `NewItemDialog.tsx:80`, `useItemSearchTail.ts:59`, `cooking.tsx:190-228` (recipe titles and their items), `shopping/$vendorId.tsx:214`, the 4 Settings `$id/items.tsx` tabs | `namesInclude(x.names, q)`. All languages (decision 10) |
| exact match `x.name.toLowerCase() === q`: `NewItemDialog.tsx:91`, `useItemSearchTail.ts:61`, `CookingControlBar.tsx:87`, the 4 Settings `$id/items.tsx` tabs | `namesEqual(x.names, q)`. **Create** is hidden when the text equals ANY name of a row (decision 10). Open question 4 asks what the row should say |
| import conflicts by name: `detectNamedConflicts`, `detectNamedTagConflicts` (`lib/importData.ts`) | a conflict when any incoming name equals any existing name, case-insensitive |
| sort `a.name.localeCompare(b.name, undefined, …)`: `ItemFilters.tsx:115`, `NewItemDialog.tsx:86`, `AddShelfDialog.tsx:161`, `TagInfoForm.tsx:169`, `useItemSearchTail.ts:65`, `sortUtils.ts:20`, `tagSortUtils.ts:8-40`, `cooking.tsx:178`, `items/$id/{tags,vendors,recipes}.tsx`, Settings `recipes/index.tsx:33`, `tags/index.tsx:501`, `vendors/index.tsx:46`, `shelves/$shelfId/filters.tsx:117`, `shopping/index.tsx:152` | sort by the SHOWN name, with the app locale (`LANGUAGE_LOCALE[language]`, as `lib/locationSort.ts:82` already does). Today most calls pass `undefined`, which is the browser's locale, not the app's |
| shelf filter labels, tag type labels in `ShelfFilterPicksDialog` (`FilterAxis.typeName`) | the shown name. `FilterConfig` stores ids only, so nothing stored changes |

A TW user who sorts by name gets the `zh-TW` collation of the shown names. Rows that show an
English fallback sort among them by that collation's rule for Latin text. Open question 12.

## The form

One new shared component, `LocalizedNameField` (`apps/web/src/components/shared/`), with a
story and a smoke test:

```
Name
[ 牛奶            ]          ← the app language (TW here)
▸ Other languages · Milk     ← folded; the summary shows the filled values (open question 3)
    English [ Milk ]
```

- Used by `ItemForm` (and so `NewItemDialog`'s info section), `TagInfoForm`,
  `TagTypeInfoForm`, `VendorInfoForm`, `RecipeInfoForm`, `AddShelfDialog` and the shelf
  detail page, and the quick-create dialogs that take one name (`AddNameDialog`,
  `NewVendorDialog`, `NewRecipeDialog`, the "New tag" from the item Tags tab). The quick
  dialogs show only the app-language field; the template fill runs on create (open
  question 6).
- The two unit fields in `ItemForm` use the same component, with a unit label.
- **"Unsaved" counts every language.** The item Info tab's dirty check
  (`ItemForm.tsx:263-271`) compares the whole map.
- **Validation:** at least one language must be filled (open question 5). The
  `items.form.name.error` text stays.
- New i18n keys: `common.otherLanguages`, and one label per name language
  (`common.nameLanguages.en` = "English" / "英文", `common.nameLanguages.tw` =
  "Traditional Chinese" / "繁體中文"). The TW text is a draft for the owner.

## The template fill on write (decision 9)

- `lib/templateNames.ts` (web, new) builds, once, an index from `template.ts` and the two
  locale files: for each kind (item, tag, tag type, vendor) a map from
  `lower(trim(name))` in either language to the pair `{ en, tw }`. It uses
  `i18next.getFixedT(lng)` or the JSON files directly.
- `fillFromTemplates(kind, names)` returns `names` with each EMPTY language filled from a
  matching template. It never overwrites a value the person typed (open question 7).
- **Where it runs:** the form fills the other field visibly as the person types (open
  question 6); the quick-create dialogs and the import fill on write.
- **Same kind only.** An item named "Snacks" is not filled from the tag "Snacks".
- **The same name in both languages** (Lopia, City Super, Mia C'bon, Jasons Market Place,
  IKEA; 7-Eleven differs only in case) fills nothing (open question 9).

## Onboarding (decision 8)

`useOnboardingSetup.ts` writes `names: { en: i18next.t(key, { lng: 'en' }), tw:
i18next.t(key, { lng: 'tw' }) }` for each tag type, tag, item and vendor, minus a value equal
to the other (open question 9). The chosen language still decides what the onboarding pages
show. Onboarding stays local mode only (its own comment says so).

## Import and export

- **Export:** the allow-list mappers in `lib/importData.ts` (`toItemInput`, `toTagInput`,
  `toTagTypeInput`, `toVendorInput`, `toRecipeInput`, `toShelfInput`) forward `names`, and
  the item one also the two unit maps. `sanitiseCloudPayload` (`lib/exportData.ts:96`) uses
  the same mappers, so a cloud backup carries them too. `name` is still written, as the
  mirror, so an old bundle can read a new file.
- **Import:** a row with `names` uses them. A row without (an old backup) gets
  `namesFromLegacyName(name)`, then `fillFromTemplates`. The same in local mode and before a
  cloud send. The server applies its own "`name` only" rule as a second line, for a client
  that skipped it.
- **The file `version` stays 1.** The new keys are optional, and the reader of both shapes
  is the import code above.

## Logs, cooking and shopping

- **Log snapshots** (`vendorName`, `recipes[].name`) stay one string: the shown name when the
  row is written. A vendor or recipe that still exists shows its current name, in the
  reader's language, as today. Only a deleted one shows the snapshot. Open question 13.
- **Cooking** (`routes/cooking.tsx`): recipe cards and their item rows show shown names;
  search matches all languages of the recipe and its items.
- **Shopping** (`routes/shopping/`): vendor tabs, cart rows and the vendor filter show shown
  names; the cart search matches all languages.

## Live updates

Nothing new. Every write that changes a name already publishes household `CATALOG`, and the
web refetches the catalog queries in `QUERIES_BY_KIND`. The new `names` selections are in
the same documents, so they update live. A language switch is a local re-render, not a
server event.

## Release order

1. **Server PR** (`feature/catalog-name-i18n-server`): the migration, `@p1i/types`
   helpers, GraphQL fields and inputs, resolvers (6 models and the 22 import mutations where
   they write a name), fakes, tests, `verify-migration.ts`. Merge into `develop`, release.
2. **Wait** until Railway shows the new deployment of that commit as active.
3. **Web PR 1** (`feature/catalog-name-i18n-web`): Dexie v23, the operations, the GraphQL
   documents, the display helper in every display site, search, sort, exact match, import and
   export, onboarding. The forms still have one field, which writes the app language.
4. **Web PR 2** (`feature/catalog-name-i18n-form`): `LocalizedNameField` in every form, the
   two unit fields, the template fill on write, the unit table, `DEFAULT_PACKAGE_UNIT`
   translated, E2E specs (a cloud spec that switches the language and checks a card and a
   search; a local one for the onboarding and the upgrade).

Web PR 1 and 2 may be one PR if the plan finds them small enough. Both come after PR B of the
relations Save.

## Risks and known gaps

| Risk or gap | Why | What limits it |
|---|---|---|
| A name in the wrong language after the sort | the rule is by script. A Japanese name with kanji goes to `tw`; "Kirkland 牛奶" goes to `tw`; a pinyin name goes to `en` | the person can move it in the form. Issue #450 will need a better rule for Japanese |
| An old bundle renames a row after the server release | it sends `name` only; the server writes that one language and keeps the other, so the two names can say different things | the window is short (the service-worker prompt), and the form shows both names |
| The mirror `name` is a second source | a writer that forgets the mirror leaves the old column stale | one helper (`mirrorName`) and a test per writer; the new web never reads `name` |
| The SQL regex and `\p{Script=Han}` differ on rare blocks | written twice | `verify-migration.ts` cases; the difference is in the SQL comment |
| The frozen template list in the migration | it does not follow later template edits | the web fill covers new names after the release |
| A missed display site keeps showing the mirror | 279 `.name` lines to go through | the open question 11 guard test |
| Search finds a row whose shown name does not contain the query | "milk" finds 牛奶 | open question 4 (a hint) |
| A bigger form | two more fields per name, and per unit | the fold keeps the other language closed |
| No machine translation | decision 11 | the templates and the unit table fill the common names. A separate decision later |
| No E2E in this doc | docs only | the plan adds the specs named in *Release order* |

## Open questions for the owner

Each has options. The recommended one is marked **(recommended)**.

1. **How do units get two names?**
   - **A. Each item stores its units in two languages** (`packageUnitNames`,
     `measurementUnitNames`), with the same fold in the form, plus a built-in table of common
     units that fills the other language. **(recommended)**
   - B. A household list of units (a new table), and each item points at one. Two names per
     unit once, for every item. A big change: free text must become rows.
   - C. Only the built-in table: a stored unit that matches a known unit in either language is
     shown in the app language; any other unit is shown as typed. No data change.
2. **What goes into the old `name` column (the mirror)?**
   - **A. The first non-empty name in `NAME_LANGUAGES` order (`en`, then `tw`).** Simple and
     the same on every device. **(recommended)**
   - B. The name of the language the row was first written in.
   - C. The last name the person typed.
3. **What does "Other languages" show when it is folded, with only one other language?**
   - **A. Closed by default; the summary line shows the other value, for example
     "▸ Other languages · Milk".** **(recommended)**
   - B. Closed, with no value in the summary.
   - C. No fold: show the second field open, labelled "English".
4. **The text equals a name in the OTHER language (for example "Milk" in a TW app, and the
   row shows 牛奶). What does the list say?** Today no message says "this name exists"; the
   row is shown and **Create** is hidden.
   - **A. Show the row with the matched name after it, muted: "牛奶 · Milk".** Same for a
     search match. **(recommended)**
   - B. Show the row as today, with no hint.
   - C. Add a message "An item with this name exists".
5. **Which name is required?**
   - **A. At least one language, any one.** **(recommended)**
   - B. The app-language field.
6. **When does a template name fill the other language in a form?**
   - **A. At once, visibly, while typing, in the folded field (the summary shows it).** The
     quick-create dialogs fill on create. **(recommended)**
   - B. Only on save, with no visible change before.
7. **May the template fill overwrite a name the person typed?**
   - **A. Never. It fills empty languages only.** **(recommended)**
   - B. Yes, when the field still holds an earlier template value.
8. **The migration's copy of the template names: keep a test that compares it with the
   locale files?**
   - **A. Compare once in the server PR, then mark the test frozen (it reads the
     migration's own list only).** **(recommended)**
   - B. Keep a test that fails whenever a template name changes later.
9. **A template with the same name in both languages (IKEA; 7-Eleven / 7-ELEVEN):**
   - **A. Store one name only (the language from the sort); the fallback shows it in both
     apps.** **(recommended)**
   - B. Store the same text in both languages.
10. **When is the old `name` column removed?**
    - **A. Not in this feature. A later cleanup PR, after the web release, with its own
      deploy order.** **(recommended)**
    - B. In web PR 2, with a server PR after it.
    - C. Keep it for good, as the mirror.
11. **A guard against new raw `.name` reads of catalog rows?**
    - **A. Yes: a source-text test that fails on `.name` of the 6 catalog types outside the
      helpers, with an allow-list for locations, households and people.** **(recommended)**
    - B. No guard; rely on review.
12. **Sorting by name in a TW app** uses the `zh-TW` collation of the shown names (ICU
    orders Chinese by stroke count for `zh-TW`).
    - **A. Accept the `zh-TW` default.** **(recommended)**
    - B. Sort by Zhuyin (Bopomofo) order.
    - C. Sort by the English name when there is one.
13. **Log snapshots of a vendor or recipe name** (used only after the vendor or recipe is
    deleted):
    - **A. Keep one string: the shown name when the row was written.** **(recommended)**
    - B. Store the whole name map in the log.
14. **Template matching of existing names in the migration:** case-insensitive and trimmed.
    Should it also match a name that only CONTAINS a template name ("Organic Milk")?
    - **A. No, the whole name only.** **(recommended)**
    - B. Yes.
