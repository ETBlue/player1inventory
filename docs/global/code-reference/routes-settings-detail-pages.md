# Routes: Settings detail pages

> Full reference for part of `apps/web/src/routes/settings/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### The unsaved-changes dialog on the detail pages (since 2026-11-25)

Design: `docs/global/ui-polish/2026-11-25-unsaved-dialog-save-design.md`. The tag, vendor,
recipe and shelf detail layouts (`settings/household/{tags,vendors,recipes}/$id.tsx`,
`shelves/$shelfId.tsx`) show `UnsavedChangesDialog` when the user leaves the Info tab with
edits, by a tab, Back or a pick in the title's switcher. What each button does: design guide
`patterns/forms.mdx`, *The unsaved changes dialog*.

- **The dialog's Save goes where the user pressed. The page's own Save stays** (since
  2026-12-07, issue #540; from 2026-11-25 to then the page's own Save went back, through
  `onSaved={goBack}` and the shelf page's `handleSave`). The three InfoForms still take
  `onSaved`, called only after their own Save; the pages no longer pass it. The dialog
  uses the form's `SaveControl` (`hooks/useSaveControl.ts`), which runs the same
  `submit()` and never navigates.
- Tests: `settings/household/unsavedDialogSave.cloud.test.tsx`, 6 tests × the 4 pages (the
  tab, Back, a held write, a failed write, an empty name, Cancel and Discard).

### Save in the top bar on the detail pages (since 2026-12-07, issue #540)

The Info tab of a tag, vendor, recipe and shelf page has its Save in the top bar (row 1),
like the item page and the location page (design guide, *Patterns › Forms*, *Save in the
top bar*). Before, a full-width Save sat under the form and went back after a save.

| Rule | Detail |
|---|---|
| Where | each layout (`{tags,vendors,recipes}/$id.tsx`, `shelves/$shelfId.tsx`) renders an empty slot, `<div ref={setSaveSlot} className="contents" />`, in `toolbarEnd` (after the shelf type badge). The Info tab portals `TopBarSaveButton` into it; the other tabs leave it empty |
| The slot | `saveSlot` / `setSaveSlot` on `useTagLayout`, `useVendorLayout`, `useRecipeLayout`, `useShelfLayout` (the same pair as `useItemLayout`) |
| The forms | `TagInfoForm`, `VendorInfoForm`, `RecipeInfoForm` take `saveSlot?`. With it, Save is portalled to the top bar and the form has no Save of its own. Without it (the Add Tag dialog, tests, stories), the old full-width Save stays |
| Enter | `TopBarSaveButton` gets the form's id (`form`, from `useId()`), so it is `type="submit"` for the form. Each form has more than one text field (the **Other languages** fold), and a browser submits on Enter only when the form has a submit button; a portalled button counts only through the `form` attribute. user-event does NOT see such a button (it looks only inside the `<form>`), so Enter is checked in E2E, not in Vitest |
| Off | the form's `canSave`. The rule: design guide `patterns/forms.mdx`, *When Save can be pressed*. A household `member` gets no Save |
| Spins | from the moment the form starts a save until `onSave` settles. `TagInfoForm`, `VendorInfoForm` and `RecipeInfoForm` keep their own `saving` flag (`busy = isPending \|\| saving`): `isPending` turns on one task late (TanStack Query tells React in a `setTimeout`), and the baseline moves at once, so for that moment Save was off and not spinning, and looked done before the write started (bug `docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md`). The shelf page does not need it: it moves its baseline only after the save |
| After a Save | the page stays and Save is off again. So each form moves its "saved" baseline on a save: `TagInfoForm` now also moves the type and parent baselines (they never moved before, hidden by the old go-back); `VendorInfoForm` keeps its own `saved` map instead of comparing with the `vendor` prop; the shelf page keeps `savedNames` until the stored shelf shows them (like the location page's `savedName`) |
| Leave with changes | unchanged: `useDetailLeaveGuard` and `UnsavedChangesDialog` (above) |

Tests: `tags/$id.test.tsx`, `vendors/$id.test.tsx`, `recipes/$id.test.tsx`,
`shelves/$shelfId/index.test.tsx` (Save in row 1, page stays, Save off after a save; a
save whose list is not read again for vendor and shelf; a type change for tag), the
`InTopBar` stories of the three forms, and each form's *user sees Save spinning from the
moment they save* test. E2E: `e2e/tests/settings/{tags,vendors,recipes,shelves}.spec.ts`
(Save, then Enter, page stays). They wait with `expectSaveDone(page)`
(`e2e/helpers/saveDone.ts`): ONE locator for "off and not spinning". Two assertions in a
row can pass at two moments, one before the save spins and one while it spins.

### The tabs in row 2 (since 2026-12-07)

The tag, vendor, recipe and shelf pages show their tabs in row 2, under the top bar, the
same as the item page: design guide `patterns/detail-page-top-bar.mdx`, *The two rows*.

| Rule | Detail |
|---|---|
| Row 1 | Back, the `EntitySwitcher` title, the shelf type badge (shelves only), the Info tab's Save slot (`toolbarEnd`) |
| Row 2 | `DetailTabs` (`components/shared/DetailTabs`) as `LayoutInnerPages`' `tabs`: Info · Items (tag), Info · Items · Notes (vendor, recipe, selection shelf), Info · Filters · Notes (filter shelf), Info · Notes (system shelf). **Notes** since 2026-12-12 (notes descriptions plan PR A; see *The Notes tab* below) |
| Names | the `<nav>` is `settings.{tags,vendors,recipes,shelves}.tabsLabel` ("Tag sections", TW 標籤分頁, …). Each tab's accessible name is its visible text, `settings.*.tabs.info` / `.items` / `.filters` ("Info", "Items", "Filters"; TW 基本資訊, 品項, 篩選條件). Until 2026-12-07 these keys held `aria-label`s such as "Tag info tab". Find a tab with `within(nav).getByRole('link', { name: 'Items' })`: a bare "Items" link can also match elsewhere |
| The shelf badge | in row 1, before the Save slot; a system shelf has none. Why: design guide `patterns/detail-page-top-bar.mdx`, *Where it is* |
| Leave guard | each tab's `onClick` is `guard.onTabClick` (`useDetailLeaveGuard`), as before |

Tests: `settings/household/detailTabsRow2.test.tsx` (the 4 pages, both shelf types: the
row, its order, Info open, not in row 1, Save in row 1, the badge in row 1),
`settingsTexts.tw.test.tsx` (TW names), `DetailTabs.stories.test.tsx`.

### The Notes tab (vendor, recipe and shelf pages, since 2026-12-12)

Design `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md` (4.1, 5.1);
plan `docs/global/notes/2026-12-12-notes-descriptions-everywhere-plan.md`, PR A. Decision L4
of the notes design is narrowed: these three Settings pages show notes too. What each person sees,
and what asks before leaving: design guide `patterns/notes.mdx`, *The Notes tab in Settings*.

| Part | What |
|---|---|
| Routes | `vendors/$id/notes.tsx`, `recipes/$id/notes.tsx`, `shelves/$shelfId/notes.tsx`. Each renders `TargetNotesList` (`components/notes/`) with `{ kind, id }` and `useDisplayName()(row)` |
| Tab | the last `DetailTab` (`StickyNote` icon, `settings.{vendors,recipes,shelves}.tabs.notes`). On a shelf it is OUTSIDE the type branches, so every shelf type has it; a system shelf has Info · Notes |
| Which locations | `useLocations()` (only locations with a role). Each row reads `useLocationNotes(location.id)`, its OWN location, never the active one |
| Rights | ✎ or **Add a note** for `canEditLocation(id)`; `notes.readOnly` under the card for `roleAt(id) === 'viewer'`; a location with no note and no edit right is not listed |
| Vendor tab only | after all notes, one block per location shows and edits its cart description and links (cart description PR 3): `components-notes.md`, `TargetNotesList` and `CartDescriptionEditor`. A draft of it asks before leaving too, in the same dialog, which then says "Unsaved changes" |
| Empty | `settings.notes.noneVendor` (a vendor) or `settings.notes.none` (a shelf or recipe) when no row shows; `settings.notes.noLocations` when the person has no location role |
| Save | bound to the row's location; marks the saved note seen (`markNotesSeen`); the `notes.saved` / `notes.cleared` toast. No top-bar Save. Viewing does not mark notes seen (V8) |
| Unsaved draft (gap G4, since 2026-12-12) | `TargetNotesList`'s `onUnsavedChange` gives the route the names of the locations with a draft that differs from the saved note; the route renders `NoteDraftGuard` (`components/notes/`) with them. It blocks EVERY route change (`useBlocker`: a tab, Back, a link, the entity switcher, the browser's Back) and the page close or reload (`beforeunload`), and shows `UnsavedChangesDialog` with `notes.unsavedTitle` and `notes.unsavedOne` / `unsavedMany`, Cancel and Discard, no Save. It is NOT the layout's `useDetailLeaveGuard`: that guard covers only the tabs, Back and the switcher. Since 2026-12-13 a held Back saves no cut history until its push lands, so after Cancel a later Back works as before (`docs/global/bugs/2026-12-13-bug-goback-after-cancel.md`) |
| Switcher | the shelf `switchTo` keeps `/notes` for every next shelf (`keepsTab`) |

Tests: `components/notes/TargetNotesList/TargetNotesList.test.tsx` (local Dexie, roles through
`test/rolePermissions.ts`), the three `notes.test.tsx` beside the routes, `detailTabsRow2.test.tsx`;
E2E `e2e/tests/settings/notes-tabs.spec.ts` (local and cloud). Known gap (design G1, issue
#629): one `LocationNotes` request per location. A memory history runs no blocker for
`history.back()`, so the browser's Back is tested only in E2E.

### The entity switcher in the title of a detail page (since 2026-12-05)

Design `docs/global/navigation/2026-12-05-entity-switcher-design.md`. The title of a tag, vendor, recipe or shelf page (`LayoutInnerPages`' `title`) is an `EntitySwitcher` with the rows of its list page, in the same order: tags by `tagListGroups` (types by name, a child under its parent, one group per type), shelves by `settingsShelfRows` (the list's own order; no Unsorted, it has no page), vendors and recipes by `sortRowsByName`.

- **A pick keeps the tab:** design guide `patterns/entity-switcher.mdx`, *What stays after a switch*. Notes is kept too (since 2026-12-12). In the shelf layout the rule is `keepsTab`, inside `switchTo`.
- **The leave guard is shared**: `useDetailLeaveGuard` (`hooks/CLAUDE.md`). With unsaved changes on the Info tab a pick opens `UnsavedChangesDialog` first, the same as a tab or Back. The switch navigates with `replace: true`, also after the dialog, so Back still goes to the list.
- **Each layout is keyed by its id** (`<TagLayoutProvider key={id}>` and the same for the other three), so the form, the dirty state and the Items tab start clean on the new row. Search and filters are URL params and are dropped.
- Vendor names show as stored (`normal-case`). Until this change the vendor page's title had the `capitalize` of `LayoutInnerPages`' `h1`, so "iHerb" showed as "IHerb".

### The name field on the detail pages (catalog names PR 5, 2026-12-01)

The tag, vendor and recipe Info tabs, the tag type edit dialog and the shelf Info page show
the name as a `LocalizedNameField` (`components/CLAUDE.md`): the app-language name first,
the other language folded under **Other languages** (closed; the summary shows the other
name). The dirty check compares the whole map, so an edit in the fold alone opens the
unsaved-changes dialog. Save sends the whole map in `newNames`. On the shelf page the main
input keeps `aria-label="Shelf name"`, and its fold inputs are named "Name (…)".

The create dialogs (Add Tag, New Tag Type, New Vendor, New Recipe, Add Shelf) and the four
Items tabs' create from search show the app-language field only (`fold={false}`), and the
new row stores the typed text under the app language. A household `member` sees every
input read only; the fold can still be opened. Tests: `routes/settings/household/catalogNames.form.test.tsx`,
`routes/catalogNames.create.test.tsx`; E2E axe scan of the tag page with the fold open in
`e2e/tests/a11y.spec.ts`.

### The Items tabs are global assignment pages

Settings entities (tags, vendors, recipes, shelves) are **global**, and so are the
four `…/$id/items` assignment tabs that attach items to them. Since issue #247
part 2 those tabs neither read nor write the active location's stock.

Three rules, all four tabs alike
(`settings/household/{tags,vendors,recipes}/$id/items.tsx`, `settings/household/shelves/$shelfId/items.tsx`):

1. **No stock is rendered.** Each passes `showStock={false}` to `ItemCard`,
   which suppresses all four stock-derived renderings — the quantity text
   (which carries the unit as a trailing word), the `ItemProgressBar`, the
   **severity card tint** and the **inactive dimming**. The last two are styling rather than content and are
   exactly what a partial gate misses: a card still tinted red or still dimmed
   is still leaking one location's state onto a global page. See
   `components/CLAUDE.md`.

2. **Two buckets, not four.** Rows are ordered *assigned, then unassigned*, each
   keeping the toolbar's sort order. There is deliberately **no** active/inactive
   split: "inactive" is the per-location "Active here" switch (`ItemStock.isActive`),
   per-location like the target, which stayed on `ItemStock` after
   the v16 field move (see `src/db/CLAUDE.md`), so it has no global meaning here.
   Worse, `useItems()` joins the **active** location, so an item stocked only
   elsewhere arrives zeroed and a bare `isInactive()` would sink it — the
   `stockId` trap documented in `lib/quantityUtils.ts`. Removing the bucketing
   removed four instances of that trap; do not reintroduce `isInactive` on these
   pages.

3. **Create-from-search creates globally and stocks nowhere.** Typing a name
   that matches nothing offers `+ Create "<name>"`; the new item lands in the
   catalog attached to this entity, with **no `ItemStock` row in any location**.
   **Since 2026-12-04 Create opens Add Item** (`NewItemDialog`, search Create
   design `docs/features/items/2026-12-04-search-create-add-item-design.md`), with
   the typed name and the template suggestions. Each tab passes a `context`:
   `catalogOnly: true` (the dialog calls `useCreateItem({ catalogOnly: true })`),
   and its own part. The tag tab passes `tagIds: [tagId]` (checked and fixed in
   the tag menu, sent in the create); the vendor tab `vendorIds: [vendorId]`
   (sent in the create; Add Item has no vendor field); the recipe tab
   `consumable: true` (the switch is fixed on, a recipe refuses a non-consumable
   item) and an `onSuccess` that appends a `RecipeItem`; the shelf tab an
   `onSuccess` that appends to `shelf.itemIds`. A `note` line under the title
   says where the item goes. A failed item create keeps Add Item open with its
   own message; a failed follow-up write (recipe, shelf) shows the save toast,
   with the dialog closed, so Create cannot make a second item. Until that date
   the four tabs created inline with no dialog (and the tag and vendor tabs
   wrote the relation with a second `updateItem`). The created item
   is an intentional **orphan** — already a supported state: `getAllItems`
   surfaces it with `ZERO_STOCK` and no `stockId`, `getStockedItems` (and
   therefore the pantry) excludes it, and the Add combobox finds it.

   Field values are identical on all four tabs, because Add Item sends them.
   **None of the tabs sets `consumeAmount` itself.** Add Item sends the number in
   its **Amount per Consume** field, which starts at 1. The default in
   `createItem` (`db/operations.ts`) and in the cloud resolver
   (`apps/server/src/resolvers/item.resolver.ts`) is also 1.

   **The default is `1` (designer ruling, 2026-08-24).** It was briefly `0`
   (ruling of 2026-08-23, commit `6302ee97`): a brand-new item was created
   *unconfigured* so `ItemForm`'s `consumeAmount > 0` validation opened it on
   "Must be greater than 0." as a "still needs setting up" signal. Having hit
   that validation in practice the designer reversed it — a new item must be
   **valid by nature**, so the defaults are now `1` and a fresh item opens
   clean. Do not pass a literal `consumeAmount` from a tab.

   **`ItemForm`'s `consumeAmount > 0` validation stays** — 0 is still a legal
   stored value (set explicitly, restored from a backup, or carried by an item
   created while the 0 default was live) and still means "no step size", shown
   honestly. See `routes/items/CLAUDE.md`.

   One knock-on lives on the recipes tab: it attaches the new item with
   `defaultAmount: newItem.consumeAmount || 1`. `defaultAmount: 0` means
   "optional, unchecked" in cooking, so without the `|| 1` an ingredient
   carrying a 0 would silently do nothing. Redundant for the new default, but
   still load-bearing for a 0 from any other source. The `|| 1` matches the
   tick path: since location items tab plan PR W4 a newly ticked row shows
   and sends `consumeAmount || 1` too (`amountOf` in `recipes/$id/items.tsx`).

**Every Items tab saves with the top bar Save** (location items tab plan PRs W3
and W4). A tick, and on the recipe tab an amount, changes only a
`useItemTickDraft` draft; `useLayoutTabSave` connects the tab to its layout's
save slot and leave guard. The tag and vendor tabs send the person's own ticks
(`setTagItems`, `setVendorItems`). The recipe and shelf tabs send ONE
`updateRecipe` / `updateShelf` with the whole list, built from the saved list of
the latest render plus the draft (`draft.shown`, no repeated id). Create from
search still writes at once on every tab, outside the draft.

**The select-existing asymmetry stays closed.** Until the tags/vendors/recipes tabs
went inline they mounted `NewItemDialog`, whose *select-existing* path stocks the
chosen item in the active location via `useAddItemToLocation()` — the one
remaining way a Settings page wrote location state. Since 2026-12-04 the tabs
mount the dialog again, but with a `context`, and a dialog with a context
**creates only**: an existing item is listed disabled, "Already exists"
(decision D7 of the search Create design). So no Settings tab reads or writes
`ItemStock` any more. The pantry's Add dialog (no context) still stocks on
select-existing, which is correct there.

### Catalog-only create is live in cloud too (PR 2)

The three rules above are fully mode-agnostic since cloud-locations PR 2. `catalogOnly`
skips the `ItemStock` write in **both** modes: no new GraphQL affordance was needed, because
`useCreateItem`'s cloud branch runs `createItem` and then simply omits the follow-up
`upsertItemStock` the pantry's Add flow performs. The obligation recorded here — "when cloud
gains `Location`/`ItemStock`, the tabs must not silently resume stocking every
Settings-created item in a default location" — is discharged, and pinned by a cloud test.

`useAddItemToLocation` also became dual-mode in PR 2, so the select-existing path would
write cloud stock as well. That does not change these tabs: since 2026-12-04 they mount
`NewItemDialog` with a `context`, which turns select-existing off (create only). The guard
is that prop, not a mode branch.

### Descriptions (notes plan PR 6)

Design `docs/global/notes/2026-12-07-notes-design.md` (D2, D5 to D9, 10.5); plan
`docs/global/notes/2026-12-08-notes-plan.md`, PR 6. The field is `DescriptionField`, the list
line `DescriptionLine` (`components/CLAUDE.md`).

| Page | Field | Saved by | Read only for |
|---|---|---|---|
| General (`HouseholdNameCard`, cloud) | under the name | the card's Save, now at the end of the card: `renameHousehold(name, { description })` | a manager or member: the name and the description read only, the empty description too (since 2026-12-09); the `ownerOnly` line covers both |
| location page | under `LocationNameField` | the top bar Save, in `updateLocation` | anyone who cannot rename (participant, viewer, an owner with no role): the name and the description read only, the empty description too (since 2026-12-09), with `common.descriptionReadOnly` |
| vendor, recipe, tag, shelf Info tabs | under the name (tag: after the parent) | the top bar Save, in the update mutation | a household `member` (`readOnlyHint={false}`: the page note says why) |
| tag type edit dialog | edit mode only (not New Tag Type) | the dialog's Save | a household `member` opens it with **View** (since 2026-12-09): title "Tag Type", every field read only, the `settings.catalogReadOnlyItem` note, a lone **Done** |

- **Sent only when it changed** (`useDescriptionDraft`), so a rename alone keeps the stored text.
  An emptied field sends `""`, which clears it in both modes.
- It is part of each page's dirty check, so the unsaved-changes dialog covers it.
- **While there is no unsaved edit, the field follows a newer stored text** (a refetch, a live
  event; review of #569). While the person is typing, their text is kept, and their Save
  overwrites the newer text (known gap). The household card is keyed on the name only, so a
  description saved on another device does not drop the owner's typing.
- A failed save puts the description back as an unsaved change on every page (the tag type
  dialog since the review: `onSave` returns `mutateAsync`'s promise).
- The limit, the counter and the read-only look: design guide `patterns/forms.mdx`, *A description
  field*.
- Ctrl+Enter or ⌘+Enter in the field runs the page's Save: design guide `patterns/forms.mdx`,
  *Enter submits the form*. Tests: `catalogDescriptions.test.tsx`,
  `locations/$id/index.test.tsx`.
- **List lines** (D7): where they show is in the design guide, `patterns/forms.mdx`, *A description
  field*. In code: the location row and its drag overlay, `VendorCard`, `RecipeCard`,
  `SortableShelfRow`, the tag type heading in Settings › Tags (tags are badges and show none), and
  `ItemCard showDescription` on the four Items tabs. The pantry `ShelfList` and `TagTypeSection`
  (the item Tags tab) show none. The notes panels on Pantry, Shopping and Cooking do show
  descriptions (`aboutOf`, `lib/noteAbout.ts`).
- **The empty value:** design guide `patterns/permissions.mdx`, *An empty value*.
- **The tag type edit dialog:** its form puts Save in the dialog footer through `footerSlot`
  (since #573). The button places: design guide `components/dialog.mdx`, *Where the buttons go*.
- Tests: `catalogDescriptions.test.tsx` (4 pages), `catalogDetailReadOnly.test.tsx` (member),
  `descriptionLines.test.tsx` (the lists), `locations/$id/index.test.tsx` and `index.cloud.test.tsx`,
  `HouseholdNameCard.test.tsx`, `TagTypeInfoForm.test.tsx`. E2E: `e2e/tests/descriptions.spec.ts`
  (local and cloud, with axe scans light and dark at 390×844).

### Name proposals on the Info tabs (catalog templates plan PR M2c)

An EMPTY language of a stored name gets a dropdown of its proposals under the input: the
pending AI suggestion (cloud) and the template proposal, each with its source. Where: the
item Info tab (name, package unit, measurement unit), the tag, vendor, recipe and shelf
Info tabs, and the tag type edit dialog. Each page calls `useNameProposals` with its row and
its SAVED map (`hooks/CLAUDE.md`, *Name suggestions*) and passes the result to the field or
to its template or unit hook. A click or Enter fills the input; the page's own Save saves.
A picked AI suggestion is saved like Approve on the Missing names page (owner decision
2026-12-13): the page's write leaves that language out, then `applyNames` fills it with the
suggestion id (`useNameProposalFills`), so the pending suggestion is deleted and
`NAMES_FILLED` is recorded.
Not in the create dialogs (no stored name), the quick edit or bulk edit dialogs, or for a
household member. A rejected template proposal is not offered (plan PR M2b). The plain list of the Missing names page is unchanged. Plan: *As built
(PR M2c)*. Tests: `household/nameProposals.cloud.test.tsx`.
