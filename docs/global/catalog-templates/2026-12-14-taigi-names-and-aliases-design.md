# Taigi names and aliases: design

Date: 2026-12-14. Status: 🔲 design written, waiting for the owner's review of the open
questions (section 19). No plan yet. No code.
Brainstorming log:
[`2026-12-14-brainstorming-taigi-names-and-aliases.md`](2026-12-14-brainstorming-taigi-names-and-aliases.md).

Related designs:

- Catalog names: `docs/features/items/2026-11-28-catalog-name-i18n-design.md`, as built in
  `docs/features/items/2026-12-06-catalog-names-as-built.md`.
- Catalog templates: [`2026-12-10-catalog-templates-design.md`](2026-12-10-catalog-templates-design.md),
  sections 6 (template data, 6.2 the v1 frozen names, 6.4 `templateMatch`), 8 (Missing
  names) and 9 (name suggestions, `suggest_names`).
- Client API level: `docs/global/pwa/2026-12-10-client-version-check-design.md`.

Everything below was checked against the code on `develop` at `87c3a136`. File names and
function names are the real ones.

## 1. Goals

Two related features:

1. **A Taigi name language.** Taigi (台語, Taiwanese Hokkien) is a third name language
   next to English (`en`) and Taiwanese Mandarin (`tw`). Some foods have a Taigi word that
   differs from the Mandarin word (豆奶 / 豆漿, 番薯 / 地瓜, 金瓜 / 南瓜, 雞卵 / 雞蛋).
2. **Aliases.** Every catalog row (item, tag, tag type, vendor, recipe, shelf) can hold
   other names, per language. Search and template matching read them. They never show as
   the main name.

| As a | I want | So that I can |
|---|---|---|
| household member who speaks Taigi | to see 番薯 instead of 地瓜 | read the names my family uses |
| household member | to pick which name language shows first | see the names in the language I read best, even when the app's own texts are in another language |
| household member | to find 豆漿 when I type 豆奶, "tau-ling" or "soybean milk" | find an item by any name people use for it |
| household owner or manager | to add other names to an item, a tag or a store | make search find the words my family uses |
| household owner (new household) | template items that already carry Taigi names and common other names | skip typing them |
| app coder (also an AI agent) | one list of name languages and one alias rule shared by web, server and backups | add Taigi app texts later without a data change |

## 2. What the user gets

| Where | Today | After |
|---|---|---|
| Settings › Preferences | Theme and Language | also **Name language**: "Same as app language" (default), English, 正體中文, 台語 |
| Every list, card and title | the name in the app language, else the other one | the name in the picked name language, then the app language, then the others |
| Edit pages (Info tabs of item, vendor, recipe, shelf, tag; the tag type dialog) | one name field, plus an **Other languages** fold with one more language | the fold has two more languages (EN or TW, and Taigi); a new **Other names** field lists aliases per language |
| Search (pantry, shopping, cooking, the entity switcher, Add Item, the assignment lists, Settings lists) | matches every name in every language | also matches every alias. A romanization matches without its tone marks ("tau-ling" finds tāu-ling) |
| Onboarding and "Add from template" | rows get EN and TW names | rows that have a Taigi word get it too, plus the template's aliases |
| Missing names page, AI suggestions | EN and TW | no change in the first version: a missing Taigi name is not listed |
| The app's own texts | EN and TW | no change. A Taigi app locale can come later with the same code |

## 3. What the developer gets

| Where | Today | After |
|---|---|---|
| `packages/types/src/catalogNames.ts` | `NAME_LANGUAGES = ['en', 'tw']`, the same list as the app languages (a type test) | `NAME_LANGUAGES = ['en', 'tw', 'nan']` and `CORE_NAME_LANGUAGES = ['en', 'tw']`. Every loop must choose one of the two lists on purpose (section 6.2) |
| Aliases | none | `aliases` JSON column on six models; one shared rule, `cleanAliases` (`@p1i/types`), and one server write helper, `aliasesForWrite` |
| Old bundles | an old bundle sends the whole name map; nothing is lost because it knows every language | a `names` write from a client level below 2 keeps the stored `nan` name (section 8). `CLIENT_API_LEVEL` goes from 1 to 2 |
| Display | `displayName(names, lang)` | also `displayNameIn(names, order)`; `useDisplayName` reads the order from one hook, `useNameOrder()` |
| Search | `namesInclude`, `namesEqual` | `rowNameIncludes` / `rowNameEquals` also read aliases, through one fold (`aliasSearchText`) |
| Cost | | one more list to choose from in every name loop (`NAME_LANGUAGES` or `CORE_NAME_LANGUAGES`). It is worth it: without it, adding `nan` silently makes every row "missing a Taigi name" and makes every template row need one |

## 4. Terms

| Word | Meaning here |
|---|---|
| Taigi | Taiwanese Hokkien (台語, 臺灣閩南語). Code `nan` |
| name | the one main name of a row in one language (`names[lang]`) |
| alias | another name of a row in one language. A row can have many. Used for search and matching only |
| romanization | Taigi in Latin letters, Tâi-lô (台羅) in the template, for example `tāu-ling` |
| name order | the order of languages the display tries, for example `nan, tw, en` |

## 5. The language code

| Option | For | Against | Result |
|---|---|---|---|
| `nan` | ISO 639-3 code of Min Nan Chinese, the family Taigi belongs to. Valid in BCP 47. Short, like `en`. i18next accepts it as a locale name. Wikipedia uses `nan` for its Min Nan edition | `nan` is wider than Taigi (it also covers Teochew and other Min Nan varieties) | **chosen** |
| `nan-TW` | the exact BCP 47 tag for Taigi as used in Taiwan | a hyphen in a map key and in a TypeScript union; the app's codes are short (`en`, `tw`) and the full tags live in `LANGUAGE_LOCALE` | used only as the full tag: `LANGUAGE_LOCALE`, the `lang` attribute |
| `tai` | looks like "Taigi" | ISO 639-2 `tai` means the Tai language family (Thai, Lao). Wrong language | rejected |
| `taigi` | the owner's word | not a code; nothing outside the app can read it | rejected |
| `hok` | looks like "Hokkien" | not an ISO 639 code | rejected |

Notes:

- The app's `tw` is not a BCP 47 code either (`tw` is Twi in ISO 639-1). The app keeps its
  short codes and maps them to full tags in `LANGUAGE_LOCALE`
  (`apps/web/src/lib/language.ts`). `nan` follows the same pattern.
- **UI label of the language:** "Taigi" in `en.json`, "台語" in `tw.json`, and later "台語" in
  a Taigi locale. Key `settings.language.languages.nan` (next to the existing `en` and
  `tw` keys, which say "English" and "Taiwanese Mandarin" / "正體中文").
- **A future Taigi app locale** uses the same code: `Language` in `language.ts` becomes
  `'en' | 'tw' | 'nan'`, `locales/nan.json` is added, and `convertDetectedLanguage` maps
  `nan*` to `nan`. `LANGUAGE_LOCALE.nan` should then be `zh-TW` for `Intl` dates and numbers
  (`Intl` has no `nan` data and would fall back to the default locale, often English), and
  `nan-TW` only for the HTML `lang` attribute. The server's `APP_LANGUAGES`
  (`apps/server/src/context.ts`) gains `nan` at that time. Nothing in this design blocks it.

## 6. Name languages

### 6.1 Data

No migration is needed for a Taigi NAME. The `names`, `packageUnitNames` and
`measurementUnitNames` columns are JSON maps already; a row simply gets a `nan` key:
`{ "en": "Soy Milk", "tw": "豆漿", "nan": "豆奶" }`. The GraphQL `names` lists carry a
`{ lang: "nan", value: "豆奶" }` pair. `NameSuggestion.lang` and
`NameProposalRejection.lang` are plain strings, so they need no change either.

### 6.2 Two lists

```ts
// packages/types/src/catalogNames.ts
/** Every name language, in fallback and mirror order. */
export const NAME_LANGUAGES = ['en', 'tw', 'nan'] as const
/**
 * The languages every template row has, that the Missing names page and
 * `suggest_names` fill, and that the app's own texts use today.
 */
export const CORE_NAME_LANGUAGES = ['en', 'tw'] as const
```

Every place that loops over `NAME_LANGUAGES` today must choose one list on purpose. The
audit, from `git grep NAME_LANGUAGES` on `develop`:

| Place | List after this design | Why |
|---|---|---|
| `normaliseNames`, `toNamePairs`, `fromNamePairs`, `isNameLanguage`, `displayName`, `mirrorName`, `namesInclude`, `namesEqual` (`@p1i/types`) | `NAME_LANGUAGES` | a Taigi name is stored, shown, searched, and sent like any other |
| `mapFromPairs` in `apps/server/src/lib/catalogNames.ts` (refuses an unknown code) | `NAME_LANGUAGES` | the server must accept `nan` |
| `linesOf` in `apps/web/src/lib/missingNames.ts`, `listMissingNames.ts` (MCP) | `CORE_NAME_LANGUAGES` for the MISSING language; `NAME_LANGUAGES` for the existing one | otherwise every row would be missing a Taigi name (section 13). A row with only a Taigi name still gets EN and TW lines |
| `suggestNames.ts` (`z.enum(NAME_LANGUAGES)`) | `CORE_NAME_LANGUAGES` | no AI Taigi in the first version (section 13). **Trap:** it reads the list directly, so it would accept `nan` the day the list grows |
| `listMissingNames` filter (`z.enum(['en', 'tw'])`, written out in `lib/mcp/server.ts`) | stays `en`, `tw` | same |
| `template.test.ts` ("gives every row both names") and the template types (`names: Required<LocalizedNames>`) | `CORE_NAME_LANGUAGES` | **Trap:** `Required<LocalizedNames>` would force a Taigi name on every template row, and the test would read `row.names.nan.trim()` of `undefined`. The template type becomes `TemplateNames = Required<Pick<LocalizedNames, CoreNameLanguage>> & { nan?: string }` |
| `LocalizedNameField` fold (`NAME_LANGUAGES.filter(lang => lang !== language)`) | `NAME_LANGUAGES` for catalog names, `CORE_NAME_LANGUAGES` for the two unit fields | units stay EN and TW in the first version (a `languages` prop) |
| `nameField.ts` `sameNames`, the dirty check | `NAME_LANGUAGES` | a Taigi edit must make Save active |
| `templateSuggestions.ts` `suggestionText` | `NAME_LANGUAGES`, skipping empty ones | "豆漿 · Soy Milk · 豆奶" |
| `trackingUnit.ts`, `trackingUnitFilter.ts`, `UnitSuggestions.tsx`, `TrackingUnitFilterDropdown.tsx`, `applyTemplate.ts`, `templateTagCreate.ts`, `useNameTemplateFill.ts`, `ItemForm.tsx`, `NewItemDialog.tsx`, `catalogNameWrites.ts`, `vendorRename.ts` | decided in the plan, one by one | each must be read; a unit loop is likely `CORE_NAME_LANGUAGES` |
| `apps/web/src/lib/catalogNames.test.ts`: `expectTypeOf<Language>().toEqualTypeOf<NameLanguage>()` | becomes "every app language is a name language" (`Language extends NameLanguage`) | the app languages stay `en`, `tw`; the test returns to equality when a Taigi locale ships |

### 6.3 The rules that do not change, and why

- **The mirror** (`name`, `packageUnit`, `measurementUnit`) stays `mirrorName(map)`, the first
  name in `NAME_LANGUAGES` order. `nan` is last, so a Taigi name feeds the mirror ONLY when
  the row has no EN and no TW name. That is right: an old bundle reads the mirror, and an
  empty mirror would show nothing. **Never write a map without its mirror** still holds.
- **The "name only" rule** (`namesWithLegacyName`, `nameLanguageOf`) never gives `nan`.
  `nameLanguageOf` says `tw` for any text with a Han character, and Han Taigi cannot be told
  from Han Mandarin by its characters. So an old bundle or an old backup file that sends
  only `name` sets `tw`. That is the safe answer: those writers never knew Taigi.
- **A Taigi name equal to the TW name is allowed** in a write. The form does not stop it.
  The template stores a Taigi name only when it differs (section 11.2).

### 6.4 The client API level

A web that sends `nan` needs a server that knows `nan` (an old server refuses it with
`BAD_USER_INPUT`, reason `UNKNOWN_NAME_LANGUAGE`). That is release order (section 16). The
other direction, an old web bundle and a new server, is section 8.

## 7. Aliases

### 7.1 Shape

```ts
// packages/types/src/catalogNames.ts
/** Other names of a row, per language. Never shown as the main name. */
export type LocalizedAliases = Partial<Record<NameLanguage, string[]>>
```

Stored as one JSON map per row: `{ "nan": ["tāu-ling", "tāu-ni"], "en": ["soybean milk"] }`.

### 7.2 Rules (`cleanAliases`, `@p1i/types`, shared by web, server and backups)

| Rule | Value |
|---|---|
| languages | `NAME_LANGUAGES`. An unknown code: a direct write refuses (`UNKNOWN_NAME_LANGUAGE`, the existing reason); an import drops it |
| each alias | trimmed, spaces inside folded to one, one line, 1 to 100 code points (the limit of `cleanNameText` in `apps/server/src/lib/nameSuggestions.ts`) |
| per language | at most 10 |
| per row | at most 30 |
| duplicates | inside one language, two aliases equal under `searchText` (NFKC, trim, lower case) keep the first |
| an alias equal to the row's own name in the SAME language | dropped (it adds nothing) |
| an alias equal to the row's name in ANOTHER language | kept (豆奶 can be a `tw` alias and the `nan` name: some Mandarin speakers say 豆奶 too) |
| order | kept as given. The first alias of a language is not special |
| empty | a language with no alias has no key. `{}` means "no alias" |
| romanization | **not marked.** A `nan` alias with no Han character (`!/\p{Script=Han}/u.test(text)`) IS a romanization. A helper, `isRomanization(lang, text)`, says so. Tâi-lô and POJ both fit; the template writes Tâi-lô |

Refusals of a direct write (`BAD_USER_INPUT`): `ALIAS_TOO_LONG`, `ALIASES_TOO_MANY`
(with `extensions.field: 'aliases'`). An import drops a broken alias instead and keeps the
row (the link rule, not the name rule: an alias is extra data, so it never refuses a batch).

Units get no aliases. The unit table (`apps/web/src/data/units.ts`) already holds the unit
words.

### 7.3 Storage

| Mode | Where |
|---|---|
| cloud | `aliases Json @default("{}")` on `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`. One migration, `<date>_add_aliases`: the column with a constant default, no backfill, no guard (every row starts with `{}`) |
| local | an optional `aliases` field on the six Dexie row types. **No new Dexie version:** the field has no index, and the read boundary (`withNames` / `withItemNames`, `lib/catalogRows.ts`) gives `{}` when it is missing |

Household rules: `aliases` is a column of catalog rows, not a new model, so
`emptyHouseholdWhere` (`lib/invite.ts`), the purges and the `/e2e/cleanup` SQL need no
change. A row with aliases always has a name, so it is already household data.

### 7.4 GraphQL (additions only)

```graphql
"""
Another name of a catalog row in one language (Taigi names and aliases design
2026-12-14). Unlike LocalizedName, one language can repeat. Used for search,
never shown as the main name.
"""
type NameAlias {
  lang: String!
  value: String!
}

input NameAliasInput {
  lang: String!
  value: String!
}
```

- `aliases: [NameAlias!]!` on `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`, in
  `NAME_LANGUAGES` order, then in stored order. A field resolver turns the stored map into
  the list (like `namePairsOf`).
- `aliases: [NameAliasInput!]` (optional) on every create and update input of the six types,
  and on the six import inputs that carry `names`.
- A new type, not `LocalizedName`: the `LocalizedName` doc says "one per language", and
  `fromNamePairs` keeps only the last value of a repeated code.

### 7.5 The write helper (`apps/server/src/lib/aliases.ts`)

```ts
aliasesForWrite({ aliases, names }, { forImport? }): { aliases: LocalizedAliases } | undefined
```

| The write sends | Answer |
|---|---|
| `aliases` absent or `null` | `undefined`: a spread writes nothing, the stored aliases stay |
| `aliases: []` | `{ aliases: {} }`: clears |
| a list | `cleanAliases(list, names)` → replaces the whole map. `names` is the map the same write stores (to drop an alias equal to its own name); when the write sends no names, the resolver passes the stored map |

Every catalog writer spreads it next to `namesForWrite`, like `descriptionForWrite` and
`linksForWrite`. The writers: the same 13 create and update writers and 12 imports that call
`namesForWrite` today (`docs/features/items/2026-12-06-catalog-names-as-built.md`). A unit
writer (`applyUnitSwitch`) does not take aliases. An old bundle never sends `aliases`, so its
writes keep them.

## 8. Old web bundles: the lost Taigi name

**The problem (found by reading the code, not by running it).** Since catalog names PR 4,
every edit form sends the WHOLE edited map in `newNames` (`apps/web/src/hooks/CLAUDE.md`,
*Writes: never send a stored map*). The map comes from the row the screen holds. An old
bundle reads `names` through `fromNamePairs`, which drops a code it does not know. So an old
bundle that saves a tag rename sends `{ en, tw }`, and `namesForWrite` REPLACES the stored
map: the `nan` name is gone. The same happens with `useApproveMissingName` (stored map plus
one language) and a cloud backup restore from an old bundle (`bulkUpsert*` with the map).

| Option | For | Against | Result |
|---|---|---|---|
| A. The server keeps, for a write from a client level below 2, every stored language that level does not know | old bundles lose nothing; the new web clears a Taigi name like any other | the update writers must read the stored map for every `names` write, not only for a `name`-only write; the context must carry the level | **chosen** |
| B. Raise `MIN_CLIENT_API_LEVEL` to 2 right after the web release | no server rule | every open old tab sees "Reload" at once; the window between the web release and the raise still loses names | rejected |
| C. Make `names` merge by default, with an explicit clear list | no level needed | changes the meaning of `names` for every client; the new web must send a clear list | rejected |

How A works:

- `CLIENT_API_LEVEL` (`packages/types/src/clientApiLevel.ts`) goes from 1 to 2 in the web PR
  that first SENDS `nan` (web PR W2, section 16). `MIN_CLIENT_API_LEVEL` stays 0.
- `createGraphQLContext` (`apps/server/src/lib/graphqlContext.ts`) already computes `level`;
  it puts it on the context as `ctx.clientApiLevel`.
- A table in `@p1i/types`: `NAME_LANGUAGE_SINCE_LEVEL = { en: 0, tw: 0, nan: 2 }`.
- `namesForWrite` and `unitNamesForWrite` take the level and the stored map. With `names`
  given and `level < NAME_LANGUAGE_SINCE_LEVEL[lang]`, the stored value of `lang` is kept.
  The imports pass `stored` already (`import.resolver.ts`); the update writers must read it.
- `applyNames` reads the stored map and adds one language, so it keeps `nan` already.
- `/mcp` writes no catalog row, so it needs nothing.
- `aliases` needs nothing: an old bundle never sends the field.

Local mode has the same problem only when an old tab and a new tab of the same browser are
open during a service worker update. That is rare; it is a known gap (section 18).

## 9. The display setting

| Question | Answer |
|---|---|
| Where it lives | **per device**, in `localStorage`, key `name-language`, like the app language (`i18n-language`) and the theme. Both modes. No server change |
| Values | `auto` (default: "Same as app language"), `en`, `tw`, `nan` |
| Where it is set | Settings › Preferences (`PreferencesPanel`), a **Name language** card under the Language card, same look (`LanguageCard`) |
| Order | `nameOrder(pref, appLanguage)`: `auto` → app language, then the rest of `NAME_LANGUAGES`; a picked language → that language, then the app language, then the rest. Examples: `nan` in a TW app → `nan, tw, en`; `nan` in an EN app → `nan, en, tw`; `tw` in an EN app → `tw, en, nan` |

Code changes:

- `@p1i/types`: `displayNameIn(names, order)`. `displayName(names, lang)` stays (the server
  and the MCP use it) and becomes `displayNameIn(names, [lang, ...NAME_LANGUAGES])`.
- `hooks/useNameOrder.ts` (new): reads the setting (try/catch around `localStorage`) and
  `useAppLanguage()`, returns the order. It writes nothing (the lesson of
  `useDisplayName.ts`: a display hook must never save a language).
- `useDisplayName()` and `useUnitName()` call `displayNameIn(…, useNameOrder())`. Units
  have no Taigi name in the first version, so for units the order simply skips `nan`.
- **Sorting** (`compareNames`, `lib/nameCollator.ts`) uses the collator of the FIRST
  language of the order: `nan` uses the TW collator (`zh-TW-u-co-zhuyin`). `Intl` has no
  Taigi collation; Zhuyin order of Han Taigi words is not a Taigi order, but it groups the
  same characters. Known gap.
- Lib functions that take a `language` for names today (`sortItems`, `deriveFilterAxes`,
  `detectConflicts`, `sortTagsByName`, …) take the order instead, or a `NameLanguage`
  that is the first of the order. The plan picks one and lets `tsc` find every caller.
- `lang` attribute: a shown Taigi name gets `lang="nan-TW"` only where a screen reader
  would read it wrongly as Mandarin. First version: not done (known gap); screen readers have
  no Taigi voice anyway.

## 10. Search and template matching

### 10.1 Which searches read aliases

All of them, through the two shared helpers, so no screen needs its own rule:

| Helper | Change |
|---|---|
| `rowNameIncludes(row, query)` (`lib/catalogNameRows.ts`) | true when any name OR any alias matches |
| `rowNameEquals(row, text)` | true when any name OR any alias equals the text. So typing 豆奶 when 豆漿 has the alias 豆奶 offers no **Create** (the same rule as today's "a name in the other language", design guide *Patterns › Search*) |

Callers today (from `git grep`): `PantryListView`, `RecipeDetailView`, `ShelfDetailView`,
`VendorDetailView`, `CookingControlBar`, `cooking.tsx`, `shopping/$vendorId.tsx`,
`EntitySwitcher`, `NewItemDialog`, `useItemSearchTail`, the four `…/items.tsx` assignment
pages, `UnitSuggestions` (units: no aliases). Each passes a row, so each gets aliases
without a change, once the rows carry `aliases`.

**The romanization fold.** `searchText` (NFKC, trim, lower case) keeps tone marks, so
"tau-ling" would not find "tāu-ling". A second fold for aliases only:
`aliasSearchText(text)` = `searchText`, then NFD, remove combining marks (`\p{M}`), remove
`-` and spaces. A query matches an alias when `searchText(alias).includes(searchText(q))`
OR `aliasSearchText(alias).includes(aliasSearchText(q))`. Names keep today's rule, so no
existing search changes. "nn̄g" (n + combining macron) folds to "nng". Tone numbers (POJ or
Tâi-lô with digits) are not folded: known gap.

**No highlight for an alias match.** Cooking marks the match in the shown name
(`searchMatchRange`). A row found by an alias shows its name with no mark, the same as a
row found by its other-language name today (decision D4).

### 10.2 Template matching (`lib/templateMatch.ts`)

The design 6.4 rule already says "any name (or alias)". After this design:

- A household row matches a template row of the same kind when the `templateMatchKey` of ANY
  of its names or aliases equals the key of ANY template name or alias (a template row's
  names include its `nan` name).
- So a household item "番薯" matches the template Sweet Potato (地瓜) through the template's
  `nan` name, and "金瓜" matches Pumpkin.
- **A content test:** no two template rows of the same kind share a match key (names and
  aliases together). Otherwise a short alias like 蛋 would match many rows.
- More than one HOUSEHOLD match: the existing rule (the first by creation date, and the
  preview says so).
- `templateSuggestions` (the list under a name field) and the onboarding browsers
  (`TemplateItemsBrowser`, `TemplateVendorsBrowser`) also search template aliases and
  Taigi names: typing 豆奶 suggests "豆漿 · Soy Milk · 豆奶".

## 11. Templates

### 11.1 Data format

```ts
// apps/web/src/data/template/types.ts
export type TemplateNames = Required<Pick<LocalizedNames, CoreNameLanguage>> & {
  /** The Taigi word in Han characters, only when it differs from `tw`. */
  nan?: string
}

export interface TemplateItem {          // the same for TemplateTag, TemplateTagType, TemplateVendor
  names: TemplateNames
  /** Other names per language. A `nan` romanization is Tâi-lô. */
  aliases?: LocalizedAliases
  /** Where the Taigi name and the Taigi aliases were checked (section 12). */
  nameSources?: { nan?: string }
  // … the other fields stay …
}
```

### 11.2 Content rules

- A Taigi name only where the Taigi word differs from the TW name. Same Han text (烏醋 /
  烏醋) → no `nan` name; the display falls back to `tw`, which is the same text.
- Every Taigi name has its Tâi-lô romanization as a `nan` alias.
- **No guesses** (the rule of design 6.3): every `nan` name and `nan` alias has a
  `nameSources.nan` URL of the dictionary entry where it was checked (section 12). A content
  test fails on a `nan` value without one.
- Aliases in `en` and `tw` are words people really use (for example `en: ['soybean milk']`,
  `tw: ['豆奶']`), not spelling mistakes.
- First content, from the research files (owner review needed, section 19):

| Row | `nan` name | `nan` aliases | Source note |
|---|---|---|---|
| `soy-milk` (豆漿) | 豆奶 | tāu-ling, tāu-ni | MOE Taiwanese dictionary gives 豆奶 for Mandarin 豆漿 |
| `sweet-potato` (地瓜) | 番薯 | han-tsî | MOE gives 番薯 for 地瓜 |
| `pumpkin` (南瓜) | 金瓜 | kim-kue | MOE gives 金瓜 for 南瓜 |
| `eggs` (雞蛋) | 雞卵 | ke-nn̄g | MOE gives 雞卵 for 雞蛋 |
| Rice Vinegar, Black Vinegar (T1b rows: 米醋, 烏醋) | none (same Han text) | 米酢, 烏酢 (the 義美 writing), and the Tâi-lô reading | MOE writes 醋 (tshòo). Each reading is checked in the content PR |

The romanizations above come from the research notes in `imei-names-differ.tsv`. The
content PR checks each one again against the dictionary and records the entry URL.

### 11.3 The v1 frozen names (design 6.2)

The rule is "never change the names of today's 85 items in place". The test
(`template.test.ts`, "keeps every v1 tag type, tag and item name pair") checks the `en | tw`
pair only. Adding a `nan` name or aliases to a v1 row does NOT change that pair, so it is
allowed. The frozen fill (`catalogNameFillPairs.ts`, `catalogNameFillSql()`, Dexie v23
`fillMissingName`) stays EN and TW only and is not changed.

### 11.4 What a household gets from the template

| Case | First version |
|---|---|
| A new row from onboarding or "Add from template" | gets every template name (`en`, `tw`, and `nan` when there is one) and the template aliases. Local: the local writers. Cloud: the bulk imports (`names` and the new `aliases` input) |
| An existing household row that matches a template row | **nothing changes** (design 6.4: its names are never changed). No Taigi name, no alias is added on its own |
| An existing row, later | a later PR may add an opt-in "Taigi" view to Missing names that proposes the template's `nan` name, and an "Add template aliases" choice in "Add from template". Owner question Q3 |

## 12. 萌典 (moedict) and the MOE dictionaries: what the app may use

Checked on 2026-12-14 by reading the README pages of the three repositories. No dictionary
file was downloaded. This is a reading of the licenses, not legal advice.

| Source | What it is | License |
|---|---|---|
| `g0v/moedict-webkit` (the site moedict.tw) | the site's code | CC0. The dictionary data inside is NOT covered by this |
| `g0v/moedict-data` | 教育部《重編國語辭典（修訂本）》 (the Mandarin dictionary), converted to JSON | text © 教育部, **CC BY-ND 3.0 TW** (創用CC 姓名標示-禁止改作 3.0 臺灣). The MOE says the "no derivatives" part covers the text itself, not format conversion. The conversion work is CC0 (@kcwu). Credit lines: "原著者：教育部國語推行委員會", "發行所：中華民國教育部" |
| `g0v/moedict-data-twblg` | 教育部《臺灣閩南語常用詞辭典》 (the Taiwanese dictionary), converted from Excel | text © 教育部, **CC BY-ND 3.0 TW**. The conversion work is CC0 (唐鳳). **Its Mandarin comparison table (華語對照表) is NOT under that license**: it was taken from the web under Article 50 of Taiwan's Copyright Act |

The MOE may have renamed the Taiwanese dictionary since (to 臺灣台語常用詞辭典); this
design did not check it. The content PR uses the name and URL the MOE site shows then.

**What the app may do:**

- Look up ONE word at a time by hand (on moedict.tw or the MOE site), and write that word
  (the Han headword) and its Tâi-lô reading into the template. A single word and its
  standard reading are facts about the language, not the dictionary's own text.
- Record, for each Taigi word, the entry URL where it was checked (`nameSources.nan`).
- Credit the sources (below), even where the law may not require it.

**What the app must not do:**

- Download or import the dictionary in bulk, or by a script that walks its entries.
- Copy definitions, example sentences or notes of an entry (that is the dictionary's text,
  and BY-ND forbids changing it; a cut or reworded entry is a change).
- Copy the Mandarin–Taigi comparison table (華語對照表) as a list, or rebuild it by
  scripting lookups. Its license is unclear (Article 50 only).
- Let an AI agent fill Taigi names from the dictionary in bulk.

**How to credit.** One line in the template data (a `TAIGI_NAME_SOURCES` constant beside
`emergencySources.ts`, with name and URL) and the same line on the design guide site, in a
credits section of the templates page:

> Taigi words and readings were checked one by one in 教育部《臺灣閩南語常用詞辭典》
> (© 中華民國教育部, CC BY-ND 3.0 TW), through 萌典 moedict.tw (g0v).

## 13. Missing names, name suggestions and the MCP

| Part | First version | Later |
|---|---|---|
| Missing names page (`lib/missingNames.ts`, `useMissingNames`) | a missing Taigi name does NOT count. The missing language is one of `CORE_NAME_LANGUAGES`. A Taigi name CAN be the existing name a proposal is built from | an opt-in "Taigi" filter that lists rows with no Taigi name and proposes the template's `nan` name (Q3) |
| Sidebar count | unchanged (no Taigi) | – |
| `suggest_names` (MCP) | `lang` is `en` or `tw` only. A `nan` entry is refused by the schema (`z.enum(CORE_NAME_LANGUAGES)`) | Taigi names, when the owner wants AI to suggest them; aliases need a new `field` value (`aliases`) in `NameSuggestion` |
| `list_missing_names` (MCP) | `en` or `tw` | same as above |
| `applyNames` | accepts any `NAME_LANGUAGES` code (it is a manager's write from the web; the web does not send `nan` in the first version) | – |
| MCP reads | item, tag and vendor answers already carry every `names` pair, so a `nan` pair appears as soon as a row has one. `aliases` is not added to the MCP documents yet | add `aliases` to the documents |
| `SERVER_INSTRUCTIONS` (`lib/mcp/server.ts`) | one new line, checked by `server.test.ts`: "A name with lang "nan" is Taigi (Taiwanese Hokkien) written in Han characters. Suggest names only for en and tw." The existing line "Suggest names for either language that is empty" stays true because the tool takes only `en` and `tw` | a line about aliases when the MCP shows them |

## 14. Backups and local mode

### 14.1 Backup files (`lib/catalogNameBackup.ts`, a new `lib/aliasBackup.ts`)

| Case | Rule |
|---|---|
| export (both modes) | `names` holds `nan` like any key; each catalog row gets an `aliases` map (`{}` for none) |
| import of a new file (both modes) | `names` as today; `aliases` through `cleanAliases`; a dropped alias is counted on the import card, like a dropped link (`lib/linkBackup.ts`). Cloud: the `aliases` field of the six bulk import inputs |
| import of an old file (no `aliases` key) | a new row gets `{}`; on `replace` the stored aliases stay (the rule of a file without `description`) |
| a new file read by an OLD app | the old app drops `nan` (`normaliseNames`) and ignores `aliases`. Data is lost in that app only; the file is fine |
| a cloud restore from an OLD bundle | the old bundle sends maps without `nan`; the server keeps the stored `nan` (section 8, level below 2) |

### 14.2 Local mode

- No new Dexie version (section 7.3). The local writers (`lib/catalogNameWrites.ts`, the
  update operations) call the same `cleanAliases`. `withNewNames` / `withoutNameMaps`
  (`lib/catalogNameInput.ts`) get an `aliases` twin: the hooks send aliases only when the
  caller passes new ones on purpose (`newAliases`), never the stored list a screen holds.
- The display setting works offline (it is `localStorage`).
- The copy after sign-in (`usePostLoginMigration.ts`) sends `aliases` with the rows.

## 15. Forms and screenshots

### 15.1 The name field

`LocalizedNameField` keeps its shape: the app-language input, then the closed **Other
languages** fold. The fold now has two inputs (for example in a TW app: English, Taigi). The
summary shows the other names: "Other languages · Soy Milk · 豆奶". Create dialogs stay one
field (`fold={false}`). The unit fields pass `languages={CORE_NAME_LANGUAGES}`.

The Taigi input's label is "Taigi" / "台語". Its placeholder says "Han characters, for
example 豆奶" (`settings.names.nanPlaceholder`); the romanization goes in Other names.

### 15.2 Other names (aliases)

A new shared component, `AliasesField` (`components/shared/AliasesField/`), under the name
field (and under its fold) on the Info tabs of item, vendor, recipe, shelf and tag, and in
the tag type edit dialog. Not in create dialogs. Read only for a `member` (cloud).

- A heading "Other names" / "其他名稱", and one short help line: "Used only for search."
- One group per language (in the name order), each with the aliases as removable chips
  ("Remove tāu-ling", a real button) and one text input with an **Add** button. Enter adds.
- A Taigi alias with no Han character shows a small "romanization" / "羅馬字" tag
  (`isRomanization`).
- The page's own Save sends `aliases` with the same mutation, only when it changed. Over a
  limit (section 7.2), Save is off and the line says why.
- A story (`AliasesField.stories.tsx`: empty, three languages, at the limit, read only) and
  its smoke test.

### 15.3 Screenshots the UI PRs need

Phone width (390 px), EN and TW, light; dark mode for the new card and the chips:

| Place | States |
|---|---|
| Settings › Preferences | the new Name language card (both app languages) |
| Pantry list | the same items with Name language `auto` and `nan` (豆奶, 番薯 shown) |
| Item Info tab | the fold open with the Taigi input; Other names with chips in three languages, one romanization tag |
| Tag page, vendor page | Other names, read only as a member (cloud) |
| Search | "tau-ling" finding 豆漿 |
| Onboarding / Add from template | a Taigi row in the list ("豆漿 · Soy Milk · 豆奶") |

## 16. Release order and PR split

The web needs the server first, so two releases (root `CLAUDE.md`, *Workflow*).

| PR | Release | What | Rough size |
|---|---|---|---|
| **S1** server and types: Taigi | A | `NAME_LANGUAGES` + `nan`, `CORE_NAME_LANGUAGES`, the audit of section 6.2 (web behaviour unchanged: the web forms still show EN and TW only), `ctx.clientApiLevel`, the keep rule of section 8 in `namesForWrite` / `unitNamesForWrite` and every update writer, `suggest_names` and `list_missing_names` limited, the MCP line, cloud E2E in `catalog-names-api.spec.ts` (a level 1 write keeps `nan`, a level 2 write clears it) | about 500 lines, half tests |
| **S2** server: aliases | A | migration, `NameAlias` types and inputs, `cleanAliases` (`@p1i/types`), `aliasesForWrite` in 13 writers and 12 imports, field resolvers, E2E API tests | about 700 lines, half tests |
| **W1** web data | B | documents select `aliases { lang value }`, deserializers, Dexie row types, local writers, `newAliases` in the hooks, backups (`aliasBackup.ts`), search reads aliases (`rowNameIncludes`, `rowNameEquals`, `aliasSearchText`), `templateMatch` reads aliases and `nan` names | about 800 lines |
| **W2** web UI | B | the Name language card, `useNameOrder`, `displayNameIn`, the collator choice, the Taigi input in the fold, `AliasesField`, `CLIENT_API_LEVEL` 1 → 2, stories, screenshots, E2E (`catalog-names.spec.ts`, `a11y.spec.ts`) | about 900 lines |
| **T1c** template content | B or later | `TemplateNames`, template `aliases` and `nameSources`, the content rows of 11.2, the content tests (sources, unique match keys), `TAIGI_NAME_SOURCES`, the credit line on the design guide, onboarding and "Add from template" write them | about 300 lines, mostly data |

Order rules:

- S1 and S2 may be one release (A). W1, W2 and T1c need A to be live on Railway first.
- `CLIENT_API_LEVEL` goes to 2 in the PR that first sends `nan` (W2). S1's keep rule must be
  live BEFORE that, or the level means nothing.
- `MIN_CLIENT_API_LEVEL` is not raised by this work.
- T1c depends on T1b (the 61 new 義美 rows, PR in progress) for the vinegar rows.
- One feature PR at a time (root `CLAUDE.md`): S1, then S2, then W1, W2, T1c.

Later (own small designs or plan PRs): the Missing names Taigi view (Q3), AI suggestions
for Taigi and aliases, `aliases` in the MCP reads, Taigi unit names, a per-account sync of
the display setting, the Taigi app locale.

## 17. Tests the plan must run (each must go RED)

| Mutation | Test that must fail |
|---|---|
| `suggestNames.ts` back to `z.enum(NAME_LANGUAGES)` | a `nan` entry is refused |
| `linesOf` back to `NAME_LANGUAGES` for the missing language | a row with `en` and `tw` gives no line |
| remove the level check in `namesForWrite` | a level 1 `names` write keeps the stored `nan` (unit test and cloud E2E) |
| keep `nan` also at level 2 | a level 2 write with no `nan` clears it |
| `mirrorName` order changed to put `nan` first | the mirror of `{ en, tw, nan }` is the EN name |
| `aliasesForWrite` treats absent as clear | an update without `aliases` keeps them |
| `rowNameIncludes` ignores aliases | search "豆奶" finds 豆漿 (fixture: the alias is the ONLY way to match; no name contains the query) |
| `aliasSearchText` without the mark removal | "tau-ling" finds `tāu-ling` |
| `rowNameEquals` ignores aliases | Create is hidden for an alias text |
| `templateMatch` ignores the template `nan` name | a household 番薯 matches Sweet Potato (fixture: no EN or TW name of the household row matches) |
| `useNameOrder` ignores the setting | Name language `nan` shows 豆奶 in a TW app |
| the content test without the source check | a `nan` name without `nameSources.nan` fails |

## 18. Risks and known gaps

- **Sorting** a Taigi name uses the Mandarin Zhuyin collator. Not a Taigi order.
- **Tone numbers** ("tau7-ling1") are not folded in search.
- **Local mode, two tabs** during a service worker update: an old tab's save drops the
  Taigi name in Dexie (section 8). Rare.
- **Screen readers** read a Taigi name as Mandarin (no `lang="nan-TW"` in the first
  version, and no Taigi voice exists in common screen readers).
- **Existing households** get no Taigi names in the first version (11.4).
- **The display setting is per device.** A person with two devices sets it twice.
- **An alias can hide Create.** If two different products share a word (杏仁 is almond and
  apricot kernel), an alias on one hides Create for the other. The person can still type
  another name. Owner question Q4.
- **豆漿 and 豆奶 may be different products** for some people (fresh breakfast-shop soy milk
  against packaged soy milk; note in `imei-names-differ.tsv`). Owner question Q5.

## 19. Open questions for the owner

| # | Question | Recommendation |
|---|---|---|
| Q1 | Code `nan`, shown as "Taigi" in English and "台語" in Chinese. OK? | Yes. `tai` is the code of the Thai language family, and "Taiwanese" alone is unclear next to "Taiwanese Mandarin" |
| Q2 | Is the Name language setting per device (like Language and Theme) or per account? | Per device now: no server change, works in local mode. A per-account sync can come later |
| Q3 | Should existing households get the template's Taigi names and aliases? | Not on their own. Later, an opt-in "Taigi" view in Missing names that proposes them, reviewed like any proposal |
| Q4 | Should an exact alias match hide **Create**, like an exact name match does? | Yes, so 豆奶 does not create a second soy milk. The search list shows the matching row |
| Q5 | Soy Milk: is 豆奶 its Taigi NAME, or only an alias (because some people see 豆奶 and 豆漿 as different products)? | Taigi name 豆奶 (the MOE dictionary gives 豆奶 for 豆漿). The new 義美 rows like 黑豆奶 stay their own rows |
| Q6 | Romanization: Tâi-lô only in the template, or POJ too? | Tâi-lô only (the MOE standard). People can add POJ as their own aliases |

## 20. Sources

- `g0v/moedict-data` README: https://github.com/g0v/moedict-data
- `g0v/moedict-data-twblg` README: https://github.com/g0v/moedict-data-twblg
- `g0v/moedict-webkit` README: https://github.com/g0v/moedict-webkit
- 萌典: https://www.moedict.tw
- ISO 639-3 `nan` (Min Nan Chinese) and ISO 639-2 `tai` (Tai languages): the SIL ISO 639-3
  code tables.
- The research files of 2026-12-14 (session scratchpad, not in the repo):
  `imei-names-differ.tsv`, `imei-names-new.tsv`.
