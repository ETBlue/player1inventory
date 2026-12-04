# Plan: catalog names in two languages

Date: 2026-11-29. Design: `2026-11-28-catalog-name-i18n-design.md` (decisions D1 to D27; no
open points left). Brainstorming: `2026-11-28-brainstorming-catalog-name-i18n.md`.

**Goal.** Each catalog name (item, tag, tag type, vendor, recipe, shelf, and the two unit
fields of an item) holds one value per language in a `names` map. The app shows the app
language, else the other one. Search matches every language.

**Architecture.** One shared module, `packages/types/src/catalogNames.ts`, holds the
language list and the name helpers. Dexie and Postgres store the map as JSON. GraphQL carries
it as a list of `{ lang, value }` pairs. The old `name`, `packageUnit` and `measurementUnit`
stay as mirrors until a later cleanup PR (D10).

**Six PRs, in this order.** The design names four (template, server, web 1, web 2). Web 1 and
web 2 are each split in two, because each would touch about 100 files and mix two kinds of
review (see *Why six PRs*).

| PR | Branch | Needs before it merges | Tasks |
|---|---|---|---|
| 1. Template | `feature/catalog-name-i18n-template` | nothing (relations Save PR B is released, #453) | T.1 – T.6 |
| 2. Server | `feature/catalog-name-i18n-server` | PR 1 merged (the migration's frozen list is printed from its data) | S.1 – S.7 |
| 3. Web data | `feature/catalog-name-i18n-web-data` | PR 2 **released and active on Railway** | W.1 – W.7 |
| 4. Web display | `feature/catalog-name-i18n-web-display` | PR 3 merged | D.1 – D.6 |
| 5. Web form | `feature/catalog-name-i18n-form` | PR 4 merged | F.1 – F.5 |
| 6. Template suggestions | `feature/catalog-name-i18n-suggestions` | PR 5 merged | P.1 – P.5 |

PRs 3 to 6 need no new server change. They may go to production in one release or in
several; the owner chooses. A later cleanup PR removes the three mirror columns (D10); it is
not in this plan.

**Every task.** TDD: write the failing test, see it red, then the code, see it green. At the
end of each task run the gate from the root `CLAUDE.md`, *Verification Gate* (root
`pnpm lint`, root `pnpm build 2>&1 | tee /tmp/p1i-build.log`, `(cd apps/web && pnpm
build-storybook)`, root `pnpm check`, the `TS6385` grep, root `pnpm test`). Commit per task,
with a scope, by path, plain English. Check each commit with `git show <sha> -- <file> | grep
'<a line you added>'` (lint-staged can change a staged file). Restore a mutation from a copy
of the green file, never with `git checkout --` while the branch has uncommitted work. At the
end of each PR run `pnpm test:e2e:all`; copy `test-results/` aside before any re-run. Report
in the shape of root `CLAUDE.md`, *Pull Requests and Agent Reports*, and say what this plan
got wrong.

**Measure, do not quote.** Every count below was measured on 2026-11-29 at `6525925b`, with
the command written next to it. Take your own baseline before the first task of each PR.

## Shared shapes

These shapes matter for more than one task, so they are written out here.

### `packages/types/src/catalogNames.ts` (task T.1)

```ts
export const NAME_LANGUAGES = ['en', 'tw'] as const   // the ONE list (issue #450 adds here)
export type NameLanguage = (typeof NAME_LANGUAGES)[number]
export type LocalizedNames = Partial<Record<NameLanguage, string>>
export type NamePair = { lang: string; value: string } // the GraphQL shape

export function isNameLanguage(code: string): code is NameLanguage
export function nameLanguageOf(text: string): NameLanguage        // /\p{Script=Han}/u → 'tw'
export function normaliseNames(input: Record<string, unknown> | null | undefined): LocalizedNames
export function displayName(names: LocalizedNames | null | undefined, lang: NameLanguage): string
export function mirrorName(names: LocalizedNames | null | undefined): string   // '' when empty
export function namesFromLegacyName(name: string | null | undefined): LocalizedNames // {} for '' / null
export function namesWithLegacyName(stored: LocalizedNames | null | undefined, name: string): LocalizedNames
export function namesInclude(names: LocalizedNames | null | undefined, query: string): boolean
export function namesEqual(names: LocalizedNames | null | undefined, text: string): boolean
export function toNamePairs(names: LocalizedNames | null | undefined): NamePair[]  // NAME_LANGUAGES order
export function fromNamePairs(pairs: readonly NamePair[] | null | undefined): LocalizedNames
```

- `namesWithLegacyName` is the design's "`name` only" rule: the stored map with the key
  `nameLanguageOf(name)` set to the trimmed `name`; the other keys stay. A blank `name`
  returns the stored map unchanged. The server (old bundles), PR 3's one-field forms and the
  old-backup import all use it, so the rule exists once.
- `fromNamePairs` keeps the LAST value of a repeated code and drops unknown codes. The server
  refuses unknown codes BEFORE it calls it (see S.3), so the dropping is only for the web.
- Every helper accepts `null` and `undefined`, because a row written before PR 3 (or an E2E
  seed) has no `names`.

### The unit table and the template rows (tasks T.1 and T.3)

```ts
// apps/web/src/data/units.ts
export type UnitGroup = 'container' | 'group' | 'weight' | 'volume' | 'measure' | 'piece'
export interface TemplateUnit { key: string; group: UnitGroup; names: Required<LocalizedNames> }
export const templateUnits = [ /* 44 rows, design Appendix A */ ] as const satisfies readonly TemplateUnit[]
export type UnitKey = (typeof templateUnits)[number]['key']

// apps/web/src/data/template.ts
export interface TemplateTagType { key: string; names: Required<LocalizedNames>; color: TagColor }
export interface TemplateTag { key: string; names: Required<LocalizedNames>; typeKey: string; parentKey?: string }
export interface TemplateVendor { key: string; names: Required<LocalizedNames> }
export interface TemplateItem {
  key: string
  names: Required<LocalizedNames>
  tagKeys: TemplateTagKey[]
  packageUnit?: UnitKey
  measurementUnit?: UnitKey
  amountPerPackage?: number
  targetUnit: 'package' | 'measurement'
  consumeAmount: number
}
```

`Required<LocalizedNames>`: every template row has both names (D9). `TemplateTagKey` is the
union of the tag keys (a `const` array of tags), so a typo in `tagKeys` fails `tsc`, the same
way `UnitKey` does for units.

### The one-time fill index (task T.5)

`apps/web/src/lib/catalogNameFill.ts` (new) builds, from the template data and the unit
table, the lists both one-time fills use:

```ts
export type FillPair = { en: string; tw: string }
export interface CatalogNameFill {
  tagTypes: FillPair[]; tags: FillPair[]; items: FillPair[]; vendors: FillPair[]
  unitsTwToEn: FillPair[]   // all 44
  unitsEnToTw: FillPair[]   // only an EN name used by ONE row: 28 (no "piece", no "bunch")
}
export function catalogNameFill(): CatalogNameFill
export function fillMissingName(names: LocalizedNames, name: string, pairs: readonly FillPair[]): LocalizedNames
export function catalogNameFillSql(): string   // the VALUES lists for the migration (S.2)
```

`fillMissingName` is the whole-name rule (D14: trimmed, case-insensitive, whole names) and
sets only a missing language. The Dexie v23 upgrade (W.2) calls it. `catalogNameFillSql`
prints the migration's lists once (S.2). So the SQL copy and the Dexie fill come from the
same index.

### The migration (task S.2)

`<trim>(x)` below stands for ONE trim expression, written the same way in every place
(the sort's `WHERE`, the sort's stored value, the fill's match and the guard). It removes
the same characters as JS `String.prototype.trim()`, so the migration and the Dexie v23
upgrade (W.2) give the same result:

```sql
btrim(x, U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
```

- Plain `btrim(x)` removes only the ASCII space. JS `trim()` also removes tab, newline,
  NBSP (U+00A0), U+3000 (the full-width space, easy to type with a Zhuyin IME) and more.
  A review of T.5 ran both fills on 2,464 inputs: they differed only on such names. For
  example `牛奶　` (U+3000) gave `{ tw: '牛奶　' }` with no EN in the migration, and
  `{ tw: '牛奶', en: 'Milk' }` in Dexie. `Milk\t` and a name that is only `\t` differed
  the same way.
- The list is the ECMAScript *WhiteSpace* and *LineTerminator* sets (ES2024, sections
  12.2 and 12.3): TAB, VT, FF, ZWNBSP (U+FEFF), every `Zs` character (U+0020, U+00A0,
  U+1680, U+2000–U+200A, U+202F, U+205F, U+3000), and LF, CR, LS (U+2028), PS (U+2029).
  25 characters. Checked with Node: exactly these 25 code points give `"" === c.trim()`.
- **Write every character as a `U&'\XXXX'` escape, not as `E' \t\n\v\f\r'`.** Postgres
  escape strings know `\b \f \n \r \t` but NOT `\v`: an unknown escape is the letter
  itself, so `E'\v'` is `'v'`, and the trim would cut a leading or trailing `v` from a
  name (`vinegar` → `inegar`). `U&'…'` needs `standard_conforming_strings = on`, the
  Postgres default since 9.1.
- Do not use a regular expression `\s` instead. Postgres `\s` is not the same set as JS
  `trim()`.
- The SQL comment says why this trim exists and names the ECMAScript sets.

```sql
-- 1. columns (constant default, so no row is left NULL)
ALTER TABLE "Item" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "packageUnitNames" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "measurementUnitNames" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Tag" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}';
-- … "TagType", "Vendor", "Recipe", "Shelf" the same

-- 2. the sort (decision 7). The same ranges as nameLanguageOf; see the comment on the rare blocks
UPDATE "Item" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[㐀-䶿一-鿿豈-﫿]' THEN 'tw' ELSE 'en' END, <trim>("name"))
WHERE <trim>("name") <> '';
UPDATE "Item" SET "packageUnitNames" = jsonb_build_object(
  CASE WHEN "packageUnit" ~ '[㐀-䶿一-鿿豈-﫿]' THEN 'tw' ELSE 'en' END, <trim>("packageUnit"))
WHERE "packageUnit" IS NOT NULL AND <trim>("packageUnit") <> '';
-- … "measurementUnit"; the other five tables like "Item"."names"

-- 3. the template fill, two statements per list: fill EN from TW, then TW from EN
UPDATE "Item" AS t SET "names" = t."names" || jsonb_build_object('en', v.en)
FROM
-- items (84 rows, columns en, tw)
(VALUES ('Milk', '牛奶'), … ) AS v(en, tw)
WHERE NOT (t."names" ? 'en') AND lower(<trim>(t."name")) = lower(v.tw);
UPDATE "Item" AS t SET "names" = t."names" || jsonb_build_object('tw', v.tw)
FROM
-- items (84 rows, columns en, tw)
(VALUES …) AS v(en, tw)
WHERE NOT (t."names" ? 'tw') AND lower(<trim>(t."name")) = lower(v.en);
-- … "Tag", "TagType", "Vendor"

-- the unit columns: EN from TW with unitsTwToEn (matched on v.tw), TW from EN with
-- unitsEnToTw (matched on v.en). Never unitsTwToEn for TW from EN: "piece" is 14 rows of
-- it, and Postgres would pick one of 14 TW names at random.
UPDATE "Item" AS t SET "packageUnitNames" = t."packageUnitNames" || jsonb_build_object('en', v.en)
FROM
-- unitsTwToEn (44 rows, columns en, tw)
(VALUES …) AS v(en, tw)
WHERE NOT (t."packageUnitNames" ? 'en') AND lower(<trim>(t."packageUnit")) = lower(v.tw);
UPDATE "Item" AS t SET "packageUnitNames" = t."packageUnitNames" || jsonb_build_object('tw', v.tw)
FROM
-- unitsEnToTw (28 rows, columns en, tw)
(VALUES …) AS v(en, tw)
WHERE NOT (t."packageUnitNames" ? 'tw') AND lower(<trim>(t."packageUnit")) = lower(v.en);
-- … the same two for "measurementUnit" / "measurementUnitNames"

-- 4. the guard
DO $$ DECLARE n integer; BEGIN
  SELECT count(*) INTO n FROM "Item" WHERE <trim>("name") <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Item: % rows with a name have no names after the backfill', n; END IF;
  -- … one block per table, and one for each unit column
END $$;
```

- `<trim>` on the sort condition: a blank `name` is left at `'{}'` instead of becoming
  `{"en": ""}`, which `normaliseNames` would never write. The guard skips those rows too.
- **The sort stores the TRIMMED name** in `names`, the same as `namesFromLegacyName` in
  W.2. The `name` mirror column is not changed: it keeps the name as it is.
- **Which unit list goes in which statement:** EN from TW on a unit column uses
  `unitsTwToEn`, matched on `lower(<trim>(t."packageUnit")) = lower(v.tw)` (and the same
  for `measurementUnit`). TW from EN uses `unitsEnToTw`, matched on `v.en`.
- **How the printed lists are pasted.** The T.5 command prints each list as a comment line
  (`-- items (84 rows, columns en, tw)`), then `(VALUES`, the rows and `)`. Each list is used
  by two statements, so paste it twice: after `FROM`, then `AS v(en, tw)`. The comment line
  can sit right after `FROM`, so `FROM` + the paste + `AS v(en, tw)` is valid SQL. (Another
  way: define each list once in a temporary table or a `WITH`; a `WITH` covers one
  statement only, so a temporary table is the one that saves the second paste. Pasting
  twice is simpler to read and to compare with the printed output.)
- `lower()` in Postgres and `toLowerCase()` in JS agree for Latin and Han text; the fill pairs
  hold no other script. Say so in the SQL comment.
- The `?` operator is plain SQL here; no Prisma `$queryRaw` placeholder is involved.

### The Dexie v23 upgrade (task W.2)

```ts
db.version(23)
  .stores({ /* the v22 stores, unchanged */ })
  .upgrade(async (tx) => {
    const fill = catalogNameFill()
    const byTable = { items: fill.items, tags: fill.tags, tagTypes: fill.tagTypes,
                      vendors: fill.vendors, recipes: [], shelves: [] } as const
    for (const [table, pairs] of Object.entries(byTable)) {
      await tx.table(table).toCollection().modify((row: Record<string, unknown>) => {
        if (row.names !== undefined) return            // idempotent
        const name = typeof row.name === 'string' ? row.name : ''
        let names = namesFromLegacyName(name)
        names = fillMissingName(names, name, pairs)
        row.names = names
      })
    }
    await tx.table('items').toCollection().modify((row: Record<string, unknown>) => {
      for (const [field, mapField] of [['packageUnit', 'packageUnitNames'],
                                       ['measurementUnit', 'measurementUnitNames']] as const) {
        if (row[mapField] !== undefined) continue
        const unit = typeof row[field] === 'string' ? (row[field] as string) : ''
        let names = namesFromLegacyName(unit)
        names = fillMissingName(names, unit, fill.unitsTwToEn)
        names = fillMissingName(names, unit, fill.unitsEnToTw)
        row[mapField] = names
      }
    })
  })
```

## Why six PRs

- **PR 3 (data) and PR 4 (display) are apart** because PR 3 is the risky part: the Dexie
  upgrade, every writer, the GraphQL documents, import and export, the log snapshots. It
  changes nothing on screen, so its review can focus on data. PR 4 changes about 95 display
  files and is mostly the same small edit many times, with the guard test as its proof.
- **PR 5 (form) and PR 6 (suggestions) are apart** because PR 6 adds two dialogs and a list
  with their own rules (D15, D26, the tag create dialog). PR 5 is one shared field used in six
  forms.
- Between PR 3 and PR 4 the screens still show the mirror `name`. That is the same as today,
  so no state in between is wrong. **This holds only with the mirror rule of `bebb9602`**
  (see W.3, *As built*): a write that sends only the old `name` mirrors the value it sent.
  With `mirrorName(map)` a TW user's save of 牛奶 on `{ en: 'Milk', tw: '牛奶' }` would show
  "Milk". Between PR 4 and PR 5 the one name field edits the app
  language (design, *Release order*, step 4).

## Counts this plan uses

Run from the repo root at `6525925b`. Re-run them; do not quote them.

| What | Value | Command |
|---|---|---|
| `.name` reads in web source (no tests, stories, generated) | 279 lines, 95 files | `cd apps/web && git grep -nP '\.name\b' -- 'src/**/*.ts' 'src/**/*.tsx' ':!**/*.test.ts' ':!**/*.test.tsx' ':!**/*.stories.tsx' ':!src/generated/**' \| wc -l` (use `-l` for files) |
| by variable: `item` / `tag` / `tagType\|type` / `vendor` / `recipe` / `shelf` | 40/20, 18/12, 11/7, 24/14, 24/13, 11/6 (lines/files) | the same with `'\bitem\??\.name\b'` and so on (design, *Where names are shown today*) |
| `packageUnit` / `measurementUnit` reads | 55 lines in 16 files / 62 in 15 | the same with `'\bpackageUnit\b'`, `'\bmeasurementUnit\b'` |
| `DEFAULT_PACKAGE_UNIT` use sites (not imports or comments) | 10 lines in 8 files | `git grep -n DEFAULT_PACKAGE_UNIT -- 'apps/**/*.ts' 'apps/**/*.tsx' ':!**/*.test.*' ':!**/*.stories.*'` (21 lines incl. imports, comments and the definition) |
| `localeCompare` in web source | 21 lines | `cd apps/web && git grep -nP localeCompare -- 'src/**/*.ts' 'src/**/*.tsx' ':!**/*.test.*' ':!**/*.stories.tsx' \| wc -l` |
| template keys in each locale file | 64 (2 + 23 + 20 + 19) | `node -e "const t=require('./apps/web/src/i18n/locales/en.json').template;console.log(Object.values(t).map(o=>Object.keys(o).length))"` |
| web writers of the 6 models in `db/operations.ts` | 12 (`create`/`update` × 6), plus `seedDefaultData` | `grep -nE "^export async function (create\|update)(Item\|Tag\|TagType\|Vendor\|Recipe\|Shelf)\b" apps/web/src/db/operations.ts` |
| server writers: create/update resolvers | 12 | `grep -nE "(create\|update)(Item\|Tag\|TagType\|Vendor\|Recipe\|Shelf): async" apps/server/src/resolvers/*.ts` |
| server writers: bulk import mutations of the 6 models | 12 | `grep -cE "^    bulk(Create\|Upsert)(Items\|Tags\|TagTypes\|Vendors\|Recipes\|Shelves): async" apps/server/src/resolvers/import.resolver.ts` |
| calls on the 6 models in `verify-migration.ts` | 45 | `grep -cE "\.(item\|tag\|tagType\|vendor\|recipe\|shelf)\.(create\|createMany\|upsert\|findMany\|findUnique\|findFirst\|findUniqueOrThrow\|update\|delete\|deleteMany\|count)\(" apps/server/scripts/verify-migration.ts` |
| E2E files that seed one of the 6 Dexie stores | 7 (of 15 that call `objectStore`) | `git grep -lE "objectStore\(['\"](items\|tags\|tagTypes\|vendors\|recipes\|shelves)['\"]\)\|store: ['\"](items\|tags\|tagTypes\|vendors\|recipes\|shelves)['\"]" e2e \| wc -l` |
| cloud spec files | 45 of 49 | the two commands in root `CLAUDE.md`, *Proving a Test Works* |
| Dexie version | 22 | `grep -n "version(" apps/web/src/db/index.ts \| tail -1` |
| newest migration | `20261126000000_add_item_stock_is_active` | `ls apps/server/prisma/migrations \| tail -2` |

---

## PR 1: template — `feature/catalog-name-i18n-template`

Web only. Branch from `origin/develop`. No GraphQL document changes, so no deploy order.

**What the user gets** (merged and deployed): local onboarding offers 84 items instead of 20.
Each item it creates has its package unit, measurement unit, amount per package, target unit,
consume amount and a target of one package. Names still appear in one language (the one chosen
in onboarding). Nothing else changes.

**What the developer gets:** a template row is read in one place (`template.ts`), not split
across `template.ts`, `en.json` and `tw.json`. 64 keys leave each locale file. A typo in a
unit key or a tag key fails `tsc`. The name helpers exist and are tested, ready for PR 2. The
fill index that PR 2 and PR 3 need is one function. **Cost:** 132 template rows and 44 unit
rows kept by hand.

### T.1 The name helpers and the unit table

- `packages/types/src/catalogNames.ts` (new): the shapes in *Shared shapes*. Export it from
  `packages/types/src/index.ts`. Nothing here may import from `apps/`.
- Tests: `packages/types` has no test script, so `pnpm test` would skip a test file there.
  Put them in `apps/web/src/lib/catalogNames.test.ts`, importing through `@/types` (the same
  way `quantityUtils.test.ts` tests the shared quantity code). Cases:
  - `nameLanguageOf`: `Milk` → en, `牛奶` → tw, `Kirkland 牛奶` → tw, `7-ELEVEN` → en, `''` → en,
    a CJK Extension A character → tw.
  - `normaliseNames`: trims, drops `''` and `'  '`, drops `fr`, keeps order-independent input.
  - `displayName`: own language; fallback in `NAME_LANGUAGES` order; `{}` and `undefined` → `''`.
  - `mirrorName`: `{ tw: '牛奶', en: 'Milk' }` → `Milk`; `{ tw: '牛奶' }` → `牛奶`.
  - `namesWithLegacyName`: `{ en: 'Milk', tw: '牛奶' }` + `鮮奶` → `{ en: 'Milk', tw: '鮮奶' }`;
    + `''` → unchanged; `undefined` + `Milk` → `{ en: 'Milk' }`.
  - `namesInclude` / `namesEqual`: case-insensitive, any language, trimmed for `namesEqual`.
  - `toNamePairs` order; `fromNamePairs` drops `fr`, keeps the last of a repeated code.
- A type test (`expectTypeOf`, same file): every `Language` of `apps/web/src/lib/language.ts`
  is a `NameLanguage`, and back. So the two lists cannot drift.
- `apps/web/src/data/units.ts` (new): the 44 rows of design Appendix A, with the keys given
  there. **Keep "catty (600 g)" and "tael (37.5 g)" as the EN names** (the design allowed a
  note field instead; one field is simpler, and the fill never matches them by EN anyway).
- Tests in `apps/web/src/data/units.test.ts`: 44 rows; keys unique; every TW name unique; 16
  rows share an EN name with another row and they are exactly the 14 "piece" and 2 "bunch"
  rows; 28 rows have an EN name of their own.
- Mutation checks (each must go red): `nameLanguageOf` tests only `[一-鿿]` (the Extension A
  case); `displayName` returns `names[lang] ?? ''` (the fallback case); `namesWithLegacyName`
  replaces the whole map (the "other keys stay" case); remove the 2 "bunch" rows' shared EN
  (the 16-shared count).
- Gate.

### T.2 Move today's template names into the template data

- `apps/web/src/data/template.ts`: replace `i18nKey` with `names` on all four kinds, values
  copied from `en.json` and `tw.json`. Keep 豬五花 (`pork-belly`) and 油 (`cooking-oil`)
  (design, *The template data*).
- **The one-time check (D8), in this task only:** before deleting the keys, write a temporary
  test that, for each of the 64 rows, compares `names.en` with `en.json` and `names.tw` with
  `tw.json`. Run it, see it green, then see it red once with one name changed on purpose.
  Delete the test in the same commit as the locale keys. Write in the commit message that it
  ran and passed, with its count (64 rows × 2 languages).
- Delete `template.*` from `apps/web/src/i18n/locales/en.json` and `tw.json`.
  `locales.test.ts` (key parity) must stay green.
- Readers of `i18nKey` today (measured with `git grep -n "i18nKey" -- apps/web/src
  ':!apps/web/src/data/template.ts'`, 11 lines): `TemplateItemsBrowser.tsx` (5),
  `TemplateVendorsBrowser.tsx` (2), `useOnboardingSetup.ts` (4). Re-run the grep.
  Each reads `row.names[language]` now. In components `language` is
  `convertDetectedLanguage(i18n.language)` from `useTranslation()`; in the hook it is the
  onboarding language, read from i18next the same way. (This said `useLanguage()` until the
  review of T.2. That hook reads localStorage once and calls `i18n.changeLanguage` on mount,
  so the names did not follow a later language change, and a list that only shows names
  wrote the language.) Search in the two browsers uses
  `namesInclude(row.names, q)` (so "milk" finds 牛奶 in a TW onboarding).
- Tests: update `useOnboardingSetup.test.ts` (a TW run writes 牛奶; an EN run writes Milk),
  the browser story tests, and add one browser test: in TW, typing "milk" lists 牛奶.
- Mutation check: the browser search reads only `names[language]` (the "milk in TW" test).
- Gate.

### T.3 Grow the template: 4 tags, 64 items, units and amounts

- `template.ts`: the 4 new tags of design Appendix B (D24); the 64 new items of Appendix D
  (D19, D27); `packageUnit`, `measurementUnit`, `amountPerPackage`, `targetUnit`,
  `consumeAmount` on all 84 items (Appendix C and D). `alcohol-75` is the one measurement
  item with `targetUnit: 'package'` (D21).
- Tests in `apps/web/src/data/template.test.ts` (new):
  - counts: 2 tag types, 27 tags, 84 items, 19 vendors (132 rows);
  - keys unique per kind; no two rows of one kind share a name in either language
    (case-insensitive), because the fill would then be ambiguous;
  - every `tagKeys` entry, `parentKey` and `typeKey` names a real row (types alone cannot
    check `parentKey`);
  - every item with `amountPerPackage` also has a `measurementUnit`; every item with
    `targetUnit: 'measurement'` has a `measurementUnit` (the rule `ItemForm` enforces,
    `ItemForm.tsx:422-424`);
  - `consumeAmount > 0` on every item.
- Mutation checks: give `zinc` the tag `supplement` (typo) and see `tsc` fail; give `rice`
  `targetUnit: 'measurement'` with no `measurementUnit` and see the test fail.
- Gate.

### T.4 Onboarding writes units and amounts

- `apps/web/src/hooks/useOnboardingSetup.ts`, step 3, as the design's *Onboarding* table:
  `packageUnit` and `measurementUnit` are the unit's name in the onboarding language, read from
  `templateUnits` by key; `amountPerPackage`, `targetUnit`, `consumeAmount` from the template;
  `targetQuantity` is one package (D25): `1` for `'package'`, `amountPerPackage` for
  `'measurement'`. `refillThreshold`, `packedQuantity`, `unpackedQuantity` stay 0.
- Replace the comment above `createItem` (it says no `consumeAmount` on purpose); the value now
  comes from the template, not a second copy of the default.
- Check that `createItem` in `db/operations.ts` (`:299`) accepts each of these fields, and
  that a measurement item with `amountPerPackage` gets its `ItemStock` with
  `targetQuantity: amountPerPackage` (it stores state on `ItemStock`, configuration on `Item`;
  see `apps/web/src/db/CLAUDE.md`).
- Tests in `useOnboardingSetup.test.ts`: milk in TW gets `瓶`, `毫升`, 936, `'measurement'`,
  250, target 936; tofu gets `盒`, no measurement unit, `'package'`, 1, target 1; `alcohol-75`
  gets `'package'`, 0.25, target 1.
- Mutation checks: `targetQuantity: 1` always (the milk target goes red); write the EN unit
  name in a TW run.
- Gate.

### T.5 The fill index for PR 2 and PR 3

- `apps/web/src/lib/catalogNameFill.ts` (new), as in *Shared shapes*.
- `catalogNameFillSql()` returns one `(VALUES …)` text per list, with SQL string quoting (a `'`
  doubled). Sort each list by `en` so the printed output is stable.
- Tests in `catalogNameFill.test.ts`: `unitsTwToEn` 44, `unitsEnToTw` 28 and holds no
  "piece" or "bunch"; `items` 84; within each list no two rows share a lowercased `en`, and
  none share a `tw` (an `UPDATE … FROM` with two matches picks one at random); `fillMissingName`
  fills `{ en: 'Milk' }` → `+ tw 牛奶`, fills from `' milk '`, does NOT fill from
  `Organic Milk`, never overwrites a set language; a name with `'` is quoted.
- The print script: `apps/web/scripts/print-catalog-name-fill.ts`, two lines
  (`import { catalogNameFillSql } from '../src/lib/catalogNameFill'; console.log(...)`). Run
  it in this task once, to prove the command works, and write the command that worked in
  this plan's *As built* note (try `pnpm --filter web exec tsx --tsconfig tsconfig.app.json
  scripts/print-catalog-name-fill.ts`; `data/template.ts` imports `@/types`, so the `@/`
  alias must resolve). Nothing type-checks `apps/web/scripts/`; the function it calls is
  type-checked and tested.
- Mutation checks: drop the "used by one row" filter (the 28 count); match with
  `includes` instead of equality (the `Organic Milk` case).
- Gate.

**As built (T.5).** The command the plan suggested does not work: `tsx` is not a
dependency of `apps/web` (`pnpm --filter web exec tsx …` fails with `Command "tsx" not
found`). `apps/server` has it, so run the script with the server's `tsx` and the web's
tsconfig (for the `@/` alias), from the repo root:

```bash
pnpm --silent --filter server exec tsx --tsconfig ../web/tsconfig.app.json \
  ../web/scripts/print-catalog-name-fill.ts
```

The paths are relative to `apps/server`, because `pnpm --filter server exec` runs there.
`--silent` keeps pnpm's own lines out of the output. Measured 2026-11-29: exit 0, 6 lists,
204 rows (2 + 27 + 84 + 19 + 44 + 28). Each list starts with a comment line
(`-- items (84 rows, columns en, tw)`), then `(VALUES` and one `('en', 'tw')` row per line.
The migration adds `AS v(en, tw)` after each list.

Two changes from the shapes above:

- `fillMissingName` fills a language only when exactly ONE pair matches. So a stored
  "piece" gets no TW name even when a caller passes `unitsTwToEn` (14 matches). With this
  rule the Dexie v23 upgrade's two calls give the same result as the migration's two
  direction-bound statements.
- The test "no two rows share a lowercased `en`" does not hold for `unitsTwToEn`: its `en`
  repeats on purpose ("piece" 14 times, "bunch" twice). That list is matched on `tw` only,
  so the test checks only `tw` there. The other five lists are checked on both columns.

### T.6 E2E, docs, gate

- `e2e/tests/onboarding.spec.ts` (local only; it must not join `CLOUD_SPECS`, issue #347):
  one new test, `user gets units and amounts from a template item`: TW onboarding, choose
  牛奶, finish, open the item's Info tab, see 瓶, 毫升 and 936. Check the existing tests'
  locators still hold with 84 rows (the browser list is longer; a test that scrolls or counts
  rows may need a change).
- `apps/web/src/i18n/CLAUDE.md`: *Locale-aware onboarding* — names come from the template data,
  not the locale files.
- Design doc: *As built: PR 1*. `docs/INDEX.md`: PR 1 status.
- Gate, then `pnpm test:e2e:all`.

---

## PR 2: server — `feature/catalog-name-i18n-server`

Branch from `origin/develop` after PR 1 is merged. PR into `develop`. One migration. Release
it on its own (root `CLAUDE.md`, *When the web needs a server change first*).

**What the user gets** (merged and deployed): nothing visible. Existing rows get their
`names` and, for the template rows, their second name, ready for PR 3. Old web bundles keep
working.

**What the developer gets:** names live in one column per row with one shape, `names`; the
"`name` only" rule for old bundles is one helper, `namesWithLegacyName`, tested once. Issue
#450 can add a language with no migration. **Cost:** a frozen copy of about 176 name pairs in
one migration; three mirror columns until the cleanup PR; 6 more GraphQL fields.

**As built (2026-11-29):** tasks S.1 to S.7 are done on this branch. Merged (#458) and
deployed in release #459 (merge `eb697c3e`). See *As built: PR 2* in the design for the full record. What differs from this
plan:

- 13 create/update writers, not 12: `applyUnitSwitch` shares `buildItemUpdateData` with
  `updateItem` and uses the same rule.
- A unit's old-style `null` or `''` clears the unit; only an absent key leaves it. This
  also fixes an old bug: clearing a unit never worked in cloud (`2d1e532c`).
- A refused `names` in an import refuses the whole batch (`BAD_USER_INPUT`); nothing is
  written.
- An import upsert with `name` only keeps the stored other language (one scoped read per
  batch). S.5's "the stored map on upsert's `update`" is built this way.
- The early calls in `verify-migration.ts` were not where S.2 said (corrected below).

### S.1 Prisma schema

- `apps/server/prisma/schema.prisma`: `names Json @default("{}")` on `Item`, `Tag`, `TagType`,
  `Vendor`, `Recipe`, `Shelf`; `packageUnitNames Json @default("{}")` and
  `measurementUnitNames Json @default("{}")` on `Item`. A comment on each `name` column: a
  mirror of `mirrorName(names)` for old bundles; removed by the cleanup PR.
- No index change. The `@@index([householdId, name])` rows stay (design, *Today*).
- `apps/server/src/test/ownedRowFake.ts`: check that `create`, `createMany`, `update` and
  `upsert` keep a JSON value as written and return a copy. Add one test in
  `ownedRowFake.test.ts`: write `names: { en: 'Milk' }`, change the returned object, read
  again, see `{ en: 'Milk' }`.
- Gate (root `pnpm build` runs `prisma generate`).

### S.2 The migration, the frozen list and `verify-migration.ts`

- Print the lists: run the command recorded in T.5 on `develop` (after PR 1) and paste its
  output into the migration. Write the command and the `develop` sha in the SQL comment.
- `apps/server/prisma/migrations/20261130000000_add_catalog_names/migration.sql` (pick the
  date of the day you write it, later than every folder in `ls apps/server/prisma/migrations`):
  the shape in *Shared shapes*. Comments: why each `UPDATE` exists in data terms (every row
  must have its `names` on the first request after the deploy; template rows get their second
  name once, D7); why the guard exists here (the `'{}'` default can hide a backfill that
  missed rows); the two regular expressions and the rare Han blocks where they differ; that
  the lists are frozen and no test compares them with the template (D8).
- Four rules from the review of T.5 (details in *The migration (task S.2)* above):
  - one trim, `<trim>`, everywhere: the sort's `WHERE`, the sort's stored value, the fill's
    match and the guard. It removes the 25 characters JS `trim()` removes, each written as a
    `U&'\XXXX'` escape (never `E'\v'`, which Postgres reads as `v`; never a regexp `\s`);
  - the sort stores the TRIMMED name in `names`; the `name` mirror stays as it is;
  - unit columns: EN from TW uses `unitsTwToEn` matched on `v.tw`; TW from EN uses
    `unitsEnToTw` matched on `v.en`; never `unitsTwToEn` for TW from EN;
  - each name list is pasted twice (after `FROM`, then `AS v(en, tw)`), or defined once in a
    temporary table.
- `apps/server/prisma/CLAUDE.md`: a new named shape, "a constant default PLUS backfill
  `UPDATE`s PLUS a guard", with this migration as the model, next to the `isActive` exception
  (the design asks for this).
- `apps/server/scripts/migrationDeploys.ts`: the folder in the `last` group.
  `migrationDeploys.test.ts` must stay green.
- `apps/server/scripts/verify-migration.ts`:
  - **Trap (the `isActive` and `consumable` rule, `apps/server/prisma/CLAUDE.md`):** the
    final Prisma client asks for `names` on every read of the 6 models, and writes its
    `@default` on every create. Go through the 45 calls (count in *Counts*) and mark which run
    BEFORE the last deploy. Each read there gets a `select`; each create there becomes raw
    SQL. *(Corrected 2026-11-29: this said "Lines 844–905 (the seed and the counts) are
    early". That was wrong. The early calls are the **9** reads in
    `assertLocationMigrationsBeforeDrop` and `assertDropUserScope`; 7 of them needed a
    `select`. No Prisma `create` on these models runs before the last deploy.)*
  - `seedCatalogNames` (raw SQL, before the last deploy): items `Milk`, `牛奶`, `Kirkland 牛奶`,
    `Organic Milk`, `' milk '`, `牛奶　` (ending in U+3000, the full-width space), `Milk\t`
    (ending in a tab), and a name that is only `\t`; a vendor `IKEA` and `7-ELEVEN`; a tag `Snacks`; a recipe
    `Toast`; a shelf `Top`; an item with `packageUnit` `bottle`, `ML`, `顆`, `piece`,
    `bunch`, `''` and `NULL`.
  - `assertCatalogNames` (after it): `Milk` → `{ en: Milk, tw: 牛奶 }`; `牛奶` →
    `{ tw: 牛奶, en: Milk }`; `牛奶　` → `{ tw: 牛奶, en: Milk }` (trimmed, so the same as
    the Dexie fill); `Milk\t` → `{ en: Milk, tw: 牛奶 }`; `\t` → `{}`; `Kirkland 牛奶` → `{ tw }` only; `Organic Milk` → `{ en }` only;
    `IKEA` → both `IKEA`; `7-ELEVEN` → `en: 7-ELEVEN` and the template's TW; `Toast` and `Top`
    → `{ en }` only (no recipe or shelf templates); units `bottle` → `{ en, tw: 瓶 }`, `ML` →
    `{ en: ML, tw: 毫升 }`, `顆` → `{ tw: 顆, en: piece }`, `piece` and `bunch` → no `tw`;
    `''` and `NULL` → `{}`; the column types, `NOT NULL`, `DEFAULT '{}'`.
  - **Only the main session runs `verify:migration`, with the owner's consent, against the
    `TEST_*` databases only** (`TEST_DATABASE_URL`, `TEST_DIRECT_URL`; the script refuses
    anything else). The implementer writes the script and type-checks it (root `pnpm build`
    checks `scripts/`); they do not run it against any database.
  - Mutation checks for the main session's run: delete the EN-from-TW `UPDATE` of `"Item"`
    (the `牛奶` assertion fails); add `piece` to the EN → TW list (the `piece` assertion
    fails); delete the sort `UPDATE` of `"Vendor"` (the guard raises and names `Vendor`).
- After the migration is committed: `pnpm --filter server e2e:db:migrate` (the local E2E
  database), then `pnpm --filter server e2e:db:status`.
- Gate.

### S.3 The shared write rule on the server

- `apps/server/src/lib/catalogNames.ts` (new): `namesForWrite({ names, name, stored })` and
  `unitNamesForWrite(...)`, the design's write table:

  | Input | Result |
  |---|---|
  | `names` given | refuse an unknown `lang` (`BAD_USER_INPUT`, `extensions.reason: 'UNKNOWN_NAME_LANGUAGE'`); `normaliseNames(fromNamePairs(names))`; refuse an empty map for a NAME (`BAD_USER_INPUT`, reason `NAME_REQUIRED`), allow it for a unit; `name` ignored |
  | only `name` | `namesWithLegacyName(stored, name)` |
  | neither | `undefined` (write nothing about names) |

  It returns `{ names, name: mirrorName(names) }` (or `packageUnit` / `measurementUnit` for a
  unit, with `null` when the map is empty), so a resolver writes both in one `data` object.
- Tests in `apps/server/src/lib/catalogNames.test.ts`: every row of the table; `stored` kept
  for "only `name`"; a repeated `lang` keeps the last value.
- Mutation checks: skip the unknown-code check (that test); write `name` from the input
  instead of `mirrorName` (a test that sends `names: [{ en: 'Milk' }]` with `name: 'x'`).
- Gate.

### S.4 GraphQL schema and the 12 create/update resolvers

- `apps/server/src/schema/schema.graphql` (it holds the shared `scalar JSON` and the root
  types): `type LocalizedName { lang: String!, value: String! }` and
  `input LocalizedNameInput { lang: String!, value: String! }`.
- `item.graphql`, `tag.graphql`, `vendor.graphql`, `recipe.graphql`, `shelf.graphql`: the
  fields and the optional inputs of the design's *The GraphQL change*. `name` stays exactly as
  it is today (`String!` where required), so no web document breaks.
- **Type resolvers.** Only `Recipe` has one today (`recipe.resolver.ts:445`, wired in
  `resolvers/index.ts:55`). Add `names` (and the two unit fields on `Item`) as field
  resolvers that return `toNamePairs(row.names)`. Wire `Item`, `Tag`, `TagType`, `Vendor` and
  `Shelf` into `resolvers/index.ts`. Without them GraphQL returns the stored object where a
  list is expected and the query errors.
- The 12 resolvers (*Counts*): each write runs `namesForWrite` and puts `names` and the mirror
  in the same `data`. An update with only `name` reads the stored `names` first; read it in
  the same transaction when the resolver has one, or with the scoped read it already makes.
- Root `pnpm codegen`, then check the output, not the log:
  `grep -c LocalizedNameInput apps/server/src/generated/graphql.ts` (at least 1).
- Tests: a new `apps/server/src/resolvers/catalog-names.resolver.test.ts` over
  `ownedRowFake`. For each of the 6 models: create with `names` (stored map, mirror, answer
  pairs in `NAME_LANGUAGES` order); create with `name` only; update with `name` only keeps
  the other language; update with neither leaves names; empty `names` refused; unknown code
  refused; a household `member` refused before any read (the existing role rule). For `Item`
  also the two unit maps, and an empty unit map sets the mirror to `null`.
- `live-publish.guard.test.ts` needs no change (no new mutation). Count both lists again with
  the commands in root `CLAUDE.md` (H6b *Counts*) and confirm 78 / 7 are unchanged.
- Mutation checks: drop the `Tag` type resolver (the pairs answer for tags); write `names`
  without the mirror on `updateVendor` (its mirror assertion).
- Gate.

### S.5 The 12 import mutations

- `apps/server/src/schema/import.graphql`: optional `names`, and `packageUnitNames` /
  `measurementUnitNames` on `ItemInput`, on the 6 inputs.
- **Trap:** the bulk mutations spread the payload into Prisma (`...rest` in `bulkCreateItems`,
  `data: batch as any` in `bulkCreateTags`). A `names` list of pairs would be written to the
  JSON column as a list, not a map. Destructure `names` (and the two unit fields) out of every
  payload row and write the output of `namesForWrite` instead. Do the same in each `upsert`'s
  `create` AND `update`.
- An old backup (no `names`): `namesWithLegacyName(undefined, name)` on create, and the stored
  map on upsert's `update`. The server never fills from a template (D6).
- Tests: extend `import.resolver.test.ts` (or a new `import-names.resolver.test.ts`): each of
  the 12 with `names`, and with `name` only; the stored value is a MAP; the mirror is set.
- Mutation check: put `...rest` back with `names` inside it on `bulkUpsertTags` (the "stored
  as a map" test).
- Gate.

### S.6 E2E against real SQL

- New `e2e/tests/catalog-names-api.spec.ts`, cloud only, no browser (like
  `location-scoped-writes.spec.ts`): add it to `CLOUD_SPECS` in `e2e/playwright.config.ts`
  and to the `local` project's `testIgnore`. Not in `NEON_SPECS`: no lock, race or socket.
  Cases through `makeGql`: create an item with `names`, read back the pairs and the mirror;
  update with `name: '鮮奶'` only, the `en` value stays; create with empty `names` is refused;
  `bulkUpsertItems` with `names` stores a map (read back the pairs); create a tag with `name`
  only, read `names`. Cleanup in `beforeEach` (`cleanupCloudData`), as `e2e/CLAUDE.md` says.
- Count the cloud spec files again (expect 46 of 50).
- Mutation check: the `Tag` type resolver removed (the tag read fails).

### S.7 Docs and gate

- Root `CLAUDE.md`: the migration folder count and the `.graphql` count, measured; one short
  paragraph under *Authorization (cloud)* or a new short section, "Catalog names", pointing at
  the design (where names live, the write rule, the mirror).
- `apps/server/prisma/CLAUDE.md` (S.2). `e2e/CLAUDE.md`: the new spec.
- Design doc: *As built: PR 2*. `docs/INDEX.md`: PR 2 status.
- Gate, then `pnpm test:e2e:all`.

### Deploy PR 2

1. Merge into `develop`; release `develop` → `main` with a merge commit when the owner says.
2. Before the release, the checkpoint gate if the owner asks for it (`pnpm test:e2e:all:neon`).
3. Check that Railway started a deploy of that commit and ran `prisma migrate deploy`; wait
   until it is active. Read the migration step in the deploy log (the guard's message names
   the table if it fails).
4. With the old web bundle in production: rename a tag; it keeps working.

---

## PR 3: web data — `feature/catalog-name-i18n-web-data`

Branch from `origin/develop`. It may be built before PR 2 is deployed, but **it merges into
`develop` only after Railway shows PR 2 active** (its documents select `names`).

**What the user gets** (merged and deployed): nothing visible yet. Local data gets its
`names` on the first open (Dexie v23). Onboarding writes both names. A backup file carries
both names. Logs keep the whole name map of a vendor or recipe.

**What the developer gets:** one shape for names in Dexie, Apollo, backups and log snapshots.
Every writer goes through `namesWithLegacyName` or `normaliseNames` plus `mirrorName`. A row
with no `names` (an E2E seed, an old backup) is read as `namesFromLegacyName(name)` at the
data boundary, so no screen can get a blank name from it.

### W.1 Types and the read boundary

- `packages/types/src/index.ts`: `names: LocalizedNames` on `Item`, `Tag`, `TagType`, `Vendor`,
  `Recipe`, `Shelf`; `packageUnitNames?`, `measurementUnitNames?` on `Item`. A comment on
  `name`, `packageUnit` and `measurementUnit`: mirrors for old bundles only.
- **The read boundary (a choice the design left open; see *Solutions*).**
  `apps/web/src/lib/catalogRows.ts` (new): `withNames(row)` returns the row with
  `names = row.names ?? namesFromLegacyName(row.name)`, and the same for the unit maps.
  - Local: every `get*` and list read of the 6 models in `db/operations.ts` maps through it.
  - Cloud: `lib/deserialization.ts` (`deserializeItem`, `deserializeVendor`,
    `deserializeRecipe`, `deserializeShelf`) turns the GraphQL pairs into a map with
    `fromNamePairs`. `useTags.ts` casts the GraphQL result straight to `Tag[]` /
    `TagType[]` in 3 places (`:56`, `:231`, `:286`); add `deserializeTag` and
    `deserializeTagType` and use them there, or the map would be a list of pairs at run time
    while `tsc` sees a map.
- Tests: `catalogRows.test.ts`; `deserialization.test.ts` (pairs → map); a `useTags` cloud
  test that reads `names.tw`.
- Mutation checks: remove `fromNamePairs` from `deserializeVendor`; remove the cast fix in
  `useTags` (the test that reads `names.tw` goes red).
- Gate.

**As built / corrections (W.1, commits `8212e4be` and `2753df5e`):**

- **`names` is OPTIONAL in the types** (`names?: LocalizedNames`), not required. Required gave
  **1216 tsc errors in 151 files**, measured on 2026-11-30: 24 were in source files, the rest in
  test and story fixtures. It becomes required in a later task, together with the fixtures.
  Suggested: PR 4, with the D11 guard test.
- `withNames` returns `T & { names: LocalizedNames }`. A names map with no name (`{}`, or only
  unknown languages) counts as missing, and the map is built from `name` (`namesOrLegacy` in
  `lib/catalogRows.ts`). The unit maps keep `{}`, because an empty unit map means "no unit".
  Items use `withItemNames`, which also fills the two unit maps.
- Reads routed through it: the 12 local reads in `db/operations.ts`, and the import's
  existing-data reads (`fetchLocalExistingData`, and `fetchCloudExistingData` through the
  `deserialize*` helpers). `exportData.ts:163-171` and the two `.get` calls in
  `importData.ts` (`:2469`, `:2492`) still read Dexie directly; W.5 decides them.
- The 3 tag lists in `useTags.ts` are memoised, so each keeps its identity while the Apollo
  result is the same.
- **W.3** must make the 6 local `create*` functions and `setItemRecipesBatch` return rows with
  `names` (today they do not).
- **W.4** must:
  - remove the strip in `toUpdateItemInput` (`hooks/useItems.ts`), send the three maps as
    pairs (`toNamePairs`), and change its pinning test in `useItems.test.ts`
    ("does not send the three maps…");
  - deserialize the cloud mutation results (createVendor, createRecipe, updateRecipe,
    setItemRecipes, createTag, createTagType, createShelf, updateShelf, updateItem,
    applyUnitSwitch);
  - remove the casts in `NewVendorDialog.tsx:58` and `NewRecipeDialog.tsx:60`.
- **W.5:** backup recipes already get `names` on a local import, because `importData.ts` runs
  them through `deserializeRecipe`.

### W.2 Dexie v23

- `apps/web/src/db/index.ts`: `db.version(23)` as in *Shared shapes*, the v22 stores restated
  unchanged. A comment block above it in the style of v22's: what it fills, why it is
  idempotent, why `on('populate')` needs nothing.
- Check for an import cycle: `db/index.ts` will import `lib/catalogNameFill.ts`, which imports
  `data/template.ts` and `data/units.ts`. None of them may import `db/`.
- `apps/web/src/db/upgradeV23.test.ts` (new), the shape of `upgradeV22.test.ts`: a database
  made at version 22 with rows `Milk`, `牛奶`, `Organic Milk`, `IKEA`, a recipe `Toast`, a row
  that ALREADY has `names: { en: 'X' }` and `name: 'Y'` (it must stay `{ en: 'X' }`: that
  row is what proves "only when missing"), and items with units `bottle`, `顆`, `piece`, `''`
  and none. Reopen through the app's `db` and assert each result.
- `apps/web/src/db/CLAUDE.md`: a v23 entry.
- Mutation checks: drop the `row.names !== undefined` early return (the `{ en: 'X' }` row);
  use `unitsTwToEn` for both directions (the `piece` row gets a TW name).
- Gate.

**As built / corrections (W.2):**

- Built as in *Shared shapes*. The fixture also has "Milk" as a tag, vendor, recipe and
  shelf name, a row with `names: { en: 'X' }` and `name: 'Y'`, an item whose
  `packageUnitNames` is already set, `MILK` and `牛奶` + U+3000 (trim and case, the same as
  the migration).
- **The mutation "use `unitsTwToEn` for both directions" cannot go red.** The shape already
  calls `fillMissingName` with `unitsTwToEn`, and that function tries BOTH directions with
  the list it gets. It sets a language only when ONE pair matches, so "piece" (14 pairs)
  gets no TW name with either list. The second call, with `unitsEnToTw`, changes nothing;
  it was kept so the code reads the same lists as the migration. It is a negative control.
  **Removed in W.3** (`293f9bf7`): the call was deleted and the comment now names the
  one-match rule.
  The mutation that does go red is "drop the `unitsTwToEn` call": `顆` then gets no EN name.
- The local fill gives the same result as the migration for the fixture rows. The one known
  difference is the Han test, already accepted in the design: the web uses
  `/\p{Script=Han}/u`, the migration three ranges.
- **Two older tests compare a migrated item's keys with a fresh `createItem` row**
  (`upgradeV16.test.ts`, *a fresh database ends up with the same shape*;
  `upgradeV17.test.ts`, *a fresh database needs no backfill*). v23 adds three keys to the
  migrated row, and `createItem` does not write them yet, so both went red. They now leave
  out `names`, `packageUnitNames` and `measurementUnitNames` (`withoutV23Maps`). **W.3 must
  remove that filter** once `createItem` writes the maps; both tests then check it.

### W.3 Local writers

- `db/operations.ts`: the 12 writers (*Counts*) and `seedDefaultData`. A create takes
  `names` (new callers) or `name` (today's callers) and writes `names` and the mirror. An
  update with `name` only uses `namesWithLegacyName(stored, name)`; with `names`,
  `normaliseNames`. The unit fields the same, with `packageUnit` / `measurementUnit` as
  mirrors (`undefined` when the map is empty, the local way of "no unit").
- Callers that pass only `name` keep working unchanged in this PR. PR 4 and PR 5 move them.
- Tests in `operations.test.ts`: per model, create with `names`, create with `name`, update
  with `name` keeps the other language, the mirror on each.
- Mutation check: `updateTag` writes `names: namesFromLegacyName(name)` (the "keeps the other
  language" test).
- Gate.

**As built / corrections (W.3, commits `6cd53d99` and `293f9bf7`, review fix `38d63551`):**

- **W.2 and W.3 must ship in the same release.** Dexie v23 runs once per database. A row
  written by the old writers between the two releases would have no map, and only the
  readers (`withNames`) would cover it. Both are on this branch, so PR 3 ships them together.
- The rule is in a new file, `apps/web/src/lib/catalogNameWrites.ts` (`namesForWrite`,
  `namesForCreate`, `unitForWrite`), the local twin of the server's
  `apps/server/src/lib/catalogNames.ts`. `db/operations.ts` calls it from one helper,
  `withNameUpdate`, for the 6 updates; the 6 creates call `namesForCreate`. `updateItem` and
  `applyUnitSwitchBatch` both get it through `writeItemUpdate`.
- The same as the server: `names` wins over `name`; an empty name map is refused (a plain
  `Error`, "A name needs at least one non-empty value."); an empty UNIT map is allowed and
  means "no unit"; a blank `name` keeps the stored map.
- Where local differs from the server, on purpose:

  | Case | Server | Local | Why |
  |---|---|---|---|
  | clear a unit | `null` or `''` | the key present with `undefined`, `null` or a blank value | the item form sets `packageUnit: undefined` (key present) to clear; Dexie deletes a key set to `undefined` |
  | the mirror of an empty unit map | `null` | the key is missing | the local "no unit" |
  | "only `name`" on a row with no map | reads `{}` | reads `namesOrLegacy(names, name)` | an E2E seed written after v23 has no map; its old name must stay in the other language |
  | a create with no unit | `{}` and no mirror | the same: `{}` and no mirror key | (no difference) |

- **The mirror rule (review fix, after `bebb9602` on the server, PR #460).** A write that
  sends only the old `name` (not blank) mirrors the trimmed value it SENT, not
  `mirrorName(map)`. The same for `packageUnit` / `measurementUnit` (not blank). A blank
  `name` keeps the stored map and mirrors `mirrorName(map)`; a blank, `null` or `undefined`
  unit clears it; a write with `names` mirrors `mirrorName(map)`. Without it, a TW user's
  local save of 牛奶 on `{ en: 'Milk', tw: '牛奶' }` would write `name: 'Milk'` and
  `packageUnit: 'bottle'`, and today's screens show the mirror. Bug doc:
  `docs/features/items/2026-11-30-bug-name-mirror-turns-english.md` (on
  `fix/catalog-name-mirror-language`, not on this branch). Every test before this fix
  renamed in EN, so none could see it. New tests: a TW unchanged save and a TW rename on an
  item with both languages (name and unit), a TW rename on each of the other 5 models, and
  a blank name. The comment on `mirrorName` in `packages/types/src/catalogNames.ts` changes
  on the fix branch only; it comes in with that branch.
- `createVendor` keeps its positional first argument and now takes `string | LocalizedNames`.
  The other 5 creates take `NameInput`: `{ name, names? }` or `{ names, name? }`.
- `seedDefaultData` writes through `createTagType` and `createTag` with `name`, so each row
  gets a map in ONE language (the chosen one). It does not write both languages: the mirror
  is EN first, so a TW seed would then show English on every screen that still reads `name`
  (all of them until PR 4). It is used only by tests and manual seeding.
- The 6 create results and `setItemRecipesBatch` now return rows with their maps.
  `upgradeV16.test.ts` and `upgradeV17.test.ts` compare all keys again; `withoutV23Maps` is
  gone.
- The second unit fill call in the v23 upgrade (`unitsEnToTw`) is deleted. It never changed
  the result (see *As built / corrections (W.2)*). The comment now says the `piece` rule
  comes from `fillMissingName`'s one-match rule. The store list and version are the same.
- Mutation checks that went red: the plan's `updateTag` check (2 tests); `writeItemUpdate`
  writing the raw `updates` (6 item tests); "only `name`" ignoring the stored map in
  `namesForWrite` (8 tests, one family at least per model); the mirror taken from the LAST
  language (6 create tests); a cleared unit writing `''` as its mirror (1 test). After the
  review: the name mirror back to `mirrorName(map)` (4 tests, e.g. `expected 'Milk' to be
  '牛奶'`); the unit mirror back to `mirrorName(map)` (3 tests, `expected 'bottle' to be
  '瓶'`); no mirror key for an empty unit map (4 tests: 3 lib tests, now `toStrictEqual` or
  `Object.keys`, and 1 operations test); `setItemRecipesBatch`'s remove branch without
  `withNames` (1 new test with a recipe seed that has no map).
- `catalogNameWrites.test.ts` uses `toStrictEqual`: `toEqual` ignores a key set to
  `undefined`, so it cannot tell "mirror key present with `undefined`" (Dexie deletes the
  stored key) from "no mirror key" (Dexie keeps the old value).
- The old comment in `updateTag` ("Dexie update with undefined does not remove the key") was
  false and is corrected: the clear-unit test shows `update` deletes such a key.

### W.4 GraphQL documents and cloud writers

- `apps/web/src/apollo/operations/*.graphql`: select `names { lang value }` wherever `name` of
  one of the 6 types is selected, and `packageUnitNames` / `measurementUnitNames` wherever
  `packageUnit` / `measurementUnit` is (`items.graphql`, `tags.graphql`, `vendors.graphql`,
  `recipes.graphql`, `shelves.graphql`, `itemStocks.graphql`, `export.graphql`,
  `import.graphql`; re-check with `git grep -n "name$\|name }" apps/web/src/apollo/operations`).
  Keep `name` selected: the mirror is still read by PR 3's screens.
- Cloud write hooks send `names: toNamePairs(names)` when they have a map, and `name:
  mirrorName(names)` because `name` is still required on creates.
- Root `pnpm codegen`; check `grep -c "names" apps/web/src/generated/graphql.ts`.
- **Mocks:** every `MockedProvider` mock of a changed document must carry `names`, or Apollo
  writes the result as incomplete (the `hasOwner` lesson in `apps/web/src/hooks/CLAUDE.md`,
  *Household*). `tsc` catches only typed mocks. Grep the test and story files for each changed
  operation name and fix them by hand; say how many in the report.
- Tests: one cloud test per write hook family that the request carries `names` pairs.
- Gate.

**As built / corrections (W.4):**

- **The plan's rule "send `names` when the hook has a map" was not safe.** After W.1 every row a
  screen holds carries its stored maps (`deserializeItem`, `withNames`). A save built from such a
  row (a spread of a `PantryItem`) would send the stored map with a `name` edit. With `names` the
  server mirrors `mirrorName(map)`, EN first, and every screen still shows the mirror until PR 4,
  so a TW user's save of 牛奶 would show "Milk" again (the bug of
  `2026-11-30-bug-name-mirror-turns-english.md`). The local writers have the same rule (`names`
  wins), so locally the rename itself would be lost.
- **So a hook sends a map ONLY when the caller passes a new one on purpose.** New file
  `apps/web/src/lib/catalogNameInput.ts`: `withoutNameMaps`, `withNewNames`, `namesVar`,
  `itemNameMapVars` (the pairs come from `toNamePairs`).

  | Hook | Sends `names` (and the unit maps) | Never from |
  |---|---|---|
  | `useUpdateItem` | `newNames: { names?, packageUnitNames?, measurementUnitNames? }` on the call | `updates` (dropped in both modes) |
  | `useApplyUnitSwitch` | never in PR 3 (PR 5 task F.4 adds a field) | `updates` (dropped in both modes) |
  | `useUpdateTag`, `useUpdateTagType`, `useUpdateVendor`, `useUpdateRecipe` (`updates`), `useUpdateShelfMutation` (`data`) | `newNames: LocalizedNames` on the call | `updates` / `data` (dropped in both modes) |
  | `useCreateItem`, `useCreateTag`, `useCreateTagType`, `useCreateRecipe`, `useCreateShelfMutation` | the `names` (and the item unit maps) of the create input | — (a create input is built for a new row) |
  | `useCreateVendor` | when it is called with a map instead of a string; `name` is then `mirrorName(map)` | — |

  No caller passes a map yet, so every save in PR 3 sends `name`, `packageUnit` and
  `measurementUnit` only, as before. The update types leave the maps out (`ItemUpdates` and the
  `*UpdateVars` types), but a spread is not type-checked, so the run-time drop is what counts.
- **The strip in `toUpdateItemInput` stays**, with a new reason: it drops the maps that came in
  `updates`. The maps are sent from its new second argument, `newNames`. Its pinning test in
  `useItems.test.ts` now says so ("never sends a map that came in with the update").
- **Mutation results are deserialized**: `createItem` (already), `updateItem`, `applyUnitSwitch`,
  `createTag`, `updateTag`, `createTagType`, `updateTagType`, `createVendor`, `updateVendor`,
  `createRecipe`, `updateRecipe`, `setItemRecipes`, `createShelf`, `updateShelf`. The casts in
  `NewVendorDialog.tsx` and `NewRecipeDialog.tsx` are gone. `deserializeItem` now reads the dates
  with `parseWireDate` (epoch fallback): `UpdateItem` and `ApplyUnitSwitch` select no
  `createdAt`, and `new Date(undefined)` is an Invalid Date.
- **Documents**: `names { lang value }` beside every catalog `name`, and the two unit maps beside
  the units, in `items`, `tags`, `vendors`, `recipes`, `shelves` and `itemStocks.graphql`. The 10
  name mutations of the five models take `$names`. **`import.graphql` is not changed**: its
  results are thrown away (`resetStore`), and its input types already carry the maps for W.5.
  `export.graphql` selects no catalog row. `grep -c "names" apps/web/src/generated/graphql.ts`:
  121.
- **Mocks.** Found by running the web suite and counting Apollo's `Missing field 'names'`
  warnings (133 `names`, 60 + 60 unit maps on the first run, in 8 files), then 0 after the fix.
  Fixed by hand: the shared fixtures in `src/test/cloudFixtures.ts` (new `cloudNames(value)`; the
  6 row builders), and 13 test and story files (9 tests, 4 stories). `tsc` caught only 2 more
  files (the 6 typed fixtures in `routes/items/$id/stock.test.tsx`, the vendor hook mock in
  `vendors.test.tsx`) and 3 row types in files already on the list. 9 more files build catalog
  rows for `vi.mock`ed hooks or for their own queries, not for a changed document; they are left
  as they are (`ApolloWrapper.test.tsx`, `persistence.test.ts`, `signOutCleanup.test.ts`,
  `refetchPending.cloud.test.tsx`, `useApplyShelfFilterPicks.cloud.test.tsx`, three
  `routes/items/$id/*.cloud.test.tsx` files and `routes/shopping/index.cloud.test.tsx`).
  Apollo warnings in the whole web suite: 152 before, 58 after, none about a map.
- **Review fixes (W.4).** Local tests now pin the drop in the five other update hooks and in
  `useApplyUnitSwitch` (`hooks/catalogNameWrites.local.test.tsx`: a TW rename built from a
  spread of a stored `{ en, tw }` row keeps the EN name and mirrors the TW name). `itemNameMapVars`
  is now used by `toCreateItemInput` and `toUpdateItemInput`; the copy `namePairsOf` is gone. The
  results of `useUpdateItem` and `useApplyUnitSwitch` carry an epoch `createdAt` (their documents
  select none); a comment at each return says so.
- **Until W.5, a cloud import drops a backup's maps.** The `to*Input` mappers in
  `lib/importData.ts` are allow-lists, and they forward `name` only. The server then applies the
  "only `name`" rule, so an existing row keeps its other language, and a new row gets one
  language.
- **`useCreateVendor` with a map mirrors the EN name first** (`mirrorName`), the same as every
  write with `names`. Every screen shows the mirror until PR 4, so **PR 5 (the first caller that
  passes a map) must not ship before PR 4.**
  `useItemStockWrites.cloud.test.tsx`'s mock server merged an input key set to `undefined` over
  the stored row; it now drops such keys, as the JSON wire does.

### W.5 Onboarding, import and export

- `useOnboardingSetup.ts`: write `names` (both languages, D9) and the unit maps from
  `templateUnits` (both languages), with the mirrors.
- `lib/importData.ts`: the 6 `to*Input` mappers (`:1324-1461`) forward `names` as pairs, and
  the item one also the two unit maps. **The backup file stores the MAP** (the Dexie shape), so
  a file is the same in both modes; the mapper turns the map into pairs only when it builds a
  GraphQL input. A row with no `names` gets `namesFromLegacyName(name)` before it is sent or
  written (no template fill, D6). The local `bulkAdd` paths (`importData.ts:2353-2527`, which
  cast to `Tag[]` / `TagType[]`) go through the same step.
- `detectNamedConflicts`, `detectNamedTagConflicts`: a conflict when any incoming name
  `namesEqual`s any existing name.
- `lib/exportData.ts`: a cloud export turns the pairs back into a map (`fromNamePairs`), so
  `sanitiseCloudPayload` writes the map. The file `version` stays 1.
- Tests: `importData.test.ts` (old file without `names`; new file with them; a TW name matching
  an EN row is a conflict); `exportData.test.ts` (the file holds a map, not pairs);
  `useOnboardingSetup.test.ts` (both languages written).
- E2E: extend `e2e/tests/settings/import-export-local.spec.ts` and
  `settings/import-export-cloud.spec.ts` (already in `CLOUD_SPECS` and `NEON_SPECS`): a round
  trip keeps both names of one item (read back through `names`).
- Mutation checks: the export writes the pairs as they came (the "map in the file" test); the
  import forgets `namesFromLegacyName` (the old-file test).
- Gate.

**As built / corrections (W.5):**

- **The mirror rule decides what a cloud import sends.** The server ignores `name` when
  `names` is sent, and mirrors `mirrorName(map)` (EN first). A TW user's row is often
  `{ names: { en: 'Milk', tw: '牛奶' }, name: '牛奶' }`. Sending that map would restore it as
  "Milk", and every screen shows the mirror until PR 4. So the mappers send the map ONLY when
  it keeps the mirror (`nameImportFields` and `unitImportFields` in the new
  `apps/web/src/lib/catalogNameBackup.ts`):

  | The file row | The cloud import sends |
  |---|---|
  | no map (an old file) | `name` only. A new row gets `namesFromLegacyName(name)` from the server; a replaced row keeps its stored other language |
  | a map whose `mirrorName` is the row's `name` | the map as pairs, and `name` |
  | a map whose `mirrorName` is not the row's `name` (a TW mirror over an EN name) | `name` only |
  | an empty unit map | no unit map: the old field decides, as before |

  **Known gaps of the third row** (not regressions: before W.5 the cloud import sent no map
  at all). The owner chose to close them in PR 4 task D.5 (*The cloud restore always sends
  the names map*), not with a server change:

  | Gap | What happens until PR 4 |
  |---|---|
  | a NEW row (a new household, `clear`) | it comes back in the mirror's language only: `{ tw: '牛奶' }`. The file's EN name is not restored. The cloud E2E test pins this |
  | a replaced row (`replace`) | the file's other language is NEVER applied. Stored `{ en: 'Whole milk', tw: '牛奶' }` + file `{ en: 'Milk', tw: '牛奶' }`, name 牛奶: the stored row stays `{ en: 'Whole milk', tw: '牛奶' }`. An EN-mirrored row, by contrast, has its whole stored map replaced by the file's map. So the two kinds of row follow different rules |
  | the copy after sign-in (`usePostLoginMigration.ts`, the two `fetchLocalPayload()` calls, ~:430 and ~:572, then `importCloudData`) | a TW user who onboards locally and then signs in copies every template row with `name` only, because the onboarding mirror is TW (see below). So decision D9's two languages never reach cloud for a TW user. An EN user's rows have an EN mirror, so they are copied with both languages |

- **The plan's "a row with no `names` gets `namesFromLegacyName(name)` before it is sent"
  was not safe for a cloud upsert.** With `names` the server ignores the stored map, so a
  `replace` would drop the stored other language. The cloud import sends `name` only for such
  a row, and the server builds the same map for a new row. The LOCAL import does fill the map
  (`withBackupNames`, `withBackupItemNames`) before `bulkAdd` / `bulkPut`.
- **The local write rule gained one case (onboarding, D9).** `namesForWrite` and
  `unitForWrite` (`lib/catalogNameWrites.ts`): a write with a map AND the old field mirrors
  the old field when it is one of the map's names (`mirrorWithMap`). Otherwise
  `mirrorName(map)`, as before. Onboarding sends both template languages and the name in the
  onboarding language, so a TW user sees 牛奶, 瓶, 毫升 and 類別, not Milk. This differs
  from the server, which ignores `name` when `names` is sent. `createVendor` now also takes a
  `NameInput` (`{ names, name }`).
- **The file stores the MAP in both modes.** `sanitiseCloudPayload` spreads the map
  (`backupNamesOf`, `backupUnitNamesOf`) after each mapper, so the pairs the mappers build for
  GraphQL never reach the file. The local export (`exportData.ts` ~:217-229) now maps the 6
  catalog lists through `withNames` / `withItemNames`, so a row stored with no map (an E2E
  seed) gets one in the file. The file `version` stays 1.
- **The two `.get` calls in `importData.ts`** (the shelf and recipe merges on `skip`) read
  only `itemIds` and `items` and write only those keys, so they stay as they are.
- `detectNamedConflicts` and `detectNamedTagConflicts`: a name conflict when ANY name of the
  file row `namesEqual`s ANY name of an existing row.
- Tests: `catalogNameBackup.test.ts` (new), `importData.test.ts` (*import — catalog name
  maps*, 5 tests), `exportData.test.ts` (*export — catalog name maps*, 2),
  `useOnboardingSetup.test.ts` (2), `catalogNameWrites.test.ts` (3). E2E: one test in each
  of `import-export-local.spec.ts` and `import-export-cloud.spec.ts`. The cloud one pins the
  known gap: the TW item comes back as `{ tw: '牛奶' }`, name 牛奶.

### W.6 Log snapshots

- `packages/types/src/inventoryLog.ts`: `PurchaseLogParams.vendorNames: LocalizedNames | null`,
  `CookingLogParams.recipes[].names: LocalizedNames`; the old `vendorName` and `recipes[].name`
  stay, written as mirrors.
- Writers: `routes/shopping/$vendorId.tsx:719` (purchase) and the cooking writer (grep
  `COOKING_LOG_KEY` in `apps/web/src`). The server stores `logParams` as given and writes no
  snapshot of its own; check that `cart.resolver.ts:504`, `inventoryLog.resolver.ts:147` and
  `recipe.resolver.ts:309` only copy it.
- `lib/inventoryLogDisplay.ts:123-140`: a deleted vendor or recipe shows
  `displayName(snapshot.names ?? namesFromLegacyName(snapshot.name), language)`; a row that
  still exists shows its current name (PR 4 makes that the shown name).
- Tests: `inventoryLogDisplay.test.ts` (an old log with `vendorName` only; a new one with
  `vendorNames` in a TW reader).
- Mutation check: read `vendorName` before `vendorNames`.
- Gate.

**As built / corrections (W.6):**

- **The server needed no change.** `checkout` (`cart.resolver.ts`), `addInventoryLog`
  (`inventoryLog.resolver.ts`) and `consumeRecipes` (`recipe.resolver.ts`) copy `logParams`
  as given, and the GraphQL argument is `JSON`, so `vendorNames` and `recipes[].names` pass
  through. The local writers (`checkout`, `consumeRecipesBatch`) copy it too.
- **The old single name is the SHOWN name, not `mirrorName(map)`** (the mirror rule,
  `2026-11-30-bug-name-mirror-turns-english.md`). The cart page and the cooking page show
  the mirror `name`, so `vendorName` / `recipes[].name` are `vendor.name` / `recipe.name`, as
  before. For a TW user's vendor `{ en: 'Costco', tw: '好市多' }`, mirror 好市多, the row is
  `vendorName: '好市多'`; `mirrorName` would give "Costco". The map is
  `namesOrLegacy(row.names, row.name)` (`lib/catalogRows.ts`), because `names` is still
  optional in the types (see W.1).
- **The display helper.** `displayName` already exists (PR 1, `@p1i/types`), so PR 4's D.1
  is not needed for this. A deleted vendor or recipe shows
  `displayName(namesOrLegacy(map, name), language)`. `namesOrLegacy` is used instead of the
  plan's `snapshot.names ?? namesFromLegacyName(snapshot.name)`: it also treats an empty map,
  a map with only unknown languages, and a value that is not an object as missing. A vendor
  or recipe that still exists shows its current name (the mirror), as before.
- `logLabelOf` takes the reader's `language` as a fifth argument; `routes/items/$id/log.tsx`
  passes it.
- **One small change for old rows.** An old row (no map) of a deleted vendor or recipe now
  shows its stored name TRIMMED: the name goes through `namesFromLegacyName`, which trims
  it. Before W.6 it was shown as stored. A name that is only spaces still shows as no name.
- Review fixes: a page test in `$id/log.test.tsx` (a TW app shows a deleted vendor as
  `在 老市場 購買`) pins that the page passes the app language; the story `NamesSnapshot` in
  `$id/log.stories.tsx` (with its smoke test) shows a names snapshot; a no-vendor checkout test
  pins `vendorNames: null`. Mutations that went red: the page passing `"en"` (the page test);
  `vendorNames: {}` for the no-vendor cart (the new checkout test,
  `- "vendorNames": null / + "vendorNames": {}`); the stored name read before the map (the
  story smoke test).
- Tests: `inventoryLogDisplay.test.ts` (*the label of a log row, with a names snapshot*, 6
  tests), `$vendorId.checkout.test.tsx` (the map, and a TW vendor with two names),
  `cooking.cloud.test.tsx` (the map, and a TW recipe with two names), `cooking.test.tsx` (the
  map, local).
- Mutation checks that went red: the plan's "read `vendorName` before `vendorNames`" (2
  tests, `Expected: "Bought at Old Market" / Received: "Bought at 老市場"`); the two writers
  sending the EN name of the map instead of the shown name (1 test each, the two TW tests).

### W.7 E2E seeds, docs, gate

- The 7 E2E files that seed a catalog store (*Counts*): rows may keep writing `name` only;
  `withNames` (W.1) reads them. Add `names` only where a test checks a second language.
- Docs: `apps/web/src/db/CLAUDE.md` (v23, the writers, `withNames`), `apps/web/src/hooks/CLAUDE.md`
  (the deserializers), `apps/web/src/i18n/CLAUDE.md` (*Inventory log rows store data*: the
  names map). Design doc: *As built: PR 3*. `docs/INDEX.md`.
- Gate, then `pnpm test:e2e:all`.

**As built / corrections (W.7):**

- **No E2E seed changed.** No spec checks a second language through a seed: every screen
  still shows the mirror `name`, and `withNames` builds the map on read. The seed file count
  is **8**, not 7: since `6525925b` `onboarding.spec.ts` also reads a catalog store (PR 1's
  onboarding test reads the written rows back; it writes no seed). `e2e/CLAUDE.md` has a new section, *Catalog
  names in E2E seeds and backups*, with the rule and the two W.5 round-trip tests.
- **Stale commit ids.** The branch was rebased onto `origin/develop` twice on 2026-11-30, so
  the ids in the W.1 and W.3 blocks above pointed at commits that are no longer on the
  branch. They are replaced, by commit subject: `aecf3f69` → `8212e4be`, `6da9fdfd` →
  `2753df5e`, `fc509ea7` → `293f9bf7`, `1798ba87` → `6cd53d99`. `bebb9602` is on `develop`
  and is right.
- Docs: `apps/web/src/db/CLAUDE.md` (*Catalog names: reads and writes*: `withNames`, the
  writers, the local mirror rule with `mirrorWithMap`), `apps/web/src/hooks/CLAUDE.md`
  (*Catalog names*: the deserializers, `newNames`, "never send a stored map"), root
  `CLAUDE.md` (*Catalog names (cloud)*: the status of PR 1 to PR 3 and the counts), the
  design's *As built: PR 3*, `docs/INDEX.md`. `apps/web/src/i18n/CLAUDE.md` was already done
  in W.6.
- Gate after W.7: `pnpm lint`, `pnpm check`, root `pnpm build` (0 `TS6385`), `build-storybook`
  and `pnpm test` (web 4748 / 426, server 3269 / 98, `scripts/spec` 80) all green.
  `pnpm test:e2e:all`: all four rows green (`local` 222 passed / 13 skipped, `cloud` 259 /
  8, `cloud-neon` 41, `pwa` 77).

---

## PR 4: web display — `feature/catalog-name-i18n-web-display`

Branch from `origin/develop` after PR 3 is merged.

**What the user gets** (merged and deployed after PR 2): switching the app language switches
every catalog name that has a name in that language, on every screen. A name in one language
only still shows. Search finds a row by any of its names. A TW app sorts names in Zhuyin
order where the browser supports it. Units show in the app language, and "pack" shows as 包 in
TW. The one name field of each form edits the app-language name.

**What the developer gets:** one helper decides what name to show, one collator per language,
and a guard test that fails on a new raw `.name` read of a catalog row (D11). About 25 private
`toLowerCase()` search rules become `namesInclude` / `namesEqual`.

### D.1 The display helpers

- `apps/web/src/hooks/useDisplayName.ts` (new): `useDisplayName()` returns
  `(row: { names?: LocalizedNames }) => string` for the app language. It reads the language
  from i18next (`convertDetectedLanguage(i18n.language)` from `useTranslation()`), not from
  `useLanguage()`, so names follow a language change and a display hook writes nothing (T.2
  review); `useUnitName()` the same
  for a unit map with `DEFAULT_PACKAGE_UNIT` as the i18n key `common.defaultPackageUnit`
  ("pack" / "包") when the map is empty.
- `apps/web/src/lib/nameCollator.ts` (new): `nameCollator(language)` builds and caches one
  `Intl.Collator` per language: `'en'` for en, `'zh-TW-u-co-zhuyin'` for tw, with
  `sensitivity: 'base'` and `numeric: true`. `compareNames(a, b, language)`.
  `lib/locationSort.ts:82` uses it too (D12).
- Tests: `nameCollator.test.ts` with Node's ICU (Node 22.17.1 gives `collation: 'zhuyin'` and
  orders 米, 牛奶, 雞蛋 as ㄇ, ㄋ, ㄐ; Latin names come after Chinese ones); a fallback test that
  injects a collator whose `resolvedOptions().collation` is not `'zhuyin'` and checks the sort
  still works.
- Gate.

**As built / corrections (D.1):**

- `hooks/useDisplayName.ts` holds three hooks. None of them writes the language; they read
  `i18n.language` through `useTranslation()`.
  - `useAppLanguage()`: the app language (`Language`), for a sort or a label outside a hook.
  - `useDisplayName()`: `(row: { names?, name? }) => string`. `names` is still OPTIONAL in
    the types (W.1), so it reads `namesOrLegacy(row.names, row.name)`: a missing or empty
    map falls back to the old `name`. A test fixture with only `name` keeps working.
  - `useUnitName()` returns an object, not one function, because a package unit and a
    measurement unit need different answers when the item has none:
    `unit(names, legacy?)` (`''` when none), `packageUnit(item)` (the translated
    `common.defaultPackageUnit`, "pack" / 包, when none) and `defaultPackageUnit` (for
    `GroupCard`'s totals). A MISSING unit map falls back to the old value; an EMPTY one means
    "no unit" (the same rule as `withItemNames`).
- `useUnitName` does NOT look up the unit table. So an item with `packageUnit: 'pack'` and
  NO maps shows "pack" in a TW app, not 包. D.5's first test ("an item with
  `packageUnit: 'pack'` and no maps shows 包") needs a table lookup, or a different fixture
  (an EMPTY unit, which shows the translated default). D.5 decides.
- `lib/nameCollator.ts`: `nameCollator(language)` (cached), `compareNames(a, b, language)`,
  and `buildNameCollator(language, Collator?)`, which exists only so a test can act as a
  browser without Zhuyin. Node 22.17.1 gives `collation: 'zhuyin'`. In a tw app, numbers sort
  first, then Chinese names, then Latin names.
- `lib/locationSort.ts` uses `compareNames`. So location names in a TW app now sort in Zhuyin
  order (they sorted by stroke count), and numbers in names sort by value in both languages.
  The old test "sorts tw names with zh-TW, by stroke count" used 木 and 書, which give the
  same order in both; it now uses 牛 and 米, which do not.

### D.2 The guard test (D11)

Write it first, so it lists the work of D.3 and D.4.

- `apps/web/src/lib/catalogNameReads.guard.test.ts` (new). It reads every web source file
  (the same file set as the *Counts* command: no tests, stories, generated code) and finds
  `.name`, `.packageUnit` and `.measurementUnit` reads. Two allow-lists, each entry with a
  reason:
  - per file, the number of `.name` reads that are NOT catalog rows (locations, households,
    people, `File.name`, form field names, …);
  - the helpers themselves (`catalogNames.ts`, `catalogRows.ts`, the writers in
    `operations.ts` that write the mirror).
  A file not in the list with a read, or a file with more reads than its entry, fails, and the
  message names the file and line.
- A source-text guard can be fooled (a destructured `{ name }`, a read through a helper). Say
  so in its header comment; the code review of each PR is still needed. Measure on the
  unmodified tree that the guard fails (it must list the catalog reads that D.3 and D.4 move).
- Every commit stays green: put the files that D.3 and D.4 will move into a third list,
  `NOT_MOVED_YET`, in the guard, and shrink it with each commit of D.3 and D.4. D.4 ends with
  that list empty and deleted.
- Mutation check: add one `item.name` read to a file that is not in any list; the guard fails
  and names the file and line.
- Gate.

**As built / corrections (D.2):**

- `apps/web/src/lib/catalogNameReads.guard.test.ts`. It walks `apps/web/src` like
  `pageHeightRule.test.ts` (no tests, stories, `generated/`, `routeTree.gen.ts`) and ALSO
  skips `test/` (test helpers such as `cloudFixtures.ts`, not app code).
- It reads CODE only. A small scanner blanks comments and the text inside quote and template
  strings, but keeps the `${…}` parts of a template string. So an i18n key like
  `'settings.household.name.label'` is not a read, and `` `Remove ${item.name}` `` is. A plain
  `git grep '\.name\b'` also counts those keys and comments, so its numbers differ.
- It counts READS, not lines (`a.name.localeCompare(b.name)` is 2), in two kinds: `name`
  and `unit` (`.packageUnit`, `.measurementUnit`). Not `.names`, not a spread `...name`.
- Three lists: `HELPER_FILES` (5 files, every read allowed: `useDisplayName.ts`,
  `catalogRows.ts`, `catalogNameWrites.ts`, `catalogNameBackup.ts`, `deserialization.ts`);
  `NOT_CATALOG` (per file, with a reason: households, locations, error names, write hooks
  and local writers that pass on the mirror, the two log snapshot maps); `NOT_MOVED_YET`
  (per file, with the task that moves it). `operations.ts` is in `NOT_CATALOG` with a count,
  not in `HELPER_FILES`, so a new display read there still fails.
- The count must be EQUAL, not "at most": a file with fewer reads than its entries fails too
  ("Lower the entry"). So D.3 to D.5 must lower the list in the same commit that moves a read.
- Measured at `40baff05`: 336 reads outside the helper files, in 94 files. 109 are in
  `NOT_CATALOG`; 227 (in 62 files) are in `NOT_MOVED_YET`. With `NOT_MOVED_YET` ignored the
  guard fails with 68 file-and-kind lines.
- **Correction:** `NOT_MOVED_YET` cannot be empty after D.4. Its unit reads and form field
  reads are D.5 work, so D.5 empties and deletes it. Each entry names its tasks.
- Two reads stay on purpose: `lib/importData.ts` (the names in the import conflict list) is in
  `NOT_MOVED_YET` for D.3, and `ConflictDialog.tsx` reads the `ConflictEntry.name` it builds.

### D.3 Names on every screen

- Go through the 279 lines (*Counts*) file by file. A catalog row's name for DISPLAY becomes
  `displayName(...)`. Lambdas like `(a, b) => a.name.localeCompare(b.name)` hide reads; the
  guard finds them.
- Keep the *Name Display Convention* (`capitalize` on item, tag and recipe names; `normal-case`
  on vendor badges).
- Shelf filter labels and `FilterAxis.typeName` in `ShelfFilterPicksDialog` use the shown name.
- Location and household names are not touched.
- Tests: per surface family, one test in a TW app with a row `{ en: 'Milk' }` only and one with
  `{ en: 'Milk', tw: '牛奶' }`: item cards, tag and vendor badges, recipe cards (cooking),
  shelf tabs, cart rows and vendor tabs, the settings lists, the item page header, the log
  rows. Existing tests that render `name: 'Milk'` keep working through `withNames`.
- Mutation check per family: put `item.name` back in `ItemCard` (the TW item-card test).
- Gate after each family; commit per family.

**As built / corrections (D.3):**

- Five commits, one per area: cards, badges, filter menus and pantry views (`89fbf015`);
  settings (`a964a8dc`); the item page (`f93ed8c5`); shopping and cooking (`4fa80d83`); the
  two lib builders (`9ce79f29`). Each lowers its own `NOT_MOVED_YET` entries.
- The work list was the guard, not "279 lines". After D.3 `NOT_MOVED_YET` holds no entry
  tagged D.3: 39 entries, 78 name reads and 38 unit reads, all D.4 or D.5 (it was 62
  entries and 227 reads).
- A component gets `const displayName = useDisplayName()` at its top, before any early
  return, and calls `displayName(row)` where it read `row.name`. `data-testid`s that hold a
  name (`tag-badge-…`, `vendor-badge-…`, `recipe-badge-…`) use the shown name too.
- **The two lib builders.** `deriveFilterAxes` (`lib/shelfUtils.ts`) takes a REQUIRED
  `nameOf` function as its last argument; `ShelfDetailView` passes `useDisplayName()`'s
  function. `detectConflicts` (`lib/importData.ts`) takes a REQUIRED `language`;
  `ImportCard` passes `useAppLanguage()`, and the two import paths that read only the
  ids of the conflicts pass `'en'`. `ConflictEntry.name` and `FilterAxisOption.name` stay
  plain strings, so the dialogs' own reads stay in `NOT_CATALOG`.
- **The log snapshots changed meaning.** `vendorName` (checkout) and `recipes[].name`
  (cooking) are "the name the screen showed" (W.6). So they now hold the name in the app
  language, not the mirror. Two W.6 tests expected the TW mirror in an EN app; they now
  expect the EN name (`$vendorId.checkout.test.tsx`, `cooking.cloud.test.tsx`).
- Tests: one file per area, `catalogNames.display.test.tsx` (in `components/`,
  `components/pantry/`, `routes/settings/household/`, `routes/items/$id/`, `routes/`),
  plus tests in `ItemCard.test.tsx`, `NewItemDialog.test.tsx`, `shelfUtils.test.ts` and
  `importData.test.ts`. Every fixture's mirror differs from the name the test expects, so
  a screen that shows the mirror fails. The fallback tests (a name in one language) are
  negative controls for the mirror mutation: the mirror IS that one name.

### D.4 Search, exact match, sort

- The search sites of the design's *Search* table → `namesInclude`; the exact-match sites →
  `namesEqual` (D4: the row shows its shown name only); the sort sites → `compareNames` by the
  shown name (21 `localeCompare` lines to check, *Counts*; not every one is a name).
- `TemplateItemsBrowser` already moved in T.2.
- Tests: in a TW app, "milk" finds 牛奶 on the pantry, cooking (recipe and item), the cart,
  the 4 settings Items tabs and `NewItemDialog`; typing "Milk" hides **Create** when 牛奶 has
  `en: 'Milk'`; a TW name list sorts in Zhuyin order.
- Mutation checks: `namesInclude` reads only the shown name (the "milk finds 牛奶" test);
  `NewItemDialog` compares with the shown name only (the Create test).
- Gate.

**As built / corrections (D.4):**

- One helper file, `lib/catalogNameRows.ts` (in the guard's `HELPER_FILES`):
  `rowNameIncludes`, `rowNameEquals`, `shownName`, `compareRowsByName` and `sortRowsByName`.
  Each reads `namesOrLegacy(row.names, row.name)`, so a fixture with only `name` works.
  `compareRowsByName` compares the shown names with `compareNames`, THEN the ids: the
  collator gives 0 for "Milk" and "milk", so without the id the order follows the input.
- `sortItems`, `sortTagsByName`, `sortTagsByTypeAndName` and `buildDepthFirstTagList` take
  the app language as a REQUIRED argument, so `tsc` lists every caller. `useTagsWithDepth`
  passes `useAppLanguage()`.
- **`deriveFilterAxes` takes the language, not a name function** (D.3 gave it `nameOf`). It
  needs the language for the tag tree order too, and one argument cannot disagree with
  itself. `ShelfDetailView` passes `useAppLanguage()`.
- Every search and exact-match site of the design table moved, plus the sorts it names.
  `NOT_MOVED_YET` holds only D.5 entries now (16 entries); it was 39 after D.3.
- **The cooking highlight** (carry note from D.3): a recipe or item found by its
  other-language name shows its shown name with NO mark. That follows decision D4 (no hint),
  and a mark can only cover text that is on screen. Tested with a control that shows the
  mark when the text is in the shown name.
- Tests: `routes/catalogNames.search.test.tsx` (16), `lib/catalogNameRows.test.ts` (6), two in
  `NewItemDialog.test.tsx`, two in `sortUtils.test.ts`, and the two D.3 review call-site tests
  (`ShelfDetailView.test.tsx`, `ImportCard/index.test.tsx`). Each search fixture stores the TW
  name as the mirror, so a page that reads the mirror fails, and so does one that reads only
  the shown (TW) name.
- A tie by id cannot be shown on a local-mode screen: Dexie returns rows in id order, so the
  input is already in tie-break order. The tie is tested on the helper and on `sortItems`.

### D.5 Units and the one name field

- Units: the 10 `DEFAULT_PACKAGE_UNIT` use sites in 8 files (*Counts*; the design named 3)
  and every displayed `packageUnit` / `measurementUnit` → `useUnitName()`. Unit text inside
  computed strings (`quantityUtils.ts:398`, `inventoryLogDisplay.ts:75`) takes the shown unit
  as an argument.
- The one name field of each edit form and create dialog: its value is `names[appLanguage]`
  (empty when missing, the other name as placeholder, D5); on save it sends `names` with that
  language set (or removed when emptied and another language has a value). The units fields on
  `ItemForm` the same. The dirty check compares the whole map.
- Tests: in TW, an item with `packageUnit: 'pack'` and no maps shows 包; editing the TW name of
  `{ en: 'Milk', tw: '牛奶' }` keeps `en`; a TW app on `{ en: 'Milk' }` shows an empty field
  with placeholder Milk and saving it unchanged sends no `tw`.
- Mutation check: the form sends `{ [language]: value }` only (the "keeps en" test).
- **The cloud restore always sends the names map** (owner decision 2026-11-30, option 2 of
  the W.5 review). W.5 sends a backup row's map only when its `mirrorName` equals the row's
  `name`, so a TW-mirrored row is sent with `name` only and a NEW row created by the
  restore loses the file's other language. Once every screen reads `names` (this PR), the
  mirror no longer matters to the screens: `nameImportFields` / `unitImportFields` in
  `lib/catalogNameBackup.ts` send the map for every row that has one. No server change.
  PR 3 and PR 4 ship in the same release, so no production restore runs in between.
  This also closes the other two gaps of *As built / corrections (W.5)*: a `replace` of a
  TW-mirrored row then applies the file's whole map (the same rule as an EN-mirrored row),
  and the copy after sign-in (`usePostLoginMigration.ts`, `fetchLocalPayload` then
  `importCloudData`) carries both onboarding languages to cloud for a TW user too.
  Tests:
  - a cloud `clear` restore of a TW-mirrored row `{ en: 'Milk', tw: '牛奶' }` creates a row
    with both names;
  - a cloud `replace` of a TW-mirrored file row over a stored `{ en: 'Whole milk', tw: '牛奶' }`
    stores the file's `{ en: 'Milk', tw: '牛奶' }`;
  - the copy after sign-in of a TW onboarding (`usePostLoginMigration.test.ts`): the
    `bulkCreateItems` input of the milk row carries `names` with both languages.
  Mutation: put back the "mirror equals name" condition → all three red.
- Gate.

**As built / corrections (D.5):**

- **Units.** Every shown unit goes through `useUnitName()`: the item card
  (`ItemStockSummary`), `QuickUpdateDialog`, `CartAmountDialog`, the cart row's amount
  button, `GroupCard` (`defaultPackageUnit`), the item Log tab and the unit switch dialog.
  `logUnitOf` / `logAmountsOf` take the shown units from the caller (`ShownUnits`:
  `packageLabel`, `measurementLabel`). `getStockPreview` gets the shown package unit from
  both callers; its own `DEFAULT_PACKAGE_UNIT` fallback is left for tests only. A new
  helper, `rowUnitNames(row, field)` (`lib/catalogNameRows.ts`), reads a unit map with the
  `withItemNames` rule (missing map: from the old field; empty map: no unit).
- **The first test fixture was changed** (carry note from D.1): "`packageUnit: 'pack'` and
  no maps shows 包" needs a unit-table lookup the design does not ask for. The tests use
  an EMPTY unit map (shows 包 / "pack") and maps with both languages instead. Known gap: a
  web bundle from before PR 3 sends `packageUnit` only, so the server stores
  `{ en: 'pack' }`, and that item shows "pack" in a TW app.
- **The one name field.** `lib/nameField.ts` holds the rule: `nameFieldText`,
  `nameFieldPlaceholder`, `withNameFieldText` (raw text, so a space can be typed),
  `sameNames`, `hasAnyName`, `nameSave`. `ItemForm` holds the name and both units as
  MAPS (`names`, `packageUnitNames`, `measurementUnitNames` replace `name`, `packageUnit`,
  `measurementUnit` in `ItemFormValues`). `TagInfoForm`, `TagTypeInfoForm`,
  `VendorInfoForm`, `RecipeInfoForm` and the shelf page keep their text state and give
  `onSave` a `NameSave` (`{ name, names }`); the pages pass `names` as the hooks'
  `newNames`. Required only when no language has a name (D5); the empty field shows the
  other language as its placeholder.
- **`useApplyUnitSwitch` takes `newNames` now** (the plan had it in PR 5 task F.4). The
  Info tab saves through it when the tracked unit changes, so without it a rename made in
  the same save would be sent as `name` only. The server already applies maps there.
- **Creates are unchanged** (not what the plan said). The plan's "each edit form and create
  dialog" would change about 15 create paths (dialogs, search Create, the item tabs' New
  buttons). They still send the typed `name`, and the new row's language comes from the
  text (`namesFromLegacyName`). The reads of the typed name in `tags/index.tsx` and
  `shelves/index.tsx` are in the guard's `NOT_CATALOG` with that reason. To decide with
  PR 5's `LocalizedNameField` (`fold={false}`).
- **The guard's `NOT_MOVED_YET` is empty and deleted.**
- **The cloud restore sends every map** (`nameImportFields`, `unitImportFields`). The
  three W.5 gaps are closed. The cloud E2E test that pinned the gap now expects both
  names and the EN mirror; it has not run in Playwright yet.
- **A test trap.** The local "only `name`" rule sets the language of the TEXT. So a test
  that types a Han name into the TW field passes even when a page forgets `newNames`. The
  route tests type a Latin name into the TW field; then a missing `newNames` replaces the
  EN name and the test fails.

### D.6 E2E, browser check, docs, gate

- New `e2e/tests/catalog-names.spec.ts`, in `local` and in `CLOUD_SPECS` (not `NEON_SPECS`):
  1. `user sees catalog names in the app language`: an item `{ en: 'Milk', tw: '牛奶' }`;
     switch to 繁體中文; the card shows 牛奶; switch back; Milk.
  2. `user can find an item by its other name`: TW app, search "milk", 牛奶 is listed.
  3. `user sees a name with one language in both apps`.
  4. Local only (`test.skip` outside `local`): `user keeps their names after the update`. An
     init script creates the database at Dexie version 22 with native IndexedDB (native
     version 220, the v22 stores and indexes of `upgradeV22.test.ts`'s fixture) and one item
     `牛奶` with no `names`; the app opens it at 23; in EN the card shows Milk. If Dexie
     refuses a database built this way, drop this test, keep `upgradeV23.test.ts`, and say so
     in the report.
  Seed through the UI or `makeGql` for cloud, Dexie seeds for local (`tx.oncomplete`).
- `a11y.spec.ts`: no new page; no change.
- **Browser check (D12):** sort a TW name list in desktop Chrome, desktop Safari and iOS
  Safari; write in the design's *As built* what order each gives (`resolvedOptions().collation`
  and the first five names).
- Docs: root `CLAUDE.md` *Name Display Convention* (names come from `displayName`);
  `apps/web/src/hooks/CLAUDE.md` (`useDisplayName`, `useUnitName`); `apps/web/src/routes/CLAUDE.md`
  (search matches all languages); `e2e/CLAUDE.md` (the new spec); cloud spec count. Design doc
  *As built: PR 4*. `docs/INDEX.md`.
- Gate, then `pnpm test:e2e:all`.

**As built / corrections (D.6):**

- **Review fixes of D.5, each proved by its mutation.** S1: two `newNames` call sites had no
  test. `routes/settings/household/catalogNames.form.test.tsx` gained *user renames a tag
  type in TW and the EN name stays* (the tags page's edit dialog), and
  `hooks/catalogNameWrites.local.test.tsx` *user in TW can rename the item with a Latin name
  in the same unit switch*. Removing `newNames: data.names` from the tags page, or
  `...newNames` from the local `useApplyUnitSwitch`, turns its test red. S2: `ItemForm`
  passed an empty unit as `undefined`, so `UnitInline`'s English fallback "(pack)" showed
  in a TW app beside five fields. It now passes the translated default
  (`packageUnitLabel`, `measurementUnitLabel`); the old form turns the new TW test red.
- The five "not offered Create" tests in `routes/catalogNames.search.test.tsx` now wait for
  the search row's clear button before they check that Create is absent. With
  `rowNameEquals` answering `false`, all five go red.
- **Rebase** onto `develop` at `fb1f6859` (#465, #466). Three conflicts, all the same import
  line in `routes/shopping/$vendorId.tsx` (#466's `useAppNavigation` beside this branch's
  `useDisplayName`); both kept. The Back plan's tests stayed green.
- **`e2e/tests/catalog-names.spec.ts`**, 4 tests (see `e2e/CLAUDE.md`). `FixtureItem` gained
  an optional `names` (both seeders). **Correction:** the plan's test 2 ("TW app, search
  milk") cannot fail in cloud, because the server's mirror of `{ en: 'Milk', tw: '牛奶' }`
  is "Milk". The spec searches 牛奶 in an EN app instead. Test 4 (a Dexie v22 database built
  with native IndexedDB) works; Dexie accepts it.
- **Browser check (D12):** Chromium 145 and WebKit 26.0 through Playwright both give
  `collation: 'zhuyin'` and the same order. Real Safari (macOS, iOS) is a manual owner check.
  Details in the design's *As built: PR 4*.
- Docs: root `CLAUDE.md` (status, *Name Display Convention*), `apps/web/src/hooks/CLAUDE.md`
  (*Showing, searching and sorting names*), `apps/web/src/routes/CLAUDE.md` (the search
  snippet), `apps/web/src/db/CLAUDE.md`, `e2e/CLAUDE.md`, the design (*As built: PR 4*, and
  the log snapshot names are not mirrors), six stale code comments.
- **Not done, against the plan:** `names` stays optional in the types (see the design's
  Known gaps).
- **Gate**, 2026-11-30: `pnpm lint`, `pnpm build` (no `TS6385`), `build-storybook`,
  `pnpm check` all exit 0. `pnpm test`: web 4945 in 445 files (4819 in 431 on `develop` at
  `fb1f6859`), server 3269 in 98, `scripts/spec` 80 (one web test failed once under load and
  passed alone and in a second whole run). `pnpm test:e2e:all`: `local` 233 passed / 14
  skipped, `cloud` 266 passed / 10 skipped / 1 failed, `cloud-neon` 41 passed, `pwa` 79
  passed. The cloud failure, `item-list-state-restore.spec.ts:470` (scroll restored with the
  filter panel open: `scrollTop` 0 where at least 2692 was expected), passed 4 of 4 when its
  file ran alone. Its 40 items are named Item 01 … Item 40 (zero-padded), so their name order is
  the same with the old and the new collator.
- **Rebased onto `develop` at `41b81232`** on 2026-12-01, after #467 (quick edit stock
  settings) and #468 (`compareTies` in `sortUtils.ts`). Conflicts in `QuickUpdateDialog.tsx`,
  `ItemForm.tsx`, `routes/items/$id/index.tsx`, `sortUtils.ts` and its test,
  `playwright.config.ts` and three CLAUDE.md files. Then three commits brought #467 and #468
  under the PR 4 rules: `compareTies` calls `compareRowsByName` (shown name in the app
  language, then id); the quick edit Package Unit field edits the app-language name of the
  unit map and the save sends `newNames`; `planItemSettingsChange` takes `language`;
  `switchedToUnitOf` takes the shown units and the translated default.
- **Gate after the rebase**, 2026-12-01: `pnpm lint`, `pnpm build` (no `TS6385`),
  `build-storybook`, `pnpm check` all exit 0. `pnpm test`: web 5107 in 453 files, server
  3269 in 98, `scripts/spec` 80, all passed. `pnpm test:e2e:all`: `local` 242 passed / 16
  skipped, `cloud` 278 passed / 10 skipped, `cloud-neon` 41 passed, `pwa` 79 passed. All
  green; the `item-list-state-restore.spec.ts` failure of the first gate did not repeat
  (#468 fixed a scroll jump on that page).

---

## PR 5: web form — `feature/catalog-name-i18n-form`

Branch from `origin/develop` after PR 4 is merged.

**What the user gets:** every edit form shows the app-language name first and folds the other
language under **Other languages** (closed, with the other name in the summary line). The two
unit fields on the item Info page do the same, and suggest units from the built-in table of 44
("bottle · 瓶"); a pick sets both languages.

**What the developer gets:** one field component, `LocalizedNameField`, for 6 forms and 2 unit
fields, with one rule for "required" (D5) and one for "dirty". **Cost:** a bigger form, one
more component and its story.

### F.1 `LocalizedNameField`

- `apps/web/src/components/shared/LocalizedNameField/` (`LocalizedNameField.tsx`, `index.ts`,
  a story, a smoke test). Props: `value: LocalizedNames`, `onChange`, `label`, `required`
  (D5: only when no language has a value), `fold` (default `true`; create dialogs pass
  `false`), `error`, `suggestions?` (a render slot for F.3 and P.2).
- The fold: a `<details>` / `<summary>` or the repo's collapsible; closed by default; the
  summary is "Other languages" plus " · {other value}" when one exists (D3). One labelled input
  per other language (`common.nameLanguages.en` / `.tw`).
- i18n keys: `common.otherLanguages`, `common.nameLanguages.en`, `common.nameLanguages.tw`
  (TW drafts; the owner checks them on the UI, D23).
- Stories: TW app with both names; TW app with EN only (empty field, grey placeholder); EN app;
  create mode (no fold). Smoke tests assert the summary text and the placeholder.
- Tests: required rule; the placeholder is not sent and not "dirty"; typing in the fold
  changes only that language.
- Mutation checks: required always (the "EN only" save test); the summary without the value.
- Gate.

### F.2 The six edit forms

- `ItemForm` (name), `TagInfoForm`, `VendorInfoForm`, `RecipeInfoForm`, `TagTypeInfoForm` in
  `EditTagTypeDialog`, and the shelf page `settings/household/shelves/$shelfId.tsx` (D17).
  Create dialogs (`NewItemDialog`, `AddNameDialog`, `NewVendorDialog`, `NewRecipeDialog`,
  `AddShelfDialog`, the item Tags tab "New tag") use `fold={false}`.
- The dirty check of each form compares the whole map; `useRegisterSaveControl` keeps working.
- Tests per form: edit the other language in the fold, Save, the request carries both; the
  unsaved dialog opens after a change in the fold only.
- Mutation check: compare only the app language in `ItemForm`'s dirty check (`ItemForm.tsx:263-271`).
- Gate.

### F.3 The unit fields and their suggestions

- `ItemForm`: package unit and measurement unit as `LocalizedNameField`, `required={false}`.
- `apps/web/src/components/item/UnitSuggestions/` (new): matches `templateUnits` by
  `namesInclude`; each row "app name · other name"; a pick sets the field's map to the row's
  `names`. One table for both fields.
- Tests: typing "piece" in EN lists 14 rows ("piece · 顆", "piece · 個", …); picking "piece · 顆"
  sets `{ en: 'piece', tw: '顆' }`; typing 瓶 in TW lists "瓶 · bottle".
- Mutation check: a pick sets only the app language.
- Gate.

**As built / corrections (F.3):**

- The package unit changed in `StockSettingsFields`, so the Info tab AND the quick edit dialog
  have the field and the list. Its props are now `packageUnitNames` /
  `onPackageUnitNamesChange` (the whole map). `NewItemDialog`'s package unit got the same
  field (`fold={false}`) and list, so a create sends both languages after a pick.
- `UnitSuggestions/` exports a hook, `useUnitSuggestions`, that gives a `LocalizedNameField`
  its `onChange`, `inputProps` and `suggestions`; plus `matchUnits`, `unitRowText`,
  `keepDialogOpenForSuggestions` and the listbox component `UnitSuggestions`.
- "piece" in EN lists 14 rows: correct (`templateUnits` has 14 rows with EN "piece"). Table
  order puts "piece · 個" first, then "piece · 顆".
- Not in the plan: no row is highlighted until an arrow key, so Enter on typed text still
  submits the form; a key pressed while an IME composes is left to the IME (also in
  `NewItemDialog`'s name field, where Enter creates).
- Review fixes: the list is a Radix Popover (new dependency `@radix-ui/react-popover`), in a
  portal, so the quick edit dialog's accordion (`overflow-hidden`) does not cut it off. The
  popover is its own Radix layer, so Escape closes the list first and the dialog second
  with no dialog-side code (the first version's `keepDialogOpenForSuggestions` is gone).
  The listbox, not each row, prevents `mousedown`, so its scrollbar keeps the focus.
- Review fix, `fold: false` (the Add dialog): after a pick, typing kept the hidden other
  language, so "tin" was saved as `{ en: 'tin', tw: '瓶' }`. Now typing in a field with no
  fold keeps only the app language. The other create dialogs' NAME fields hold a plain
  string, so they cannot keep a hidden language.
- `StockSettingsFields`' `packageUnitPlaceholder` prop is removed (no caller passed it).
- The measurement unit list is on only while the item tracks in measurement (the field is
  disabled otherwise).

### F.4 Unit switch with a new unit map

- On the item Info page a changed `targetUnit` still goes through the unit-switch dialog and
  `useApplyUnitSwitch`. Check that the unit maps travel in `updates` of that path (local
  `applyUnitSwitchBatch`, cloud `applyUnitSwitch`), and that the cloud `applyUnitSwitch`
  resolver writes them with `unitNamesForWrite`. **If the cloud resolver's input has no unit
  map fields, that is a server change**: stop and say so (it would need its own server PR
  before this one).
- Tests: a switch to measurement with a picked unit, with stock at two locations, converts both
  and stores the unit map.
- Gate.

**As built / corrections (F.4):**

- No code change was needed. PR 4 task D.5 had already added `newNames` to
  `useApplyUnitSwitch`, and the Info tab passes `infoNameMaps(pending.values)` there. The unit
  maps travel in `newNames`, NOT in `updates` as this task said: a map inside `updates` is still
  dropped in both modes on purpose (`withoutNameMaps`, `toConfigInput`).
- The server needed nothing. `ApplyUnitSwitchInput.updates` is `UpdateItemInput`, which has
  `packageUnitNames` and `measurementUnitNames`, and the resolver writes the item through
  `buildItemUpdateData`, which calls `unitNamesForWrite` for both units.
- Tests added: local and cloud route tests (switch to measurement with a picked unit, and back
  to packages with a picked package unit, both with stock at two locations), and one server
  test (`applyUnitSwitch` writes both unit maps and their mirrors).
- Mutation checks, each red:

  | Mutation | Red tests |
  |---|---|
  | local `useApplyUnitSwitch`: `updates` without `...newNames` | 3 in `routes/items/$id/unitSuggestions.test.tsx` (the 2 new, and F.3's TW keyboard pick) |
  | cloud `useApplyUnitSwitch`: `toConfigInput(input.updates, undefined)` | 3 in `routes/items/$id/index.cloud.test.tsx` (the 2 new, and D.5's rename in a switch) |
  | server `applyUnitSwitch`: both unit maps set to `undefined` before `buildItemUpdateData` | 1 in `catalog-names.resolver.test.ts` (the new one) |

### F.5 E2E, a11y, docs, gate

- `catalog-names.spec.ts`: `user can type a name in the other language` (open the fold, type,
  Save, switch language, see it); `user can pick a unit from the list`.
- `a11y.spec.ts` (local and pwa): the item Info page and the tag edit page with the fold open,
  light and dark. Cloud: one axe scan in `catalog-names.spec.ts` with `checkA11y` /
  `e2e/helpers/axe.ts`, because `a11y.spec.ts` does not run in cloud.
- Docs: `apps/web/src/components/CLAUDE.md` (`LocalizedNameField`, `UnitSuggestions`),
  `apps/web/src/routes/items/CLAUDE.md` (the Info page fields), the settings `CLAUDE.md`
  files for the four edit pages. Design doc *As built: PR 5*. `docs/INDEX.md`.
- Gate, then `pnpm test:e2e:all`.

**As built / corrections (F.5, and F.1 and F.2, which had no block):**

- **F.1** (`7b6f9088`, review fixes `37bd4fca`): as planned. Added in review: `inputProps`
  and a forwarded ref reach the app-language input (for the F.3 combobox); the error has
  the id `${id}-error` and the input names it in `aria-describedby`; the summary value
  carries the input classes (`capitalize`). The fold inputs' accessible names are
  `common.nameInLanguage` ("Name (Traditional Chinese)").
- **F.2** (`7ea5574d`, `5a2ae23f`, `82a99030`, `8cd7d9cb`): the six edit forms as planned.
  **Changed by the owner (2026-12-01):** every create uses the app-language field and stores
  the typed text under the app language, in this PR: 17 paths, 6 of them creates from a
  search row (the four Settings Items tabs, the pantry shelf view, the cart page). Whether
  the search creates should follow the rule is an open owner question. `AddNameDialog` keeps
  its string API (locations use it) and gained `inputClassName`, so vendor and location
  names keep their casing. 34 E2E `getByLabel('Name')` lines became exact.
- **F.5 E2E**: 5 tests in `e2e/tests/catalog-names.spec.ts` (own fixture, every write read
  back from the backend) and 4 axe scans in `a11y.spec.ts`. The table, with the mutation
  that turned each red in `local` and `cloud`, is in `e2e/CLAUDE.md`. The scans open the
  fold FIRST: a click outside the unit list closes it. A scan with the list's rows made
  `role="presentation"` failed with `aria-required-children`, so the scan reaches the portal.
- **The flaky search test was a page bug.** `catalogNames.search.test.tsx` › *user finds 牛奶
  by "mil" on the recipes Items tab* failed about 1 run in 3: the recipe Items tab drew its
  rows before `useRecipe` answered, so every item showed unchecked, then the assigned ones
  were mounted again in their own group and the row the test held left the page. Probed: it
  failed in each run where the items loaded first (4 of 4) and passed in each other run.
  Fix: the rows wait for the recipe (`e7bc269e`); new test `items.recipeLoad.test.tsx` (red
  before, green after); the old test passed 12 of 12 runs.
- **Not fixed:** `ImportCard/index.test.tsx` › *user in a TW app sees the TW name of a
  conflicting item* (`Unable to find role="dialog"` in two whole web runs under load). It
  passed 8 of 8 alone, 6 of 6 as a file, 20 of 20 with 10 copies at once; no cause proved.
- **Stale carry note:** `NewItemDialog`'s Escape guard was removed in the F.3 review (the
  popover is its own Radix layer), and `NewItemDialog.cloud.test.tsx` tests Escape on the
  open list.
- **Gate**, 2026-12-01: `pnpm lint`, `pnpm build` (no `TS6385`), `build-storybook`,
  `pnpm check` all exit 0. `pnpm test`: web 5209 in 463 files (5208 in 462 before F.5),
  server 3270 in 98, `scripts/spec` 80. `pnpm test:e2e:all`: `local` 250 passed / 17 skipped (5m39s), `cloud` 283 passed / 10 skipped (5m24s), `cloud-neon` 41 passed (12m11s), `pwa` 83 passed (1m56s); all four green on the first run, no retry. The 34 exact `getByLabel('Name')` lines of `82a99030` ran here for the first time.

---

## PR 6: template suggestions — `feature/catalog-name-i18n-suggestions`

Branch from `origin/develop` after PR 5 is merged.

**What the user gets:** while typing an item, tag, tag type or vendor name, a list suggests
template entries ("牛奶 · Milk"). Picking one opens a dialog that shows what would change and
lets the person choose: the names, the tags, the unit group and the consume amount (items).
Missing tags can be created from the template after a second confirmation. Nothing is applied
without that choice.

**What the developer gets:** one index (`templateSuggestions.ts`), one dialog with a pure rule
function (`applyChoices`) that is tested without the UI. **Cost:** two dialogs and a list to
keep tested.

### P.1 The suggestion index

- `apps/web/src/lib/templateSuggestions.ts` (new): built once from `template.ts`, per kind;
  `suggest(kind, text)` uses `namesInclude`; same kind only; nothing for an empty text.
- Tests: "Snacks" in an item field suggests no tag; "milk" suggests 牛奶 in a TW app.
- Gate.

**As built / corrections (P.1):**

- `suggest(kind, text)` returns `TemplateSuggestion<K>` entries: `{ kind, key, names, template }`, so
  the apply dialog (P.3) gets the whole template row. Kinds: `item`, `tag`, `tagType`, `vendor`.
  Template order; nothing for a blank text. `suggestionText(names, language)` is the row text
  ("牛奶 · Milk"), with one name when both are the same ("IKEA").

### P.2 The list in the name fields

- The fields of the design's *Which name fields get it* table: item (`NewItemDialog`, Info
  page), tag (edit page, `AddNameDialog` for tags, "New tag"), tag type (`EditTagTypeDialog`,
  its create dialog), vendor (edit page, `NewVendorDialog`). Not recipes, shelves or search
  boxes (D16). Not for a household `member` (`usePermissions().canEditCatalog`).
- A pick does not change the field; it opens the apply dialog.
- Tests: the list shows in each field; not in the pantry search; not for a member.
- Gate.

**As built / corrections (P.2):**

- The combobox of the unit list moved into a shared `components/shared/SuggestionList`
  (`useSuggestionCombobox`), with no change in the unit list's behaviour. The template list
  (`components/shared/TemplateSuggestions`, `useTemplateSuggestions`) uses it.
- **`NewItemDialog` is different:** its name field already had its own inline list, so item
  templates join that list in a "Suggested names" group after the Create row, only while the
  Create row shows, and without a template whose name an item already has. So the name list and
  the unit list are never two popovers.
- Wired fields and their pick placeholders for P.3 (each a `_picked…Template` state with a
  TODO comment for P.3, all removed in P.3): `ItemForm` (item Info tab), `NewItemDialog`, `TagInfoForm` (tag Info page
  and the Settings › Tags Add Tag dialog), `TagTypeInfoForm` (its create dialog and
  `EditTagTypeDialog`), `VendorInfoForm`, `NewVendorDialog`, and in the routes
  `routes/items/$id/tags.tsx` (New Tag, New Tag Type) and `routes/items/$id/vendors.tsx`
  (New Vendor) for their `AddNameDialog`s.
- Added beyond the design's table: the item Vendors tab's New Vendor dialog (a vendor name field,
  like the item Tags tab's New Tag).
- A manager's name input is a combobox now: 25 test queries changed from `textbox` to `combobox`.

### P.3 The apply dialog and its rule

- `apps/web/src/lib/applyTemplate.ts` (new), pure: `defaultChoices(current, template)` and
  `applyChoices(current, template, choices)`.
  - Names: one row per language; checked when empty, unchecked when different, "already set"
    when equal.
  - Tags: each template tag; "already added" when the item has it; checked.
  - Units (items): ONE group for package unit, measurement unit and amount per package; checked
    when each of the three is empty or equal, else unchecked.
  - Consume amount (items): "empty" = the create defaults `consumeAmount: 1`, `targetUnit:
    'package'` (D26). When the template's `targetUnit` is `'measurement'` and the item does not
    already have the template's measurement unit, the consume row is checked only together
    with the unit group: checking it checks the group, unchecking the group unchecks it.
  - A picked unit writes both languages from `templateUnits`.
- `apps/web/src/components/item/ApplyTemplateDialog/` (new) with a story and a smoke test.
  Apply writes into the form (create dialog: part of the create; edit form: unsaved changes).
  Cancel changes nothing. `NewItemDialog` keeps the applied units and consume amount and
  passes them to `useCreateItem`.
- Tests (`applyTemplate.test.ts`, every row of the design's table and D26): an item with 1
  package gets the consume row checked; an item with 2 packages gets it unchecked; a
  measurement template on an item with no measurement unit links the two rows.
- Mutation checks: drop the link (the "consume without unit" test); treat `consumeAmount: 1`
  with `targetUnit: 'measurement'` as empty.
- Gate.

**As built / corrections (P.3):**

- `lib/applyTemplate.ts`: `templateRows(current, entry, tagMatches?)`, `defaultChoices`,
  `applyChoices`, `withUnitsChoice` / `withConsumeChoice` (a checkbox press, with the D26 link),
  `matchTemplateTags(keys, tags, tagTypes)` and `unitNames(key)`. The household tags are a third
  argument (`tagMatches`), not part of `current`. `current` holds `names`, and for items
  `settings` (the units, the amount per package, the consume amount, `targetUnit`, `consumable`)
  and `tagIds`. A caller with no such fields leaves them out, and the dialog shows no such rows.
- A unit field that holds only part of the template unit (`{ tw: '瓶' }` for the bottle) counts as
  "empty": nothing is lost, and Apply adds the other language. A name or unit equal in a
  different case counts as "same" and is not re-applied.
- **The D26 link** (after the P.3 review): the consume row is linked when the template consumes
  in its measurement unit and the item lacks that unit (no unit, or another one; a unit in one
  language only counts as having it) OR has no amount per package. The item form needs an amount
  per package to track in a measurement unit, and `NewItemDialog` has no check. The item's OWN
  amount per package (500 mL a bottle) does not link: "consume 250 mL" works with it.
- A non-consumable item (`consumable: false`) gets no consume row: it counts whole pieces.
- `components/item/ApplyTemplateDialog/`: `ApplyTemplateDialog` (draws the rule) and
  `ApplyItemTemplateDialog` (reads `useTags` / `useTagTypes` and passes `matchTemplateTags`;
  mounted only while a template is picked, and opens once both lists have loaded, so the
  default choices see the real tags).
- **The item Info tab offers no tag rows.** `ItemForm` has no tag field (the item Tags tab edits
  tags and writes them on its own Save), so Apply could not put a tag into the form as an
  unsaved change. The item Info tab passes no `tagIds`, and the dialog lists no tags there.
  `NewItemDialog` does offer them: the create sends the applied `tagIds`.
- **A template tag the household does not have** is listed ("not in this household yet") with no
  checkbox (until P.4). TODO comments for P.4 (removed in P.4) marked the two places P.4 changed: the "missing" row in
  `ApplyTemplateDialog.tsx` and the header of `ApplyItemTemplateDialog.tsx`. `applyChoices`
  skips a "missing" row.
- `NewItemDialog` keeps the applied names, measurement unit, amount per package, consume amount
  and tags in state, lists the ones it has no field for under its fields ("From the template:
  …"), and passes them to `useCreateItem`. It still sends no `consumeAmount` when no template
  gave one.
- **Review fixes (P.3 review):** the dialog resets its choices on every open (a second pick of
  the same entry reused the old ones: `suggest` returns the same object); a create field keeps the
  applied other language only while its text is still the applied name (`fieldNames` /
  `namesFromField` in `lib/nameField.ts`; "Milk" edited to "Oat milk" no longer creates
  `{ en: 'Oat milk', tw: '牛奶' }`); the focus goes back to the name input after Apply, Cancel or
  Escape (`returnFocusRef`, the same fix as the quick edit confirm, `a25efaa8`); a failed tag
  list shows "The tags could not be loaded, so none are offered."; `applyChoices` adds a tag
  once; the consume row reuses `items.form.consumeAmount.label`; the unit group says
  "Unchecking the units also unchecks Amount per Consume." when linked.
- `AddNameDialog` hosts the apply dialog itself. Its `templateSuggestions` prop is now
  `{ kind, appliedNames, onApply }` (it was `{ kind, onPick }`): Apply sets the app-language text
  through `onNameChange` and gives the whole map to `onApply`; the caller creates with
  `namesFromField(name, language, appliedNames)` (`namesFromField` takes a third argument).
- On the item Info tab a new `targetUnit` from Apply is the same change as the switch: Save runs
  the same converted amounts dialog (tested in `routes/templateSuggestions.fields.test.tsx`, a
  target of 2 packages becomes 1872 mL).
- Review fixes from P.2: one test per member guard (`ItemForm.templates.test.tsx`);
  `NewItemDialog` keeps the highlighted option by identity (kind + id or key), not by place;
  `NewVendorDialog` "Enter with no highlighted row saves".

### P.4 Tags that do not exist yet

- A chosen tag "exists" when a household tag `namesEqual`s either template name; with several,
  the one under the template's tag type wins. Missing ones go to a second dialog
  (`CreateTemplateTagsDialog`, story and smoke test); confirming creates each with its tag type
  and parent from the template (creating a missing type or parent too), with both names.
  Cancelling leaves them out and applies the rest.
- Cloud: creating tags needs `manager`; a member never reaches this (P.2).
- Tests: a missing child tag creates its missing parent first; two matches pick the one under
  the right type; cancel applies the rest.
- Mutation check: create the child before the parent (the parent id test).
- Gate.

**As built / corrections (P.4):**

- **First, the owner answer 2026-12-02:** a name row starts checked when its value equals the
  template's name of the OTHER language (`en: '牛奶'`, `tw: 'Milk'`): a name in the wrong
  field. `NameRow.otherLanguage`, same case and space rule as `namesEqual`. The design's
  risk row and apply dialog table say so.
- `lib/templateTagCreate.ts` (new): `templateTagPlan(chosenKeys, tags, tagTypes)` (pure: the
  types and tags to create, parents first, top-down; an existing parent or type is used) and
  `runTemplateTagPlan(plan, { createTagType, createTag })` (creates in order, passes each new
  id on, stops at the first failure and returns the ids made and the error; never throws).
- A created tag goes in its PARENT's type (an existing parent's type, or the planned
  parent's). Only a tag with no parent uses the template type (matched by name, else
  created). The plan said "its tag type and parent from the template"; with an existing
  parent under another type that would split one tree over two types.
- `lib/applyTemplate.ts`: a missing tag row starts CHECKED (the design's "tags: checked"), and
  `chosenMissingTags` returns the chosen ones. `ApplyTemplateDialog`'s `onApply` gets them as a
  second argument; `applyChoices` still leaves them out.
- `ApplyItemTemplateDialog` opens `CreateTemplateTagsDialog` (story and smoke test) on top of
  the apply dialog, runs the plan through `useCreateTagType` / `useCreateTag`, and calls
  `onApply` once: with the created chosen tags (Create tags), or without the missing ones
  (Leave them out, Escape). Focus goes back to the name input (`onCloseAutoFocus`). A new pick
  starts with no second dialog.
- **A failure half way:** the tags made so far stay; the item gets the chosen ones among them;
  the rest applies; toast `common.templateTags.createFailed`.
- Only `NewItemDialog` offers tag rows. The item Info tab offers none (owner answer
  2026-12-02: OK as built).
- New TW strings: 要從範本建立標籤嗎？; 此家庭還沒有這些標籤。建立後，品項會加上這些標籤。如果不建立，其他選項仍會套用。;
  要建立的標籤; 也會一併建立（上面的標籤需要用到）; {{name}}（上層標籤）; {{name}}（標籤類型）; 建立標籤; 不要建立;
  部分標籤無法建立。品項只會加上已建立的標籤。 (品項, not 物品, and the "also" heading, changed in the P.5 review fixes.)

### P.5 E2E, a11y, docs, gate

- `catalog-names.spec.ts` (local and cloud): `user can apply a template to a new item` (type
  "milk" in `NewItemDialog`, pick, keep the unit group and the consume row, create; the Info
  page shows 瓶, 毫升, 936 and consume 250 mL); `user can create missing template tags` (a
  household with no tags). Backend readback with `expect.poll` after a click.
- Axe: both dialogs, light and dark, local (`a11y.spec.ts`) and cloud (`checkDialogA11y` in
  `e2e/helpers/axe.ts`).
- Docs: `apps/web/src/components/CLAUDE.md` (the two dialogs), `apps/web/src/routes/items/CLAUDE.md`.
  Design doc *As built: PR 6*. `docs/INDEX.md` (status ✅ once released).
- Gate, then `pnpm test:e2e:all`.

**As built / corrections (P.5):**

- **The P.4 review fixes first.** (a) Create tags ran twice on two presses before React
  rendered again: the guard read the `creating` state, and both presses saw `false`. A ref
  now guards the run; tests for it and for Escape during the run, each proved by mutation.
  (b) The reset during render in `ApplyItemTemplateDialog` was dead code (`NewItemDialog`
  mounts it only while a template is picked): deleted, with a comment. (c) A test for one
  shared missing tag type (Frozen and Refrigerated plan Preservation once). (d) TW 品項, not
  物品, and 也會一併建立（上面的標籤需要用到）. (e) The second pick test checks that Escape still
  applied the package unit.
- **Test 1 runs in a TW app** (the plan's 瓶, 毫升 are the TW units): "milk" typed in a TW
  app lists 牛奶 · Milk. The household has no tags, so Apply opens the tags dialog; test 1
  presses 不要建立. The expected values (936, 250 mL, `measurement`) match the Milk template.
- **Test 2** checks the plan by reading the backend: three tags, two types, Drinks under Food
  & Dining, the item with the two chosen tags only.
- **Axe:** besides the two dialogs, the scans cover the name suggestion lists too: the Add
  item dialog with its "Suggested names" group, and the `TemplateSuggestions` popover on the
  tag detail page. Local in `a11y.spec.ts`; cloud in `catalog-names.spec.ts` (the dialogs,
  `checkDialogA11y`).
- **`pnpm test:e2e:all` is left to the main session** (one E2E run per machine). This task
  ran `catalog-names.spec.ts` and `a11y.spec.ts` in `local`, and `catalog-names.spec.ts` in
  `cloud`.
- **New TW strings of PR 6, for the owner's check (D23):** 建議名稱; 套用範本：{{name}};
  選擇要帶入表單的項目。按下「套用」之前，不會有任何變更。; 名稱; 標籤; 單位; 未設定; {{label}}：{{value}};
  {{value}}（已設定）; {{name}}（已加入）; {{name}}（此家庭還沒有這個標籤）; 無法載入標籤，所以這裡不提供標籤。;
  需要同時套用上面的單位。; 取消勾選單位，也會取消勾選每次消耗量。; 套用; 範本帶入：{{list}}; the separators
  「；」 and 「、」; and the nine of P.4 above. From PR 5, still to check: 其他語言, 英文, 繁體中文,
  「{{label}}（{{language}}）」, 建議單位.
- **After the `pnpm test:e2e:all` gate (2026-12-02): the list is in the page flow.** The gate
  failed 4 tests in `local` and `cloud`. Two were a real bug: the popover lay on top of the
  button under the field, so "Costco" typed and **Add Vendor** / **New Vendor** pressed
  pressed the row "Costco · 好市多" (`item-management.spec.ts:269`,
  `settings/vendors.spec.ts:82`). It was the PR 5 gap too (the unit list over **Create**).
  `SuggestionList` now renders in the flow; Escape goes through a `window` capture listener;
  a blur while a pointer is down closes the list after the release. New E2E test *user can
  type a package unit in the Add item dialog and press Create*. The other two were test
  queries: `/milk/i` also matched "Soy Milk · 豆漿", and the Info tab name is a `combobox`.
  See the design's *As built: PR 6*.

### After PR 6

- The owner checks the TW labels on the UI (D23).
- The cleanup PR (D10) is a separate plan: the web stops sending and selecting `name`,
  `packageUnit` and `measurementUnit` first, then the server drops them.

## Owner questions

None. The design decides every point this plan needs (D1 to D27). The plan's own choices are
listed in the report of the session that wrote it and in *Why six PRs*; if the owner wants
the four web PRs as two (the design's split), PRs 3 + 4 and PRs 5 + 6 can each merge as one
branch with no other change.
