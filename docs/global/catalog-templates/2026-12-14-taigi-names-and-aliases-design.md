# Taigi names and aliases: design

Date: 2026-12-14. Status: ✅ approved. The owner answered every question on 2026-12-14
(Q1 to Q6, then Q7 to Q11: "#642: Q7-11 as your recommendation"). No question is open.
Plan: [`2026-12-14-taigi-names-and-aliases-plan.md`](2026-12-14-taigi-names-and-aliases-plan.md).
No code yet.

**The Taiwanese Mandarin key in this document.** Sections 1 to 15 write it as `tw`, the key on
`develop` today. The owner chose the full rename of section 16 (Q7, option A) and the key
`huayu` (Q8), so read `tw` as `huayu` in those sections. The plan writes the new key.
Brainstorming log:
[`2026-12-14-brainstorming-taigi-names-and-aliases.md`](2026-12-14-brainstorming-taigi-names-and-aliases.md).

Related designs:

- Catalog names: `docs/features/items/2026-11-28-catalog-name-i18n-design.md`, as built in
  `docs/features/items/2026-12-06-catalog-names-as-built.md`.
- Catalog templates: [`2026-12-10-catalog-templates-design.md`](2026-12-10-catalog-templates-design.md),
  sections 6 (template data, 6.2 the frozen fill copy, 6.3.1 the content guideline, 6.4 `templateMatch`), 8 (Missing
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
| Settings › Preferences | Theme and Language | also **Name language**: "Same as app language" (default), English, 華語, 台語 (four buttons, Q11) |
| Every list, card and title | the name in the app language, else the other one | the name in the picked name language, then the app language, then the others |
| Edit pages (Info tabs of item, vendor, recipe, shelf, tag; the tag type dialog) | one name field, plus an **Other languages** fold with one more language | the fold has two more languages (EN or TW, and Taigi); a new **Other names** field lists aliases per language |
| Search (pantry, shopping, cooking, the entity switcher, Add Item, the assignment lists, Settings lists) | matches every name in every language | also matches every alias. A romanization matches without its tone marks ("tau-ling" finds tāu-ling) |
| Onboarding and "Add from template" | rows get EN and TW names | rows that have a Taigi word get it too, plus the template's aliases |
| Missing names page, AI suggestions | EN and TW | no change in the first version: a missing Taigi name is not listed |
| The app's own texts | EN and TW | no change. A Taigi app locale can come later with the same code |

## 3. What the developer gets

| Where | Today | After |
|---|---|---|
| `packages/types/src/catalogNames.ts` | `NAME_LANGUAGES = ['en', 'tw']`, the same list as the app languages (a type test) | `NAME_LANGUAGES = ['en', 'tw', 'taigi']` and `CORE_NAME_LANGUAGES = ['en', 'tw']`. Every loop must choose one of the two lists on purpose (section 6.2) |
| Aliases | none | `aliases` JSON column on six models; one shared rule, `cleanAliases` (`@p1i/types`), and one server write helper, `aliasesForWrite` |
| Old bundles | an old bundle sends the whole name map; nothing is lost because it knows every language | a `names` write from a client level below 2 keeps the stored `taigi` name (section 8). `CLIENT_API_LEVEL` goes from 1 to 2 |
| Display | `displayName(names, lang)` | also `displayNameIn(names, order)`; `useDisplayName` reads the order from one hook, `useNameOrder()` |
| Search | `namesInclude`, `namesEqual` | `rowNameIncludes` / `rowNameEquals` also read aliases, through one fold (`aliasSearchText`) |
| Cost | | one more list to choose from in every name loop (`NAME_LANGUAGES` or `CORE_NAME_LANGUAGES`). It is worth it: without it, adding `taigi` silently makes every row "missing a Taigi name" and makes every template row need one |

## 4. Terms

| Word | Meaning here |
|---|---|
| Taigi | Taiwanese Hokkien (台語, 臺灣閩南語). Code `taigi` |
| name | the one main name of a row in one language (`names[lang]`) |
| alias | another name of a row in one language. A row can have many. Used for search and matching only |
| romanization | Taigi in Latin letters, Tâi-lô (台羅) in the template, for example `tāu-ling` |
| name order | the order of languages the display tries, for example `taigi, tw, en` |

## 5. The language code

**Decision (owner, 2026-12-14, Q1): the key is `taigi`.** It is the app's own key, like
`en` and `tw`, not an ISO code. The UI shows it as "Taigi" / "台語".

| Option | For | Against | Result |
|---|---|---|---|
| `nan` | ISO 639-3 code, valid in BCP 47 | it means Min Nan Chinese, the whole family. Taigi has grown apart from Min Nan as spoken in China (the same way Taiwanese Mandarin differs from Mandarin in China). `nan` may confuse people in Taiwan and in China, and an AI agent may read it as Chinese Min Nan | rejected (owner) |
| `nan-TW` | the BCP 47 tag of Min Nan as used in Taiwan | still says "Min Nan" first; a hyphen in a map key and in a TypeScript union | rejected |
| `tai` | looks like "Taigi" | ISO 639-2 `tai` is the Tai language family (Thai, Lao). Wrong language | rejected |
| `hok` | looks like "Hokkien" | "Hokkien" also covers Fujian and Southeast Asian Hokkien, so it is not clearly the Taiwanese one. Not an ISO code either | rejected |
| `taigi` | the word people in Taiwan use for the language; clear to a person reading a backup file and to an AI agent; nobody sees the key in the UI; the app already uses its own short keys (`tw` is not a BCP 47 code either) | not a standard code, so a standard tag is still needed in a few places (below) | **chosen** |

**Where a standard tag is needed, and only there:**

| Place | Value | Seen by people? |
|---|---|---|
| the HTML `lang` attribute of a shown Taigi name (later, section 9) | `nan-Hant-TW` | no |
| `Intl` dates, numbers and sorting (`LANGUAGE_LOCALE`, `lib/nameCollator.ts`) | `zh-TW`. `Intl` has no Taigi data; `taigi` would silently fall back to the default locale, often English | no |

Notes:

- **A trap for `Intl`.** `taigi` is 5 letters, so it is a well-formed BCP 47 primary subtag
  (5 to 8 letters). `Intl` will NOT throw on it. It formats in the default locale instead.
  The same trap exists today for `tw` (it is Twi), see the comment in
  `components/global/OfflineBanner/OfflineBanner.tsx`. Always go through `LANGUAGE_LOCALE`.
- **UI label of the language:** "Taigi" in `en.json`, "台語" in `tw.json`, and later "台語" in
  a Taigi locale. Keys `settings.language.languages.taigi` and `common.nameLanguages.taigi`
  (next to the existing `en` and `tw` keys).
- **A future Taigi app locale** uses the same key: `Language` in `language.ts` becomes
  `'en' | 'tw' | 'taigi'`, `locales/taigi.json` is added, and `convertDetectedLanguage` maps
  a browser tag starting with `nan` to `taigi`. `LANGUAGE_LOCALE.taigi` is then `zh-TW` for
  `Intl`, and `nan-Hant-TW` only for the HTML `lang` attribute. The server's `APP_LANGUAGES`
  (`apps/server/src/context.ts`) gains `taigi` at that time. Nothing in this design blocks it.

## 6. Name languages

### 6.1 Data

No migration is needed for a Taigi NAME. The `names`, `packageUnitNames` and
`measurementUnitNames` columns are JSON maps already; a row simply gets a `taigi` key:
`{ "en": "Soy Milk", "tw": "豆漿", "taigi": "豆奶" }`. The GraphQL `names` lists carry a
`{ lang: "taigi", value: "豆奶" }` pair. `NameSuggestion.lang` and
`NameProposalRejection.lang` are plain strings, so they need no change either.

### 6.2 Two lists

```ts
// packages/types/src/catalogNames.ts
/** Every name language, in fallback and mirror order. */
export const NAME_LANGUAGES = ['en', 'tw', 'taigi'] as const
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
| `mapFromPairs` in `apps/server/src/lib/catalogNames.ts` (refuses an unknown code) | `NAME_LANGUAGES` | the server must accept `taigi` |
| `linesOf` in `apps/web/src/lib/missingNames.ts`, `listMissingNames.ts` (MCP) | `CORE_NAME_LANGUAGES` for the MISSING language; `NAME_LANGUAGES` for the existing one | otherwise every row would be missing a Taigi name (section 13). A row with only a Taigi name still gets EN and TW lines |
| `suggestNames.ts` (`z.enum(NAME_LANGUAGES)`) | `CORE_NAME_LANGUAGES` | no AI Taigi in the first version (section 13). **Trap:** it reads the list directly, so it would accept `taigi` the day the list grows |
| `listMissingNames` filter (`z.enum(['en', 'tw'])`, written out in `lib/mcp/server.ts`) | stays `en`, `tw` | same |
| `template.test.ts` ("gives every row both names") and the template types (`names: Required<LocalizedNames>`) | `CORE_NAME_LANGUAGES` | **Trap:** `Required<LocalizedNames>` would force a Taigi name on every template row, and the test would read `row.names.taigi.trim()` of `undefined`. The template type becomes `TemplateNames = Required<Pick<LocalizedNames, CoreNameLanguage>> & { taigi?: string }` |
| `LocalizedNameField` fold (`NAME_LANGUAGES.filter(lang => lang !== language)`) | `NAME_LANGUAGES` for catalog names, `CORE_NAME_LANGUAGES` for the two unit fields | units stay EN and TW in the first version (a `languages` prop) |
| `nameField.ts` `sameNames`, the dirty check | `NAME_LANGUAGES` | a Taigi edit must make Save active |
| `templateSuggestions.ts` `suggestionText` | `NAME_LANGUAGES`, skipping empty ones | "豆漿 · Soy Milk · 豆奶" |
| `trackingUnit.ts`, `trackingUnitFilter.ts`, `UnitSuggestions.tsx`, `TrackingUnitFilterDropdown.tsx`, `applyTemplate.ts`, `templateTagCreate.ts`, `useNameTemplateFill.ts`, `ItemForm.tsx`, `NewItemDialog.tsx`, `catalogNameWrites.ts`, `vendorRename.ts` | decided in the plan, one by one | each must be read; a unit loop is likely `CORE_NAME_LANGUAGES` |
| `apps/web/src/lib/catalogNames.test.ts`: `expectTypeOf<Language>().toEqualTypeOf<NameLanguage>()` | becomes "every app language is a name language" (`Language extends NameLanguage`) | the app languages stay `en`, `tw`; the test returns to equality when a Taigi locale ships |

### 6.3 The rules that do not change, and why

- **The mirror** (`name`, `packageUnit`, `measurementUnit`) stays `mirrorName(map)`, the first
  name in `NAME_LANGUAGES` order. `taigi` is last, so a Taigi name feeds the mirror ONLY when
  the row has no EN and no TW name. That is right: an old bundle reads the mirror, and an
  empty mirror would show nothing. **Never write a map without its mirror** still holds.
- **The "name only" rule** (`namesWithLegacyName`, `nameLanguageOf`) never gives `taigi`.
  `nameLanguageOf` says `tw` for any text with a Han character, and Han Taigi cannot be told
  from Han Mandarin by its characters. So an old bundle or an old backup file that sends
  only `name` sets `tw`. That is the safe answer: those writers never knew Taigi.
- **A Taigi name equal to the TW name is allowed** in a write. The form does not stop it.
  The template stores a Taigi name only when it differs (section 11.2).

### 6.4 The client API level

A web that sends `taigi` needs a server that knows `taigi` (an old server refuses it with
`BAD_USER_INPUT`, reason `UNKNOWN_NAME_LANGUAGE`). That is release order (section 17). The
other direction, an old web bundle and a new server, is section 8.

## 7. Aliases

### 7.1 Shape

```ts
// packages/types/src/catalogNames.ts
/** Other names of a row, per language. Never shown as the main name. */
export type LocalizedAliases = Partial<Record<NameLanguage, string[]>>
```

Stored as one JSON map per row: `{ "taigi": ["tāu-ling", "tāu-ni"], "en": ["soybean milk"] }`.

### 7.2 Rules (`cleanAliases`, `@p1i/types`, shared by web, server and backups)

| Rule | Value |
|---|---|
| languages | `NAME_LANGUAGES`. An unknown code: a direct write refuses (`UNKNOWN_NAME_LANGUAGE`, the existing reason); an import drops it |
| each alias | trimmed, spaces inside folded to one, one line, 1 to 100 code points (the limit of `cleanNameText` in `apps/server/src/lib/nameSuggestions.ts`) |
| per language | at most 10 |
| per row | at most 30 |
| duplicates | inside one language, two aliases equal under `searchText` (NFKC, trim, lower case) keep the first |
| an alias equal to the row's own name in the SAME language | dropped (it adds nothing) |
| an alias equal to the row's name in ANOTHER language | kept (豆奶 can be a `tw` alias and the `taigi` name: some Mandarin speakers say 豆奶 too) |
| order | kept as given. The first alias of a language is not special |
| empty | a language with no alias has no key. `{}` means "no alias" |
| romanization | **not marked.** A `taigi` alias with no Han character (`!/\p{Script=Han}/u.test(text)`) IS a romanization. A helper, `isRomanization(lang, text)`, says so. Tâi-lô and POJ both fit; the template writes Tâi-lô |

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
map: the `taigi` name is gone. The same happens with `useApproveMissingName` (stored map plus
one language) and a cloud backup restore from an old bundle (`bulkUpsert*` with the map).

| Option | For | Against | Result |
|---|---|---|---|
| A. The server keeps, for a write from a client level below 2, every stored language that level does not know | old bundles lose nothing; the new web clears a Taigi name like any other | the update writers must read the stored map for every `names` write, not only for a `name`-only write; the context must carry the level | **chosen** |
| B. Raise `MIN_CLIENT_API_LEVEL` to 2 right after the web release | no server rule | every open old tab sees "Reload" at once; the window between the web release and the raise still loses names | rejected |
| C. Make `names` merge by default, with an explicit clear list | no level needed | changes the meaning of `names` for every client; the new web must send a clear list | rejected |

How A works:

- `CLIENT_API_LEVEL` (`packages/types/src/clientApiLevel.ts`) goes from 1 to 2 ONCE, in the
  first web PR of release B. With the rename of section 16 that is PR R2, and level 2 then
  means both "sends `huayu`" and "keeps `taigi`" (section 16.6). Without the rename it is
  the web PR that first sends `taigi` (W2). Section 17. `MIN_CLIENT_API_LEVEL` stays 0.
- `createGraphQLContext` (`apps/server/src/lib/graphqlContext.ts`) already computes `level`;
  it puts it on the context as `ctx.clientApiLevel`.
- A table in `@p1i/types`: `NAME_LANGUAGE_SINCE_LEVEL = { en: 0, tw: 0, taigi: 2 }` (with the
  rename: `{ en: 0, huayu: 0, taigi: 2 }`; `huayu` is known at every level, only its wire
  name changes, section 16.4).
- `namesForWrite` and `unitNamesForWrite` take the level and the stored map. With `names`
  given and `level < NAME_LANGUAGE_SINCE_LEVEL[lang]`, the stored value of `lang` is kept.
  The imports pass `stored` already (`import.resolver.ts`); the update writers must read it.
- `applyNames` reads the stored map and adds one language, so it keeps `taigi` already.
- `/mcp` writes no catalog row, so it needs nothing.
- `aliases` needs nothing: an old bundle never sends the field.

Local mode has the same problem only when an old tab and a new tab of the same browser are
open during a service worker update. That is rare; it is a known gap (section 19).

## 9. The display setting

| Question | Answer |
|---|---|
| Where it lives | **per device** (owner decision Q2, 2026-12-14: "per device for now"), in `localStorage`, key `name-language`, like the app language (`i18n-language`) and the theme. Both modes. No server change |
| Values | `auto` (default: "Same as app language"), `en`, `tw`, `taigi` |
| Where it is set | Settings › Preferences (`PreferencesPanel`), a **Name language** card under the Language card, same look (`LanguageCard`). **Four buttons** (owner, Q11): Same as app language, English, 華語, 台語. No "More languages" dropdown, though `LanguageCard`'s rule puts a third language there: the labels are short, and this card exists for Taigi. The W2 screenshots check the fit at 390 px |
| Order | `nameOrder(pref, appLanguage)`: `auto` → app language, then the rest of `NAME_LANGUAGES`; a picked language → that language, then the app language, then the rest. Examples: `taigi` in a TW app → `taigi, tw, en`; `taigi` in an EN app → `taigi, en, tw`; `tw` in an EN app → `tw, en, taigi` |

Code changes:

- `@p1i/types`: `displayNameIn(names, order)`. `displayName(names, lang)` stays (the server
  and the MCP use it) and becomes `displayNameIn(names, [lang, ...NAME_LANGUAGES])`.
- `hooks/useNameOrder.ts` (new): reads the setting (try/catch around `localStorage`) and
  `useAppLanguage()`, returns the order. It writes nothing (the lesson of
  `useDisplayName.ts`: a display hook must never save a language).
- `useDisplayName()` and `useUnitName()` call `displayNameIn(…, useNameOrder())`. Units
  have no Taigi name in the first version, so for units the order simply skips `taigi`.
- **Sorting** (`compareNames`, `lib/nameCollator.ts`) uses the collator of the FIRST
  language of the order: `taigi` uses the TW collator (`zh-TW-u-co-zhuyin`). `Intl` has no
  Taigi collation; Zhuyin order of Han Taigi words is not a Taigi order, but it groups the
  same characters. Known gap.
- Lib functions that take a `language` for names today (`sortItems`, `deriveFilterAxes`,
  `detectConflicts`, `sortTagsByName`, …) take the order instead, or a `NameLanguage`
  that is the first of the order. The plan picks one and lets `tsc` find every caller.
- `lang` attribute: a shown Taigi name gets `lang="nan-Hant-TW"` only where a screen reader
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
  names include its `taigi` name).
- So a household item "番薯" matches the template Sweet Potato (地瓜) through the template's
  `taigi` name, and "金瓜" matches Pumpkin.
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
  taigi?: string
}

export interface TemplateItem {          // the same for TemplateTag, TemplateTagType, TemplateVendor
  names: TemplateNames
  /** Other names per language. A `taigi` romanization is Tâi-lô. */
  aliases?: LocalizedAliases
  /** Where the Taigi name and the Taigi aliases were checked (section 12). */
  nameSources?: { taigi?: string }
  // … the other fields stay …
}
```

### 11.2 Content rules

- A Taigi name only where the Taigi word differs from the TW name. Same Han text (烏醋 /
  烏醋) → no `taigi` name; the display falls back to `tw`, which is the same text.
- Every Taigi name has its Tâi-lô romanization as a `taigi` alias.
- **No guesses** (the rule of design 6.3): every `taigi` name and `taigi` alias has a
  `nameSources.taigi` URL of the dictionary entry where it was checked (section 12). A content
  test fails on a `taigi` value without one.
- Aliases in `en` and `tw` are words people really use (for example `en: ['soybean milk']`,
  `tw: ['豆奶']`), not spelling mistakes.
- First content, from the research files (Q5 and Q6 answered; each word is checked again in the content PR):

| Row | `taigi` name | `taigi` aliases | Source note |
|---|---|---|---|
| `soy-milk` (豆漿) | 豆奶 | tāu-ling, tāu-ni | MOE Taiwanese dictionary gives 豆奶 for Mandarin 豆漿 |
| `sweet-potato` (地瓜) | 番薯 | han-tsî | MOE gives 番薯 for 地瓜 |
| `pumpkin` (南瓜) | 金瓜 | kim-kue | MOE gives 金瓜 for 南瓜 |
| `eggs` (雞蛋) | 雞卵 | ke-nn̄g | MOE gives 雞卵 for 雞蛋 |
| Rice Vinegar, Black Vinegar (T1b rows: 米醋, 烏醋) | none (same Han text) | 米酢, 烏酢 (the 義美 writing), and the Tâi-lô reading | MOE writes 醋 (tshòo). Each reading is checked in the content PR |

The romanizations above come from the research notes in `imei-names-differ.tsv`. The
content PR checks each one again against the dictionary and records the entry URL.

### 11.3 The v1 names (design 6.2 and 6.3.1)

Since 2026-12-14 the template may change or remove any row, also a v1 row (owner decision,
catalog templates design 6.3.1). So a v1 row may get a `taigi` name, aliases, or a new TW
name. The frozen fill (`catalogNameFillPairs.ts`, `catalogNameFillSql()`, Dexie v23
`fillMissingName`) stays EN and TW only and is never changed: it is migration data.
(Until 2026-12-14 the rule was "never change the names of today's 85 items in place", and
`template.test.ts` checked the `en | tw` pairs.)

### 11.4 What a household gets from the template

| Case | First version |
|---|---|
| A new row from onboarding or "Add from template" | gets every template name (`en`, `tw`, and `taigi` when there is one) and the template aliases. Local: the local writers. Cloud: the bulk imports (`names` and the new `aliases` input) |
| An existing household row that matches a template row | **nothing changes** (design 6.4: its names are never changed). No Taigi name, no alias is added on its own |
| An existing row, later | a later PR may add an opt-in "Taigi" view to Missing names that proposes the template's `taigi` name, and an "Add template aliases" choice in "Add from template". Owner decision Q3: no automatic fill; an opt-in review later |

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
- Record, for each Taigi word, the entry URL where it was checked (`nameSources.taigi`).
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
| Missing names page (`lib/missingNames.ts`, `useMissingNames`) | a missing Taigi name does NOT count. The missing language is one of `CORE_NAME_LANGUAGES`. A Taigi name CAN be the existing name a proposal is built from | an opt-in "Taigi" filter that lists rows with no Taigi name and proposes the template's `taigi` name (Q3) |
| Sidebar count | unchanged (no Taigi) | – |
| `suggest_names` (MCP) | `lang` is `en` or `tw` only. A `taigi` entry is refused by the schema (`z.enum(CORE_NAME_LANGUAGES)`) | Taigi names, when the owner wants AI to suggest them; aliases need a new `field` value (`aliases`) in `NameSuggestion` |
| `list_missing_names` (MCP) | `en` or `tw` | same as above |
| `applyNames` | accepts any `NAME_LANGUAGES` code (it is a manager's write from the web; the web does not send `taigi` in the first version) | – |
| MCP reads | item, tag and vendor answers already carry every `names` pair, so a `taigi` pair appears as soon as a row has one. `aliases` is not added to the MCP documents yet | add `aliases` to the documents |
| `SERVER_INSTRUCTIONS` (`lib/mcp/server.ts`) | one new line, checked by `server.test.ts`: "A name with lang "taigi" is Taigi (Taiwanese Hokkien) written in Han characters. Suggest names only for en and tw." The existing line "Suggest names for either language that is empty" stays true because the tool takes only `en` and `tw` | a line about aliases when the MCP shows them |

## 14. Backups and local mode

### 14.1 Backup files (`lib/catalogNameBackup.ts`, a new `lib/aliasBackup.ts`)

| Case | Rule |
|---|---|
| export (both modes) | `names` holds `taigi` like any key; each catalog row gets an `aliases` map (`{}` for none) |
| import of a new file (both modes) | `names` as today; `aliases` through `cleanAliases`; a dropped alias is counted on the import card, like a dropped link (`lib/linkBackup.ts`). Cloud: the `aliases` field of the six bulk import inputs |
| import of an old file (no `aliases` key) | a new row gets `{}`; on `replace` the stored aliases stay (the rule of a file without `description`) |
| a new file read by an OLD app | the old app drops `taigi` (`normaliseNames`) and ignores `aliases`. Data is lost in that app only; the file is fine |
| a cloud restore from an OLD bundle | the old bundle sends maps without `taigi`; the server keeps the stored `taigi` (section 8, level below 2) |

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
example 豆奶" (`settings.names.taigiPlaceholder`); the romanization goes in Other names.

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
| Pantry list | the same items with Name language `auto` and `taigi` (豆奶, 番薯 shown) |
| Item Info tab | the fold open with the Taigi input; Other names with chips in three languages, one romanization tag |
| Tag page, vendor page | Other names, read only as a member (cloud) |
| Search | "tau-ling" finding 豆漿 |
| Onboarding / Add from template | a Taigi row in the list ("豆漿 · Soy Milk · 豆奶") |

## 16. Rename the key `tw` (Taiwanese Mandarin)

**Owner request, 2026-12-14:** "can we rename `tw` so that it represents Taiwanese Mandarin
instead of Taiwanese? as there are multiple national languages in Taiwan."

Status: **decided** (owner, 2026-12-14, Q7 to Q10: "as your recommendation"). Full rename
(option A of 16.8), before Taigi, to the key `huayu`, with the labels of 16.3.

### 16.1 Why

- Today `tw` is the key of Taiwanese Mandarin in names, in the app language, in the API and
  in backups. It reads as "Taiwan", but Taiwan has several national languages (華語, 台語,
  客語, the Indigenous languages, Taiwan Sign Language). Next to `taigi`, a key that reads as
  "Taiwan" is unclear.
- `tw` is also the ISO 639-1 code of Twi. Passing it to `Intl` silently formats in English
  (the comment in `components/global/OfflineBanner/OfflineBanner.tsx` says so).

### 16.2 The new key

| Option | For | Against | Result |
|---|---|---|---|
| `huayu` | 華語 is the word Taiwan's Ministry of Education uses for Mandarin (華語文, 華語文能力測驗). It names a language, not a country or a script. It sits well next to `taigi` and a later `hakka` (客語). Same style as `taigi`: a word people in Taiwan say, written in Latin letters | not a standard code (same as `taigi`); people outside Taiwan may not know the word | **chosen** (owner, Q8) |
| `mandarin` | clear English word | does not say "Taiwan": Mandarin in China uses other words (菠蘿 for 鳳梨) and simplified characters; a later Mainland Mandarin row would need another key. Longer | rejected |
| `zh-TW` | the usual BCP 47 tag, works in `Intl` as is | reads as "Chinese (Taiwan)", which the owner may not want; it does not say which Chinese language (Taigi and Hakka are also "Chinese languages" in Taiwan); a hyphen in a map key and a TypeScript union | rejected as a key; kept as the hidden `Intl` tag |
| `zh-Hant-TW` / `cmn-Hant-TW` | exact BCP 47 tags | long, hyphens, `cmn` is unknown to most people | rejected as a key; `zh-Hant-TW` kept as the hidden `lang` tag |
| `guoyu` (國語) | an old common word | "national language" is exactly what the owner's request rejects: since the 2019 National Languages Development Act (國家語言發展法) all of Taiwan's languages are national languages | rejected |
| `hua` | short | not a word people use alone; unclear to an AI agent | rejected |

**Hidden standard tags** (people never see them), the same rule as `taigi`:

| Place | Value |
|---|---|
| `Intl` (`LANGUAGE_LOCALE.huayu`, the collator in `lib/nameCollator.ts`) | `zh-TW` (as today), `zh-TW-u-co-zhuyin` for sorting |
| an HTML `lang` attribute, if one is ever set (today `index.html` says `lang="en"` and nothing changes it) | `zh-Hant-TW` |

**`Intl` trap:** like `taigi`, `huayu` is 5 letters, a well-formed BCP 47 subtag. `Intl`
does not throw on it; it formats in the default locale. Always map through
`LANGUAGE_LOCALE`.

### 16.3 The labels people see

Today the same language has three different labels (read from the locale files):

| Key | Where it shows | EN today | TW today |
|---|---|---|---|
| `settings.language.nativeNames.tw` | the app language buttons (`LanguageCard`) | 正體中文 | 正體中文 |
| `settings.language.languages.tw` | "Auto (detected: …)" line in `LanguageCard`, `OnboardingWelcome` | Taiwanese Mandarin | 正體中文 |
| `common.nameLanguages.tw` | name field labels in the **Other languages** fold (`LocalizedNameField`), `NameProposals` | Traditional Chinese | 繁體中文 |
| `missingNames.filter.missingTw` | the Missing names language filter | Missing TW | 缺少中文 |

"Traditional Chinese" / 繁體中文 / 正體中文 name a SCRIPT, not a language. Once Taigi names
exist, they are written in the same script, so the label stops telling the two apart.

**The new labels** (owner, Q9 and Q10; one meaning everywhere):

| New key | EN | TW |
|---|---|---|
| `settings.language.nativeNames.huayu` | 華語 | 華語 |
| `settings.language.languages.huayu` | Taiwanese Mandarin | 華語 |
| `common.nameLanguages.huayu` | Taiwanese Mandarin | 華語 |
| `missingNames.filter.missingHuayu` | Missing Mandarin | 缺少華語 |

The labels change in R1, together with the key. The label change moves 61 lines of web
tests that look up "Traditional Chinese" or 繁體中文, and 12 lines in `e2e/` that look up
繁體中文, 正體中文 or "Traditional Chinese" (counted with `git grep` at `87c3a136`; count
again when R1 starts). The app language button says 華語 (owner, Q9).

### 16.4 Where the key `tw` lives

Counted on `develop` at `87c3a136` with
`git grep -P "(['\"\`]tw['\"\`]|\btw\s*:|\[.tw.\]|\.tw\b(?![./-])|\btw\b(?=[,}\s]*\}))"` in
`apps`, `packages` and `e2e`, without `*.md`. **2,083 lines in 251 files.** Of these,
**1,491 lines in 191 files are tests, stories or E2E** (web 1,028, server 326, `e2e/` 148
in 14 spec files). The pattern also finds a few `tw:` words that are not the key; the
numbers are a size, not an exact list.

| # | Place | Today | How it moves |
|---|---|---|---|
| 1 | `NAME_LANGUAGES`, `NameLanguage`, `nameLanguageOf` (returns `'tw'` for Han text), `normaliseNames`, `fromNamePairs` (`packages/types/src/catalogNames.ts`) | `['en', 'tw']` | `['en', 'huayu']` (with Taigi: `['en', 'huayu', 'taigi']`). `normaliseNames` and `fromNamePairs` READ the old key forever: `huayu ?? tw` (`LEGACY_NAME_KEYS = { tw: 'huayu' }`). A map with both keys keeps `huayu` |
| 2 | `Language`, `LanguagePreference`, `LANGUAGE_LOCALE`, `resolveLanguageFromStorage`, `detectBrowserLanguage`, `convertDetectedLanguage` (`apps/web/src/lib/language.ts`), `getInitialPreference` (`hooks/useLanguage.ts`) | `'en' \| 'tw'` | `'en' \| 'huayu'`. Each reader of a stored value maps `'tw'` to `'huayu'` forever. **Trap:** `getInitialPreference` today accepts only `'en'` or `'tw'`; without the map, a person who picked 正體中文 on an English browser silently falls back to "Auto" and sees English |
| 3 | i18n: `locales/tw.json`, `resources.tw` and `supportedLngs` (`i18n/index.ts`), keys `*.tw` and `missingTw` in both locale files, Storybook's toolbar (`.storybook/preview.tsx`) | `tw` | file `locales/huayu.json`, code `huayu`, the keys of 16.3. `locales.test.ts` compares key sets, so both files move together |
| 4 | the stored app language (`localStorage` key `i18n-language`, value `tw`) | `tw` | read both values forever; write `huayu` only when the person changes it. The plan checks whether the i18next language detector writes the value back on its own (its `caches` option) |
| 5 | the `x-app-language` header and socket `language` param (`appLanguageFrom`, `APP_LANGUAGES` in `apps/server/src/context.ts`; `lib/wsServer.ts`; `apollo/client.ts`), used to name the first household and location (`lib/household.ts`: `'tw'` gives 的家 / 住家) | `en`, `tw` | the server accepts `tw` AND `huayu` forever (old bundles send `tw`). The web sends `tw` until release B, then `huayu` |
| 6 | the 8 name maps on 6 models: `names` on `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf`; `packageUnitNames`, `measurementUnitNames` on `Item` | JSON key `tw` | migration in release B (16.5) |
| 7 | 2 more name maps: `Nutrient.names`, `Effect.names` (own rows, no mirror) | JSON key `tw` | the same migration |
| 8 | `ReferenceOverride.data` (`names` inside the replaced fields) | nested key `tw` | the same migration (`data->'names'`). **Trap:** `referenceOverrideForWrite` does not store a field equal to the built-in value; the comparison must normalise both sides, or an old `tw` map never equals the built-in `huayu` map |
| 9 | `InventoryLog.logParams` (a names map snapshot since catalog names PR 3, read in `lib/inventoryLogDisplay.ts`) and Dexie `inventoryLogs` | nested key `tw` | **not migrated.** History rows, many of them, read only. The tolerant read of row 1 shows them. Same for any other old JSON snapshot |
| 10 | `NameSuggestion.lang`, `NameProposalRejection.lang` (plain strings, part of the unique keys `(<target>, field, lang, pendingSlot)` and `(<target>, field, lang, text)`) | `tw` | the same migration, `UPDATE … SET lang = 'huayu' WHERE lang = 'tw'` |
| 11 | GraphQL `LocalizedName.lang`, `NameSuggestion.lang` and the `lang` of rejected proposals, every `LocalizedNameInput`, `applyNames` fills, `rejectNameProposals` (`schema.graphql` documents `en`, `tw`; `mapFromPairs` refuses an unknown code with `UNKNOWN_NAME_LANGUAGE`; `nameSuggestion.resolver.ts` checks `isNameLanguage`) | `tw` | input: `tw` and `huayu` both accepted (both mean Taiwanese Mandarin; a list with both keeps `huayu`). Output: by client level (16.5) |
| 12 | built-in nutrients and effects (`packages/types/src/reference/`: `nutrients.ts`, `effects.ts`, `nutrientEffects.ts`, `types.ts`; 117 lines): names AND descriptions `{ en, tw }`; `nutrient.resolver.ts` builds `{ lang: 'tw' }` pairs; `lib/reference.ts` reads `value.tw` | code | rename in code. **No `rev` bump:** the text did not change, only the key. `lib/reference.ts` reads both keys (row 8) |
| 13 | template data (`apps/web/src/data/template/`: `items/produce.ts`, `items/food.ts`, `items/personalCare.ts`, `items/household.ts`, `tags.ts`, `vendors.ts`, `emergencySources.ts`; about 208 lines) and the unit table `apps/web/src/data/units.ts` (44 lines) | `{ en, tw }` | rename in code, by a script, in the same PR. The template's `TemplateNames` type follows |
| 14 | the v1 frozen names: `data/catalogNameFillPairs.ts` (`FrozenPair = [en, tw]`), `lib/catalogNameFill.ts` (`FillPair`, `catalogNameFillSql()`), Dexie v23 `fillMissingName` | `tw` | `FrozenPair` keeps its order; only the label changes. **Trap:** `catalogNameFill.test.ts`, "prints every list exactly as the catalog names migration holds it", compares the printed SQL (`columns en, tw`) with the COMMITTED migration `20261130000000_add_catalog_names`. That migration never changes, so `catalogNameFillSql()` keeps printing `tw`. Dexie v23 still writes `tw` (an upgrade function is history); v28 renames it after |
| 15 | Dexie (local mode): the same maps as rows 6 to 8 in `items`, `tags`, `tagTypes`, `vendors`, `recipes`, `shelves`, `nutrients`, `effects`, `referenceOverrides`; and the `lang` of `nameProposalRejections` (Dexie v27 since PR M2b, part of the unique index `[kind+targetId+field+lang+text]`) | `tw` | a new Dexie version (**v28**: v27 is taken by PR M2b; use the next free one when R1 starts) with an upgrade that renames the key and the `lang` value. Forward-only (`apps/web/src/db/CLAUDE.md`). A fresh database runs no upgrade and has no old data, so `on('populate')` needs nothing. The upgrade must accept a map that already has `huayu` |
| 16 | backup files (`lib/catalogNameBackup.ts`, `lib/importData.ts`, `lib/nutrientBackup.ts`) | write and read `tw` | write `huayu`; read `tw` FOREVER (row 1 does it). A file written after the rename and read by an OLD app loses its Mandarin names in that app (16.9) |
| 17 | the Apollo cache saved in `Player1InventoryCloudCache` (`apollo/cacheDb.ts`, `version(1)`, no data version) | answers with `lang: "tw"` | nothing to migrate: the new web reads `tw` pairs through `fromNamePairs` (row 1). The next fetch replaces them |
| 18 | the tracking unit filter in the URL (`trackingUnitParam`, `lib/trackingUnitFilter.ts`: `unit=en:g\|tw:克`) and saved links | `tw` | the parser reads `tw` forever (bookmarks); the writer writes `huayu` |
| 19 | the language filter of Missing names (`routes/settings/household/names.tsx`: `['all', 'tw', 'en']`, component state, not the URL) | `tw` | rename in code |
| 20 | the MCP: `list_missing_names` (`z.enum(['en', 'tw'])` in `lib/mcp/server.ts`), `suggest_names` (`z.enum(NAME_LANGUAGES)`), `lib/mcp/nutrientShapes.ts` (`{ en, tw }`), the tool texts ("names in English and Chinese (Taiwan)"), `SERVER_INSTRUCTIONS` ("For tw, use the words people use in Taiwan…", "tw when only en is set…"), the public guide `apps/design/src/content/docs/guides/mcp.mdx` | `tw` | inputs accept `tw` AND `huayu` for a long time (an agent's saved prompt may say `tw`). Answers use `huayu`. **Trap:** the MCP read tools go through `runQuery`, whose context has NO client level, so it counts as level 0 and would get the OLD key. `mcpContext` must set the level to the current `CLIENT_API_LEVEL`. `SERVER_INSTRUCTIONS` says once: "huayu is Taiwanese Mandarin (華語) in Traditional Chinese characters; the old key tw means the same". `server.test.ts` checks the sentences |
| 21 | small web uses: `lib/nameCollator.ts` (collator per language), `lib/locationSort.ts`, `hooks/useLocationSort.ts`, `lib/missingNames.ts` (`missing === 'tw'`), `lib/referenceView.ts`, `lib/inventoryLogDisplay.ts` (`getFixedT('tw')`, `language === 'tw'`), `components/notes/NotesDeletedToo` (no space between Chinese sentences), `db/operations.ts` (`TW_SEED_DATA`), `lib/catalogNameWrites.ts`, `TrackingUnitFilterDropdown`, `activitySentence.ts`, `OfflineBanner` | `tw` | rename in code; `tsc` finds each one once the types change |
| 22 | server scripts: `apps/server/scripts/vendorRename.ts` (+ its test), `scripts/verify-migration.ts` | `tw` | `vendorRename.ts` reads stored maps: rename, and read both keys. `verify-migration.ts` keeps the old migrations as they are and GETS a block for the new migration (it is the one place that runs migrations against real Postgres) |
| 23 | the committed migration `20261130000000_add_catalog_names` and its comments; `schema.prisma` comments (`{ "en": "Milk", "tw": "牛奶" }`) | `tw` | the migration never changes. The `schema.prisma` comments change |
| 24 | E2E (14 spec files, 148 lines: most in `mcp-suggestions-api.spec.ts` 42, `catalog-names.spec.ts` 31, `catalog-names-api.spec.ts` 16, `mcp-suggestions.spec.ts` 15, `import-export-cloud.spec.ts` 10) | `tw` | rename; `catalog-names-api.spec.ts` gets the level tests of 16.5 |
| 25 | docs: root `CLAUDE.md`, `apps/web/src/db/CLAUDE.md`, `apps/web/src/hooks/CLAUDE.md`, `apps/web/src/components/CLAUDE.md`, `apps/web/src/i18n/CLAUDE.md`, the design guide (`patterns/forms.mdx`, `guides/mcp.mdx`) | `tw` | current docs change. Historical design docs and plans do NOT change (the repo rule for renames) |

### 16.5 The compatibility plan

**The rule in one line:** every reader accepts both keys forever; every writer writes
`huayu`; the wire speaks `tw` to a client below level 2; the database is renamed one release
AFTER the server learned to read both.

**On the wire (GraphQL).**

| Direction | Client level below 2 (old web bundle) | Client level 2 or more (new web) | MCP |
|---|---|---|---|
| input (`lang` in any name list or name input) | `tw` and `huayu` both mean Taiwanese Mandarin | the same | the same (the zod enums accept both) |
| output (`LocalizedName.lang`, `NameSuggestion.lang`, rejected proposals, nutrient and effect names and descriptions) | `tw` | `huayu` | `huayu` (the MCP context sets the current level) |

- One server helper writes every output code: `wireNameLanguage(lang, ctx.clientApiLevel)`.
  It is the twin of the Taigi keep rule (section 8), which also reads
  `ctx.clientApiLevel`. Every resolver that answers a `lang` uses it; a grep test fails on a
  `lang: 'huayu'` or `lang: 'tw'` written straight into a resolver answer.
- `ctx.clientApiLevel` already exists as `level` in `createGraphQLContext`
  (`lib/graphqlContext.ts`); the socket has it in `connectionParams.clientApiLevel`. Live
  events carry no names, so the socket needs no mapping.
- A list with both `tw` and `huayu` keeps `huayu` (no refusal: an old backup restored by a
  new bundle must not fail).

**In the database (Postgres): two steps, never one.**

The trap: Railway runs `prisma migrate deploy` and starts the new server while the OLD
server still answers for a short time. If the migration renamed the keys in the same release
that taught the server the new key, the old server would read a map with `huayu` only. Its
`normaliseNames` drops an unknown key, so it would show no Mandarin name, and every
read-modify-write it does (`applyNames`, the `name`-only writes that read the stored map, the
imports with `replace`) would write the map back WITHOUT the Mandarin name. That is data
loss. So:

| Step | Release | Server code | Stored key | The old server in the deploy window |
|---|---|---|---|---|
| R1 | A | reads `tw` and `huayu`; WRITES `tw` (a storage-boundary map in `namesForWrite`, `unitNamesForWrite`, `referenceOverrideForWrite` and the two `lang` writers); answers by level | `tw` | the release before A: knows only `tw`, and `tw` is what is stored. Safe |
| R3 | B (or any later one) | reads both; writes `huayu`; the storage-boundary map is removed | migration renames `tw` to `huayu` in rows 6, 7, 8 and 10 | release A's server: reads both, so a renamed row is fine. Its writes in the window store `tw`, which the new server reads. Safe |
| R4 | later (optional) | stops answering `tw` | a second sweep of the same migration for rows written with `tw` in the R3 window | — |

The R3 migration (`<date>_rename_tw_to_huayu`):

- For each of the 10 maps of rows 6 and 7:
  `UPDATE "Item" SET names = (names - 'tw') || jsonb_build_object('huayu', names->'tw') WHERE names ? 'tw' AND NOT names ? 'huayu'`
  (the columns are `jsonb`; the plan checks the column type first). A row with BOTH keys
  (written in a window) only drops `tw`.
- `ReferenceOverride.data`: the same on `data->'names'` with `jsonb_set`.
- `NameSuggestion` and `NameProposalRejection`: `UPDATE … SET lang = 'huayu' WHERE lang = 'tw'`.
  Before that, delete a `tw` PENDING `NameSuggestion` whose slot already has a `huayu`
  pending row (the `pendingSlot` key allows one), and a `tw` row whose `huayu` twin has the
  same text (the `text` key). In R3 itself no `huayu` row can exist yet (R1 stored `tw`),
  so these deletes are for the R4 sweep; the same SQL runs both times.
- A guard at the end, like the catalog names migration: fail when a row still has `tw`.
- No mirror change: the `name`, `packageUnit` and `measurementUnit` columns hold text, not keys.
- `verify-migration.ts` runs it against real Postgres (row 22).
- **Until R4 runs, the server's `NameSuggestion` slot reads ask `lang IN ('huayu', 'tw')`**, so a
  `tw` pending row written in the R3 window is still found and replaced, not doubled.

**In the browser.**

| Part | Plan |
|---|---|
| Dexie | a new version renames the key in every map of row 15, in R1 (release A). Local data is one process. Dexie's default `versionchange` handling closes an older tab's connection when a new tab opens the new version, so no old code writes `tw` after it (the plan checks the app does not change that handling). `inventoryLogs` is not touched (row 9) |
| `localStorage` `i18n-language` | read `tw` and `huayu` forever |
| URL `unit=` | read `tw` forever |
| Apollo cache | nothing: row 17 |
| what the web SENDS | R1 (release A): still `tw` (`x-app-language`, every `lang`), because the release-A web may reach the OLD server before Railway is done. R2 (release B): `huayu`, with `CLIENT_API_LEVEL` 2 |

**When can `tw` be dropped?**

| Where `tw` is still read | Drop it? |
|---|---|
| server answers `tw` to level below 2 | in R4, after `MIN_CLIENT_API_LEVEL` is raised to 2 in a LATER release than B, and after the hourly `client-api-level … level=…` lines show no level 0 or 1 (root `CLAUDE.md`, *The client API level*) |
| server accepts `tw` in GraphQL input | in R4, for the same reason |
| `x-app-language: tw` | keep; one line |
| MCP inputs | keep for a long time; cheap, and agents keep old prompts |
| backup files, `localStorage`, URL `unit=`, old `logParams` snapshots | **never.** Old files and old history rows exist forever. The read rule lives in one place (`normaliseNames` / `fromNamePairs`), so keeping it costs nothing |

### 16.6 Where it goes in the PR order, and one level for both

**Decision (owner, Q7): rename BEFORE Taigi.** What the code shows:

- **One client level covers both.** After S1, `NAME_LANGUAGES` in `@p1i/types` holds
  `taigi`, and the web takes `fromNamePairs` and `normaliseNames` from there. So the first
  web bundle of release B already KEEPS a stored `taigi` name, even before W2 shows it. That
  bundle is also the one that first sends `huayu` (R2). So level 2 means "speaks `huayu` and
  keeps `taigi`", and the server's level table is
  `{ en: 0, huayu: 0, taigi: 2 }` for the keep rule plus `huayu` → `tw` on the wire below 2.
  **One bump, one window, one future raise of `MIN_CLIENT_API_LEVEL`.** R2 must prove it with
  a test: a level 2 save from the R2 bundle keeps a stored `taigi` name. If that test cannot
  pass in R2 (a write path builds its map from `CORE_NAME_LANGUAGES`), the bump moves to the
  last of R2, W1, W2 in release B, and R2 keeps sending `tw` until then.
- **Taigi code is written once.** Every name loop that S1, S2, W1, W2 and T1c touch (section
  6.2 lists about 20 places) would otherwise be written with `tw` and changed again.
  The template content of T1c and the Taigi tests would be written with `tw` too.
- **The rename and Taigi need the same server piece**, `ctx.clientApiLevel`. R1 adds it; S1
  uses it.
- **It does not add a release.** R1 rides in release A with S1 and S2 (server first). R2 and
  R3 ride in release B with W1, W2 and T1c. Only R4 is a later, optional release.
- **What it costs:** R1 is a large PR and goes first, so S1 starts later (section 16.7).

Against (accepted by the owner): the rename delays Taigi names on screen by one large PR.
The labels-only option (16.8) had no delay; it was rejected.

### 16.7 Cost

| PR | Release | What | Rough size |
|---|---|---|---|
| **R1** rename in code, wire-compatible | A | the key in `@p1i/types`, the server, the web, the template and reference data, the i18n files and keys, the labels of 16.3, Dexie version, `ctx.clientApiLevel`, `wireNameLanguage`, input accepts both, the storage-boundary map (server still stores `tw`), the web still sends `tw`, MCP (level, inputs, instructions), docs | about 2,100 changed lines in about 250 files; about 1,500 of them in tests and E2E. Mostly a scripted rename, so the review is of about 300 lines of new rules plus the script. One PR: `@p1i/types` is shared, so the server and the web cannot be renamed apart without the build breaking. The full gate runs |
| **R2** web speaks `huayu` | B (first web PR) | the web sends `huayu` (`lang`, `x-app-language`), `CLIENT_API_LEVEL` 1 → 2 (shared with Taigi), E2E: an old-level request still gets `tw`, a level 2 one `huayu` | about 150 lines |
| **R3** store `huayu` | B (after R2, any order with W1) | the migration of 16.5, the boundary map removed, the `lang IN` reads, `verify-migration.ts`, E2E readback | about 300 lines, half tests and SQL |
| **R4** drop `tw` on the wire | a later release, optional | raise `MIN_CLIENT_API_LEVEL` to 2 (its own release first), remove the level branch of `wireNameLanguage`, the sweep migration | about 150 lines |

**Extra PRs: 3 (R1 to R3), plus 1 optional later (R4). Extra releases: 0** (R1 rides in A,
R2 and R3 in B); R4 needs one or two later releases, but only to delete old code.

**Is it much riskier than it looks?** Not if the two-step storage rule (16.5) is kept. The
real risks, each with its guard:

| Risk | Guard |
|---|---|
| the old server drops renamed keys in the deploy window | the two-step storage (R1 stores `tw`, R3 renames) |
| an old bundle reads `huayu` it does not know, so it shows English and its next save deletes the Mandarin name | answers by level (`tw` below 2) |
| the MCP gets the old key, because it has no level | `mcpContext` sets the level; a test |
| a person's chosen app language resets to Auto | `getInitialPreference` and `resolveLanguageFromStorage` read `tw`; a test |
| the frozen-name SQL test breaks | `catalogNameFillSql()` keeps printing `tw` (row 14) |
| an AI agent or an old backup sends `tw` | every input accepts it |
| a household version stops matching its built-in row | normalise both sides (row 8) |

### 16.8 The cheaper option: keep the key, change the labels

| | A. Full rename (16.4 to 16.7): **chosen** (owner, Q7) | B. Labels and docs only: **rejected** |
|---|---|---|
| What changes | the key everywhere, plus the labels | the labels of 16.3, the MCP texts, `SERVER_INSTRUCTIONS` ("tw means Taiwanese Mandarin, 華語"), and the comments and docs that explain `tw`. The key stays `tw` |
| Size now | R1 to R3 (about 2,550 lines, 3 PRs), R4 later | one web PR, about 120 lines (the labels and 73 test and E2E lines) plus a docs and MCP text change |
| Taigi delay | one large PR | none |
| Cost later | none for this key | `tw` keeps reading as "Taiwan" for every coder, AI agent and backup reader; it stays the ISO code of Twi; `hakka` next to `tw` looks odd. A rename later costs MORE: more template rows, more stored maps, more tests, and the same compatibility work |
| Risk | the guards of 16.7 | none |

A middle option, "rename on the wire but keep `tw` in the database forever", is rejected:
it keeps the storage-boundary map of R1 for good, so server code and stored data would use
two keys forever.

**Decision (owner, Q7): A, the full rename, before Taigi.** B is rejected, and why: it
leaves `tw` reading as "Taiwan" for every coder, AI agent and backup reader, and it keeps the
ISO code of Twi. A rename later would cost more (more template rows with Taigi, more stored
maps, more tests), with the same compatibility work. The labels of B are part of A (R1).

### 16.9 Known gaps of the rename

- A backup file written after R1 and imported by a web bundle from BEFORE R1 loses its
  Mandarin names in that old app (it drops the unknown key). The file itself is fine. Old
  bundles exist only for a short time after a deploy.
- Rows written with `tw` by release A's server in the R3 deploy window stay until R4's
  sweep. The tolerant reads hide them.
- Old `InventoryLog.logParams` snapshots keep `tw` forever (row 9). Only the tolerant read
  sees them.
- `index.html` has `lang="en"` and nothing sets it to the app language (found while
  searching; not part of this design).

## 17. Release order and PR split

The web needs the server first, so two releases (root `CLAUDE.md`, *Workflow*). The owner
chose the rename (section 16, option A, Q7), so R1 to R4 are part of the order.

| PR | Release | What | Rough size |
|---|---|---|---|
| **R1** rename `tw` to `huayu` in code, wire-compatible | A | section 16.7: the key everywhere in code and data, labels, Dexie version, `ctx.clientApiLevel`, `wireNameLanguage`, inputs accept both, server still STORES `tw`, web still SENDS `tw`, MCP | about 2,100 changed lines in about 250 files, about 1,500 in tests; mostly a scripted rename |
| **S1** server and types: Taigi | A | `NAME_LANGUAGES` + `taigi`, `CORE_NAME_LANGUAGES`, the audit of section 6.2 (web behaviour unchanged: the web forms still show EN and Mandarin only), the keep rule of section 8 in `namesForWrite` / `unitNamesForWrite` and every update writer (reusing R1's `ctx.clientApiLevel`), `suggest_names` and `list_missing_names` limited, the MCP line, cloud E2E in `catalog-names-api.spec.ts` (a level 1 write keeps `taigi`, a level 2 write clears it) | about 450 lines, half tests |
| **S2** server: aliases | A | migration, `NameAlias` types and inputs, `cleanAliases` (`@p1i/types`), `aliasesForWrite` in 13 writers and 12 imports, field resolvers, E2E API tests | about 700 lines, half tests |
| **R2** web speaks `huayu` | B, first | the web sends `huayu`; `CLIENT_API_LEVEL` 1 → 2, the ONE bump for both features (section 16.6); a test that a level 2 save keeps a stored `taigi` name | about 150 lines |
| **R3** store `huayu` | B | the rename migration of 16.5, the storage-boundary map removed, `verify-migration.ts` | about 300 lines |
| **W1** web data | B | documents select `aliases { lang value }`, deserializers, Dexie row types, local writers, `newAliases` in the hooks, backups (`aliasBackup.ts`), search reads aliases (`rowNameIncludes`, `rowNameEquals`, `aliasSearchText`), `templateMatch` reads aliases and `taigi` names | about 800 lines |
| **W2** web UI | B | the Name language card, `useNameOrder`, `displayNameIn`, the collator choice, the Taigi input in the fold, `AliasesField`, stories, screenshots, E2E (`catalog-names.spec.ts`, `a11y.spec.ts`) | about 850 lines |
| **T1c** template content | B or later | `TemplateNames`, template `aliases` and `nameSources`, the content rows of 11.2, the content tests (sources, unique match keys), `TAIGI_NAME_SOURCES`, the credit line on the design guide, onboarding and "Add from template" write them | about 300 lines, mostly data |
| **R4** drop `tw` on the wire (optional) | C and later | raise `MIN_CLIENT_API_LEVEL` to 2 in its own release, after the logs show no level 0 or 1; then remove the level branch and run the sweep | about 150 lines |

Order rules:

- R1, S1 and S2 are release A (server first). R2, R3, W1, W2 and T1c need A to be live on
  Railway first.
- R1 goes first: S1 and every later PR write `huayu`, not `tw` (section 16.6).
- `CLIENT_API_LEVEL` goes up once, in R2 (to 2, or to 3 if catalog templates plan PR L3 bumps
  first; the plan names the level `NAMES_HUAYU_TAIGI_LEVEL`). S1's keep rule and R1's answers by level must be
  live BEFORE that, or the level means nothing. If the R2 test of section 16.6 cannot pass,
  the bump moves to the last web PR of release B.
- R3 must ship in a LATER release than R1 (never in A): the old server in the deploy window
  must already read both keys.
- `MIN_CLIENT_API_LEVEL` is raised only in R4, and only if the owner wants the old code gone.
- T1c depends on T1b (the 61 new 義美 rows, PR in progress) for the vinegar rows.
- One feature PR at a time (root `CLAUDE.md`): R1, S1, S2, then R2, R3, W1, W2, T1c.

Later (own small designs or plan PRs): the Missing names Taigi view (Q3), AI suggestions
for Taigi and aliases, `aliases` in the MCP reads, Taigi unit names, a per-account sync of
the display setting, the Taigi app locale, a `hakka` name language.

## 18. Tests the plan must run (each must go RED)

| Mutation | Test that must fail |
|---|---|
| `suggestNames.ts` back to `z.enum(NAME_LANGUAGES)` | a `taigi` entry is refused |
| `linesOf` back to `NAME_LANGUAGES` for the missing language | a row with `en` and `tw` gives no line |
| remove the level check in `namesForWrite` | a level 1 `names` write keeps the stored `taigi` (unit test and cloud E2E) |
| keep `taigi` also at level 2 | a level 2 write with no `taigi` clears it |
| `mirrorName` order changed to put `taigi` first | the mirror of `{ en, tw, taigi }` is the EN name |
| `aliasesForWrite` treats absent as clear | an update without `aliases` keeps them |
| `rowNameIncludes` ignores aliases | search "豆奶" finds 豆漿 (fixture: the alias is the ONLY way to match; no name contains the query) |
| `aliasSearchText` without the mark removal | "tau-ling" finds `tāu-ling` |
| `rowNameEquals` ignores aliases | Create is hidden for an alias text |
| `templateMatch` ignores the template `taigi` name | a household 番薯 matches Sweet Potato (fixture: no EN or TW name of the household row matches) |
| `useNameOrder` ignores the setting | Name language `taigi` shows 豆奶 in a TW app |
| the content test without the source check | a `taigi` name without `nameSources.taigi` fails |
| **Rename (section 16):** `normaliseNames` without the `tw` read | an old backup file `{ en, tw }` imports with its Mandarin name; an old `logParams` snapshot shows it |
| `wireNameLanguage` ignores the level | a level 1 request gets `lang: "tw"` (unit test and cloud E2E); a level 2 request gets `huayu` |
| `mcpContext` without the level | an MCP item answer has `huayu`, not `tw` |
| the R1 storage-boundary map removed too early | after an R1 write, the stored map has `tw` (the readback in `catalog-names-api.spec.ts`) |
| `getInitialPreference` without the `tw` read | a stored `i18n-language = tw` on an English browser still shows 華語 |
| the R3 migration without the "both keys" branch | a row with `tw` and `huayu` keeps `huayu` and loses `tw` (`verify-migration.ts`) |
| `mapFromPairs` refuses `tw` again | a level 1 write with `tw` stores the Mandarin name |

## 19. Risks and known gaps

- **Sorting** a Taigi name uses the Mandarin Zhuyin collator. Not a Taigi order.
- **Tone numbers** ("tau7-ling1") are not folded in search.
- **Local mode, two tabs** during a service worker update: an old tab's save drops the
  Taigi name in Dexie (section 8). Rare.
- **Screen readers** read a Taigi name as Mandarin (no `lang="nan-Hant-TW"` in the first
  version, and no Taigi voice exists in common screen readers).
- **Existing households** get no Taigi names in the first version (11.4).
- **The display setting is per device.** A person with two devices sets it twice.
- **An alias can hide Create.** If two different products share a word (杏仁 is almond and
  apricot kernel), an alias on one hides Create for the other. The person can still type
  another name. Owner decision Q4: an exact alias match hides Create (accepted).
- **豆漿 and 豆奶 may be different products** for some people (fresh breakfast-shop soy milk
  against packaged soy milk; note in `imei-names-differ.tsv`). Owner decision Q5: 豆奶 is the
  Taigi NAME of Soy Milk; 黑豆奶 and similar 義美 rows stay their own rows.

- **The rename (section 16):** the gaps of 16.9. The main risk is the deploy window of the
  storage rename; the two-step rule of 16.5 is the guard. Breaking it (renaming the stored
  key in the same release that teaches the server the new key) loses Mandarin names.

## 20. Questions for the owner (all answered)

Q1 to Q6 were answered on 2026-12-14 (brainstorming log). Q7 to Q11 were answered the same
day: "#642: Q7-11 as your recommendation". Each answer is the recommendation below. No
question is open.

| # | Question | Recommendation, now the decision |
|---|---|---|
| Q7 | Rename the key `tw` (option A of 16.8), or keep `tw` and change only the labels and docs (option B)? | **Decided: A**, before Taigi. It adds 3 PRs (one large, mostly scripted) and no release. A later rename costs more |
| Q8 | The new key: `huayu`? | **Decided: `huayu`**. 華語 is the Ministry of Education's word, it names a language (not a country or a script), and it fits next to `taigi` and a later `hakka`. Not `zh-TW` (reads as "Chinese (Taiwan)"), not `mandarin` (does not say Taiwan), not `guoyu` (國語) |
| Q9 | The app language button says 正體中文 today. Change it to 華語, like the name labels? | **Decided: 華語** everywhere (16.3). 正體中文 names a script, and Taigi in Han characters uses the same script. (The fallback 華語（中文） is not used.) |
| Q10 | The name field label says "Traditional Chinese" / 繁體中文 today. Change it to "Taiwanese Mandarin" / 華語? | **Decided: yes**, in R1. Once Taigi names exist, a script name cannot tell the two languages apart |
| Q11 | The Name language card has 4 choices (Auto, English, 華語, 台語). `LanguageCard`'s rule says a third language goes in a "More languages" dropdown. Four buttons, or three buttons and a dropdown? | **Decided: four buttons** for this card: the labels are short and fit at 390 px, and the card exists for Taigi, so hiding 台語 in a dropdown defeats it. The screenshots of W2 check the fit |

## 21. Sources

- `g0v/moedict-data` README: https://github.com/g0v/moedict-data
- `g0v/moedict-data-twblg` README: https://github.com/g0v/moedict-data-twblg
- `g0v/moedict-webkit` README: https://github.com/g0v/moedict-webkit
- 萌典: https://www.moedict.tw
- ISO 639-3 `nan` (Min Nan Chinese) and ISO 639-2 `tai` (Tai languages): the SIL ISO 639-3
  code tables.
- The research files of 2026-12-14 (session scratchpad, not in the repo):
  `imei-names-differ.tsv`, `imei-names-new.tsv`.
- The rename of section 16: the National Languages Development Act (國家語言發展法, 2019)
  and the Ministry of Education's use of 華語 (華語文) for Mandarin were recalled from general
  knowledge, not checked online in this session. The code facts of section 16.4 were read
  from `develop` at `87c3a136` with `git grep`.
