# E2E: notes on single spec files

> Full reference for part of `e2e/CLAUDE.md`, which keeps only the rules and an
> index. Moved here word for word on 2026-12-14. **Keep it current:** when you change what a
> section describes, update it here. "Above" and "below" may point to a sibling file in this
> folder.

### `item-relations-save.spec.ts` — one Save for item tags, vendors and recipes (2026-11-28)

Added by the item relations Save, PR B task B.8 (design
`docs/features/items/2026-11-27-item-relations-save-design.md`). Runs in `local` and
`cloud` (it is in `CLOUD_SPECS`; not in `NEON_SPECS`). In cloud, test 4 is the first
real-SQL run of `setItemRecipes`. 7 tests:

| Test | What it proves |
|---|---|
| 1 | two tag presses and one Save: the backend has the list on screen, read back with `expect.poll` and after a reload |
| 2 | leaving Tags with an unsaved press opens the unsaved-changes dialog; its Save writes the press |
| 3 | Discard after New Tag: the tag exists, the item does not have it |
| 4 | one Recipes Save adds Milk to Pasta with its `consumeAmount` (2), takes it out of Salad, and keeps Soup's own amount (3) |
| 5 | cloud only: a household `member` (`newUserContext`, `addHouseholdMember` BEFORE the member opens a page) sees no Save, and a press changes nothing |
| 6, 7 | axe scans of the three tabs with a pressed badge and Save on, light and dark (`a11y.spec.ts` does not run in `cloud`) |

**A badge press shows as pressed before Save too**, so a pressed badge on screen proves
nothing about a write. Every write is read from the BACKEND (IndexedDB in `local`, GraphQL
in `cloud`) with `expect.poll`. The page object's `saveRelations()` (`e2e/pages/ItemPage.ts`)
presses the top bar Save and waits for the "Saved" toast and for Save to turn off again.
`createAndAssignTag`, `createAndAssignVendor` and `assignVendor` press, then call it.

**Trap: Playwright will not click an `aria-disabled` element.** `click()` waits for the
element to be enabled, and it counts `aria-disabled="true"` as disabled, so a plain click
on a member's read-only badge times out. Test 5 uses `click({ force: true })`: a person can
still click it, and the test checks that nothing changes. Assert `aria-disabled` first, or
the forced click could press a badge that is not read only at all.

**`a11y.spec.ts`'s `seedTag` wrote `tagTypeId`, a field nothing reads** (fixed in B.8, it
writes `typeId` now). Its tag belonged to no type, so the item Tags tab showed no badge and
no axe scan ever saw a tag badge. The six item relation tab scans in `a11y.spec.ts` now
seed one row, press its badge and check that Save is on before the scan.

**The Tags tab scans allow ONE known defect: tag badge colour contrast in light mode**
(3.11 to 4.48:1, the tag palette, older than this branch). `checkA11yAllowingKnownTagBadgeDefects`
(`e2e/helpers/axe.ts`) leaves tag badges out of `color-contrast` only; every other rule
still checks them. It waits for an owner decision on the palette. B.8 also left them out of
`target-size` (the last tag above "New Tag" was 20px high with 20px of clear space, new on
this branch because the badges became focusable). The last task of PR B fixed that in
`routes/items/$id/tags.tsx` (`-mb-1` instead of `-my-1`) and removed the exclusion: with the
old layout all 4 Tags tab scans in `local` failed on `target-size`; with the fix they and
the 2 `pwa` scans pass.

**The same defect shows in the tag switcher** (since 2026-12-06): its tag rows are colored
pills. `entity-switcher.spec.ts`'s light scan passes `KNOWN_TAG_PILL_CONTRAST` to
`checkDialogA11y` (its new third argument: more selectors to leave out of `color-contrast`
only). Without it the light scan fails on all 4 pills; the dark scan leaves nothing out and
passes.

### `settings-link-back.spec.ts` — the item settings link and the one Back rule (2026-11-30)

Added by task B.9 of `docs/global/navigation/2026-11-30-settings-link-back-levels-plan.md`.
Runs in `local` and `cloud` (it is in `CLOUD_SPECS`; not in `NEON_SPECS`: no lock, race or
socket). 5 tests:

| Test | What it proves |
|---|---|
| 1, desktop | Pantry `/?q=milk` → Milk Tags tab → **Manage tags** → tag "Dairy" → **Go back** (the Tags list) → sidebar **Back** (the item Tags tab) → **Go back** (Pantry, with `q=milk`) |
| 2, phone | the same at 390×844, with the Tags list's own **Go back** instead of the sidebar |
| 3 | the browser's Back (`page.goBack()`) from the Tags list, then the app's Back on the item, lands on Pantry, not on the Tags list (no loop) |
| 4 | Back from the Vendors list (opened from the sidebar) skips the Tags list (same level) and lands on the item Tags tab |
| 5, cloud only | the location page's **Back to locations** goes to the Locations list, then the sidebar Back goes to Pantry. The only real-SQL run of the location Back |

**The cart and Cooking gear (owner request 2026-12-06)** added 5 tests to the same spec
(11 in all). The fixture's Milk now has the vendor Costco and is in the recipe Cereal.

| Test | What it proves |
|---|---|
| 7, desktop / 9, phone | the cart's **Vendor settings** gear opens `/settings/household/vendors/vendor-costco`; **Go back** there returns to the cart, not to the Vendors list (the page's fallback) |
| 8, desktop / 10, phone | Cooking's **Manage recipes** gear opens `/settings/household/recipes`; the sidebar **Back** (desktop) or the list's **Go back** (phone) returns to Cooking, not to `/settings` (the list's fallback) |
| 11, 320×640 and 390×640 | with Cancel and Done showing (Milk in the cart; Cereal checked on Cooking), Done, **Notes** and the gear are fully in the viewport, on one line (tops within 4 px), in that order on screen and in the Tab order, and the page does not scroll sideways. The Shopping list test checks the sort direction button, Notes, the gear |
| Notes in the order (since 2026-12-10) | #570 put the Notes button right before the gear on the cart, Cooking and the Shopping list (on purpose: `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and Cooking*). These tests asked "Tab from Done goes to the gear", were not run by #570, and failed the release 2 gate. `expectGearLast(page, controls)` now takes the whole tail of the bar, gear last (bug doc `docs/global/bugs/2026-12-10-bug-release2-e2e.md`) |
| 320×640 and 390×640, item tabs (since 2026-12-06) | on Milk's Tags, Vendors and Recipes tabs, with one badge pressed so Save is on, the gear is right of Save, on the same line, next after Save in the Tab order, and the page does not scroll sideways. With the gear moved back before Save it fails: `Expected: >= 307, Received: 236` at 320 px |

**Tests 1 to 4 start on `/?q=milk`, not on `/`.** `/` is also the fallback of the item page's
Back, so a Back that lands on `/` could be the fallback. Only the search string proves that
Back read the page history. Every landing is read with `expect.poll` on the URL, so a wrong
landing fails with its own path. The page object has `getManageLink` and `clickManageLink`
(`e2e/pages/ItemPage.ts`).

**Test 5 is coverage, not a negative control** (the plan expected a negative control). With
the old fixed link put back, the sidebar Back on the Locations list finds the location page
as its opener and goes back there, so the test goes red.

Also from B.9: `shopping.spec.ts` has `user goes Back from a cart to the Shopping list with
the sort they chose` (sort A–Z, open the cart, Go back, `sort=alpha`), and `a11y.spec.ts`
checks that the gear link is on screen before the six item Tags, Vendors and Recipes scans,
plus two new phone scans of the Tags tab, light and dark. No cloud axe scan: the link's
markup is the same in both modes.

### `quick-edit-stock-settings.spec.ts` — stock settings in the quick edit dialog (2026-11-30)

Added by task Q.9 of `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`.
Runs in `local` and `cloud` (it is in `CLOUD_SPECS`; not in `NEON_SPECS`: one write at a
time, no lock race, the same reason as `item-stock-active.spec.ts`). Seeds through
`helpers/fixture.ts`, two locations. In cloud, test 3 is the first real-SQL run of
`applyUnitSwitch` from the pantry. 14 tests, 12 of them run in `local` (since the quick edit
settings UX, 2026-12-04; 12 and 9 since the shelf plan's task E.5, 2026-12-02; 11 and 9
before):

| Test | What it proves |
|---|---|
| 1 | change the package unit AND the packed amount, Update, the confirm is visible, Apply; after a reload the Info tab shows the new unit and `readStockAt` the new packed amount |
| 2 | Cancel on the confirm writes nothing: the dialog still shows the typed unit (a present thing first), then the stored unit is read back unchanged |
| 3 | Consumable off: the OTHER location's fractional target is rounded up too. Since 2026-12-02 (shelf plan, task E.5) the confirm shows Office's new Target and Refill as fields (`New target quantity at Office`, value 4), the active row as text with "Set in the quick edit." (`2.5 → 3`), and the test types 6 as Office's target; `readStockAt` reads 6 back |
| 3b, cloud only | a location viewer (the owner demotes themself to `viewer` at Office with `setLocationRole`, through `makeGql`): Office's row is text with "You can view {location}, but not change it.", Apply is off, and Rice and Office are read back unchanged. Shelf design C33 |
| 4, cloud only | a household `member` (`addHouseholdMember` BEFORE `newUserContext` opens a page) sees the three settings read only, with the note |
| 5 | the stepper on the Info tab (`+` once: `0.2` → `0.3`, Save, reload) and in the dialog (`−` once, Update, Apply, reload: `0.2`), then an item tracked in ml with 500 per bottle (`100` → `150`). Values are read back after a reload, so float noise would show |
| 6 | typing `0.25` then `+` while the field has focus gives `0.35`; an emptied field then `+` gives `0.1` (in a real browser the field settles to 0 on blur first; jsdom does not do this). Also checks that the consume amount input lines up with its two buttons |
| 7 | (since 2026-12-04, quick edit settings UX; it was cloud only and checked the measurement lock of owner decision P1, which is gone) Flour, tracked in grams: Consumable off shows whole packs at once (2000 g → 2), Update shows the confirm with the changed fields grouped (owner request 6: "Stock Settings" lists Consumable and Amount per Consume, "Advanced Stock Settings" lists Track in measurement) and "Now counting whole pack.", nothing is written before Apply, then the item is tracked in packs and My Home holds whole packs |
| 7b | (2026-12-04) Milk, tracked in ml: the Advanced Stock Settings section shows with the Stock settings (since 2026-12-06 its heading is a plain heading, and the dialog has ONE button with `aria-expanded`, found by role: the expiration select is a `button role="combobox"` with `aria-expanded` too); Track in measurement off shows packs (1000 ml → 2), the confirm lists it under "Advanced Stock Settings", Apply; the item is tracked in packs and My Home holds the dialog's numbers |
| 7c | (2026-12-04) a phone, 390×844, Milk's settings open: the dialog fits the screen, Update is in view, and after scrolling to the last field (`#quickUpdateExpirationMode`) Update is still in view |
| 8 to 11 | axe scans (`checkDialogA11y`) of the dialog with the section open (desktop and 390×844; since 2026-12-04 with the Advanced section open, the phone scan scrolled to its last field) and of the confirm with its location table, light and dark. Since 2026-12-02 the confirm scan runs twice: with the number fields, then with a field error (`1.5`). `a11y.spec.ts` does not run in `cloud` |

The page object (`e2e/pages/PantryPage.ts`) has `openQuickUpdateSettings`,
`getQuickUpdatePackageUnitInput`, `getQuickUpdateConsumableSwitch`,
`getQuickUpdateConsumeAmountInput`, `getQuickUpdateConsumeAmountButton`,
`getQuickUpdateAdvancedHeading` (since 2026-12-06),
`getSettingsConfirmDialog` and `applySettingsChange`. `confirmText(baseURL)` holds the full
EN confirm sentence of each mode.

**Trap: an axe scan during the section's open animation fails `target-size`.** The
"Stock settings" section is a Radix Accordion with `overflow-hidden` and a 0.2 s
`animate-accordion-down`. With the animation frozen at 116 to 120 ms, only the top 5 px of
the consume amount stepper shows, and axe reports
`target-size: button[aria-label="Decrease consume amount"]` (only Decrease: the input is
painted over its right edge, so its visible area is smaller than Increase's). `toBeVisible`
does not wait for this: a clipped field still has a bounding box. Under a high load average
the page's animation clock moves only once per frame, so the scan can land in that window.
It failed both `local` desktop scans in a gate at load 96. So `openQuickUpdateSettings`
waits until every finite animation in the dialog has finished (`getAnimations` +
`finished`), not for a fixed time. Do the same before scanning any accordion that opens
with an animation.

Mutation checks (task Q.9, each red in the project named):

| Mutation | Red |
|---|---|
| the save hook writes nothing for the settings | tests 1, 3 and 5, in `local` and `cloud` |
| the other locations left out of `stockConversions` | test 3, in both |
| `canEdit: true` always | test 4, `cloud` (`toBeDisabled`: received enabled) |
| plain `value + delta` in `stepConsumeAmount` | test 5, in both (`"0.30000000000000004"` shown) |
| an emptied field steps from the last number | test 6, `local` (expected `0.1`, received `0.45`) |
| a consume amount input height that does not match its buttons | test 6, `local` (the box is off by 2 px) |

### `catalog-names-api.spec.ts` — catalog names in two languages on real SQL (2026-11-29)

Added by catalog names PR 2 (server), task S.6 (plan
`docs/features/items/2026-11-29-catalog-name-i18n-plan.md`). Cloud only, no browser, like
`location-scoped-writes.spec.ts`: it is in `CLOUD_SPECS` and in the `local` project's
`testIgnore`. Not in `NEON_SPECS`: no lock, race or socket. Every call goes through
`makeGql`. It was written before the web documents selected `names` (they do since catalog
names PR 3, task W.4), and it tests the server rule, not a screen. 7 tests:

| Test | What it proves |
|---|---|
| 1 | `createItem` with `names`: the pairs come back in NAME_LANGUAGES order (`en`, `tw`), and `name` is the mirror |
| 2 | `updateItem` with `name: '鮮奶'` only: the `tw` name changes, the `en` name stays |
| 3 | `createItem` with `names: []` is refused (`NAME_REQUIRED`), and no item is written |
| 4 | `bulkUpsertItems` with `names` and `packageUnitNames`: both maps and their mirrors are stored |
| 5 | `createTag` with `name` only (`乳製品`): `names` is one `tw` pair |
| 6 | `updateTag` with `names` only: the map is replaced, and the mirror `name` follows it |
| 7 | `bulkUpsertTags` with `name` only on an existing tag: the other language stays |

**Test 7 is the one only real SQL can prove.** The upsert reads the stored maps with
`findMany({ select: { id, names } })` (`storedNamesOf` in `import.resolver.ts`), and
`ownedRowFake` ignores `select`. Two mutation checks, both red (2026-11-29):

| Mutation | Result |
|---|---|
| `Tag: tagResolvers.Tag` removed from `apps/server/src/resolvers/index.ts` | tests 5, 6, 7 red: `Expected Iterable, but did not find one for field "Tag.names".` |
| the `tag` case of `storedNamesOf` answers `[]` instead of reading | test 7 red: the `tw` pair is missing from `names` |

### `shelf-filter-consumable-api.spec.ts` — the shelf Consumable rule on real SQL (2026-12-02)

Added by shelf PR A (server), task A.6 (plan
`docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md`). Cloud only, no browser:
it is in `CLOUD_SPECS` and in the `local` project's `testIgnore`. Every call goes through
`makeGql`; the web does not send the rule yet (PR B). **Not in `NEON_SPECS`**: one write at a
time, no lock race, no socket. 8 tests:

| Test | What it proves |
|---|---|
| 1 | `createShelf` stores `consumable: notConsumable` in the JSONB column; `shelf(id:)` reads it back |
| 2 | `updateShelf` with `filterConfig: { tagIds: [] }` (no key, an older app) keeps the rule; `consumable: null` removes it |
| 3 | `applyShelfFilterPicks(consumable: false)` with a tag: the item is not consumable, has the tag, and has left its recipe |
| 4 | `consumable: false` plus `addRecipeId`: `NOT_CONSUMABLE`, and the flag, the tag and the recipe link roll back |
| 5 | `bulkCreateShelves` stores the rule |
| 6 | `consumable: false` with `stockConversions` at Home and a new Office, seeded with different numbers (Home has opened stock): each row has its own new numbers, packed is unchanged |
| 7 | the same plus a recipe pick: `NOT_CONSUMABLE`, and both stock rows roll back |
| 8 | a fractional target for an item left not consumable: `INVALID_STOCK_CONVERSION`, nothing written |

**Test 7 is the one only real SQL can prove.** The Prisma fake's `runInTransaction` restores
every store whichever client wrote it, so a stock write through the global `prisma` instead
of `tx` passes every unit test that uses it (measured in task A.3).

First run: 8 passed in 6.6 s. Proved by mutation, each in `cloud`, restored from a copy:

| Mutation (`apps/server/src/resolvers/shelf.resolver.ts`) | Red test, failure |
|---|---|
| `updateShelf` writes `filterConfig` as given (no `filterConfigForWrite`) | 2 (line 228): `toEqual`, the rule is gone after the older app's save |
| the `tx.recipeItem.deleteMany` line removed | 3 (line 257) and 6 (line 331): `toEqual`, the recipe still holds the item |
| `writeStockConversions(prisma, …)` instead of `tx` | 7 (line 361): `toEqual`, both stock rows kept the converted numbers after the refusal |
| `checkStockConversions` not called | 8 (line 393): `Received promise resolved instead of rejected` |

### `shelf-filter-consumable.spec.ts` — the shelf Consumable rule from the web (2026-12-03)

Added by shelf PR B (web), task B.7 (plan
`docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md`). Runs in `local` AND `cloud`
(it is in `CLOUD_SPECS`, not in `local`'s `testIgnore`). **Not in `NEON_SPECS`**: one write
at a time, no lock race, no socket. Seeds through `helpers/fixture.ts`: two locations, My Home
and Office; Milk and Mug (consumable, both in the recipe Breakfast); Cups (not consumable);
Flour (consumable, tracked in grams); one filter shelf whose rule each test chooses. Mug has
DIFFERENT numbers at the two locations (My Home: packed 2, opened 0.5, target 2.5, refill 0.5;
Office: packed 1, opened 0.25, target 1.5, refill 0), and Office is not the active location.
Every write is read back from the backend with `expect.poll`. 10 tests, 9 of them run in
`local`:

| Test | What it proves |
|---|---|
| 1 | Filters tab: a recipe shelf, choose Not consumable, the question (Cancel focused), Remove and continue, then the top bar Save (since 2026-12-19); the stored rule is `notConsumable` with no `recipeIds`; the recipe badges are off with the note; the shelf page shows Cups, then Milk is absent |
| 2 | a Not consumable shelf, search Mug, Add to shelf: "Mark as not consumable" checked, "It will be removed from 1 recipe…", the table rows in order (My Home `0.5 → 0`, Office `0.25 → 0`) with fields 3/1 and 2/0; Add; Mug is not consumable, Breakfast holds Milk only, My Home `[2, 0, 3, 1]`, Office `[1, 0, 2, 0]` |
| 2b | the same, with Office's target typed as 4: Office's stored target is 4 |
| 2c, cloud only | a household `manager` (a second user, `newUserContext`, added with `addHouseholdMember` BEFORE their page opens) who is only a `viewer` at Office: Office's row is text with "You can view {location}, but not change it.", My Home has fields, Add is off, and nothing is written. **The only guard that `ShelfDetailView` passes `canEditLocation` and `locationRoles` to the dialog** |
| 3 | a Consumable + Breakfast shelf, search Cups: Add to shelf (not the #437 note); "Mark as consumable" and Breakfast picked; Add; Breakfast holds Cups and Cups is consumable. In `cloud` the first real-SQL run of decision C10's order (flag before the recipe check) from the UI |
| 4 | a Not consumable shelf, search Flour: the Info tab note shows (a present thing first), and no button |
| 5 | a Not consumable shelf, create "Plates" from the search: the stored item is not consumable, and it shows on the shelf |
| 6 | the create shelf dialog: a Breakfast recipe filter, then Not consumable, then Remove and continue: focus is on the Consumable menu button, Recipes is off, and Create Shelf stores the rule with no recipe. **It was red before the fix**: focus landed on the dialog around the menu (the menu item that opened the question is gone) |
| 7, 8 | axe, light and dark: the question (`checkDialogA11y` on `[role="alertdialog"]`), the Filters tab with Not consumable (`checkA11y`, whole page), the create shelf dialog with the Consumable menu open (`[role="dialog"]`, then `[role="menu"]` alone: the menu is a portal outside the dialog), and the add to shelf dialog with its table. `a11y.spec.ts` does not run in `cloud` |

First run (2026-12-03): `local` 8 passed, 1 skipped, 1 failed (test 6, the focus bug, fixed in
the same task); after the fix `local` 9 passed, 1 skipped, and `cloud` 10 passed in 45.0 s.

Proved by mutation, each run alone in `local` and in `cloud`, restored from a copy:

| Mutation | Red test, failure (both projects unless named) |
|---|---|
| `matchesFilterConfig` without the Consumable clause (`lib/shelfUtils.ts`) | 1: Milk `toHaveCount(0)`, received 1 |
| the dialog does not send `consumable` | 2: Mug consumable, expected `false`, received `true` |
| `ShelfDetailView` does not send `stockConversions` | 2: Office's numbers, `toEqual` (2 lines differ) |
| the edits ignored (`conversionsWithEdits(plan, {})`) | 2b: Office target, expected 4, received 2 |
| `ShelfDetailView` does not pass `canEditLocation` and `locationRoles` | 2c, `cloud`: Office's row has fields, not the view-only note |
| C16 removed (the #437 note also on a Consumable shelf) | 3: `locator.click` timeout, the Add to shelf button is not there |
| C11 removed (no measurement note) | 4: the note not found |
| `handleCreateFromSearch` without `consumable: false` (since 2026-12-04: `ShelfDetailView`'s `consumableContext`; test 5 also checks the fixed switch in Add Item) | 5: Plates consumable, expected `false`, received `true` |

### `account-tokens.spec.ts` — the Access tokens page (MCP plan PR 3b, 2026-12-07; its own page since 2026-12-28)

Cloud only (in `CLOUD_SPECS` and `local`'s `testIgnore`; not in `NEON_SPECS`: one write at a
time). The page object is `e2e/pages/AccessTokensPage.ts`. 4 tests: (1) the Account link row opens
`/settings/access-tokens` on the Active tab; a token made in the UI answers `tools/list` on `/mcp`
(`mcpCall`, `e2e/helpers/mcpClient.ts`); the dialog shows the token and the command hidden
(`••••••••`) until **Show token** / **Show command**; **Server URL** is `MCP_URL`; the token is not
on the page after Done; a revoke moves the row to the Revoked tab, focus goes to the Active list
heading, and `/mcp` answers `401`. (2, 3) axe of the Account view, both tabs, the form, the token
step hidden and shown, and the revoke confirm, light and dark. (4) the phone `/settings` link row
opens the page (390 px, dark), both scanned. `a11y.spec.ts` does not scan this page: it runs in
`local` and `pwa`, and the page is cloud only. The token is read from the page and used only
inside the test; never print it.

### `mcp-suggestions.spec.ts` — reviewing AI name suggestions (catalog templates plan PR M2, 2026-12-13)

Cloud only (in `CLOUD_SPECS` and `local`'s `testIgnore`; not in `NEON_SPECS`: one write at
a time, and the live part warms the socket up first). A household member (`createCloudUser`
for a known name, then `addHouseholdMember` BEFORE their first request) makes a token; their
agent sends `suggest_names` through `/mcp` while the owner's Missing names page is open.
3 tests: the suggestion shows with no reload (`warmUpLiveSocket` with a tag type that has
BOTH names, so the warm-up adds no line; `stillSameDocument`), the New mark on the line of a
field the owner had typed in (read through the field's accessible description) and **Use**, Reject, the Rejected list
with the sender, Restore, Approve of an AI text and "Approve all shown" with a template
proposal, each read back from the server (`nameSuggestions`, the catalog names); then axe
of the Waiting and Rejected views, light and dark, at 390 px. Since catalog templates plan PR
M2c, 3 more tests (6 in all): on Milk's Info tab the empty TW field (in the Other languages
fold) lists the proposals in a dropdown; a suggestion that arrives live while the owner types
there marks its option New and names the cue in the field's description; a pick and the
page's own Save write the name through `applyNames` (read back on the server: both names, one
`NAMES_FILLED` row, and no pending suggestion even after the TW name is cleared again); axe of the Info tab with the
dropdown open, light and dark, at 390 px. Since plan PR M2b, 1 more test (7 in all): a
template proposal rejected in the browser is stored (`rejectedNameProposals`), makes
`suggest_names` skip the same text (`REJECTED_BEFORE`) and stays hidden after a reload;
Delete forever removes a rejected AI suggestion (the agent may then send the text again);
Restore brings the template proposal back. The review axe tests also scan a template row
and the Delete forever confirm. `missing-names.spec.ts` gained a reject-reload-restore test
in both projects (read back from IndexedDB `nameProposalRejections` or
`rejectedNameProposals`), and both backup specs a round trip of `nameProposalRejections`. Its first run found a real bug
(a rejected suggestion was hidden from the Rejected list too); the unit test that pins it
is in `names.cloud.test.tsx`.

### `catalog-names.spec.ts` — names in the app language (catalog names PR 4, 2026-11-30)

Added by task D.6. Runs in `local` and `cloud` (in `CLOUD_SPECS`; not in `NEON_SPECS`: one
seed and reads, no lock, race or socket). 4 tests:

| Test | What it proves | What lets it fail |
|---|---|---|
| 1 | an item `{ en: 'Milk', tw: '牛奶' }` shows "Milk"; the language buttons in the ⚙ Preferences sidebar view (`SettingsPage.chooseLanguage`; a select until 2026-12-10) switch it to 牛奶 and back | the mirror is "Milk" in both modes, so a screen that showed the mirror would show "Milk" in TW too |
| 2 | in an EN app, a search for 牛奶 lists Milk (by its EN name) and not Bread | the search text is in no shown name and not in the mirror |
| 3 | 豆漿 (TW only) and Rice (EN only) show their one name in both apps | a screen that showed `names[appLanguage]` with no fallback would show an empty heading |
| 4, local only | an init script builds a Dexie version 22 database with native IndexedDB (version 220, the v22 stores and indexes) holding `牛奶` with NO names map; the app opens it at 23; the EN app shows "Milk", and the stored row is `{ tw: '牛奶', en: 'Milk' }` | only the v23 template fill gives the row an EN name |

**The plan's test 2 searched "milk" in a TW app. That cannot fail in cloud:** the server's
mirror of `{ en: 'Milk', tw: '牛奶' }` is "Milk", so a search on the mirror would find it
too. The spec searches the TW name in an EN app instead.

Proved by mutation on 2026-11-30 in `local`, each restored from a copy: `useDisplayName`
returning the mirror `name` turns tests 1, 3 and 4 red (`toBeVisible` on 牛奶 / Milk); a
search on the mirror only (`rowNameIncludes`) turns test 2 red. First run: `local` 4 passed,
`cloud` 3 passed and 1 skipped.

**The init script of test 4 runs on every page load.** It builds the database once, guarded
by a `localStorage` key, and closes its connection in `onsuccess`, so the app's own open at
version 230 can upgrade it.

### `catalog-names.spec.ts` — the form (catalog names PR 5, 2026-12-01)

Task F.5 added 5 tests to the same spec, with their own fixture (`FORM_FIXTURE`: two
locations; Tofu with an EN name only, Jam with no package unit, Flour 500 per pack stocked
at both locations with different numbers). Every write is read back from the BACKEND
(`readItemNames`: IndexedDB in `local`, the `item` query in `cloud`), because a field shows
typed or picked text before anything is saved.

| Test | What it proves | Mutation that turned it red |
|---|---|---|
| *user can type a name in the other language* | the fold's TW input is saved with the EN name, and the TW app shows 豆腐 | Info save sends only the EN name (`infoNameMaps`), `local` and `cloud` |
| *user can pick a unit from the list in the quick edit dialog* | the list opens inside the open section (not cut off), a pick fills the field, Update and Apply store `{ en: 'bottle', tw: '瓶' }` | a pick sets only the app language (`UnitSuggestions` `pick`), `local` and `cloud` |
| *user can pick a unit from the list on the Info tab* | the same on the Info tab, and the fold summary shows 盒 before Save | the same |
| *user can pick a measurement unit and switch to it on the Info tab* | a pick saved through the converted amounts dialog (`applyUnitSwitch`) stores the unit map, and both locations convert from their own numbers | the same; and `useApplyUnitSwitch` without `newNames` (both branches), `local` and `cloud` |
| *… without accessibility violations in cloud* | axe on the Info tab with the name fold and the unit list open, cloud only (`a11y.spec.ts` does not run in `cloud`) | — |

`a11y.spec.ts` gained 4 scans (`local` and `pwa`): the item Info tab with the name fold
AND the unit list open, and the tag page with the fold open, light and dark. Open the fold
FIRST: a click outside the list closes it. The list is part of the page (in the flow under
the field since 2026-12-02; a portal under `document.body` before), so a whole-page scan
covers it; proved by turning the rows' `role="option"` into
`presentation`, which failed with `aria-required-children`. A list with no accessible name
passed (a negative control: no WCAG rule asks for one).

**Find a fold by the id of its TW input** (`details` filtered by `#name-tw`): the Info tab
has three folds. A fold is a `<details>`: check its `open` attribute.

### `catalog-names.spec.ts` — template suggestions (catalog names PR 6, 2026-12-02)

**Rewritten for the template fill form** (task F.12, 2026-12-04; design
`docs/features/items/2026-12-04-template-fill-form-design.md`). A pick fills the form; the
apply dialog and the create tags dialog are deleted. Task P.5 added the first 2 tests and 2
cloud axe scans; F.12 rewrote them and added 2 tests. The household is EMPTY
(`EMPTY_FIXTURE`: one location, no items, no tags), so Milk's two template tags are missing,
except in the Info tab test (`OLD_MILK_FIXTURE`: one item saved as "milk", EN only, no units,
consume 1 pack). Every write is read back from the BACKEND with `expect.poll`
(`readTemplateItem`, `readTags`: IndexedDB in `local`, GraphQL in `cloud`).

| Test | What it proves | Mutation that turned it red (`local`, task F.12) |
|---|---|---|
| *user can apply a template to a new item* | in a TW app, "milk" in Add Item lists 牛奶 · Milk; a pick opens no dialog and fills 牛奶 (the fold open with Milk), 瓶, 毫升, 936, 250, Consumable and Track in measurement on. The two "new" tags (冷藏 新, 飲料 新) are turned off in their tag menus (one menu per tag type since design B14), the note goes, Create. The Info tab shows 瓶, 毫升, 936 and 250; the item stores both names of the name and the two units, 936, 250, `measurement` and no tag; the household has no tag and no tag type | `NewItemDialog` create without `amountPerPackage`: `#amountPerPackage` expected "936", received "" |
| *user can create missing template tags* | in an EN app: the tag menu buttons read "Preservation (new): Refrigerated (new)" and "Category (new): Drinks (new)"; in the Category menu Drinks new is on and Food & Dining new (the parent) is off; the note names them all. Create: the household gets the three tags with both names, Drinks under Food & Dining, in Category; the item gets Refrigerated and Drinks, not the parent | the made tag ids not added to `tagIds`: the `tagIds` poll timed out (expected 2 ids, received `[]`) |
| *user can reach Create in a long Add Item on a phone* | at 390×844, after the Milk pick (two new tag type rows and the note), the Category tag menu is fully in the viewport, a press on Food & Dining new keeps it open, Escape closes only the menu and focuses its button; then Create is fully in the viewport with no scroll, and a normal click creates the item (design T21, B14) | `DialogContent` without `max-h-[calc(100%-2rem)]`: `toBeInViewport`, "viewport ratio 0" |
| *user sees the old values under the fields after picking a template on the Info tab* | "Mil" typed in the name, Milk picked: "Was: milk" (`#name-was`) and "Was: 1 pack" (`#consumeAmount-was`), no line under Package Unit or Amount per Package (their saved value was empty, B8). Save, the converted amounts dialog, **Update & Save**: the backend has the template values and the lines are gone | `ItemForm` remembers the CURRENT values, not the saved ones: expected "Was: milk", received "Was: Mil" |
| *… template fill without accessibility violations in cloud, light / dark mode* | cloud only: Add Item with its "Suggested names" group; Add Item after the pick (fold open, new tag type rows, the note), then the open Category tag menu, scanned alone as `[role="menu"]`; then Create, and the new item's Info tab after a Soy Milk pick, with "Was: Milk · 牛奶" | — |

`a11y.spec.ts` (`local` and `pwa`), light and dark: `scanTemplateFill` scans Add Item with
the list, Add Item after the Milk pick, and a seeded item's Info tab after a Soy Milk pick
with its "Was" line; plus the tag detail page with "froz" typed, so the `TemplateSuggestions`
list is open. Add Item has a filled primary button, so its scans use `checkDialogA11y` (the
known `opacity-90` contrast defect). **Since design B14 (2026-12-04) Add Item's Tags section
draws one dropdown menu per tag type, not tag badges**, so the tag palette defect
(`KNOWN_TAG_BADGE_DEFECTS`, `e2e/helpers/axe.ts`) cannot show there. `scanTemplateFill` also
opens the Category menu and scans `[role="menu"]` alone (while a Radix menu is open the
dialog is `aria-hidden`, so a whole-dialog scan would fail `aria-hidden-focus`), then checks
that Escape closes only the menu and puts the focus back on its button. A dialog is found for the scan by its id
(`[id="radix-…"]`, an attribute selector: Radix ids hold `:`).

First runs (2026-12-04): `catalog-names.spec.ts` `local` 13 passed, 3 skipped (the cloud
scans); `cloud` 15 passed, 1 skipped (the local Dexie test).

**A template with the name of an item the household has is not offered in Add Item.** So a
scan that needs the Milk row in Add Item cannot seed an item named "milk" first; the cloud
scan creates Milk from the template, then picks Soy Milk on its Info tab.

**A test for the list over the button under it** (added after the PR 6 gate, 2026-12-02):
*user can type a package unit in the Add item dialog and press Create* types "Granola", then
"bo" in Package Unit (the list shows bottle, box, bowl; since the template fill form the footer is outside the scrolling body), and presses
`Create "Granola"` with a NORMAL click; the Info tab must show `bo`. Do not add `force: true`
or an Escape first: the test is that a person can press the button. With the list as a
popover on top of the page (or `absolute z-50` in the flow) the click times out with
`<div role="option">bottle · 瓶</div> … intercepts pointer events`; with the in-flow list
closing at once on blur, the button moves before the release and `waitForURL` times out.
`item-management.spec.ts` (*user can assign a vendor to an item*) and
`settings/vendors.spec.ts` (*user can create a vendor*) failed the gate the same way.

**A manager's catalog name field is a `combobox`, and a template row can match a loose
option query.** Query the Info tab name with `getByRole('combobox', { name: /^name$/i })`,
and an Add dialog option by its exact name: `/milk/i` also matches "Soy Milk · 豆漿".

### Search Create goes through Add Item (search Create design, 2026-12-04)

Since `docs/features/items/2026-12-04-search-create-add-item-design.md`, the toolbar's
**Create item** on the pantry shelf view, the vendor cart and the four Settings Items tabs
opens Add Item, as on the Pantry list. A spec that creates from one of those searches must
press Create in the dialog too: `AddItemDialog.createTypedName(name)`
(`e2e/pages/AddItemDialog.ts`) checks the typed name, presses `Create "<name>"` (or
建立「<name>」) and waits for the dialog to close. Two specs use it:

| Spec | Test | What it proves |
|---|---|---|
| `shelf-filter-consumable.spec.ts` | test 5, *user can create an item from the search on a Not consumable shelf* | Add Item shows Consumable off and disabled; the stored item is not consumable and shows on the shelf |
| `catalog-names.spec.ts` | *user can create an item from a template on a tag Items page* | in a TW app, "milk" on Dairy's Items page, Create: Add Item says it gets Dairy and shows Dairy chosen; the 牛奶 template fills 瓶; axe on the dialog and on the open tag menu (Dairy a disabled, checked item); after Create the page stays, and the backend holds `{ en: 'bottle', tw: '瓶' }`, 250, the Dairy tag, and no stock row. Runs in `local` and `cloud` |

Mutation check (2026-12-04, `local`): the tag page without `tagIds: [tagId]` in its context
turned the new test red (`toBeVisible` on the "Section：Dairy" menu button, element not
found). The fixture's tag type is "Section", not "Category", so the template's own Category
tags do not land in the same menu.

### The three group specs are NOT location coverage

`shelves.spec.ts`, `vendors-group.spec.ts` and `recipes-group.spec.ts` seed **one**
location. With one location, "count items stocked here" and "count every item" return the
same number, so no location-scoping mutation can go red in them.

They exist to cover badge and total maths — the `N empty` / `N low stock` badges and the
packed total — which had **no** cloud coverage at all before 2026-09-24. Do not count them
toward location coverage. That is what `location-not-stocked-here.spec.ts` and
`location-scoped-writes.spec.ts` are for.

`item-stock-pager.spec.ts` is different: it seeds several locations, and its scoping
mutation did go red.

### `vendors-group.spec.ts`, `recipes-group.spec.ts`: search Create (2026-12-18)

One more test in each, in `local` and `cloud`: *user can create an item from the vendor
(recipe) view search*. It opens the view with `?q=` set to a name no item has, presses
Create, then `AddItemDialog.createTypedName`, and expects the new card in the list. The list
holds only items stocked at the active location AND in this vendor or recipe, so the card
proves both writes. Bug doc: `docs/features/pantry/2026-12-18-bug-vendor-recipe-search-create.md`.

### `shelves.spec.ts` — no bottom bar on a page with a Back button (2026-12-05)

One more test, in `local` and `cloud` (design
`docs/global/navigation/2026-12-05-mobile-back-hides-nav-design.md`): at 390×844 the
bottom bar ("Bottom navigation") shows on `/` and `/?groupBy=shelf`, and is gone on the
shelf view (`/?groupBy=shelf&id=…`) and on the cart `/shopping/no-vendor`. On each of
those two it first checks the **Go back** button and that the page has exactly ONE `h1`
(the shelf name, the cart name), then the absence. At 1280 px the shelf view keeps the
sidebar. Proved by mutation in `local`, each red:

| Mutation | Red at |
|---|---|
| the cart line of `isFullscreenPage` removed (`lib/layoutRules.ts`) | the cart's `h1` check: two `h1`, the layout's app name too |
| the pantry view rule never true | the shelf view's `h1` check, the same way |
| `Navigation` passes `search: {}` (`Layout` still right) | the shelf view's `toHaveCount(0)`: Expected 0, Received 1 |

## `mcp-shopping-api.spec.ts` — the `/mcp` endpoint (MCP plan PR 2b, 2026-12-07)

Cloud only, no browser, in `CLOUD_SPECS` and in `local`'s `testIgnore`. Tokens come from
`createAccessToken` through `makeGql`; MCP calls go through `e2e/helpers/mcpClient.ts`.
Two hazards:

- **The answer is an SSE stream, not JSON.** Clients send a 2025-era protocol version, and
  the SDK serves it through its stateless fallback, which answers `event: message` +
  `data: {...}` even with `responseMode: 'json'`. `mcpCall` reads both shapes. Send
  `Accept: application/json, text/event-stream`, or the SDK refuses the request.
- **Failed token checks are counted for the WHOLE server process**: after 30 in one minute,
  every `/mcp` request gets `429` until the minute ends (`lib/mcp/rateLimit.ts`). A spec that
  sends many bad tokens can make the next spec's valid calls fail. Keep refusal tests to a
  few calls.

Test 7 (interchangeable groups plan PR G2) reads `groupNeeds`. Its fixture stocks a member
at ANOTHER location (Office, 20 份) so a sum over locations would make Home not low, and
gives the two members different vendors so the `vendorId` filter can fail.

### `bulk-update-items-api.spec.ts` — `bulkUpdateItems` on real SQL (2026-12-05)

Added by bulk edit items PR A, task A.7 (plan
`docs/features/items/2026-12-05-bulk-edit-items-plan.md`). Cloud only, no browser: it is in
`CLOUD_SPECS` and in the `local` project's `testIgnore`. Every call goes through `makeGql`;
the web does not send the mutation yet (PR B). **It is in `NEON_SPECS`** (the 9th file):
one interactive transaction with a 20 s timeout, and about 52 ms per query on Neon. Three
people: OWNER, MEMBER (household `member`, `participant` at Home) and MANAGER (`manager`,
`participant` at Home, `viewer` at Office), added with `addHouseholdMember` BEFORE their first
request. Every item is stocked at Home AND Office with different numbers. 5 tests:

| Test | What it proves |
|---|---|
| 1 | an owner turns Consumable off and sets one package unit map on 3 items in one call; a fourth item keeps its values |
| 2 | MEMBER sets Target 4 for 2 items at Home: Home has 4, Office keeps 5. The same member with one `settings` key: `FORBIDDEN`, and nothing changed |
| 3 | MANAGER, a viewer at Office, sends conversions at Home and Office: `FORBIDDEN`, and nothing changed (owner answer O5) |
| 4 | 200 items (seeded by `bulkUpsertItems` in 4 batches of 50) get one settings key in one call. The time of the call is the `bulkUpdateItems ms` annotation |
| 5 | `updateItem` and `bulkUpdateItems` with `estimatedDueDays: null` clear the stored value (the bug fix of 2026-12-05) |
| 7 (2026-12-26, issue #715) | one call adds a tag and a vendor and removes a tag on 2 of 3 items. A link an item had already stays once (`createMany` with `skipDuplicates`), the unpicked item keeps its links. MEMBER: `FORBIDDEN`; one tag in `addTagIds` and `removeTagIds`: `ADD_AND_REMOVE`; nothing changed. Test 6 is described in the file header |

Measured 2026-12-05: `cloud` 5 passed in 4.9 s; `cloud-neon` 5 passed in 2.1 to 2.2 min.
On Neon test 4 took 85 to 86 s, most of it the 200-item import; the `bulkUpdateItems` call
itself took **1112 ms**. Test 4 carries `test.setTimeout(180_000)`.

Proved by mutation, each in `cloud`, restored from a copy:

| Mutation | Red test, failure |
|---|---|
| check 1 always asks `member` (`itemBulk.resolver.ts`) | 2: `Received promise resolved instead of rejected` |
| `skipDuplicates` removed from the `itemTag.createMany` of the link write (2026-12-26) | 7: `Unique constraint failed on the fields: (\`itemId\`,\`tagId\`)` |
| the `stock` `updateMany` without `locationId` | 2: Office target, Expected 5, Received 4 |
| `updateItem` treats `estimatedDueDays: null` as "not changed" (`item.resolver.ts`) | 5: `toBeNull`, Received 7 |

### `bulk-edit-items.spec.ts` — bulk edit from the pantry (2026-12-05)

Added by bulk edit items PR B, task B.9 (plan
`docs/features/items/2026-12-05-bulk-edit-items-plan.md`). Runs in `local` AND `cloud` (in
`CLOUD_SPECS`; not in `NEON_SPECS`: one write at a time, no lock race, no socket; the
transaction itself runs on Neon in `bulk-update-items-api.spec.ts`). Seeds through
`helpers/fixture.ts`: My Home and Office; Jam and Tea (packs), Rice (packs, opened stock and
fractional numbers at BOTH locations), Flour (g), Milk (ml); a selection shelf "Breakfast"
with Jam and Tea. Every write is read back from the backend (`readStockAt`, and the `item`
query or IndexedDB). Page object: the Select mode helpers of `e2e/pages/PantryPage.ts`
(`getSelectButton`, `getSelectCheckbox`, `getSelectBar`, `getSelectAllCheckbox`, `selectAllShown`,
`getBulkEditButton`, `openSearch`, `getBulkEditDialog`, `getBulkConversionsDialog`,
`getBulkConfirmDialog`, `submitBulkEdit`, `applyBulkEdit`). 7 tests, 6 run in `local`, 5 in `cloud`:

| Test | What it proves |
|---|---|
| 1 | Jam picked, then a search for "r" hides it, then **Select all shown**: "3 selected" (owner answer O3). Consumable off; the numbers are off with "Change Consumable first."; the converted amounts step shows Rice with My Home (3) and Office (4) as fields and Flour; 6 typed at Office; the confirm names all 3. Read back: all 3 not consumable, Rice in whole packs at both locations (Office target 6), Flour counted in packs, Jam's numbers unchanged |
| 2 | Flour (g) + Milk (ml): Target off with the units note; Jam + Tea (packs): Target "(packs)" set to 6, read back; Flour unchanged |
| 3 | Jam + Rice: Target and Refill have "Mixed" in their description; only Refill set to 2; the confirm lists Refill and not Target; read back: targets 4 and 2.5 kept, Consumable and Active here kept |
| 4 | the shelf view: the `h1`'s row holds no Select or search button (the second toolbar row, design B2); Active here off for Jam and Tea; read back, targets kept |
| 5, local only | 201 items, Select all shown: "201 selected", Edit off with "You can edit up to 200 items at once." as its description; one unticked: Edit on |
| 6, cloud only | a household `member` who participates at My Home (`addHouseholdMember` BEFORE `newUserContext` opens a page): "At My Home" and the member note, Active here, no Consumable switch and no Stock settings heading (a present field first); an axe scan of the dialog (`checkDialogA11y`); Target 7 for Jam and Tea, read back; Jam still consumable |
| 14 | (issue #715, BE-W) a fixture with tags Sweet, Breakfast, Grain and vendors Costco, Market: Jam (Sweet, Breakfast; Costco), Rice (Breakfast), Tea (Sweet, not picked). Jam and Rice picked: each section is one row, "No changes" with an Edit button. In the Edit tags child dialog: Breakfast ticked, Sweet a dash, Grain empty; Grain ticked then Cancel drops it (focus back on Edit tags); Grain ticked, Breakfast emptied, Done: the summary says "Add: Grain Remove: Breakfast". In Edit vendors: Costco a dash, Market ticked, Done; the confirm lists "Add tags", "Remove tags", "Add vendors" and not "Remove vendors". Read back: Rice Grain + Market; Jam Grain + Sweet, Costco + Market; Tea unchanged. Tag and vendor ids carry `b715` (the cloud keeps the given ids) |
| 7, local only | at 390, 360 and 320 px every Pantry list toolbar button is inside the screen and painted at its left and right edge (`elementFromPoint`). Each button's box is in the `toolbar at …px` annotation of the HTML report |

**Trap: the toolbar search field is not a `searchbox`.** It is a plain text input with the
placeholder "Search items...", so `PantryPage.searchFor` (which finds `getByRole('searchbox')`)
waits until the test times out. Test 1 fills it by its placeholder.

**Trap: the confirm lists the names in list order**, not by name. Test 1 compares them
sorted.

**Test 7 measured the toolbar** (main session review M2 of tasks B.7 and B.8). Before the
fix: at 360 px "Toggle sort direction" (151 to 183) was covered by "Toggle relations"
(from 164); at 320 px the sort trigger, the sort direction and Search were cut off. After
`stackOnPhone` (`ItemListToolbar`) every button is painted at all three widths. Axe did not
see this: the a11y scans run at 390 px only, and `target-size` passed there.

`a11y.spec.ts` gained 3 scans (`scanBulkEdit`: light, dark, 390 × 844; they run in `local`
and `pwa`): Select mode with 2 picks (whole page), the dialog with Mixed Target and Refill,
the converted amounts step and the confirm (`checkDialogA11y`).

Measured 2026-12-05: `local` 6 passed, 1 skipped; `cloud` 5 passed, 2 skipped. Collected
after this task: `local` 306 tests in 33 files, `cloud` 338 in 53, `pwa` 90 in 2.

Proved by mutation, each run alone, restored from a copy:

| Mutation | Red test, failure |
|---|---|
| `selectAllShown` replaces the picks (`hooks/useSelectMode.ts`) | 1 (`local`): `toContainText`, the bar did not say "3 selected" |
| `numbersEnabled` always `true` (`lib/bulkItemEdit.ts`) | 2 (`local`): the units note not found |
| `bulkInput` always sends Target (`changes.targetQuantity ?? 0`) | 3 (`local`): `toEqual`, Jam's target changed |
| `bulkInput` writes Active here inverted | 4 (`local`): `toBe(false)`, received `true` |
| the 200 limit off by one (`SelectModeBar`) | 5 (`local`): Edit `toBeDisabled`, received enabled |
| `bulkCanEditCatalog` always `true` | 6 (`cloud`): the Consumable switch `toHaveCount(0)`, received 1 |
| `PantryListView` without `stackOnPhone` | 7 (`local`): 4 clipped buttons at 360 and 320 px |
| the bar's count text with no contrast (`text-[#fdfdfd]`) | the light `scanBulkEdit` scan: `1 accessibility violation was detected` |
| the "At {location}" heading with no contrast | the light `scanBulkEdit` dialog scan: `color-contrast violations in [role="dialog"]` |

**Bulk edit polish PR B (2026-12-05)** changed the header of the four pantry lists to two rows
at every width, with the Select mode bar in place of row 1 (design
`docs/features/items/2026-12-05-bulk-edit-polish-design.md`, BP1 to BP12). In this spec:

| Test | What it proves now |
|---|---|
| 7, local only (rewritten) | at 1280, 390, 360 and 320 px every button of row 1 (the row of Add) and of row 2 (the toolbar grid of the search button) is inside the screen and painted; row 1 is above row 2; Select is the last button of row 2. Then in Select mode, at 320 and 1280 px, Select all shown, Cancel and Edit are painted and the bar does not scroll sideways (it may wrap) |
| 8, local only (new) | the bar is above row 2 and Add is gone; Esc closes the bulk edit dialog only; Esc clears the search text only; a second Esc ends Select mode, Add is back and the focus is on Select (`aria-pressed="false"`) |

`settings/tags.spec.ts` gained *user keeps the Items tab toolbar on screen while the list
scrolls* (local only, 390 × 600, 30 items): after the last item is scrolled into view, the
search button is still in the viewport (`ListHeaderRows sticky`, BP6). `a11y.spec.ts` gained a
390 × 844 scan of the shelf view in Select mode (it runs in `local` and `pwa`).

Measured 2026-12-05, the PR B files by path: `local` (with `a11y.spec.ts`) 157 passed, 8
skipped, in 5.3 min; `cloud` 67 passed, 10 skipped, in 1.6 min.

| Mutation | Red test, failure |
|---|---|
| `sticky` removed from `settings/household/tags/$id/items.tsx` | the tags spec test: `toBeInViewport` failed on the search button (line 362) |
| the search field's Escape never calls `preventDefault` (`ItemListToolbar`) | 8: `toBeVisible` on the bar, `element(s) not found` (the first Esc ended Select mode) |
| `SelectModeBar` without `flex-wrap`, with `overflow-hidden` | 7: `clipped toolbar buttons`, received `"bar at 320px: Edit"` |

**The select-all checkbox and icon top bars (2026-12-05)** (design
`docs/features/items/2026-12-05-bulk-select-all-checkbox-design.md`). "Select all shown" is a
checkbox under row 2 now (`PantryPage.getSelectAllCheckbox()`; `selectAllShown()` clicks it
and first checks it is not already checked). The Select mode bar holds Cancel and Edit only,
as icons with names below `lg`. Tests 1 and 5 use the checkbox; test 7's bar list is
`['Cancel', 'Edit']`. New, all local only:

| Test | What it proves |
|---|---|
| 9 | at 390 px Cancel and Edit are 32 px wide, show an icon, and paint no text (`innerText` is empty), and keep their names; at 1280 px they show the text |
| 10 | the checkbox is unchecked, then mixed (one pick), then checked (a press picks all 5); with a search for "r" it is checked for the 2 shown items, and a press unpicks only those 2 ("3 selected" stays); a search matching nothing turns it off |
| 11 | 40 items at 390 px: after the list scrolls to its end, the checkbox is still in the viewport, in the same box, and its left edge is the same as an item checkbox's |

`cooking.spec.ts` gained *user sees Cancel and Done as named icons on a phone* (local only):
the same checks as test 9, on the cooking top bar.

**Check that no text is painted with `innerText`, not with `span` alone.** The first version
checked only that the `hidden lg:inline` span was hidden. With the span removed (the text a
plain text node, shown at every width), `locator('span').toBeHidden()` still passed, because
no span exists, and the width stayed 32 px, because the text overflows a `size="icon"`
button. `innerText` skips `display: none` and counts a plain text node, so it fails.

| Mutation | Red test, failure |
|---|---|
| `deselectShown` drops every pick (`hooks/useSelectMode.ts`) | 10: `Expected substring: "3 selected"`, received `"0 selected…"` |
| the checkbox rendered inside the scroll area (`PantryListView`) | 11: `toBeInViewport`, `viewport ratio 0` |
| Cancel's text as a plain text node (`SelectModeBar`) | 9: `Expected: ""`, `Received: "Cancel"` |
| Done's text as a plain text node (`cooking.tsx`) | the cooking test: `Expected: ""`, `Received: "Done"` |

**Bulk edit polish PR C (2026-12-05): Packed and its log rows.** Test 13, in `local` AND
`cloud`: Jam (2 packs), Rice (2 packs, 0.5 opened) and Tea (3 packs) at My Home. Packed has
"Mixed" in its description; it is set to 3; the confirm lists Packed with the log note.
Read back from the backend (`stockCountLogs`: `itemLogs` in cloud, the `inventoryLogs` store
in local): all three rows hold 3 packs, Rice keeps 0.5 opened, Jam and Rice each get ONE new
`stockCount` row (+1; Rice's quantity is 3.5), Tea gets none. Jam's Log tab shows the row
first.

**Trap: the cloud seed writes a stock count row of its own.** `seedCloudFixture` writes each
stock row through `upsertItemStock`, and that write logs any change of the amount (Jam's
first log is +2). The local seed writes none. So the test reads each item's rows BEFORE the
edit and compares with them; a plain "exactly one row" passed in `local` and failed in
`cloud`.

`a11y.spec.ts`: `scanBulkEdit` checks the Packed and Unpacked rows (Unpacked Mixed: 0 and
0.5) in the dialog scan, and scans the confirm with the log note (step 2b, then Cancel).

Measured 2026-12-05, the PR C files by path: `local` (`bulk-edit-items`, `item-logs`,
`a11y`) 105 passed, 3 skipped, in 5.4 min (load average 118 at the start); `cloud`
(`bulk-edit-items`, `item-logs`, `bulk-update-items-api`) 20 passed, 7 skipped, in 58 s.

| Mutation | Red test, failure |
|---|---|
| the local batch never calls `db.inventoryLogs.add` for an amount write | 13 (`local`): `toEqual`, expected Jam's `{ delta: 1, quantity: 3 }`, received `[]` |
| `bulkInput` never sends `packedQuantity` | 13 (`local`): the save is refused ("Nothing to change."), the confirm stays open: `toHaveCount(0)` at `applyBulkEdit` |

### `entity-switcher.spec.ts` — the entity name in the top bar (2026-12-05)

Added by task E.8 of `docs/global/navigation/2026-12-05-entity-switcher-plan.md`. Runs in
`local` and `cloud` (in `CLOUD_SPECS`; not in `NEON_SPECS`: no lock, race or socket). Seeds
through `helpers/fixture.ts`: two vendors, two tag types, three tags, two shelves whose
`order` is not the name order. 8 tests; first run (2026-12-05): `local` 8 passed in 42.0 s,
`cloud` 8 passed in 50.9 s.

| Test | What it proves |
|---|---|
| 1 | Pantry shelf list → Zeta → switch to Mid; the list shows Zeta, Mid, Unsorted; the browser's Back opens `/?groupBy=shelf`, not Zeta |
| 2 | `/shopping?sort=alpha&dir=desc` → Costco → switch to Aldi; **Go back** opens the list with `sort=alpha` (the fallback is `recent`) |
| 3 | Dairy's Items tab → switch to Fridge: Fridge's Items tab; grouped by tag type; the browser's Back opens the Tags list |
| 4 | a changed name on Dairy's Info tab: the switch opens "Unsaved changes"; Discard opens Fridge with its own name |
| 5 | the search box has the focus, keeps the matching rows in list order, and ArrowDown + Enter picks. Since the switcher uses `SuggestionList` (owner decision 2026-12-05), no row is highlighted after typing, so the test presses ArrowDown twice to reach the second row |
| 6, 7 | axe, light and dark: the tag page with the list closed (`checkA11y`), then the open list alone (`checkDialogA11y('[role="dialog"]')`) |
| 8 | a 320 px phone: the open list is inside the screen and the page does not scroll sideways |

**The switcher's button is inside the page `<h1>`**, so the spec finds it with
`getByRole('heading', { level: 1 }).getByRole('button', { name, exact: true })`.

Proved by mutation in `local`, each run as `entity-switcher.spec.ts:<line>`, restored from a
copy: no `replace` on the shelf switch (test 1), the tag switch drops the tab (test 3), the
switch ignores unsaved changes (test 4), the search does not filter (test 5), the popover
`w-96` (test 8): each red.

## An empty Pantry has two "Add item" buttons — since 2026-12-09 (#584)

The row 1 button and the empty state's button are both named "Add item" (加入品項 in TW).
Both open the same empty Add Item dialog, so the same name is right. A raw
`page.getByRole('button', { name: 'Add item' })` on an empty Pantry fails with
`strict mode violation: … resolved to 2 elements`. Open the dialog with
`new PantryPage(page).clickAddItem()`: it takes the row 1 button. Three specs still had the
raw locator and failed the release 2 gate (bug doc
`docs/global/bugs/2026-12-10-bug-release2-e2e.md`). `bulk-edit-items.spec.ts` keeps it,
because its tests always seed items first.

## `sub-locations.spec.ts` and `sub-locations-cloud.spec.ts`

The location tree (sub-locations plans PR W1a and W1b). The table of tests is at the top
of each file.

- `sub-locations.spec.ts` (local): the tree is written with `seedRows` after the first
  load. Tests: the switcher's folds and search, Settings › Locations folds, the title
  switcher search, Add location with a Parent location, Parent location and Save (Power moves with Go bag), "My Home"
  stays a top location, delete with "Move them up" and with "Delete them too".
- `sub-locations-cloud.spec.ts` (cloud only, in `CLOUD_SPECS` and the `local`
  `testIgnore`): OWNER organizes House and Car; CLEO is a viewer of House. A move of Go
  bag into Car shows the confirm with CLEO under "Lose access" (axe scan of the dialog),
  then CLEO's tab gets the live `LOCATION` event and leaves Go bag with one toast. The
  socket is warmed up first with a household-level change (`createTagType`). A second
  test checks a bag's People read only.
- The switcher search box is a `textbox` (`SearchInput`), not a `searchbox`.
- **Warnings (PR W3).** Local: "Not checked" on Go bag gives Go bag's page a warning button
  whose panel ("Warnings for Go bag") lists Water; House gets the warning icon (sidebar trigger and
  row), the warning dot on the compact switcher and the notes button (names end in ", needs
  attention"), and its notes panel lists "Water in Go bag"; Car none; Mark as checked on House's total view clears it and writes `lastCheckedAt` on
  Go bag's row only. Cloud: OWNER's API stock write in Go bag (Low stock on) makes CLEO's
  open House tab show "Needs attention: 1 low" with no navigation (the `CATALOG` warm-up
  first). Locators: `LocationsPage.warningSwitch(name)`, `LocationsPage.warningMark(scope,
  name?)` (a `role="img"`), `LocationsPage.warningButton(name?)`, `NotesPanel.open()`, `PantryPage.getMarkCheckedButton()`. With a mark, a switcher
  row's name is "House Needs attention: …", so match it with `/^House/`, not `exact`.
