# Components

This file holds code rules and an index of the components.

- **Design rules are in the design guide**, `apps/design/src/content/docs/`. It is the single
  source of truth for what the user sees: which control, order, wording, colour, icons, keys.
  See *Design rules* below. Do not repeat its content here or in the reference docs.
- **Code details are in `docs/global/code-reference/components-*.md`** (props, hooks, traps,
  tests). **Before you change or reuse a component, read its entry there.** From the repo root:
  `grep -n 'ComponentName' docs/global/code-reference/components-*.md`, then read only that part.
- **When you change a component, update its entry there.** Change this file only when a rule or
  the index changes.
- Keep new detail, history, dates and reasons out of this file.

## Folder Structure

One folder for each Storybook `Components` group (guarded by
`src/lib/storyTitles.guard.test.ts`, `FOLDER_GROUPS`). Put a component in the folder of the
data it shows, even when it has no story. Table: `components-storybook-sidebar.md`, *Code
folders*.

```
src/components/
  ui/          — UI Library: shadcn/ui primitives (flat files, not folders)
  app-shell/   — App Shell: mounted once around every page
  shared/      — Shared: no data of its own, used in 2+ areas
  account/     — Account & Data: account, preferences, data mode, import, export, tokens
  household/   — Household: households, members, invites, household name and danger zone
  location/    — Location: locations, people, warnings, tree, LocationSwitcher
  item/        — Item: cards, forms, dialogs, stock fields, filters, PantryListView
  tag/  vendor/  recipe/  shelf/ — one entity each (+ its pantry page views)
  cart/        — Cart: a vendor's cart at one location
  notes/       — Notes: location notes
  reference/   — Reference: nutrients, effects, sources
  template/    — Template: onboarding, "Add from template", the item and store pickers
  names/       — Names & Suggestions: missing names and suggestions to review
```

## Storybook sidebar

- Story titles follow one rule per level: `Foundations/`, `UI Library/`, `Components/<data
  group>/`, `Pages/<URL route>`. Group a component by the data it shows, never by the screen.
  A component with no data of its own used in 2+ areas goes in `Shared`. A per-screen look is
  a story inside the component. Guarded by `src/lib/storyTitles.guard.test.ts`. Groups and
  full text: `docs/global/code-reference/components-storybook-sidebar.md`.

## Design rules

Read the guide page before you build or change UI. Paths are under
`apps/design/src/content/docs/`.

| Topic | Page, *section* |
|---|---|
| when Save is on, the lock while a save runs, the unsaved changes dialog, Save in the top bar | `patterns/forms.mdx` |
| Enter, Escape, IME keys | `patterns/forms.mdx`, *Enter submits the form*; `accessibility/keyboard-navigation.mdx` |
| section headings, and which locations a section applies to | `patterns/forms.mdx`, *Section headings* |
| order of the stock fields | `patterns/forms.mdx`, *The order of the stock fields* |
| description field, links field | `patterns/forms.mdx`, *A description field*, *A links field* |
| what a create dialog asks for; every item is created in Add Item | `patterns/forms.mdx`, *A create dialog is a quick action*, *Every item is created in Add Item* |
| buttons or a dropdown for a choice | `patterns/forms.mdx`, *A choice of 2 or 3 options* |
| dialog buttons, confirms, copy buttons and copy fields, a form in a dialog | `components/dialog.mdx` |
| button variants, top bar buttons on a phone, Cancel | `components/button.mdx` |
| `Trash2` or `X` | `components/button.mdx`, *Delete or close* |
| list header rows, lines, the settings button, Select mode | `patterns/list-toolbars.mdx` |
| detail page top bar and tabs | `patterns/detail-page-top-bar.mdx` |
| the title as a switcher | `patterns/entity-switcher.mdx` |
| where Back goes; which pages have no bottom bar | `patterns/back-navigation.mdx` |
| search fields, a search with no result | `patterns/search.mdx` |
| read only, hidden or disabled; the note that says why | `patterns/permissions.mdx` |
| notes panel, notes button, card mark | `patterns/notes.mdx` |
| name the location in a text | `voice-tone/copy-guidelines.mdx` |
| `capitalize` or as stored | `tokens/typography.mdx`, *Name display convention* |
| stock numbers and units on a card | `components/card.mdx`, *Stock numbers and units* |
| page height and page layouts | `tokens/layout.mdx`, *Page layout patterns* |
| colours, opacity, spacing | `tokens/colors.mdx`, `tokens/spacing.mdx` |

## Code rules

### Use the shared component

Do not write a second copy of these:

| You need | Use |
|---|---|
| a delete with a confirm | `DeleteButton` |
| "Unsaved changes" | `UnsavedChangesDialog`; for a note draft `NoteDraftGuard` |
| a search field; a search with no result | `SearchInput`; `SearchNoMatch` |
| a warning on a top bar icon button | `WarningDot` (beside a name: `LocationWarningMark`) |
| a read-only value to copy, or a secret to show and copy | `CopyField` |
| a list under a text field (combobox) | `useSuggestionCombobox` (`shared/SuggestionList`) |
| the header of an item list | `ListHeaderRows` with `ItemListToolbar variant="row2"`. Add `sticky` when the page does not own the scroll area |
| a heading in a form or dialog | `SectionHeading`, or `sectionHeadingClassName()` on another element |
| a name or unit field of a catalog row | `LocalizedNameField` |
| a `−` / `+` number field | `QuantityStepper` |
| how an item card shows stock | `ItemStockSummary` (the cart dialog uses it too) |
| an item create | `NewItemDialog`. A page with a special need adds a `context` prop |
| a detail page | `LayoutInnerPages`, with an `EntitySwitcher` as the title |

### Pages and Back

- Which pages hide the sidebar and the bottom bar: change ONLY `isFullscreenPage` in
  `lib/layoutRules.ts`. Add a new page with a Back button there. On a full-screen page `Layout`
  gives no `<h1>`, so the page must bring its own.
- Every in-app Back calls `useAppNavigation(fallback).goBack`.
- `EntitySwitcher` and `HouseholdPageTitle` go INSIDE the page `<h1>`. `onSelect` navigates with
  `replace: true`.
- A tall dialog uses `max-h-[calc(100%-2rem)]`, not a viewport unit (`lib/pageHeightRule.test.ts`).

### Dialogs

- `AlertDialogAction` closes the dialog on click. When the dialog must stay open during a save or
  after a failed save, use a plain `Button`.
- Radix focuses the LAST `AlertDialogCancel` on open, so use `AlertDialogCancel` only for Cancel.
- Radix calls `onOpenChange` for every button, not only for Cancel. The `DataModeCard` dialogs use
  `onEscapeKeyDown` to know an Escape.
- Opening a dialog from a Radix `Select` or from another dialog: check the focus. `MemberList` opens
  it one task later; `HouseholdSwitcher` opens it in `onCloseAutoFocus`.
- Some dialogs take their start values once. **Mount them only while open:** `CartAmountDialog`,
  `InviteDialog`, `AddLocationPersonDialog`, `ImportLocationDialog`, `NewAccessTokenDialog`.

### Dialog Layout Pattern

`DialogHeader` → `DialogMain` → `DialogFooter` (`ui/dialog.tsx`). `DialogHeader` adds its own close
button: do not add a second one. To keep the footer on screen on a phone, let `DialogMain` scroll
(see `QuickUpdateDialog`, `NewItemDialog`).

### Enter submits the form

The rule is in the design guide. The code is `lib/submitShortcut.ts`:

- A dialog body with no `<form>` uses `pressOnEnter(buttonRef)`. A textarea uses `isSubmitShortcut`
  and `SUBMIT_KEYSHORTCUTS`.
- Your own key handler must first ignore an IME key (`isComposingKey`).
- A Save outside its `<form>` needs `type="submit"` and the `form` attribute.
- A button that is not Save, inside a `<form>`, needs `type="button"`, or it submits the form.

### Save and delete errors

- `DeleteButton`'s `onDelete` must **return the delete's promise** (`mutateAsync`, never `mutate`).
  The button shows the error toast. Do not show your own message and then rethrow: the person
  would see two. A caller with a special trigger icon passes the same one as `confirmIcon`.
- `QuickUpdateDialog`, `CartAmountDialog` and `ShelfFilterPicksDialog`: the submit callback must
  reject on a failure, so the dialog stays open and shows it.
- `AddShelfDialog`: the caller shows the message, then rethrows.
- `MemberList` and `LocationPeopleList`: their callbacks must NOT reject. The page shows the error.

### InfoForm Pattern

For `TagInfoForm`, `TagTypeInfoForm`, `VendorInfoForm`, `RecipeInfoForm`:

- The form owns its field values. The page gets `onSave(data)` and `onDirtyChange`.
- The dirty check compares the whole name map (`sameNames`).
- In `TagInfoForm`, `VendorInfoForm` and `RecipeInfoForm`, `onSave` must reject on a failure: the
  page shows `showSaveError`, then rethrows. Navigate in `onSaved`, not in `onSave`.
- `ItemForm` is different: its `onSubmit` must NOT reject (it may answer `Promise<boolean>`).

### Names

- Show `useDisplayName()` / `useUnitName()`, never `row.name`.
- `Badge` has `capitalize` built in, and `GroupCard` adds it by default. A vendor needs `normal-case`
  (`nameClassName="normal-case"` on `GroupCard`). `SectionHeading` has no casing class: wrap a tag
  type name in a `capitalize` span.
- A create dialog uses `LocalizedNameField` with `fold={false}` and stores the text under the APP
  language. After a template pick the fold opens and the create sends the whole map
  (`namesForCreate`).
- A template pick or a name proposal only fills the form. The page's Save writes it.

### Roles

- Show `ReadOnlyNote` only when `roleKnown && !canEditCatalog`. `!canEditCatalog` alone is also
  true while the role loads.
- For a household `member` pass `onCreateFromSearch={undefined}` and `createReadOnlyNote`.
- Pass `onQuickUpdate` to an item card only when `canEditHere`.
- A disabled control names its note in `aria-describedby`: give `ReadOnlyNote` an `id`, and pass it
  to `ItemCard` as `controlsDescribedBy`.

### Stock fields

- **Row order (designer ruling, 2026-09-22):** `QuickUpdateDialog` and the item Stock tab
  (`ItemForm`) share one order (design guide). Change one and you must change the other. Tests use
  `expectDocumentOrder` (`src/test/utils.tsx`).
- **OMIT the `dueDate` key when the "Expires on" field is not shown.** No key means "leave it
  alone". A key with `undefined` means "clear it", and deletes the stored date. The same rule
  holds for every surface that hides this field behind the expiration mode.
- Never pass `className: undefined` in `QuantityStepper`'s `inputProps`: it removes the default
  classes.
- The step of a `+` / `−` button is `consumeAmount > 0 ? consumeAmount : 1`, never `?? 1` (a stored
  `0` gives a step of 0).
- `refillThreshold` can be `0`. Test it with `!== undefined`, not for truthy.
- `QuantityStepper` and `StockProgressRow` use the same `size` on one surface: `sm` in the dialog,
  `default` on the Stock tab.
- Use `isEmptyStock` / `isLowStock` / `getStockPreview` / `getPieceCounts` / `getGroupPackTotals`
  (`lib/quantityUtils.ts`). Do not write the comparison again.
- A catalog page (the four Settings Items tabs) passes `showStock={false}` to `ItemCard`.
- A new variation of `ItemCard` is one more boolean prop, not one more `mode`.
- There is no `UnitBadge`. Put the unit in the same text node as the numbers.
- Every `animate-spin` icon needs `[transform-box:fill-box]`, or Firefox turns it on the wrong
  axis.

### Providers and tests

| What | What it needs |
|---|---|
| `LocationSwitcher` (`useActiveLocation`) | `ActiveLocationProvider`, or it throws. `__root.tsx` mounts it |
| `useUser()` / `useClerk()` | throw without a `ClerkProvider`: local mode and E2E cloud mode have none. Call them only in a child that renders in real cloud mode |
| `HouseholdSidebar` | `QueryClientProvider` |
| a component with a TanStack `<Link>` | the router: `WithRouterContext` (`src/test/routerContext.tsx`) |
| `NoteDraftGuard` | a router |
| `OwnershipOfferBanner` and `HouseholdNameCard` in `MockedProvider` | a `<Suspense>` inside it, or the tree is empty with no error |
| a test file with its own `@/generated/graphql` mock | it must stub the ownership offer hooks (when it renders `__root.tsx` in cloud mode) and the `HouseholdSwitcher` hooks (cloud sidebar or accordion) |

- **Duplicate accessible name in jsdom:** `LocationSwitcher` is mounted twice (the sidebar and the
  page toolbar, `lg:hidden`). jsdom loads no CSS, so a test of the whole route tree finds both.
  Scope the query: `within(screen.getByRole('main'))` or `within(nav)`. Put `lg:hidden` on the
  component itself, not on a wrapper `<div>`.
- Tests render the mobile layout. Call `mockScreen({ desktop: true })` (`src/test/viewport.ts`) for
  desktop.
- Find a name field with the exact name (`/^name$/i`): `/name/i` also finds the fold inputs. With
  template suggestions the field is a `combobox`, not a `textbox`.
- jsdom keeps the children of a closed `<details>` in the tree. Test the `open` attribute.
- user-event does not follow the `form` attribute for Enter. Check that Enter in E2E.
- The numbers and the unit are one text node: `getByText('1 / 3 bunch')`.
- No button name may match `/amount per consume/i`: many tests find the field by that text.

## Index

Each table links to its reference doc.

### App Shell Components

Reference: [components-app-shell.md](../../../../docs/global/code-reference/components-app-shell.md)

| Component | Use |
|---|---|
| `Layout` | the root grid: sidebar, `<main>`, bottom bar |
| `Navigation` | the phone bottom bar. Full-screen pages and where each Back goes: design guide `patterns/back-navigation.mdx` |
| `Sidebar` | the desktop sidebar: switcher, page links, 🏠 household, 👤 Account, ⚙ Preferences |
| `HouseholdSidebar` | the sidebar on household settings list pages. Links come from `HOUSEHOLD_SETTINGS_PAGES` (`lib/householdSettingsPages.ts`), shared with the phone accordion and `HouseholdPageTitle` |
| `UserSidebar` | the Account or Preferences view in the sidebar. Local state, no route |
| `AccountPanel`, `AccountLabel`, `PreferencesPanel` (`account/`) | the two user panels, shared by `UserSidebar` and phone `/settings` |
| `AccessTokenList`, `ConnectedAccessTokenList`, `NewAccessTokenDialog` (`account/AccessTokens/`) | personal access tokens for `/mcp`, cloud only: one tab of the Access tokens page. The page stories need `accessTokenStoryMocks` |
| `ClientTooOldScreen`, `ClientTooOldGate` | the full-page "Reload" screen. Entry in [components-household-location.md](../../../../docs/global/code-reference/components-household-location.md) |
| `PostLoginMigrationDialog` | copy offline data to a household after sign-in. Entry in [components-account.md](../../../../docs/global/code-reference/components-account.md) |
| `OfflineBanner`, `HouseholdChangedNotice` | the offline line; the message after a move to another household. No entry: read the source comment |

### Shared Components: layout, lists, dialogs

Reference: [components-shared-layout.md](../../../../docs/global/code-reference/components-shared-layout.md)

| Component | Use |
|---|---|
| `SearchInput` | the one search field. It holds its own draft while an IME composes |
| `SearchNoMatch` | a search found nothing, with **Clear the search** |
| `CopyField` | a read-only field with Show (a secret) and Copy joined to it. Copy always copies the real text |
| `ListHeaderRows` | the header of an item list: row 1, row 2, select-all, one line |
| `SubrowLine` | the line above a subrow. The shared toolbars draw it; never draw one in a page |
| `CheckedOnlyToggle`, `CheckedOnlyEmpty` | the **Checked only** filter button of a list with ticks, and its empty line. Wire it with `useCheckedOnlyView` |
| `EntitySwitcher` | the top bar title as a switcher to pages of the same kind |
| `HouseholdPageTitle` (`household/`) | the title of a household settings page: a switcher on a phone, text on desktop |
| `SectionHeading` | a form section heading. The first one passes `lineAbove={false}` |
| `LayoutInnerPages` | a detail page: top bar, optional tabs row, scroll area |
| `DetailTabs`, `DetailTab` | the tabs row of a detail page |
| `FormLock` (`useFormLock`, `FormLockProvider`, `useFormLocked`) | lock a form while its save runs. Run the save through `lock.run`; the work after a good save goes inside it |
| `DialogSaveButton` | Save of a form inside a dialog, in the footer |
| `TopBarSaveButton` | Save in the top bar. A form with more than one text field must pass `form` |
| `UnsavedChangesDialog` | leave with edits: Cancel, Discard, Save |
| `Toolbar` | one toolbar row, `row1` or `row2` |
| `AddNameDialog` | create by name only. Vendor and location callers pass no `capitalize` |
| `LoadingSpinner` | page loading. It is a `status` region already: do not wrap it in another |
| `ReadOnlyNote` | why a page has no edit controls |
| `GithubMark` | the GitHub mark. lucide-react has no brand icons since 1.0 |
| `DeleteButton` | a delete with a confirm. `confirmName` is the typed-name confirm: exact match, the dialog stays open |
| `EmptyState` | centered title and text of an empty list |
| `ViewToggle`, `GroupByToggle` | pantry list or groups; shelf, vendor or recipe groups |
| `GroupCard` | one group row with counts and a bar. It passes no `refillThreshold`, on purpose |
| `ListSectionDivider` | a label between two parts of a list. `children` must be translated already |
| `FilterStatus` | the filter count row with a clear button. No entry: read the source |

### Shared Components: names, templates, descriptions, links

Reference: [components-shared-names-templates-links.md](../../../../docs/global/code-reference/components-shared-names-templates-links.md)

| Component | Use |
|---|---|
| `LocalizedNameField` | a name in every language, with the **Other languages** fold. Holds no state |
| `NameProposals` (`names/`; `NameProposalOption`, `useProposalCombobox`) | AI and template proposals under an EMPTY name field |
| `TemplateSuggestions` (`template/`; `useTemplateSuggestions`, `useNameTemplateFill`) | the template list under a name field. No `onPick`, no list: pass it only for `canEditCatalog`. `NewItemDialog` has its own list |
| `DescriptionField` | the Description of a row, at most 1000 characters. `descriptionTooLong` is the page's Save rule |
| `DescriptionLine` | the muted second line of a Settings list row |
| `LinksField` | edit the links of an item or vendor. "Custom" is not a stored kind: it is a link with a title |
| `LinkList`, `LinkAddress` | read-only links |
| `ItemForm`'s `submitSlot` and `submitBlocked` | where the item page's Save goes; keep Save off until data has loaded |

### Item Components

Reference: [components-item.md](../../../../docs/global/code-reference/components-item.md)

| Component | Use |
|---|---|
| `ItemCard` | the one row of every item list. `onAmountEdit` (one button, the cart) wins over `onAmountChange` (`− n +`) |
| `ItemStockSummary` | name, quantity text and bar of a card |
| `ItemListToolbar` | sort, filter, tags toggle and search of an item list |
| `ItemFilters` | the filter row: Consumable, Unit, tag, vendor, recipe and Effects menus |
| `ConsumableFilterDropdown`, `TrackingUnitFilterDropdown` | two of those filters. `fitsUnit` is stricter than `sameUnitNames` on purpose |
| `NewItemDialog` (`useAddItemDialog`) | **Add Item**: pick an existing item, or create one. With a `context` it only creates |
| `ItemForm` | the form of the item Info and Stock tabs |
| `LocationPager` | the location pager of the Stock tab. A filled dot is the page you see, not the current location |
| `QuantityStepper` | `[−] input [+]`. `min` turns `−` off, it never changes a value; `max` turns `+` off and clamps |
| `MoveStockDialog`, `MoveStockAction` | the move stock dialog (presentational); the **Move…** button with its reads and write (`quickEditMoveAction` for quick edit) |
| `StockSettingsFields` | Consumable, Package Unit, Amount per Consume |
| `MeasurementFields` | Track in measurement, Measurement Unit, Amount per Package |
| `ExpirationFields` | expiration mode, "Expires in", "Warning in" |
| `ActiveHereSwitch` | the "Active at {location}" switch |
| `UnitSuggestions` (`useUnitSuggestions`), `SuggestionList` (`shared/`, `useSuggestionCombobox`) | unit suggestions; the shared combobox list. It stays in the page flow, not in a portal: a portal covered the button below |
| `ItemSettingsChangeSummary` (`ItemSettingsChangeLines`, `ItemSettingsChangeTables`) | what a settings change rewrites in recipes and locations. `conversionEditState` decides if Save is off |
| `ItemProgressBar` | the stock bar of a consumable item, with the refill tick |
| `ItemCountBar` | the squares of a NON-consumable item |
| `StockProgressRow` | Clear, `x / y`, bar, Fill. It does no unit maths |
| `StockNumberGrid`, `StockNumberRow` | the one 3-column grid of stock numbers in a dialog. Wrap conditional cells in a fragment, not an element |
| `ItemNutrientsSection` | the item's nutrients on the Info tab: folded, read only, hidden when there are none. No entry: read the source comment |
| `EffectFilterDropdown`, `ItemEffectBadges`, `EffectFilterAbout`, `EvidenceIcon` / `EvidenceLegend` (`reference/`) | the effect filter: the Effects menu, the badges on a card (`ItemCard`'s `effect` prop), the notes on Settings › Effects, one icon per evidence level. Rules in `lib/effectFilter.ts`; what people see: design guide `patterns/nutrients-and-effects.mdx`, *The effect filter*. No entry: read the source comment |
| `QuickUpdateDialog` | the pantry quick edit: stock, stock settings and their confirm. Everything reads the LOCAL values, never `item.*` |
| `ItemSearchTail` | while searching: items not in this list, then items not stocked at the location. Wire it with `useItemSearchTailWiring` |

### Pantry, Cart and Shelf Components

Reference: [components-pantry-cart-shelf.md](../../../../docs/global/code-reference/components-pantry-cart-shelf.md)

| Component | Use |
|---|---|
| `PantryListView` | the flat pantry list |
| `ShelfGroupView`, `VendorGroupView`, `RecipeGroupView` | one `GroupCard` per shelf, vendor or recipe |
| `ShelfDetailView`, `VendorDetailView`, `RecipeDetailView` | the items of one group. `recipeMap` is built from the global `recipes`, not from `allItems` |
| `SelectModeButton`, `SelectAllCheckbox`, `SelectModeBar` (`shared/`), `BulkEditDialog`, `BulkLinkDialog`, `BulkLinkChecklist` (`item/`) | **Select mode and bulk edit**. Wire it with `usePantryBulkEdit`; the search tail gets no checkbox |
| `VendorCartCard` | one cart on the Shopping page |
| `CartAmountDialog` | set how many packs a cart buys. Do not put `autoFocus` on the field: the `+` button takes the focus |
| `ShelfList` | list of shelves. The icon says the shelf type; keep it the same as in Settings › Shelves |
| `AddShelfDialog` | create a shelf |
| `ClearRecipeFiltersDialog` | "Remove the recipe filters?". `onCancel` runs after confirm too, so it must only close |
| `ShelfFilterPicksDialog` | add a searched item to a filter shelf. It resets on the CONTENT of `axes`, not the array; pass `canEditLocation` and `locationRoles` |

### Tag, Vendor and Recipe Components, Card Primitives, Units

Reference: [components-tag-vendor-recipe.md](../../../../docs/global/code-reference/components-tag-vendor-recipe.md)
(also the *Dialog Layout Pattern* and the *InfoForm Pattern* in full)

| Component | Use |
|---|---|
| `TagTypeSection`, `TagTypeBadges` | toggle badges of one tag type, on the item Tags tab |
| `TagTypeMenu`, `StoredTagTypeMenu` | the same as a menu, for Add Item only. Not `TagTypeDropdown` (a filter) |
| `TagInfoForm`, `TagTypeInfoForm`, `VendorInfoForm`, `RecipeInfoForm` | see *InfoForm Pattern* above |
| `NewVendorDialog`, `NewRecipeDialog` | create by name; with no `onSuccess` they open the new row's page |
| `CookingControlBar` | sort, expand and search of the Cooking page |
| `CardDescription`, `CardMetadata` (`ui/card`) | muted `text-sm` text; muted `text-xs` counts |
| `DropdownMenuCheckboxItem` (`ui/dropdown-menu`) | a menu row with a check. It must pass `checked` to Radix |
| `UnitInline` (`shared/`) | `(unit)` in a form label |
| `VendorCard`, `RecipeCard` | Settings list rows. No own entry; see `DescriptionLine` and `NotesDeletedToo` |
| `EditTagTypeDialog`, `TagTypeDropdown`, `VendorFilterDropdown`, `RecipeFilterDropdown`, `TagTreeLines`, `TagBadge`, `ColorSelect` | no own entry: `grep` the docs, then read the source |

### Settings Cards: account, household, names

Reference: [components-account.md](../../../../docs/global/code-reference/components-account.md)

| Component | Use |
|---|---|
| `DataModeCard` | local ↔ cloud, and Sign Out. Every question can be cancelled |
| `ThemeCard`, `LanguageCard` | theme and language buttons. `compact` is for the 224px sidebar |
| `ExportCard`, `ImportCard` | backup file out and in, both modes |
| `ImportLocationDialog` | "Import into which location?" |
| `ConflictDialog` | import conflicts: skip, replace, clear. Only an owner gets clear in cloud |
| `HouseholdLabel` | the household name; "My data" in local mode and while it loads |
| `HouseholdNameCard` | rename the household (owner) |
| `HouseholdDangerZone` | the three household purges (owner). The hooks clear the cache and navigate, not the card |
| `LocationDangerZone` (`location/`) | **Remove all items**, for an organizer of that location |
| `RemoveLocationItemsDialog` (`location/`) | the confirm of the location Items tab when its Save removes items |
| `SettingsNavCard` | a link card of the phone `/settings` page |
| `AddFromTemplateCard`, `MissingNameLine`, `MissingNamesCount`, `RejectedSuggestionLine` | Add from template; the Missing names page. No entry: read the source comment |
| `LinkSuggestionLine`, `LinkSuggestionsCount`, `VendorLinkSuggestionsNote` (`names/`), `FilterGroup` (`shared/`) | the Suggested links page: a row (the one read-only place that shows an address), the sidebar count, the vendor Info tab line; the toggle row of the review pages. Reference: `routes-settings-pages.md`, *The Suggested links page* |
| `TemplateStockBox`, `TemplatePreview`, `TemplateProgress`, `TemplateAddNutrients`, `TemplateConvertTags`, `TagConversionForm`, `TagConversionPreview` (`template/`) | steps of "Add from template"; "Add nutrients" for items the household has; the tag conversion (rules in `lib/tagConversion.ts`). No entry: read the source comment |
| `TemplatePackStart`, `TemplatePackSettings`, `TemplatePackSummary`, `TemplateSectionView` (`template/`) | the emergency packs of "Add from template": the two pack buttons, the pack settings form, the pack box in the Emergency packs view; `TemplateSectionView` is the layout of a view opened from an overview row (heading, sections, Back; design guide `patterns/add-from-template.mdx`) (rules in `lib/emergencyPack.ts`; design guide `patterns/emergency-packs.mdx`). No entry: read the source comment |
| `OnboardingWelcome`, `TemplateOverview`, `TemplateItemsBrowser`, `TemplateVendorsBrowser` (`template/`) | onboarding and the pickers. No entry: read the source |

### Household and Location Components

Reference: [components-household-location.md](../../../../docs/global/code-reference/components-household-location.md)

| Component | Use |
|---|---|
| `LocationSwitcher` (`location/`) | the active location: `full` in the sidebar, `compact` in page toolbars. One menu for both: do not fork it |
| `NoLocationsEmptyState`, `NoLocationsGate` | the person has no location (cloud) |
| `NoHouseholdScreen`, `NoHouseholdGate` | the person has no household (cloud) |
| `OwnershipOfferBanner` | asks the person to become owner |
| `HouseholdSwitcher` | the **Switch to…** dialog |
| `CreateHouseholdDialog` | create another household. `NoHouseholdScreen` keeps its own dialog, on purpose |
| `MemberList` | people, household roles, remove, leave, transfer. `memberActions` decides the buttons |
| `InviteDialog`, `InviteList` | make an invite link; the open invites |
| `ActivityList` | the household activity log. One translated key per action, never joined parts |
| `LocationPeopleList`, `AddLocationPersonDialog` | people and roles of one location |
| `LocationList`, `LocationNameField`, `LocationSortSelect` | the Locations page rows, the name field, **Sort by**. No entry here: see `routes/settings/household/locations/CLAUDE.md` |
| `ParentLocationField`, `MoveLocationConfirm` | the location Info form's **Parent location** Select; the confirm its Save opens when access changes (mount it only while open) |
| `LocationWarningMark`, `LocationWarningSettings`, `LocationWarningList` | the location warning icon (switchers, Settings › Locations); the location page's three warning switches; the content of a warning panel |
| `SubLocationsDeleteChoice`, `LocationDepthSetting` | the sub-locations part of a location's delete confirm; "Levels inside a location" on Settings › Locations |
| `SubLocationToggle`, `ActiveSubLocationToggle` | the **Include sub-locations** toggle button in row 2 of the Pantry, cart and Cooking headers (the `viewMenu` prop; the total view); the second renders nothing on a location with no sub-locations |
| `PlaceChoiceList` | the **Take from** place checkboxes per item in the cook confirm (the total view); renders nothing with no rows |

### Note Components

Reference: [components-notes.md](../../../../docs/global/code-reference/components-notes.md).
`useNotesPanel` wires the panel to a page.

| Component | Use |
|---|---|
| `NotesButton`, `NotesPanel` | the notes icon; the panel: `overlay` from a top bar, `inline` from a recipe card |
| `NoteCard`, `NoteEditor` | one note and its editor. After a `NoteChangedError` the draft stays |
| `NoteAbout` | a place's description and links, after the notes |
| `NotesSeparator` | the line between the notes and the descriptions. The parent needs a side padding of 4 |
| `NoteHeading` | the heading of a note. It names the location |
| `NoteMark` | the small icon of a card that has a note |
| `NoteDraftGuard` | asks before an unsaved draft is lost. Keep `shouldBlockFn` a module constant |
| `TargetNotesList` | the Notes tab in Settings. It reads each row's OWN location, never the active one |
| `CartDescriptionEditor` (`cart/`) | the draft editor of one cart's description and links (Notes tab of a vendor). It sends only changed fields |
| `NotesDeletedToo` | "Its notes are deleted too." Put it INSIDE the confirm's description |
