# Brainstorming: catalog names in two languages (English and Traditional Chinese)

Date: 2026-11-28 (questions asked on 2026-11-27 and 2026-11-28). Design:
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
9. A typed name that matches a template name fills the other language.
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
