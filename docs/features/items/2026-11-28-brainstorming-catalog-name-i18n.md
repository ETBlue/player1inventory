# Brainstorming: catalog names in two languages (English and Traditional Chinese)

Date: 2026-11-28 (questions asked on 2026-11-27 and 2026-11-28; the design's open questions
answered on 2026-11-29, in a second and a third round). Design:
`2026-11-28-catalog-name-i18n-design.md`. Plan: not written yet.

Branch: `feature/catalog-name-i18n`, from `develop` at `0bc5b87a`.

## The request (owner, 2026-11-27)

In the owner's words:

> I want to support multiple language (at least TW+EN) for item data. when user switches
> language, the item name switches language too.

## Today

| Fact | Where |
|---|---|
| The app has two languages, `en` and `tw` | `apps/web/src/lib/language.ts` (`Language = 'en' \| 'tw'`) |
| Every catalog row has ONE `name` string, in no known language | `apps/server/prisma/schema.prisma` (`TagType`, `Tag`, `Vendor`, `Item`, `Recipe`, `Shelf`); `packages/types/src/index.ts` |
| Units are free text on the item, one string each | `Item.packageUnit`, `Item.measurementUnit` |
| Onboarding writes each name in the language the person chose, once | `apps/web/src/hooks/useOnboardingSetup.ts` (`i18next.t(key)`) |
| The templates already have both names | `apps/web/src/data/template.ts` gives i18n keys; `en.json` and `tw.json` hold the text (`template.tagTypes`, `template.tags`, `template.items`, `template.vendors`) |
| `Item.wikidataUrl` exists, and its comment calls it a "future source for name internationalization" | `packages/types/src/index.ts`, `schema.prisma` |

So a person who switches the app language today sees the same names as before.

## Questions and answers

| # | Question | Options | Owner answer |
|---|---|---|---|
| 1 | Where do the names in other languages come from? | **A**: Wikidata, through `wikidataUrl`. **B**: the person types them, helped by the templates | **B**. The owner dropped Wikidata: "many items don't really have a wikidata link to reference to". `wikidataUrl` stays an optional link. Names do not depend on it |
| 2 | Which languages in the first version? | `en` and `tw` only; or also Korean, Japanese, Vietnamese, Indonesian, Filipino and Thai | **`en` and `tw` only.** The owner wants the other six later, but said "let's do nothing and just file an issue for languages other than TW and EN for now". That is issue #450. The data must be keyed by language code, with the list of name languages in one place, so a new language needs no migration |
| 3 | Which names get two languages? | items only; items, tags, vendors and recipes; or also tag types, shelves and units | **All of them**: items, tags, vendors, recipes, tag types, shelves and units. Units are the package and measurement units on an item |
| 4 | How does the form show the two names? | one field per app language, with the current language first; or one field and a language switch | **One field per app language.** The field for the current app language shows first, as "Name". The other language is folded under "Other languages" |
| 5 | What does the app show? | the name in the app language, then the other one; or the app language only | **The name in the app language. If that one is empty, the other language. Never blank.** Local and cloud mode both |
| 6 | What happens to the names that exist today? | put every name in one language; sort by script; sort, then fill from templates | **Sort, then fill from templates.** A name with Chinese characters goes to `tw`. Any other name goes to `en`. Then, if a name matches a template name in either language, the other language is filled from the template |
| 7 | What does onboarding write? | the chosen language only; both languages | **Both names, from the templates** (`i18next.t(key, { lng })`) |
| 8 | What happens when a person types a template name? | nothing; fill the other language | **Fill the other language** from the template |
| 9 | What do search and the "already exists" check look at? | the shown name only; all languages | **All languages.** Sorting by name uses the name shown |
| 10 | Machine translation? | yes; no | **No, not in this version.** It costs money for each call, it sends names to an outside service, and it can be wrong. A later, separate decision |
| 11 | Release order? | one release; server first, then web | **Server first, then web**, in two releases, like the last features |
| 12 | When? | now; after PR B of the relations Save | **After PR B of the relations Save** (`feature/item-relations-save-web`, being built now). Both touch the item Tags, Vendors and Recipes tabs |

The form mockup the owner chose (question 4), for a person whose app is in TW:

```
Name
[ 牛奶            ]
▸ Other languages
    English [ Milk ]
```

## The owner's decisions, numbered

The design doc cites these numbers ("decision 7").

1. Goal: names in at least TW and EN; a switch of the app language switches the names.
2. No Wikidata for names. `wikidataUrl` stays an optional link.
3. First version: `en` and `tw` only. Other languages: issue #450. Names are stored by
   language code, with the list of name languages in one place, so a new language needs no
   migration.
4. Scope: items, tags, vendors, recipes, tag types, shelves and units.
5. The form: one field per app language. The app language first, as "Name"; the other
   folded under "Other languages".
6. Display: the app language; if empty, the other language. Never blank. Both modes.
7. Existing names: a name with Chinese characters goes to `tw`, any other to `en`. Then a
   name that matches a template name in either language gets the other language from the
   template.
8. Onboarding writes both names from the templates.
9. A typed name that matches a template name fills the other language. **Replaced on
   2026-11-29 by decision D6** (see *Second round* below): no automatic fill; a suggestion
   list and an apply dialog instead.
10. Search and the "already exists" check look at all languages. Sorting uses the name
    shown.
11. No machine translation in this version.
12. Server first, then web, in two releases.
13. This feature waits for PR B of the relations Save.

## Decision

Build catalog names in two languages with the twelve answers above. The design doc says how:
the data shape, the GraphQL change, the migration and its backfill, the one display helper,
search, sorting, import and export, onboarding, the template fill, and the release order. It
ends with the questions that are still open.

## Rationale

- **The person types the names (answer 1).** A Wikidata link exists for few items, and a
  name that depends on an outside service can disappear. Typed names always work.
- **Two languages first (answer 2)** keeps the first version small. Storing names by
  language code means issue #450 adds a language to a list, not a column.
- **All catalog names (answer 3).** A pantry where the items switch language but the tags
  and vendors do not would look half done.
- **The app language first (answer 4)** means a person who uses one language sees one
  field. The other language is there for the people who want it.
- **A fallback, never blank (answer 5).** Most rows will have only one language for a long
  time. An empty name would make the row impossible to find.
- **Sort, then fill (answer 6).** The Chinese-character rule is right for almost every name
  in a TW and EN household. The templates give a correct second name for every row that came
  from onboarding, for free.
- **Search all languages (answer 9).** A person who types "milk" in a TW app should still
  find 牛奶.
- **No machine translation (answer 10)**: cost, privacy and wrong answers. The person can
  type the other name, and the templates fill the common ones.

## Found while writing the design (for the owner)

- **Units are free text, one string per item.** There is no list of units to translate.
  So "units get two names" means each item stores its units in two languages, the same way
  as its name. That is the recommendation. Open question 1 in the design doc asks.
- **No code anywhere refuses a duplicate name.** What the code calls a "duplicate check" is
  an exact-match check: when the typed text equals an existing name, the "Create" choice is
  hidden and the existing row is shown instead (`NewItemDialog.tsx`, `useItemSearchTail.ts`,
  the four Settings assignment tabs, `CookingControlBar.tsx`). The import conflict check
  (`detectNamedConflicts` in `lib/importData.ts`) also matches by name. Today no message
  says "this name exists", so there is no message to change. Open question 4 asks if one
  should be added.
- **A shelf's filter does not store labels.** `FilterConfig` holds tag, vendor and recipe
  ids only (`packages/types/src/index.ts`). Its labels come from the rows' names when the page
  shows them, so they switch language with no extra work.
- **The templates hold no recipes, shelves or units.** So the template fill applies to items,
  tags, tag types and vendors only.
- **Five template vendors have the same name in both languages** (Lopia, City Super,
  Mia C'bon, Jasons Market Place, IKEA), and 7-Eleven differs only in letter case. The fill
  must not write a second copy of the same name. Open question 9 asks.
- **The SQL migration cannot read `en.json` or `tw.json`.** The design proposes to copy the
  template name pairs into the migration as a fixed list, once. See *Where the template fill
  runs* in the design doc.

## Second round: the design's open questions (owner, 2026-11-29)

The design doc ended with 14 open questions. The owner answered all of them. The design
numbers these answers D1 to D14, so they do not mix with decisions 1 to 13 above.

| # | Question | Options | Owner answer |
|---|---|---|---|
| D1 | How do units get two names? | **A**: each item stores its units in two languages, plus a built-in unit table. **B**: a household list of units. **C**: only the built-in table | **A** |
| D2 | What goes into the old `name` column? | **A**: the first non-empty name in `NAME_LANGUAGES` order. **B**: the first language written. **C**: the last name typed | **A**. The new UI never reads it. It exists only for old bundles, the deploy window and old backups |
| D3 | How does "Other languages" look when folded? | **A**: closed, the summary shows the other value. **B**: closed, no value. **C**: no fold | **A**. "▸ Other languages · Milk". The fold appears only in edit forms (the item Info page; the tag, vendor and recipe edit forms). Lists and cards show the current language only |
| D4 | The text equals the OTHER language's name. What does the list say? | **A**: the row with a muted hint ("牛奶 · Milk"). **B**: the row as today, no hint. **C**: a message "this name exists" | **B** |
| D5 | Which name is required? | **A**: at least one language. **B**: the app-language field | **A, with a placeholder.** See *The placeholder change* below |
| D6 | When does a template fill the other language in a form? | **A**: at once, while typing. **B**: only on save | **Neither. A new design**: see *The suggestion list* below |
| D7 | May the template fill overwrite a typed name? | **A**: never. **B**: when the field holds an earlier template value | **No longer a question.** The apply dialog shows what would change, and the person chooses |
| D8 | Keep a test that compares the migration's template list with the locale files? | **A**: compare once, then freeze the test. **B**: a test that fails on every template change | **No test.** The template names move out of `en.json` / `tw.json` into the template data, as a `names` map per row (`names: { en: 'Milk', tw: '牛奶' }`), the same shape as catalog rows. That PR checks once that every row keeps the same names, then deletes the old `template.*` keys. The migration's `VALUES` list is printed ONCE by a script reading the template, then committed |
| D9 | A template with the same name in both languages (IKEA, 7-Eleven)? | **A**: store one name only. **B**: store it in both languages | **B**. No exceptions |
| D10 | When is the old `name` column removed? | **A**: a later cleanup PR. **B**: in web PR 2. **C**: never | **A**. Do NOT reuse it as an alias. Aliases are a separate future feature |
| D11 | A guard test against raw `.name` reads? | **A**: yes, with an allow-list. **B**: no, review only | **A**. The allow-list covers locations, households and people |
| D12 | Sorting by name in a TW app? | **A**: the default `zh-TW` (stroke) order. **B**: Zhuyin order. **C**: by the English name | **B**: `Intl.Collator('zh-TW-u-co-zhuyin')`. The plan checks Safari and Chrome. A browser without it falls back to stroke order |
| D13 | Log snapshots of a vendor or recipe name? | **A**: one string. **B**: the whole names map | **B** |
| D14 | Should the migration match a name that only contains a template name? | **A**: whole names only. **B**: yes | **A**. Case-insensitive, trimmed |

### The placeholder change (D5)

- The owner first said: when an item has no name in the app language but has one in the
  other, show the other name as the field's **default value**.
- Then the owner changed it to a **placeholder**, because that value is not saved. A
  default value would look like a saved name, and it is not one.
- Final rule:
  - the app-language field is EMPTY and shows the other name as its placeholder, in the
    normal muted placeholder style, visibly different from a value;
  - saving with the field empty stores nothing new for that language;
  - the app-language name is required only when the row has no name in ANY language.

### The suggestion list (D6, D7)

The owner replaced the automatic template fill with a choice the person makes:

1. While a person types in a name field, a list shows matching template entries. The match
   is across all languages.
2. Picking one opens a dialog. The person chooses what to apply.
3. **In this work the dialog offers names and tags only**, because that is all the template
   holds.
4. If chosen tags do not exist in the household, a second dialog asks to confirm creating
   them, with their tag type and parent as the template defines.
5. Nothing is applied without the person's choice. So D7 (may the fill overwrite a typed
   name?) no longer exists: the dialog shows what would change.

**Follow-up, out of scope:** grow the template with units, consume amounts, vendors and
recipes, and add those choices to the dialog. That is its own design, later.

Which name fields get the list was left to the design. It chose: item, tag, tag type and
vendor name fields, in edit forms and in the create and quick-create dialogs, because the
templates hold those four kinds. Not recipe or shelf names (no templates), and not the
search boxes (a second list would mix with the search results; an open point). The unit
fields get suggestions from the built-in unit table, which set both languages directly.

### Aliases (D10)

Household nicknames are a separate future feature, with its own issue:

- a separate field, for example `aliases: string[]`, with no language;
- used ONLY for search;
- shown nowhere: not in lists, not on cards, not in the suggestion list.

### Where the template data lives (owner agreed)

The template stays frontend data for now.

| Reason | Detail |
|---|---|
| Onboarding runs before sign-in, in local mode and offline | a server table would not be reachable there |
| No site-admin role exists | nobody could change a server template without a release anyway |
| It is tiny | 64 rows |

- If it grows a lot, the first step is a separate JSON file, loaded when needed and cached
  by the service worker.
- Move it to a database only when it must change without a release, when people who are not
  developers maintain it, or when it reaches a few thousand rows.
- The `names` map shape keeps that move a straight copy.

### Decision (second round)

Update the design with D1 to D14. The design's open-questions list becomes a *Decisions*
table, with a short list of points that are still open.

### Rationale (second round)

- **No automatic fill (D6).** A write that changes a name the person did not touch is hard
  to see and hard to undo. A suggestion and a dialog show the change first.
- **A placeholder, not a value (D5).** The form must not show text that will not be saved
  as if it were saved.
- **Both languages even when equal (D9).** One rule with no exceptions is easier to build,
  test and explain.
- **The whole map in logs (D13).** A deleted vendor or recipe then follows the app language
  like every other name.
- **Zhuyin (D12).** It is the order TW users know. A fallback keeps the sort working where a
  browser lacks it.
- **No migration test (D8).** A migration is fixed once it ships, so a test that compares it
  with later template data could only fail for no reason.
- **Aliases apart (D10).** A nickname has no language, so it does not fit the name map.

## Third round: units, amounts and a larger template (owner, 2026-11-29)

The design numbers these answers D15 to D23.

### Questions and answers

| # | Question | Owner answer |
|---|---|---|
| D15 | Should the apply dialog offer more than names and tags? | **Yes: the units and the consume amount.** The units are one group: package unit, measurement unit and amount per package. The consume amount comes with its `targetUnit`. Each row is checked when the item's field is empty, and unchecked when it already has a different value, the same as names. Items only. Vendors, recipes and shelves stay out: issue #454 |
| D16 | Template suggestions in search boxes? (open point 1) | **No.** The owner agreed with the design |
| D17 | The "Other languages" fold on the tag type edit dialog and the shelf page? (open point 2) | **Yes**, the owner agreed |
| D18 | Aliases? | **Issue #455**: search only, shown nowhere, not the old `name` column |
| D19 | What should the template hold? | **The owner asked to base it on their own dev data.** The main session drafted about 64 new items from it, with units and amounts, and the owner approved the drafts. With the 20 of today that is 84 items |
| D20 | Which units go in the built-in table? | **All common TW units.** Keep an EN word where English has one. The owner: "mapping all of them to piece in EN is ok" for the other TW measure words. 串 and 把 are both "bunch" |
| D21 | Does a template item store `targetUnit`? | **Yes.** The owner's data has items with a measurement unit that are still consumed by the package (75% alcohol: 500 mL a bottle, consume 0.25 bottle) |
| D22 | Which tags do new template items get? | Map each one onto the 23 template tags of today. List the new template tags this needs. Do not copy the owner's own tags |
| D23 | The TW labels of the new screens? | The owner checks them on the UI after the implementation |

### How the template draft was made

- **The main session read the owner's dev data, read-only**, to see which items, units and
  amounts a real household uses. Nothing was written to any database.
- **Left out on purpose:** brand names (for example C-1000, Centrum, Pocari Sweat,
  Mentholatum, Yuskin, ESL) and test rows. A template must be general, and a brand name
  belongs to one shop.
- Only the draft tables (item, units, amount, consume) were carried into the design. No
  other household data is copied into the docs.

### Decision (third round)

- The apply dialog offers names, tags, the unit group and the consume amount (D15).
- The template grows to 84 items and 27 tags (D19, D22), and each item states its units,
  amount per package, `targetUnit` and consume amount (D21).
- A built-in table of 44 units, shown in both unit fields, with 14 TW measure words as EN
  "piece" and 2 as EN "bunch" (D20).
- The one-time fill (migration and Dexie upgrade) fills TW → EN for every unit, and EN → TW
  only for an EN name that belongs to one unit. "piece" and "bunch" never fill a TW name.
- Open points 1, 2, 3 and 5 of the second round are closed. The design keeps a short list
  of new open points (onboarding's `targetQuantity`, what "empty" means for the consume
  amount, the proposed tags, the EN names).

### Rationale (third round)

- **Units and amounts in the dialog (D15).** Most of the work of setting up an item is its
  units and its consume amount, not its name. The template now knows them.
- **The units as one group.** The amount per package is counted in the measurement unit.
  Applying one of the three without the others could make a wrong item.
- **"piece" for measure words (D20).** English has no word for most TW measure words (顆,
  條, 根 …). One plain word is better than a made-up one. The cost is that "piece" cannot
  tell which TW word to fill, so the fill does not guess, and the suggestion list shows
  "piece · 顆" so the person can choose.
- **`targetUnit` on every item (D21).** It cannot always be worked out from the units, as
  the 75% alcohol row shows. A stated value cannot be guessed wrong.
- **The owner's data as the source (D19).** These are items a real household in Taiwan
  buys, with real pack sizes. Brand names were removed so the template stays general.
- **Map onto the template's own tags (D22).** The template keeps a small, general tag tree.
  A household's own tags are personal.

### What the design chose where the answers left room

- **Units in a template item are keys into the unit table** (`packageUnit: 'bottle'`), not
  names maps. Each unit's two names live in one place; a typo in a key fails `tsc`; the 16
  rows that share an EN name need a key to tell them apart anyway.
- **Four new template tags:** Bakery (麵包糕點), Supplements (保健食品), Medical Supplies
  (醫療用品) and Household Supplies (生活用品). Fruits and Mushrooms already existed.
- **Item keys** are the EN name in kebab case (`king-oyster`, `alcohol-75`).
- **Two TW names of today's items differ from the draft:** pork belly stays 豬五花 (draft
  五花肉), cooking oil stays 油 (draft 食用油). The template keeps today's names.

