# Internationalization (i18n)

Supported languages: **EN** (English) and **TW** (Taiwanese Mandarin, in Traditional characters / 繁體中文). JP is deferred.

**Library:** `react-i18next` + `i18next` + `i18next-browser-languagedetector`

**Files:**
```
src/
  i18n/
    index.ts              # i18next initialization (import as first import in main.tsx)
    locales/
      en.json             # English strings
      tw.json             # Taiwanese Mandarin strings
      locales.test.ts     # Key parity test (CI guard — en.json ≡ tw.json keys)
  lib/
    language.ts           # LanguagePreference type, Language type, LANGUAGE_STORAGE_KEY,
                          # LANGUAGE_LOCALE map, resolveLanguageFromStorage(), detectBrowserLanguage()
    formatDate.ts         # formatDate(date, language) — Intl.DateTimeFormat
    formatRelativeTime.ts # formatRelativeTime(date, language) — Intl.RelativeTimeFormat
  hooks/
    useLanguage.ts        # Language preference hook (mirrors useTheme pattern)
```

**Language detection order:**
1. `localStorage` key `i18n-language` (user's explicit choice)
2. `navigator.language` — `zh*` → `tw`; else → `en`

**`useLanguage()` hook** (`src/hooks/useLanguage.ts`):
```tsx
const { preference, language, setPreference } = useLanguage()
// preference: 'auto' | 'en' | 'tw' (user's stored choice)
// language: 'en' | 'tw' (resolved)
// setPreference: stores to localStorage ('auto' clears the key)
```
Called in `src/routes/__root.tsx` (side-effect only) to sync i18next on mount. Also called in `src/components/settings/LanguageCard/LanguageCard.tsx` to power the Language selector, in `src/components/settings/AccountPanel/AccountPanel.tsx` to format the account dates, and in `src/components/onboarding/OnboardingWelcome/OnboardingWelcome.tsx` for the onboarding language choice.

**Date/time formatting utilities:**
```tsx
import { formatDate } from '@/lib/formatDate'
import { formatRelativeTime } from '@/lib/formatRelativeTime'

formatDate(date, language)         // EN: "Mar 9, 2026"  TW: "2026年3月9日"
formatDateTime(date, language)     // date and time; '' for an invalid date (the activity log)
formatRelativeTime(date, language) // EN: "yesterday"    TW: "昨天"
```
Both use native `Intl` APIs — no extra library dependency.

**Translation usage in components:**
```tsx
import { useTranslation } from 'react-i18next'

const { t } = useTranslation()
<p>{t('settings.language.label')}</p>
<p>{t('settings.language.autoDetected', { language: t('settings.language.languages.tw') })}</p>
```

**Entity names stay out of the translated string.** A title like `Update <span className="capitalize">{item.name}</span>` translates only the surrounding words (`pantry.quickUpdate.title` = `"Update"` / `"更新"`) and keeps the name in its own `capitalize` span. Interpolating the name into one key (`"Update {{name}}"`) forces `capitalize` onto the whole title, which title-cases the translated word too and breaks the repo-wide Name Display Convention (root `CLAUDE.md`). Pinned by the "title" test in `QuickUpdateDialog.test.tsx`.

**Adding new translation keys:**
1. Add key to `src/i18n/locales/en.json`
2. Add the same key with TW translation to `src/i18n/locales/tw.json`
3. The parity test (`src/i18n/locales/locales.test.ts`) will fail if keys don't match — this is intentional

**Plural keys need both forms in every locale.** A counted string must ship `<key>_one` **and** `<key>_other` in `en.json` *and* `tw.json` — even where the two forms are byte-identical (as they are throughout TW). A missing `_one` does **not** fall back to that locale's own `_other`; i18next falls back to another *language*, so a TW user sees English at count 1. The parity test enforces this, since `_one`/`_other` are ordinary leaf keys to it.

**Locale-aware onboarding:** On first app launch (empty IndexedDB), `__root.tsx` detects all three data stores are empty and redirects to `/onboarding`. The onboarding flow (Phase B) lets the user choose a language before selecting template items/vendors, then calls `useOnboardingSetup` to bulk-create the data in the chosen language. `seedDefaultData` in `src/db/operations.ts` still exists for testing and manual seeding but is no longer called automatically from `db.on('populate')`.

**Template names come from the template data, not the locale files** (since the catalog
name i18n template PR, 2026-11-29; design `docs/features/items/2026-11-28-catalog-name-i18n-design.md`).
Every template tag type, tag, item and vendor in `src/data/template/` carries
`names: { en, tw }`, and every unit in `src/data/units.ts` does too. No `t()` key holds a
template name. `useOnboardingSetup` writes the name, the package unit and the measurement
unit in the app language: it reads `convertDetectedLanguage(i18n.language)` from
`useTranslation()`, and so do the two template browsers. They do NOT call `useLanguage()`:
that hook calls `i18n.changeLanguage` on mount, which saves a language choice the user never
made. A test for each browser checks that no choice is saved. Onboarding also writes the
template's `amountPerPackage`, `targetUnit` and `consumeAmount`. E2E:
`e2e/tests/onboarding.spec.ts`, *user gets units and amounts from a template item*
(TW onboarding, 牛奶 gets 瓶, 毫升 and 936; local and cloud since catalog templates plan PR
T2, with the item read back from the backend).

**"Add from template" texts** (catalog templates plan PR T2) are in their own block,
`addFromTemplate.*`, plus two keys in the onboarding block: `onboarding.templateManagersOnly`
(the cloud `member` note, design 7.3.1) and `onboarding.continue`. The stock box names the
location (`addFromTemplate.stockBox`, "Also stock them at {{location}}"); no text says
"here". The TW texts of this block are drafts for the owner's review.

**Settings UI:** `LanguageCard`, with a Globe icon and three buttons, Auto / English / 正體中文 (a select until 2026-12-10; a third language goes in a "More languages" dropdown after them). It lives in `PreferencesPanel`, after the Theme card. Desktop shows the panel in the sidebar's Preferences view (⚙ at the bottom of `Sidebar`); mobile shows it in the Preferences item of the `/settings` accordion.

**Page-by-page string extraction:** Translated pages so far: settings main page (title, theme, tags/vendors/recipes nav cards, language selector); settings tags pages (tags list, tag detail layout, tag info tab, tag items tab); settings vendors pages (vendor list, vendor detail layout, vendor info tab, VendorCard, VendorInfoForm); settings recipes pages (recipe list, recipe detail layout, recipe info tab, RecipeCard, RecipeInfoForm); shopping page (toolbar, vendor filter, dialogs, log notes); cooking page (toolbar, recipe cards, dialogs, log notes) + CookingControlBar (sort labels, aria-labels, search placeholder); shared item components: ItemListToolbar (sort, direction, tags/filters/search controls, search input, create button), ItemFilters (vendors/recipes/edit-tags buttons, clear and manage actions), TagTypeDropdown (clear action); QuickUpdateDialog (`pantry.quickUpdate.*` — title, Packed/Unpacked/Target/Refill below row labels and their per-control `aria-label`s, Pack/Unpack, submit; the Fill to Full hint reuses the promoted `common.fillToFull`; also reuses `common.clear`, `common.cancel`, and — for its conditional "Expires on" field — `common.expiresOn` / `common.expiresOnHint`); item detail tabs ($id.tsx layout, $id/index.tsx stock tab, $id/tags.tsx, $id/vendors.tsx, $id/recipes.tsx, $id/log.tsx); **`ItemForm`** (`items.form.*` — every label, hint, placeholder, `Select`/switch option and per-field stepper `aria-label` in both the info and stock sections: stock settings headings, package unit, consume amount, track-in-measurement, measurement unit, amount per package, expiration mode/threshold, target quantity, refill threshold, packed/unpacked quantity + their decrease/increase labels, pack/unpack button text; shared with `NewItemDialog`, which renders the same info section; the submit label falls back to the promoted `common.save`; the Stock tab's progress row reuses `common.clear` / `common.fillToFull`, the same keys `QuickUpdateDialog` reuses; the Stock tab's conditional "Expires on" date field reuses the promoted `common.expiresOn` / `common.expiresOnHint` — formerly `items.form.expirationDueDate.*`, retired 2026-08-27 once `QuickUpdateDialog` needed the same string and a second copy in a different namespace would have duplicated it). Since the English-only text sweep of 2026-12-03 (below) no page should have hard-coded English left; `hardcodedText.guard.test.ts` checks the common cases. Missing keys fall back to English automatically.

**English-only text: the sweep and the guard** (2026-12-03, branch `chore/i18n-english-only-text`). A sweep found 110 user-visible texts that were English only and converted 109 of them (the brand name "GitHub" stays). The new keys:

| Keys | Where |
|---|---|
| `common.close`, `common.deleteConfirmTitle` / `deleteConfirmDescription` (`DeleteButton`'s defaults), `common.addName` / `removeName` / `addingName` / `removingName` (`"Add {{name}}"`, a checkbox name) | shared |
| `navigation.bottomLabel` / `sidebarLabel`, `pantry.groupBy.*`, `pantry.view.*`, `pantry.shelfCard.activeCount` | the nav bars, the toggles, `GroupCard` |
| `items.card.*` (control names, the expiry line, the tag / vendor / recipe counts as plurals, `inactive`) | `ItemCard`, `ItemStockSummary` |
| `pantry.addItem`, `pantry.detail.vendorSettings` / `recipeSettings`, `pantry.detail.fallbackTitle.*`, `pantry.group.noVendor` / `noRecipe` / `noShelf` | the pantry views |
| `cooking.recipe.collapseName` / `expandName` / `decreaseServings` / `increaseServings` | the cooking page |
| `settings.{tags,vendors,recipes,shelves}.tabs.*`, `settings.tags.dragInstructions` | the settings detail pages |
| `settings.shelves.*` (25 keys: the list, the shelf page, its tabs, the Create Shelf dialog) | shelf settings |

Rules from the sweep:

- **A checkbox or button name may hold an entity name** (`"Add {{name}}"`): a name is not shown with `capitalize`, so the *Entity names stay out* rule above does not apply. Visible titles still follow that rule.
- **In TW a shelf is 貨架** (owner, 2026-12-03). Three older texts said 層架; they were changed too.
- **In TW a vendor is 供應商** (owner, 2026-12-03). Two older texts said otherwise and were changed: `shopping.noVendor` (未指定廠商 → 未指定供應商) and `items.searchTail.filterPicks.vendorAxis` (商家 → 供應商). The test *tw.json says vendor as 供應商 only* in `locales/locales.test.ts` fails when a `tw.json` text contains 廠商 or 商家. It checks `tw.json` only, not TW text in `.ts` / `.tsx` files.
- **TW glossary for names, templates and suggestions** (owner, 2026-12-14, review of PR
  #641). Use these words in every TW text:

  | EN | TW | Example |
  |---|---|---|
  | template | 模版 (never 範本 or 範例) | 從模版加入 |
  | template item | 來自模版的品項 (never 模版品項) | 來自模版的品項 |
  | template vendor | 來自模版的供應商 (never 模版供應商) | 來自模版的供應商 |
  | from the template (a source) | 模版提供 | 候選詞：牛奶 · 模版提供 |
  | template proposal | 模版提供的候選詞 | 還原模版提供的{{name}}的{{language}}候選詞 |
  | proposal (any source) | 候選詞 | 候選詞：, {{language}}名稱的候選詞 |
  | suggestion (an AI name suggestion) | 建議用詞 | 已刪除建議用詞。 |
  | "the" | leave it out; do not write 這個 for it | 建議用詞已回到「等待中」。 |
  | Approve (a name proposal or suggestion) | 採用 (it was 核准) | 採用, 採用所有顯示的 |
  | Reject (a name proposal or suggestion) | 駁回 (it was 拒絕) | 駁回, 已駁回, {{name}} 於 {{date}} 駁回 |
  | an action that did not work (every text in the app) | 「<動作>失敗：…」 or 「<動作>失敗，…」, never 「沒有<動作>：」 or 「無法<動作>」 | 儲存失敗，請再試一次。, 「{{name}}」建立失敗，請再試一次。, 還原失敗：… |
  | Decline (an offer, for example to become the owner) | 婉拒 (it was 拒絕) | 婉拒, {{actor}} 婉拒成為擁有者 |

  The second review of #641 (2026-12-14) added 採用, 駁回 and the 「X失敗」 pattern, and
  applied them to the name suggestion, template and access token texts only. The third
  review (2026-12-14) applied the 「X失敗」 pattern to the 36 other failure messages of the
  app, added 來自模版的品項 / 來自模版的供應商 (`onboarding.itemsBrowser.title` and
  `vendorsBrowser.title`; no screen shows these two keys yet) and
  婉拒 for declining an ownership offer (`ownership.decline`,
  `settings.household.activity.ownershipDeclined`). The Add from template counts say only
  「125 個品項」 and 「47 個供應商」 (EN "125 items", "47 vendors"): the page already says
  模版 many times. 被拒絕 for a server refusal (the import and copy errors) stays.
  無法 that describes a state, a rule or a result, not a failed action, stays (無法還原,
  無法再使用, 所以無法儲存 after a failed read, 暫時無法儲存變更 while offline).

  建議 alone stays where it does not mean a name suggestion: 建議單位 (suggested units, the
  unit table) and the verb in 並建議缺少的名稱. The test *tw.json says template as 模版
  only* in `locales/locales.test.ts` fails when a `tw.json` text contains 範本 or 範例,
  and the test *tw.json says template item as 來自模版的品項* fails on 模版品項 or
  模版供應商. The test *tw.json says decline as 婉拒* fails on 拒絕 in an `ownership` text.
- **Be specific: name the location; never "here" or "this location"** (owner rules
  2026-12-09; design guide *Voice & Tone › Copy Guidelines*). The test *no text says "here"
  or "this location": it names the location* in `locales/locales.test.ts` fails on an EN
  text with the word "here" or "this location", and on a TW text with 這裡, 此處, 這邊,
  這個地點, 此據點 or 這個據點. Texts take the name as `{{location}}` (as stored, no
  `capitalize`). Which name: the active location on Pantry, Shopping and Cooking
  (`useActiveLocationName()`, which falls back to `common.currentLocation`, "your current
  location", while the list loads); the viewed page's location on the item Stock tab and a
  location's settings page; the row's location in a table of locations. The notes headings
  take the name as a `<location>` part, and `notes.unnamed.*` are the same sentences
  without it. `settings.locations.people.noAccessUnnamed` is for a page whose location the
  person may not see. Until 2026-12-09, 21 EN and 27 TW texts said "this location" /
  此據點 / 這個據點 (the follow-up PR after #574 named the location in all of them).
- **Old log rows keep the old text.** A purchase row of the no-vendor cart saved before the change stores 未指定廠商 as its vendor name. `noVendorNamesOf` (`lib/inventoryLogDisplay.ts`) lists it next to today's two texts, so such a row still shows "Bought", not "Bought at 未指定廠商". Do not remove it while old logs exist.
- **Every new TW text is a draft** until the owner reviews it.
- **TW tests.** Each converted area has a test that renders in TW and checks a TW Mandarin text, so a return to English fails: `components/shared/sharedTexts.tw.test.tsx`, `components/item/ItemCard/ItemCard.tw.test.tsx`, `components/pantry/pantryTexts.tw.test.tsx`, `routes/cooking.tw.test.tsx`, `components/onboarding/templateRows.tw.test.tsx`, `routes/settings/household/settingsTexts.tw.test.tsx`, and the AddShelfDialog TW case in `components/catalogNames.create.test.tsx`.

**`hardcodedText.guard.test.ts`** parses every `.tsx` source file under `src/` (not tests, stories, `test/` or `generated/`) with the TypeScript compiler. It fails on JSX text with a word in it and on a plain string in a text prop (`aria-label`, `title`, `placeholder`, `alt`, `label`, `description`, `dialogTitle`, `dialogDescription`, `buttonAriaLabel`, `confirmLabel`, `trigger`, `text`, `name`, …). A text that may stay goes in `ALLOWED` with a reason; an entry that is no longer in the source fails too. It takes about 1 second. **It cannot see** a string in a JSX expression (`{'Add'}`, `{x ? 'A' : 'B'}`, a template string), a string kept in a variable or object first, a string passed to a function (`toast('…')`), a `.ts` file, or a prop not in its list. The sweep found those with wider one-off scans; a review still has to look for them.

**Common i18n keys:** `common.*` covers `cancel`, `delete`, `deleting`, `nameLabel`, `save`, `saving`, `discard`, `goBack`, `unsavedTitle`, `unsavedDescription`, `done`, `back`, `confirm`, `add`, `edit`, `clear`, `fillToFull`, `manage`, `asc`, `desc`, `search`, `tags`, `filters`, `notStockedHere` (plural, the group-list divider label), `notInThisList` (plural, `ItemSearchTail`'s in-location divider label), `expiresOn` / `expiresOnHint` (the per-location due-date field's label/hint, shared by `ItemForm`'s Stock tab and `QuickUpdateDialog` — promoted 2026-08-27 from `items.form.expirationDueDate.*` once a second caller needed the same string), `headingEveryLocation` ("{{heading}} (applies to every location)", a section heading whose fields apply to every location; used by `BulkEditDialog`, `QuickUpdateDialog`, `ItemForm` (the Info tab) and `NewItemDialog`; promoted 2026-12-06 from `pantry.bulkEdit.headingEveryLocation`), `headingAtLocation` ("At {{location}} only" / 「只套用到{{location}}」; until 2026-12-09 "At {{location}} (only this location)", a section heading whose fields are kept per location; used by `BulkEditDialog` and `QuickUpdateDialog` (`ItemForm` used it on the Stock tab for a few hours on 2026-12-06; removed, the location pager names the location); moved 2026-12-06 from `pantry.bulkEdit.atLocation`) — reuse these instead of adding entity-specific duplicates.

**`pantry.detail.*` keys** (the empty-state block in the three pantry group detail views — `VendorDetailView`, `RecipeDetailView`, `ShelfDetailView`). Added 2026-10-13 with the issue #267 fix; before that all ten strings in those three blocks were hardcoded English, so the whole block rendered in English for a TW user. **16 keys** in `en.json` and the same 16 in `tw.json` — 13 on 2026-10-13, 14 on 2026-10-14, 16 on 2026-10-15. Count them rather than quote this.

| Key | English |
|---|---|
| `noItems` | `"No items"` — the shared title of the empty-GROUP state, used by all three views |
| `vendor.allAssigned` / `vendor.noneAssigned` | `"All items are assigned to vendors"` / `"No items are assigned to this vendor"` |
| `recipe.allAssigned` / `recipe.noneAssigned` | `"All items are assigned to recipes"` / `"No items are assigned to this recipe"` |
| `shelf.allAssigned` / `shelf.noFilterMatch` / `shelf.searchToAdd` | `"All items are assigned to shelves"` / `"No items match the filter"` / `"Search to add items to this shelf"` |
| `noMatch.title` | `"No matching items"` — since 2026-12-10 only the title of `ShelfDetailView`'s `unsorted` page when its FILTERS emptied the list. A search with no match shows `common.searchNoMatch.title` (the query) with the `noMatch.*` sentence under it |
| `noMatch.vendor` / `noMatch.recipe` / `noMatch.shelf` | the per-view sentence for a REAL group, e.g. `"No item matching your search is assigned to this vendor"` |
| `noMatch.vendorUnsorted` | `"No item matching your search is without a vendor"` — `VendorDetailView`'s `unsorted` ("No vendor") page, search case. Added 2026-10-15 |
| `noMatch.recipeUnsorted` | `"No item matching your search is without a recipe"` — `RecipeDetailView`'s `unsorted` ("Not added to recipe") page, search case. Added 2026-10-15 |
| `noMatch.shelfUnsorted` | `"No item matching your search is without a shelf"` — `ShelfDetailView`'s `unsorted` page, search case |
| `noMatch.shelfUnsortedFilters` | `"No item matching the filter is without a shelf"` — `ShelfDetailView`'s `unsorted` page, where the filters narrow the list with no search running |

Four things to keep in mind when editing these:

- **The empty-group state and the no-match state are different states, and their titles must stay different strings.** `noItems` is `"No items"` and `noMatch.title` is `"No matching items"`. Several tests assert one is absent while the other is present, using exact string matching, so making them equal would make those assertions meaningless.
- **A `noMatch.*` sentence and its empty-group partner are a matched pair. They must differ only by the qualifier, and the qualifier goes on the subject.** Revised 2026-10-13. The relationship clause stays the same in both, so `vendor.noneAssigned` is `"No items are assigned to this vendor"` and `noMatch.vendor` is `"No item matching your search is assigned to this vendor"`. TW Mandarin follows the same shape: 沒有 + qualifier + 品項 + relationship clause, with 任何 for the empty case and 符合搜尋條件的 / 符合篩選條件的 for the no-match case. The real-shelf key uses "is on this shelf" to match TW's 放上 verb and `shelf.searchToAdd` (`"Search to add items to this shelf"`). **The four `*Unsorted` keys pair with their view's `allAssigned` value instead**, because the `unsorted` page lists the items in no group at all. So they say "is without a {group}" and, in TW, insert the qualifier into that value's own shape with 且, keeping that view's own verb:

  | `*Unsorted` key | Partner | English | TW |
  |---|---|---|---|
  | `noMatch.vendorUnsorted` | `vendor.allAssigned` (沒有未指定供應商的品項) | is without a vendor | 沒有符合搜尋條件且未指定供應商的品項 |
  | `noMatch.recipeUnsorted` | `recipe.allAssigned` (沒有未加入食譜的品項) | is without a recipe | 沒有符合搜尋條件且未加入食譜的品項 |
  | `noMatch.shelfUnsorted` | `shelf.allAssigned` (沒有未放上貨架的品項) | is without a shelf | 沒有符合搜尋條件且未放上貨架的品項 |
  | `noMatch.shelfUnsortedFilters` | the same partner | is without a shelf | 沒有符合篩選條件且未放上貨架的品項 |

  Do not rewrite one half of a pair on its own. **The four TW `*Unsorted` values are drafts.** No test asserts a TW string, and the owner rewrote this copy three times in two days, so treat them as unreviewed.
- **All three no-match branches are mode-aware on `isUnsorted`. Do not collapse any of them.** Each of the three views renders two pages: a real group, listing the items in it, and the `unsorted` page, listing the items in **no** group. On the `unsorted` page a message naming "this vendor" / "this recipe" / "this shelf" is false about every row. The reachable cases:

  | View | Page | Trigger | Key |
  |---|---|---|---|
  | `VendorDetailView` | a real vendor | search | `noMatch.vendor` |
  | `VendorDetailView` | `unsorted` ("No vendor") | search | `noMatch.vendorUnsorted` |
  | `RecipeDetailView` | a real recipe | search | `noMatch.recipe` |
  | `RecipeDetailView` | `unsorted` ("Not added to recipe") | search | `noMatch.recipeUnsorted` |
  | `ShelfDetailView` | a real shelf | search | `noMatch.shelf` |
  | `ShelfDetailView` | `unsorted` | search | `noMatch.shelfUnsorted` |
  | `ShelfDetailView` | `unsorted` | filters, no search | `noMatch.shelfUnsortedFilters` |

  **Only `ShelfDetailView` has a filter case, so only it needs a third key.** Its toolbar is `hideFiltersToggle={!isUnsorted}`, so on the `unsorted` page the tag / vendor / recipe filters can empty the list with no search running. A real shelf has no filters toggle, and with no search text and `!isUnsorted` the `displayedInShelfItems` memo returns `sortedInShelfItems` unchanged, so an empty displayed list implies an empty source list and takes the empty-group branch instead. The other two views pass `hideFiltersToggle={true}` on **both** pages and their `displayedItems` memo returns `sortedItems` unchanged with no search text, so their filter case cannot be reached — two keys each, not three.

  History: `ShelfDetailView` read `trimmedSearch` alone until 2026-10-14, and the other two read nothing at all until 2026-10-15, so all three said "this {group}" on a page where that is false about every row.
- **None of these keys interpolates an entity name**, so none needs the `capitalize` span the naming rule above describes. `"No items are assigned to this vendor"` says *this vendor*, not the vendor's name, on purpose.

**`pantry.emptyFiltered.*` keys** (the *filtered* empty state in `PantryListView`, the flat pantry list with no `?groupBy`). Added 2026-10-15. **2 keys** — `title` and `description` — in `en.json` and the same 2 in `tw.json`. Before that both strings were hardcoded English in `PantryListView.tsx`, so a TW user saw English there.

| Key | English | TW |
|---|---|---|
| `title` | `"No items match the current filters"` | 沒有符合篩選條件的品項 |
| `description` | `"Try adjusting or clearing your filters"` | 可以調整或清除篩選條件 |

Three things to keep in mind when editing these:

- **They are `pantry.empty.*`'s sibling, not part of `pantry.detail.*`.** `pantry.empty.*` is the state for a pantry with no items at all; this is the state for a pantry that HAS items which the current filters exclude. The two render from one ternary chain in `PantryListView.tsx`, `items.length === 0` first. The naming copies `shopping.empty.*` / `shopping.emptyFiltered.*`, which is the same pair on the cart page. `pantry.detail.*` belongs to the three group detail views and is a different block.
- **The English dropped its two full stops when it moved into these keys.** It was `"No items match the current filters."` and `"Try adjusting or clearing your filters."` in the source. The same sentence already existed in two other keys without a stop — `shopping.emptyFiltered.title` and `settings.tags.items.emptyFiltered` — and so do all 16 `pantry.detail.*` values and `pantry.empty.title`, so keeping it would have made one key differ from its twins by one character.
- **Both TW values are drafts.** No test asserts a TW string, and the owner rewrote this branch's TW Mandarin text four times, so treat them as unreviewed. `title` reuses `settings.tags.items.emptyFiltered`'s existing value word for word. `description` is new copy — there was no TW Mandarin text for it anywhere, because `shopping.emptyFiltered.description` is an empty string.

**`common.searchNoMatch.*` keys** (since 2026-12-10, `SearchNoMatch`; design guide
*Patterns › Search*, *When nothing matches*). 3 keys in `en.json` and `tw.json`. They
replaced `pantry.emptySearch.*` (deleted the same day), which named no query.

| Key | English | TW |
|---|---|---|
| `title` | `"Nothing matches “{{query}}”"` | 沒有符合「{{query}}」的結果 |
| `description` | `"Check the spelling, or clear the search."` | 請檢查拼字，或清除搜尋。 |
| `clear` | `"Clear the search"` | 清除搜尋條件 |

- **`clear` is not `itemListToolbar.clearSearch`** ("Clear search", the × in the field). Both
  buttons are on screen together; with one name a test's `getByRole('button', { name: 'Clear search' })`
  finds two, and a screen reader cannot tell them apart.
- **The three TW values are drafts** until the owner reviews them.
- The shelf, vendor and recipe views pass their `pantry.detail.noMatch.*` sentence as the
  second line instead of `description`.

**`pantry.quickUpdate.settings.*` keys** (the quick edit dialog's Stock settings section and its confirm; added 2026-11-30, plan `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`). **7 keys** (6 when first added, 9 from 2026-12-04 to 2026-12-06): `toggle` ("Stock settings"; the dialog shows it inside `common.headingEveryLocation`, "Stock settings (applies to every location)", since 2026-12-06), `consumableOnInfoTab` (no longer in the dialog since decision Q3; the Not consumable shelf view still uses it), `activeRowNote` ("Set in the quick edit.", the confirm's active row, since 2026-12-02), `confirmTitle`, `confirmCloud`, `confirmLocal`, `apply`. `sharedCloud` and `sharedLocal` ("These settings apply to every location…", the line first in the section, decision Q11) were deleted on 2026-12-06: the headings say the scope now. **`confirmCloud` and `confirmLocal` changed on 2026-12-04** (decision Q14): they now say "Stock settings are shared by every location … The change applies to all of them.", and the confirm lists the changed fields under their section headings below that text. They named the three fields before. Plus 2 in `items.form.consumeAmount.*`: `decrease` / `increase` ("Decrease consume amount" / "Increase consume amount"), the stepper buttons on both surfaces.

- **The confirm texts no longer name the fields** (since 2026-12-04, decision Q14): the changed fields show as a list, by their form labels, under the confirm text. From 2026-11-30 to 2026-12-04 the EN texts named the three fields by their labels (owner answer 2026-11-30): "Consumable, Package Unit and Amount per Consume are shared by every location …".
- **The two button names must not contain "amount per consume"**, in either language: tests find the field with `ByLabelText(/amount per consume/i)`, and a matching button gives "Found multiple elements". The TW names (減少消耗量 / 增加消耗量) avoid 每次消耗量 for the same reason.
- `toggle` is its own key, not `items.form.stockSettingsHeading` ("Stock Settings"), because that heading is title case on purpose.
- **The TW values are drafts**, except the confirm texts, which the owner kept as they are on 2026-11-30. No test asserts a TW string.
- Reused, not copied: `items.form.consumable.*`, `items.form.packageUnit.*`, `items.form.consumeAmount.*`, `validation.positiveNumber`, `settings.catalogReadOnlyItem`, `items.detail.readsFailed`, `items.detail.unitSwitchDialog.*`, `items.detail.recipeAdjustDialog.*`, `common.cancel`, `common.saveFailed`.

**`items.searchTail.*` keys** (unified item search — `ItemSearchTail` and its callers): `rowAction` (`"{{action}}: {{name}}"` — every row's accessible name, since the visible label is identical down a section), `addToLocation` (`"Add to {{location}}"` — bucket 3's button on every surface), `applyVendor` (`"Apply {{vendor}}"` — bucket 2 on the cart page and, since PR C, on vendor detail), `inVendors` (`"In {{vendors}}"` — the inert `groupNote` on both the no-vendor cart and vendor detail's "No vendor" page, `normal-case` per the vendor-name display rule), `addToRecipe` (`"Add to recipe"` / `"加入食譜"` — recipe detail's bucket-2 action, PR C; it takes **no** interpolation, unlike `applyVendor`, because the recipe's name is already the page heading), `inRecipes` (`"In {{recipes}}"` / `"屬於 {{recipes}}"` — the inert `groupNote` on recipe detail's "Not added to recipe" page, PR C; rendered `capitalize`, the mirror image of `inVendors`' `normal-case`, since recipe names *are* subject to the title-case convention), `addToShelf` (`"Add to shelf"` — a selection shelf's bucket-2 action, PR B; also a satisfiable filter shelf's `groupAction` label since PR D — same key, same visible text, both shelf types append the item to their own list) and `notMatchingShelf` (`"Doesn't match this shelf's filters"` — a filter shelf's inert `groupNote`, PR B; narrowed by PR D to only an **unsatisfiable** shelf, one whose `filterConfig` names a vendor or recipe axis with no live entity left to satisfy it — every other filter shelf gets the real `groupAction` above instead).

**`items.searchTail.filterPicks.*` keys** (PR D's `ShelfFilterPicksDialog`, the per-axis picker a filter shelf's `groupAction` always opens — since a 2026-08-28 designer ruling reversed the original direct-apply bypass, it opens even when every axis offers just one pre-selected option): `title` (`"Add {{name}} to {{shelf}}"` — the dialog heading), `vendorAxis` / `recipeAxis` (`"Vendor"` / `"Recipe"` — labels for those two axis kinds; a tag axis is labelled by its own tag type's name instead, read directly off `FilterAxis.typeName` rather than translated), `met` (`"Already set: {{name}}"` — the read-only line for an axis the item already satisfies), `error` (`"Couldn't add to this shelf. Try again."` — shown inline on a rejected `onConfirm`, dialog stays open), `confirm` (`"Add"`) and `cancel` (`"Cancel"`).

**Inventory log rows store data, not text** (since 2026-11-25, design
`docs/features/items/2026-11-25-inventory-log-layout-design.md`). A new row stores no
`note`. `logKey` names the KIND, not an i18n key, and `logParams` holds ids plus a name
snapshot. The Log tab builds the label when it shows the row, in the reader's language.

| `logKey` (`@p1i/types`) | `logParams` | Written by |
|---|---|---|
| `purchase` (`PURCHASE_LOG_KEY`) | `{ vendorId, vendorName, vendorNames }`, all three `null` for the no-vendor cart (`vendorNames` since catalog names task W.6) | checkout (`routes/shopping/$vendorId.tsx`), both modes |
| `cooking` (`COOKING_LOG_KEY`) | `{ recipes: [{ id, name, names }] }`, maybe empty (`names` since catalog names task W.6) | cooking (`routes/cooking.tsx`), both modes |
| `stockCount` (`STOCK_COUNT_LOG_KEY`) | none | the server's `upsertItemStock` and local `updateItem`; since bulk edit polish an amount write of the server's `bulkUpdateItems` (PR A) and of local `bulkUpdateItemsBatch` (PR C), one row per item whose amount changed |

`logParams` is `Record<string, unknown>` (it holds an array for cooking), not
`Record<string, string>` as before.

**Read:** every rule is in `lib/inventoryLogDisplay.ts` (`logLabelOf`, `logAmountsOf`,
`formatLogTime`). The keys are `items.history.kind.*` (`purchaseAt`, `purchase`,
`cookingIn`, `cooking`, `stockCount`), `items.history.listSeparator` (`", "` / `"、"`),
`items.history.when` (the order of date, weekday and time per language) and
`items.history.afterLabel` (screen readers only). A vendor or recipe that still exists shows
its CURRENT name; a deleted one shows the stored snapshot.

**The names snapshot (catalog names, plan task W.6).** `vendorNames` and `recipes[].names`
hold the whole names map of the vendor or recipe. `vendorName` and `recipes[].name` stay,
for old bundles, and hold the name the screen SHOWED when the row was written: since
catalog names task D.3 that is `displayName(row)`, the name in the app language (the mirror
`name` before), not `mirrorName(map)`. A deleted vendor or recipe shows
`displayName(namesOrLegacy(map, name), language)`: the map in the reader's language, or the
stored name when the row has no usable map (an old row). The server stores `logParams` as
given (GraphQL `JSON`), so it needed no change.

**Old rows still show.** `shopping.log.purchasedAt` reads as a purchase with
`logParams.vendor` (the translated "No vendor" text of either language reads as "Bought");
`cooking.log.consumedVia` / `cooking.log.consumedViaRecipe` read as cooking with
`logParams.recipes` (one string). A row with no `logKey`, or a key this bundle does not
know, shows its `note`; the raw key is never shown. The old keys `shopping.log.*` and
`cooking.log.*` stay in the locale files, but no code calls `t()` on them any more.
