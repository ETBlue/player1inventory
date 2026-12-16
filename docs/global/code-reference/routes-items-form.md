# Routes: item pages, the form and its tabs

> Full reference for part of `apps/web/src/routes/items/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### Tabbed Item Form

Item detail pages use a tabbed layout with two rows (since 2026-11-24, design
`docs/features/items/2026-11-24-item-tabs-flat-design.md`, part B; brainstorming beside it):

- **Row 1** is the top bar: back, the item name and, on every tab but Log, **Save** (on Info
  and Stock since 2026-11-25; on Tags, Vendors and Recipes since the item relations Save,
  2026-11-28). Its look: design guide `components/button.mdx`, *Top bar actions on a phone*.
- **The settings link** (since 2026-11-30, design
  `docs/global/navigation/2026-11-30-settings-link-back-levels-design.md`). On the Tags,
  Vendors and Recipes tabs only, row 1 shows a gear icon LINK right of Save, as the last
  control (design guide `patterns/list-toolbars.mdx`, *The settings button is always the
  right-most control*) (`neutral-ghost`,
  `size="icon"`, `Settings` from `lucide-react`). In `toolbarEnd` the Save slot comes
  first, then the gear. It opens the list page
  `/settings/household/tags`, `/vendors` or `/recipes`. Its accessible name is
  `items.detail.manage.tags` / `.vendors` / `.recipes` ("Manage tags", TW 管理標籤, …).
  Its `onClick` is the layout's `handleTabClick`, so a changed, unsaved selection shows the
  unsaved-changes dialog first, the same as a tab link. Everyone sees it; a household
  `member` gets the lists read-only, as before. Info, Stock and Log have no link. Back from
  the list returns to the item tab (the one Back rule; an item, level 3, is higher than a
  settings list). Tests: `$id.manageLink.test.tsx`, the six tab story tests, and
  `e2e/tests/settings-link-back.spec.ts`.
- **Row 2** is one flat tab row, **Info · Stock · Tags · Nutrients · Vendors · Recipes · Log**
  (Nutrients since catalog templates plan PR N3b, 2026-12-17): a
  `<nav aria-label="Item sections">` (`items.detail.tabsLabel`) passed to `LayoutInnerPages`'s
  `tabs` prop. Since 2026-12-07 it is the shared `DetailTabs` / `DetailTab`
  (`components/shared/DetailTabs`), also used by the settings tag, vendor, recipe and shelf
  pages. How a tab looks and is named at each width: design guide
  `patterns/detail-page-top-bar.mdx`, *A tab*. The name is a `sr-only sm:not-sr-only` span. Info
  uses `activeOptions.exact`.
- **Save is in row 1** (owner decision 2026-11-25, brainstorming Q4; until then it was the
  full-width button at the bottom of each `ItemForm`). `$id.tsx` passes an empty
  `<div ref={setSaveSlot} className="contents" />` as `toolbarEnd`; `useItemLayout()` shares
  the element as `saveSlot`; the Info and Stock tabs pass it to `ItemForm` as `submitSlot`.
  `ItemForm` renders its Save there with `createPortal`, as
  `<button type="submit" form={formId}>` (`formId` from `useId()`). So the button is OUTSIDE
  the `<form>` in the DOM, and the HTML `form` attribute is what makes a click, and Enter in a
  field, submit it. Disabled state, the spinner (`isPending`), validation, the toast, the
  unsaved-changes dialog and the unit-switch dialog are unchanged. **The form lock** (design
  guide, *Patterns › Forms*, *While a save runs*): the Info and Stock tabs own a
  `useFormLock()` and pass it to `ItemForm` as `lock`; `ItemForm` puts the provider around
  its fields and the portalled Save. The page runs the write through `lock.run`, because
  only the page knows when the write starts: on Info it starts at Save, or at Confirm in the
  converted amounts dialog, never when Save only opens that dialog (trap T10 of
  `docs/global/design-system/2026-12-15-form-lock-design.md`). Delete on Info and "Remove
  from {location}" on Stock are inside the lock (Stock renders Remove through
  `StockFormPanel`'s `footer`, so the lock stays per location page). Only navigation stays
  on: the sidebar, Back, the page tabs and the Stock tab's location pager (design D2). A read-only form (`readOnly`)
  renders no Save, in the slot or in the form. While the slot is `null` (the first render,
  before the top bar's ref is set) there is no Save. Tags, Vendors and Recipes are not
  `ItemForm`s: they render `TopBarSaveButton` (`components/shared/TopBarSaveButton/`; `components/item/` until 2026-12-07) into the
  same slot, a `type="button"` with `onClick` (see *Saving Tags, Vendors and Recipes* below).
  Log renders nothing into the slot, and `contents` keeps an empty slot from adding a flex
  gap. `ItemForm` draws its own copy of the button (`size="icon"`, `Check`, the text from `lg` up).
  Tests: `$id/saveTopBar.test.tsx`;
  `ItemForm.test.tsx` (`submitSlot`); Enter is checked only by E2E
  (`item-management.spec.ts`), because user-event looks for the submit button inside the
  form only.

Until 2026-11-24 the toolbar was **Info · Stock · Relation · Log**, and Tags, Vendors and
Recipes sat under **Relation** as a submenu (`/items/$id/relation/…`). That level is gone. The
old addresses still work: `$id/relation/index.tsx` (`/items/$id/relation`) and `$id/relation/$.tsx`
(`/items/$id/relation/{tags,vendors,recipes}`, and anything else under it) redirect to the new
tab. TanStack Router replaces the history entry on every redirect, so Back does not land on
the old address (the routes also pass `replace: true`, which changes nothing today).
Tests: `routes/items/$id.tabs.test.tsx`.

**The Info/Stock line is "global vs per-location", not "identity vs stock".** Since the v16 schema bump (see `src/db/CLAUDE.md`) the eight stock **configuration** fields are properties of the `Item`, so they are edited on Info and apply to every location at once. Stock holds only what genuinely varies by location.

**1. Item Info (default tab, `/items/$id`, `Info` icon)** — everything global about the item

- **Links** (since catalog templates plan PR L2): `LinksField` (`components/shared/LinksField`)
  in place of the one "Wikidata URL" field, under the description. The rows, the kinds, Custom
  and the errors: design guide `patterns/forms.mdx`, *A links field*, and `LinksField` in
  `components-shared-names-templates-links.md`. A title edit alone turns Save on
  (`sameLinks`). A link error turns Save off (`linksHaveError`). Save sends
  `links` ONLY when the list changed (`buildInfoUpdates` compares with the saved list),
  trimmed, empty rows dropped, every kind kept (`linksForSave`); `[]` clears. Pinned by
  *a save of another field sends no links* in `$id/links.test.tsx` (since plan PR L2b; it
  wraps `updateItem` from `@/db/operations` in a spy and reads the sent keys, because in
  local mode the same list writes the same row). The server
  (or the local writer) writes the `wikidataUrl` mirror itself; the web never sends
  `wikidataUrl` any more (`toUpdateItemInput` drops it, so plan PR L3 can remove the input
  field). Tests `$id/links.test.tsx`, `ItemForm.test.tsx` (*info fields (links,
  description)*). E2E: `item-management.spec.ts` (`LinksField` page object), and the axe
  scans *links field a11y* in `a11y.spec.ts`
- Identity: name + links + **Description** (the form field `description`, a
  `DescriptionField`, since notes plan PR 6; it was **Note**, form field `note`, before. The
  routes map `item.description` both ways: `itemToFormValues` in `$id/index.tsx` and
  `stock.tsx`, `buildInfoUpdates` writes `updates.description`). Over 1000 characters: design guide
  `patterns/forms.mdx`, *A description field* (`descriptionTooLong`). Test:
  `$id/description.test.tsx`. E2E: `ItemPage.fillDescription` / `getDescriptionInput` (`#description`)
  - **The name and the two units are `LocalizedNameField`s** (catalog names PR 5, tasks F.2 and F.3; see `components/CLAUDE.md`). Each shows the app-language name and folds the other language under **Other languages**, so the tab has three folds. The name is required only when no language has one; the units are never required. Package Unit (in `StockSettingsFields`) and Measurement Unit (in `MeasurementFields`, which `ItemForm` renders under Advanced Stock Settings; on only while tracking in measurement) suggest units from the built-in table (`UnitSuggestions`): a pick sets both languages. The dirty check compares the whole maps. Save sends the three maps in `newNames` (`infoNameMaps`), plus the name and units as shown in the app language for the mirror
  - **Template suggestions on the name** (catalog names PR 6, task P.2; template fill form task F.8; `components/CLAUDE.md`, `TemplateSuggestions`). For a catalog editor (`templateSuggestions={canEditCatalog}`; a household `member` gets no list), typing in the name shows item templates ("牛奶 · Milk"). **A pick fills the form, with no dialog** (design B5, B7, T6, T9): both names and the package unit, and for a consumable item the measurement unit, the amount per package, the consume amount and `targetUnit`. The unit group is set as a whole (T28): a unit or amount the template does not have becomes empty, so a second pick keeps no unit of the first. A non-consumable item gets the names and the package unit only (T9): its measurement fields are hidden, so a pick does not set them. The values are unsaved changes. Under each field the pick changed, a muted line says **"Was: …"** (`common.templateFill.was`) with the SAVED value (`baseValues`, T1): "Was: milk", "Was: 1 pack" (the consume amount with its unit, T8). No line when the saved value was empty (B8) or equals the field now (T4); a second pick keeps the saved value (T5); Save (`savedAt`) and a form reset clear the lines. The name's Other languages fold opens when the other name changed (T12). **No tags here** (owner answer 2026-12-02, design D30, T13): `ItemForm` has no tag field and the Tags tab saves tags on its own. A new `targetUnit` from a pick is the same change as the **Track in measurement** switch, so Save runs the same converted amounts dialog and the same `applyUnitSwitch` (T11; tested in `routes/templateSuggestions.fields.test.tsx`). Tests `ItemForm.templates.test.tsx`; story `AfterTemplatePick`. E2E: `catalog-names.spec.ts`, *user sees the old values under the fields after picking a template on the Info tab* ("Was: milk" and "Was: 1 pack", then Save through the converted amounts dialog stores the template values) and *user can apply a template to a new item* (Add Item, then this tab shows 瓶, 毫升, 936 and 250); axe on this tab with a "Was" line in `a11y.spec.ts` (`scanTemplateFill`) and in the cloud scans of `catalog-names.spec.ts`
  - **History: `wikidataUrl` and `note` worked in cloud mode from 2026-10-08** (cloud-parity PR B, issue
    #335) — saving **and** clearing. (Today: `note` is `description`, and its column was dropped in
    notes PR 8. The web sends `links`, never `note` or `wikidataUrl`.) Before that date a cloud save of either one failed: the
    cloud GraphQL `Item` type declared neither field, so the client sent a key the schema did
    not know and GraphQL rejected the whole mutation. The fix added two nullable `TEXT` columns (migration
    `20261008000000_add_item_note_and_wikidata_url`). Now `description` and `wikidataUrl` are the
    nullable columns. `wikidataUrl` is only the mirror of `links`, written by the server.
  - **Clearing is a separate path from filling, and it was separately broken.** `description` (then `note`) needs a
    `?? null` guard in `toUpdateItemInput` (`hooks/useItems.ts`), exactly like the six other
    clearable Info-tab fields: `buildInfoUpdates` sets the key to `undefined` when the user
    empties the input, and Apollo's `JSON.stringify` drops an undefined-valued key, so without
    the guard the server reads the field as absent and keeps the old text. Fixed the same day —
    see `docs/features/items/2026-10-08-bug-cloud-note-cannot-be-cleared.md`. A test that fills
    a field and reads it back cannot catch this; only a test that empties one can.
  - **An empty `description` is stored as `NULL`, never `''`.** `''` would mean "the user typed something
    and then cleared it", which is a different fact. The server writes it through `descriptionForWrite`
    (`apps/server/src/lib/`), in `createItem` and in `buildItemUpdateData`. Local mode leaves the optional field off the Dexie row.
- **The two headings say their scope**, through `common.headingEveryLocation`: design guide `patterns/forms.mdx`, *Say which locations a section applies to*. Tests: *the section headings say their scope* in `ItemForm.test.tsx`
- **Stock Settings** (global): Consumable, Package Unit, Amount per Consume — rendered by `StockSettingsFields` (`components/CLAUDE.md`), the same component as the quick edit dialog's Stock settings section. **Amount per Consume is a stepper since 2026-11-30** (owner decision P2): a typed number between `−` and `+` (`size="default"`). One press is `consumeAmountStep({ targetUnit, amountPerPackage })` from the form's LIVE values (owner decision P3): 0.1 for an item tracked in packages, 0.1 × amount per package for one tracked in a measurement unit (500 ml per bottle → 50), 1 when it has no amount per package. A press is rounded by `stepConsumeAmount`, so `0.2 + 0.1` saves `0.3`, not `0.30000000000000004`. Near 0.01 `−` turns off; it never clamps a typed value. Typing still works, with any number of decimals
- **Advanced Stock Settings** (global): Track-in-measurement switch, Measurement Unit, Amount per Package, Calculate-Expiration-based-on, "Expires in (days)", "Warning in (days)" — `MeasurementFields` and `ExpirationFields` (since 2026-12-04), the same two components the pantry quick edit dialog shows in its own Advanced Stock Settings section. Moving Track in measurement converts the amounts with `unitToggleScale` (`lib/itemSettingsChange.ts`), the rule the dialog shares
- All of it is one `ItemForm sections={['info']}`; Save persists identity **and** configuration via `buildInfoUpdates`, which routes to the `Item` — disabled when no changes made
- Hosts the **unit-switch dialog** (see below) and the **Delete** button + cascade-delete dialog
- Editable: registers dirty state via `useItemLayout()`; the toolbar dirty-guard fires when leaving it

*Conditional display is unchanged by the move:* measurement unit and amount-per-package are disabled unless tracking by measurement; "Expires in (days)" only in `days from purchase` mode; "Warning in (days)" whenever expiration is not disabled.

*The unit-switch rescale.* Toggling "Track in measurement" rescales every value held in that unit: `consumeAmount` (global, on this tab, converted in form state and saved with it), each recipe's `defaultAmount`, and — since the designer's 2026-08-22 ruling — the three per-location quantities held in the tracking unit, in **every** location. See "The unit-switch dialog" below. The rescale the `ItemForm` does in its own form state is separate and still only cosmetic here: the stock fields are not rendered or submitted by this tab, so the persisted per-location conversion is computed from each `ItemStock` row's own stored values, never from the form (the form only ever holds the *active* location's numbers). The form-state conversion code stays in `ItemForm` because the component still supports rendering both sections (`ItemForm.test.tsx` covers it there).

### Saving Tags, Vendors and Recipes (item relations Save, 2026-11-28)

Design: `docs/features/items/2026-11-27-item-relations-save-design.md` (PR A is the server
mutation `setItemRecipes`, PR B the web). Until 2026-11-28 each badge press sent one write
and waited for it, so the tabs felt slow.

**The draft.** Each tab keeps a draft in `useRelationDraft(saved, existingIds, { canEdit,
canAdd })` (`hooks/useRelationDraft.ts`): `added` and `removed` hold only this person's own
presses; `shown` = `(saved ∪ added) − removed`; `dirty` = `added` or `removed` is not empty.
Pressing a badge twice leaves no trace. `saved` is read from the server (or Dexie) every
render. When it changes (a live update, a refetch), the draft is cleaned up by the pure
function `cleanUpRelationDraft`:

| Case | Result |
|---|---|
| an id in `added` is now saved | it leaves `added` |
| an id in `removed` is no longer saved | it leaves `removed` |
| an id in `added` whose row WAS in the previous row list and is gone now (deleted in another tab, owner answer 10A) | it leaves `added`, quietly |
| an id in `added` that was never in the row list (a row just created from the tab, before the list refetch lands) | KEPT. This is the issue #402 trap: "not in the list" is not "deleted" |
| `canEdit` turns false (a manager demoted in another tab, owner answer 5A) | the draft is emptied and the tab turns read only |
| `canAdd` turns false (Recipes: the item turned non-consumable) | `added` is emptied; `removed` stays |

**Save** sends `shown` in ONE write: `useUpdateItem` with `tagIds` or `vendorIds` (no stock
field, so it works in a household with no location), or `useSetItemRecipes` for Recipes.
The tab keeps the list it sent, and on success calls `draft.reset(sent)`, which takes out of
the draft only the ids in that list (`919255b6`; before, the end of the Save emptied the
whole draft). Then the toast `items.detail.saved` shows and the page stays. A failed Save
shows `showSaveError(err, { catalog: true })` (a `FORBIDDEN` shows
`settings.catalogReadOnlyItem`) and keeps the draft. While a Save runs the badges are
`aria-disabled` and a press is ignored (owner answer 9A), so the list sent is the list on
screen. Since the form lock (form lock plan, task 3) each tab owns a `useFormLock()` and
runs its write through `lock.run`, and the provider wraps the whole tab. So the badges,
"New …" and Save are off from the press, not one task later (`isPending` stays as an extra
guard). The rule: design guide, *Patterns › Forms*, *While a save runs*. Tests:
`$id/formLock.test.tsx`, and the "cannot create … while a Save runs" tests in
`$id/relationSave.cloud.test.tsx`.

**The Save button and the guard.** `useRelationTabSave({ dirty, isPending, canEdit, save })`
(`hooks/useRelationTabSave.ts`) registers the dirty state (`false` on unmount), the
`SaveControl` for the unsaved-changes dialog (`canSave = dirty && !isPending && canEdit`),
and returns the top bar `saveSlot` for `TopBarSaveButton`. Read only (`canEdit` false): no
Save, no `SaveControl`, `dirty: false`.

**Keyboard (owner answer 8A).** A pressable badge has `tabIndex={0}`, and Enter or Space
press it (`pressOnEnterOrSpace`, `lib/pressKeys.ts`). A held key presses once only
(`event.repeat` is ignored). A badge that cannot be pressed is not in the Tab order.

**Discard** (from the unsaved-changes dialog) leaves the tab, so the draft is gone. Nothing
is written. A row made with "New …" stays, not given to the item (owner answer 1A).

**History.** Issue #402 (`docs/features/items/2026-11-25-bug-new-tag-vendor-not-selected-at-once.md`)
was fixed on 2026-11-25 with `assigningTagIds` / `assigningVendorIds`, `aria-busy` on the new
badge and a "no press while an assign runs" guard, because a new tag or vendor needed a
second write. The draft replaced all of it: there is no second write any more.

Tests: `$id/tags.test.tsx`, `$id/vendors.test.tsx`, `$id/recipes.test.tsx` (local);
`$id/relationSave.cloud.test.tsx` (two presses one Save, a press during Save, the late row
list trap, a row created during a held Save); `$id/createAssign.cloud.test.tsx` (a create
sends no `UpdateItem`; Save sends it with the old ids kept); `$id/saveFailed.cloud.test.tsx`;
`$id.tabs.test.tsx` (the guard on the three tabs); `$id/unsavedDialogSave*.test.tsx`;
`$id/saveTopBar.test.tsx`; `$id/readOnly.test.tsx`; `hooks/useRelationDraft.test.ts`.
Stories: `PressedUnsaved` in the three tabs' `.stories.tsx`. E2E:
`e2e/tests/item-relations-save.spec.ts` (`local` and `cloud`).

**6. Log (`/items/$id/log`, `History` icon)**
- History/logs tab (view-only); never has unsaved changes
- **Layout since 2026-11-25** (design `docs/features/items/2026-11-25-inventory-log-layout-design.md`).
  One `<li>` per row, newest first, in a `<ul>` named "Log" (`items.detail.tabs.history`):

  | Part | What |
  |---|---|
  | row 1, left | sign, amount and unit (`−30 g`, U+2212 for minus), then the label of the kind: "Bought at {vendor}" / "Bought", "Used in {recipes}" / "Used in cooking", "Stock count" (Chinese: 在 {vendor} 購買 / 購買, 用於 {recipes} / 烹飪使用, 盤點) |
  | row 1, right | the quantity after the change, with the unit; a screen reader hears "After the change:" first |
  | row 2 | `Wed, Nov 25, 2026 · 14:30` / `2026/11/25（週三）14:30`, through `Intl`, in a `<time>` |
  | unit | the item's tracking unit: `measurementUnit` when the item tracks in measurement (with a measurement unit AND an `amountPerPackage`, the `consumeItem` test), else `packageUnit`. Purchase and stock count rows store `delta` and `quantity` in packs and are multiplied by `amountPerPackage`; a cooking row stores `delta` in the tracking unit already, so only its `quantity` is converted |
  | numbers | at most 2 decimals, no trailing zeros |

  Every rule is in `lib/inventoryLogDisplay.ts` (tests: `lib/inventoryLogDisplay.test.ts`, both
  languages). The page reads `useVendors()` and `useRecipes()` for current names. Tests:
  `$id/log.test.tsx` (the page, both languages), `$id/log.stories.tsx` → `NewLogShapes`
  (renamed vendor, deleted vendor, deleted recipe, a real stock count, in grams)
- **What writes a row.** Checkout (`purchase`), cooking (`cooking`), and since 2026-11-25 a
  manual save that changes the on-hand total (`stockCount`): the Stock tab Save and the pantry
  Quick update. The server writes it in cloud (`upsertItemStock`), local `updateItem` in local
  mode. A save that changes only the target, the refill level or the due date writes none, and
  neither does opening a pack (same total). Item create, Add to location and the unit switch
  write none

**Measurement Tracking Behavior:**

The "Track in measurement" switch controls measurement-based quantity tracking:
- **Switch always enabled** - Users can toggle freely between package/measurement modes
- **When OFF** (package mode):
  - Measurement fields (unit, amount per package) are disabled
  - All quantities tracked in package units
- **When ON** (measurement mode):
  - Measurement fields become enabled and required
  - Form cannot be submitted until both fields filled
  - Quantities automatically convert between units when toggling

**Unit Conversion:**

When toggling between package/measurement modes, these values convert (using `amountPerPackage`, e.g. 500 g per pack):
- Amount per consume — **global, on Info, and persisted** by the toggle
- Unpacked quantity, target quantity, refill threshold — per-location. The `ItemForm` converts them in form state (3-decimal rounding, unused by the Info tab, which renders and submits neither). What is persisted is computed separately by `$id/index.tsx` from **every** `ItemStock` row's own values and confirmed in the unit-switch dialog first — see "The unit-switch dialog lives on Info" above
- Packed quantity — **never converted**: a sealed package is a package in either mode

The switch is a global setting: it lives on Info with `targetUnit`. Covered by `ItemForm.test.tsx`, which renders both sections at once — no route does.

**Dirty State Tracking:**

Each tab tracks unsaved changes independently:
- Navigation guard prevents tab switching with unsaved changes, on every tab but Log (Info and
  Stock through `ItemForm`; Tags, Vendors and Recipes through `useRelationTabSave`, since
  2026-11-28)
- Confirmation dialog offers **Cancel · Discard · Save** (since 2026-11-25; see *The
  unsaved-changes dialog* below). On Tags, Vendors and Recipes its Save is the tab's own
  Save (the same `save()` as the top bar Save)
- Save button disabled when there are no changes
- Logs tab never has unsaved changes (view-only)
- **The layout resets the dirty state on every path change** (`routes/items/$id.tsx`, an
  effect keyed on the path whose cleanup calls `registerDirtyState(false)`, since
  2026-11-28). `ItemForm` does not report `false` when it unmounts, so without it an Info
  edit discarded on the way to Tags could keep the guard armed there. React runs that
  cleanup before the new tab's mount effects, so a tab that registers on mount still wins.
  Pinned by a test in `$id.tabs.test.tsx` that mounts a tab which registers dirty and never
  reports `false`: the two earlier tests passed without the effect, because a new
  `ItemForm` mount under the new path reported `false` first

**The unsaved-changes dialog (since 2026-11-25).** Design:
`docs/global/ui-polish/2026-11-25-unsaved-dialog-save-design.md`. Leaving Info or Stock with
edits (a tab, Back, or another page of the Stock location pager) opens the shared
`UnsavedChangesDialog` (`components/shared/`). What each button does: design guide
`patterns/forms.mdx`, *The unsaved changes dialog*.

- **Save is the same save as the top bar Save.** `ItemForm` hands the layout a
  `SaveControl` (`{ canSave, save }`, `hooks/useSaveControl.ts`) through its
  `onSaveControlChange` prop; the Info and Stock tabs pass `useItemLayout().registerSaveControl`.
  `save()` calls the tab's own `handleSubmit`, which answers whether it worked
  (`Promise<boolean>`). `canSave` is `ItemForm`'s `isSubmitDisabled` rule (and not read only),
  so Save is off with a field error or a save in flight.
- **The page moves only after `save()` answers `true`.** A failed save shows
  `showSaveError`, and Escape does nothing while a save runs.
- **The converted amounts dialog opens ON TOP** (owner's flow, brainstorming Q2). When an
  Info save needs it, `handleSubmit` returns a promise that waits for that dialog
  (`pendingAnswerRef` in `$id/index.tsx`). Confirm → the write → `true` → both close and the
  page moves. Cancel → `false` → only the top dialog closes. A failed write → toast →
  `false` → the top dialog is closed, the unsaved-changes dialog stays.
- **Trap:** `handleConfirmAdjustments` takes the waiting answer out of the ref BEFORE its
  first `await`. `AlertDialogAction` closes its dialog right after the click handler starts,
  and that close runs `handleCancelAdjustments`, which would answer `false` first. Moving the
  take after the write turns "user can confirm the converted amounts and then leave" red
  (measured 2026-11-25).
- Tests: `$id/unsavedDialogSave.test.tsx` (local: tab, Back, field error, Cancel, Discard and
  its class, the stacked confirm and cancel, Stock tab, the location pager) and
  `$id/unsavedDialogSave.cloud.test.tsx` (a held write: the page waits; a failed write: the
  dialog stays; a failed converted amounts write; the pager failing and held). E2E:
  `e2e/tests/unsaved-dialog-save.spec.ts`.

**Navigation:**

Back button and post-action navigation use `useAppNavigation('/')`, the one Back rule
(`lib/backTarget.ts`; see `apps/web/src/hooks/CLAUDE.md`):
- Where Back goes: design guide `patterns/back-navigation.mdx`, *The rule*. The target keeps its
  search string. The fallback is `/`
- **Save stays on the page** (since 2026-11-24, design
  `docs/features/items/2026-11-24-item-tabs-flat-design.md`, part A). After a successful save
  on Info or Stock the page does not move: the tab bumps `savedAt`, so `ItemForm` takes the
  saved values as its new clean state (Save is disabled again and the dirty guard is not
  armed), and the toast `items.detail.saved` ("Saved") shows. The Stock tab stays on the same
  location page. The unit-switch dialog still runs before an Info save; only the `goBack()`
  at its end is gone. A failed save shows `showSaveError` and keeps the edit, as before.
  Tests: `$id/saveStays.test.tsx` (local) and `$id/saveStays.cloud.test.tsx` (cloud)
- After successful delete: auto-navigate back
- Back button respects dirty state guard (shows the unsaved-changes dialog if unsaved changes)

Uses `useAppNavigation()` hook from `src/hooks/useAppNavigation.ts`.

**Files:**
- `src/components/item/ItemForm/ItemForm.tsx` - Shared form component (gates fields via its `sections` prop: `'info'` = identity + the global stock settings, `'stock'` = the per-location numbers). It always holds every value — the stock section's labels read the global units — but each section renders only its own half
- `src/routes/items/$id.tsx` - Parent layout: the top bar, the flat tab row (Info · Stock · Tags · Vendors · Recipes · Log) and the navigation guard (every tab but Log, via `isOnEditableTab`; the dirty reset on each path change). Tests at `$id.tabs.test.tsx` (the row, the marking, the old addresses)
- `src/routes/items/$id/index.tsx` - Info tab (`ItemForm sections={['info']}` — identity + the eight global stock settings, persisted by `buildInfoUpdates`); hosts the unit-switch dialog (recipe `defaultAmount`s + every location's tracked quantities) and the Delete button. Stories at `$id/index.stories.tsx` (`StockedInThreeLocations` seeds the multi-location conversion). Cloud-mode coverage of the same switch is in `$id/index.cloud.test.tsx`, which drives the real `useApplyUnitSwitchMutation` through `MockedProvider`
- `src/routes/items/$id/stock.tsx` - Stock tab: `ItemStockTab` → `StockTab`, one all-locations pager for **both** modes (no mode split since PR 2), rendering `StockFormPanel` (the `sections={['stock']}` ItemForm; `buildStockUpdates` writes the six per-location fields only: the four amounts, `dueDate` and `isActive`). Stories at `$id/stock.stories.tsx`, smoke tests at `$id/stock.stories.test.tsx`, integration tests at `$id/stock.test.tsx` and cloud-mode tests at `$id/stock.cloud.test.tsx`
- `src/components/item/LocationPager/LocationPager.tsx` - the dot pager (tablist) used by the Stock tab
- `src/routes/items/$id/tags.tsx` - Tags tab; tests at `$id/tags.test.tsx`
- `src/routes/items/$id/vendors.tsx` - Vendors tab; tests at `$id/vendors.test.tsx`
- `src/routes/items/$id/recipes.tsx` - Recipes tab; tests at `$id/recipes.test.tsx`
- `src/routes/items/$id/relation/index.tsx` and `relation/$.tsx` - redirects from the old `/items/$id/relation/…` addresses
- `src/routes/items/$id/log.tsx` - History/logs tab (view-only); stories at `$id/log.stories.tsx`
- `src/routes/items/$id.test.tsx` - Integration tests
- `src/hooks/useItemLayout.tsx` - Dirty state context for tab coordination, the top bar's Save slot (`saveSlot`, `setSaveSlot`), and the form's `SaveControl` for the unsaved-changes dialog (`saveControl`, `registerSaveControl`)

### The Nutrients tab (catalog templates plan PR N3b, 2026-12-17)

`$id/nutrients.tsx`. What the person sees: design guide `patterns/nutrients-and-effects.mdx`,
*The item Nutrients tab*. Code notes:

- **Draft and Save like Tags.** The draft is the whole `ItemNutrientView[]` list (`null` until
  the first press). Accept, Decline, Restore, Remove, the level buttons and Add nutrient change
  only the draft; Save sends the whole list, declined rows included, in ONE `useSetItemNutrients`
  call, then sets the draft back to `null`. `useRelationTabSave` and `FormLock` as on Tags; the
  path is in `editableTabPaths`; the gear opens `/settings/household/nutrients`.
- **Suggestions** come from `lib/nutrientSuggestions.ts`: `templateItemOf(item)` (the same
  name match as "Add from template"), `allNutrientSuggestionsOf`, then `openNutrientSuggestions`
  against the DRAFT, so an Accept or Decline hides the row at once. A declined row hides its
  suggestion only while the stored amount, unit and basis equal the template's. Restore removes
  the declined row.
- **Derived effects** are `derivedEffectLines` (`lib/itemEffects.ts`), which runs
  `effectsOfItem` from `@p1i/types` over the merged views (accepted rows only).
- The tab reads the template through `useTemplate()` (the lazy chunk).
- Tests: `$id/nutrients.test.tsx` (accept, decline and restore, add and remove), the story test,
  `e2e/tests/nutrients.spec.ts` (both projects), `a11y.spec.ts`.

### Save waits for the recipes and the stock rows (2026-11-26)

Bug doc: `docs/features/items/2026-11-26-bug-save-before-recipes-load.md`.

The Info tab's `handleSubmit` decides whether the converted amounts dialog opens from two
reads: `useRecipes()` (`allRecipes`) and `useItemStocks(id)` (`stocks`). Before this fix,
while either had not loaded, it counted no recipe and no location, skipped the dialog and
saved. So turning Consumable off lost the recipe warning, and a unit switch left recipe
amounts and every location's stock in the old unit. E2E found it on Neon
(`consumable-items.spec.ts`, the recipe warning test).

| State | Save | Message |
|---|---|---|
| both reads have data | on (the other rules still apply) | none |
| one read still loading | off | none |
| one read failed with nothing cached | off | `items.detail.readsFailed`, "Could not load this item's recipes or stock, so it cannot be saved. Reload the page to try again." (`role="alert"`, above the form) |

- **One rule turns off all three Saves.** The tab passes `submitBlocked={readsMissing}` to
  `ItemForm`, where it joins `isSubmitDisabled`: the top bar Save, the in-form Save, and the
  unsaved-changes dialog's Save (`canSave`). `handleSubmit` also returns `false` when a read
  is missing, as a second line of defense.
- **Keyed on `data === undefined`, not `isLoading`.** A read that failed with nothing cached
  is not loading and still has no data. The message uses each hook's `isError`, which is
  `true` only when there is no data to show.
- **`useLocations()` is NOT in the rule.** It only names and orders the dialog's rows; a
  missing name falls back to the location id.
- **In cloud the stock rows cannot be "still loading" on this tab.** `useItem` reads the
  same `ItemStocksForItem` query, and the item layout (`$id.tsx`) shows a spinner until it
  answers. Only a FAILED stock read reaches the form without stock rows. In local mode
  `useItem` reads `getItem`, so the stock rows can still be loading.
- Tests: `$id/saveWaitsForReads.test.tsx` (local: each read held for good with a mock of
  `getRecipes` / `getItemStocks`, the unsaved-changes dialog's Save, and a control) and
  `$id/index.cloud.test.tsx` (cloud: `GetRecipes` held with `delay: Infinity`, and a failed
  `GetRecipes` and a failed `ItemStocksForItem` showing the message).

### What a household member sees (cloud, households H5 task F.5)

A household `member` may read the catalog but not change it. Everything reads `usePermissions()`; local mode is unchanged.

| Tab | Member |
| --- | --- |
| Info | `ItemForm readOnly`: the fields are `readOnly` or disabled, no Save (in the top bar or anywhere), no Delete. The note "Only a household owner or manager can change this." (`settings.catalogReadOnlyItem`) shows above the form. The unit-switch dialog is reached only through Save, so it cannot open |
| Tags, Vendors, Recipes | the badges show what is assigned, are `aria-disabled` and not in the Tab order, and a press changes nothing. No "New Tag Type" / "New …" buttons and no top bar Save. A manager demoted while a press is unsaved sees the saved state, no Save, and no dialog when leaving (owner answer 5A) |
| Stock | unchanged by the household role. It follows the LOCATION role (task F.6) |

The note shows only when `roleKnown` is `true`: design guide `patterns/permissions.mdx`, *While the role is unknown*. Tests: `routes/items/$id/readOnly.test.tsx`.

**Closed 2026-11-28 (owner answer 8A of the item relations Save):** the `role="button"` badges on the Tags, Vendors and Recipes tabs could not be reached by keyboard (no `tabIndex`, no key handler), a gap older than H5. A pressable badge now has `tabIndex={0}` and Enter or Space press it; see *Saving Tags, Vendors and Recipes* above.
