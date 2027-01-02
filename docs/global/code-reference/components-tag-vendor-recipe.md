# Tag, vendor and recipe components, cards, units, dialog and InfoForm patterns

> Full reference for part of `apps/web/src/components/CLAUDE.md`, which keeps only the rules and
> an index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. **Keep it current:** when you change one of
> these components, update its entry here. "Above" and "below" may point to a sibling
> `components-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

## Tag Components

**`TagTypeSection` and `TagTypeBadges`** (`src/components/tag/TagTypeSection/`, template fill form plan task F.3) — the tag badges of one tag type: a `SectionHeading` (a line above it unless `lineAbove={false}`), one toggle badge per tag (indented 16px per level, with connector lines), then **New Tag**. Moved from the private function of the item Tags tab (`routes/items/$id/tags.tsx`), with the same markup and classes, so the tab did not change. Add Item uses it since template fill form tasks F.9 and F.10, with "new" rows.

| Export | What |
|---|---|
| `TagTypeBadges` | draws the rows it is given and reads no data. Props: `heading` (`{ names, color, isNew? }`), `headingLevel` (2, the default, on the Tags tab; 3 in Add Item), `rows` (`{ id, names, depth, isNew? }[]`), `shownIds`, `onToggle(tagId)`, `onAddTag?()` (left out: no New Tag), `readOnly?` (badges `aria-disabled`, out of the Tab order), `saving?` (badges `aria-disabled`), `describedBy?`. Add Item draws a NEW tag type with it, because a type with no id cannot read tags |
| `TagTypeSection` | the same props, but `tagType` (a stored type) instead of `heading` and `rows`: it reads `useTagsWithDepth(tagType.id)` and adds `plannedRows` with `mergePlannedRows`. `onAddTag(typeId)` gets the type id |
| `mergePlannedRows(rows, planned)` | pure. Each planned row (`{ id, names, parentId? }`, id `template:<key>`) goes right after its parent's subtree, one level deeper. A planned row whose parent is planned too goes after that row, also when it is listed first. No parent, or a parent in neither list: the end, at the top level. Every planned row gets `isNew: true` |

- **The "new" mark** (design section 9): a row or heading with `isNew` shows the visible text `common.templateFill.newTag` ("new", 新) after its name, in a `normal-case` span, so the badge's accessible name is "Vegetarian new" (no `aria-label`; WCAG 2.5.3). A new badge names `describedBy` in `aria-describedby`; a stored badge never does.
- The Tags tab passes no `plannedRows`, so it never shows the mark.
- Tests: `TagTypeSection.test.tsx` (`useTagsWithDepth` mocked); stories `Default`, `WithSelection`, `WithPlannedRows`, `NewTagType`, `ReadOnly` (they draw `TagTypeBadges` with `mergePlannedRows`, so they need no data).

**`TagTypeMenu` and `StoredTagTypeMenu`** (`src/components/tag/TagTypeMenu/`, design B14 of
`docs/features/items/2026-12-04-template-fill-form-design.md`, owner decision 2026-12-04) — one tag
type as one row with a dropdown menu, for Add Item only. The item Tags tab keeps `TagTypeSection`.
Not to be mixed up with `TagTypeDropdown`, the tag FILTER menu of `ItemFilters` and `AddShelfDialog`.

| Export | What |
|---|---|
| `TagTypeMenu` | draws the rows it is given and reads no data. Props: `heading` (`{ names, isNew? }`), `rows` (`TagBadgeRow[]`, the same rows as the badges), `shownIds`, `onToggle(tagId)`, `describedBy?`. Add Item draws a NEW tag type with it |
| `StoredTagTypeMenu` | `tagType` and `plannedRows` instead of `heading` and `rows`: it reads the rows with `useTagTypeRows` (exported by `TagTypeSection`: `useTagsWithDepth` plus `mergePlannedRows`), so the menu and the badges draw the same rows |

- **The row**: the type name (a new type has the "new" mark after it), then a `neutral-outline`
  button. Its text is the chosen tags in menu order, joined by `common.templateFill.nameSeparator`,
  a new one as "Drinks (new)" (`items.addDialog.tagMenu.newSuffix`), or "None"
  (`items.addDialog.tagMenu.none`). The text is cut on screen (`truncate`). The button's
  accessible name is `items.addDialog.tagMenu.label`, "Category: Drinks (new)", so it always holds
  the whole list and the visible text (WCAG 2.5.3). A new type reads "Category (new): …".
- **The menu**: one `DropdownMenuCheckboxItem` per row, in tree order, indented 16px per level
  (`paddingLeft`). A press calls `onToggle` and keeps the menu open (`onSelect` calls
  `preventDefault`). A "new" row shows the visible mark "new", so its name is "Drinks new", and
  names `describedBy` (the Tags note) in `aria-describedby`. A type with no tags says
  `items.addDialog.tagMenu.empty`. `collisionPadding={16}` and `max-w-[calc(100vw-2rem)]` keep it
  on a 390px screen; `DropdownMenuContent` scrolls inside the available height.
- **The menu is modal** (Radix default): while it is open the dialog behind it is `aria-hidden`.
  A test closes it (Escape) before it queries the dialog by role, and an axe scan with it open
  scans `[role="menu"]` alone. Escape closes the menu only, not the Add Item dialog, and the
  focus goes back to the button.
- Tests `TagTypeMenu.test.tsx`; stories `Default`, `WithSelection`, `WithNewTags`, `NewTagType`,
  `LongList`, `MenuOpen`.

**`DropdownMenuSwitchItem`** (`ui/dropdown-menu.tsx`, 2027-01-02) — an on/off choice inside a menu: a Radix `CheckboxItem` (role `menuitemcheckbox`, `aria-checked` from `checked`) with the label, then an `aria-hidden` switch picture in the `Switch` colours. Its `onSelect` calls the caller's `onSelect`, then `preventDefault()`, so the menu stays open. Used by `SubLocationViewMenu`. Design rule: design guide *Patterns › List Toolbars*, *Sub-locations in the list*. Story `WithSwitchItem`; mutation run: no `preventDefault()` → the story test is red.

**`DropdownMenuCheckboxItem` passes `checked` on to Radix** (since 2026-12-04, `ui/dropdown-menu.tsx`).
Before, it read `checked` only to draw its icon, so Radix set `aria-checked="false"` on every
checkbox item: `TagTypeDropdown`, `VendorFilterDropdown` and `RecipeFilterDropdown` told a screen
reader that a chosen filter was not checked.

## Vendor Components

**`NewVendorDialog`** (`src/components/vendor/NewVendorDialog/index.ts`) — dialog for creating a new vendor (name only). Props: `open`, `onOpenChange`, `onSuccess?(vendor)`, `templateSuggestions?`. On success without `onSuccess`, navigates to the vendor detail page. Used by: vendor list page. A template pick (template fill form task F.7) works like `AddNameDialog`'s: the name fills, the fold turns on and opens, the dialog keeps the whole map (`pickedNames`), editing the name keeps the other language (T23), and the create sends `namesForCreate(name, language, pickedNames)`. **The form lock** (form lock plan task 5, 2026-12-15): the create runs through `lock.run`; while it runs the name is read only, Cancel, ✕ and Escape do nothing. Tests `NewVendorDialog.error.test.tsx`.

## Recipe Components

**`NewRecipeDialog`** (`src/components/recipe/NewRecipeDialog/index.ts`) — dialog for creating a new recipe (name only). Props: `open`, `onOpenChange`, `initialName?` (pre-fill from search term), `onSuccess?(recipe)`. On success without `onSuccess`, navigates to the recipe detail page. Syncs `initialName` via `useEffect` so callers can update it before re-opening. Used by: recipe list page, cooking page. **The form lock** (form lock plan task 5, 2026-12-15): the create runs through `lock.run`; while it runs the name is read only, Cancel, ✕ and Escape do nothing.

**`CookingControlBar`** (`src/components/recipe/CookingControlBar/CookingControlBar.tsx`) — second-row toolbar for the cooking page. Props: `allExpanded`, `onExpandAll`, `onCollapseAll`, `onCreateRecipe?(name)`. Reads/writes `?sort` (`name|recent|count`), `?dir` (`asc|desc`), `?q` directly via `Route.useSearch()` and `useNavigate()`. Row 1: sort Select, direction button, expand/collapse button, spacer, search toggle. Row 2 (conditional): a `SubrowLine`, then the search input with Create/Clear buttons; no line of its own (the page's `ListHeaderRows` draws the line under it). The no-create note under it has no line either. When Create is triggered (button click or Enter with no exact match), calls `onCreateRecipe?.(q.trim())`. A key pressed while an IME composes (`isComposing`, or `keyCode` 229) is left to the IME: it never opens New recipe and never clears the search (since 2026-12-09, `docs/global/bugs/2026-12-09-bug-cooking-ime-and-create-item-names.md`). With no `onCreateRecipe` there is no Create button (since households H5 task F.5; before, it showed a button that did nothing). The cooking page leaves it out for a household `member`. `searchVisible` is local state initialized from `!!q`. `viewMenu` (sub-locations PR W2b): a node after expand all, for `<ActiveSubLocationViewMenu />`. Row 2 order: sort, direction, search, expand all, `viewMenu` (design guide *Patterns › List Toolbars*, *The groups of row 2*).

## Card Primitives

Exported from `@/components/ui/card`.

**`CardDescription`** — supplementary text rendered as `text-sm text-foreground-muted`. Use for secondary labels and short descriptive copy.

**`CardMetadata`** — same as `CardDescription` but renders `text-xs text-foreground-muted`. Use for compact supplementary data: item counts, badge-style metadata, secondary stats. Exported from `@/components/ui/card`.

## Unit Display Components

**Units on cards and progress rows are plain trailing words, not a component.** There is no `UnitBadge` — it was deleted on 2026-08-29 (issue #257). The bordered pill's `opacity-75` composited `text-foreground-muted` down to 4.44:1 on `background-elevated` and failed WCAG AA on **every** light surface, and the token itself was innocent (8.68:1 opaque), so darkening it would have restyled the ~70 files that share it. Each of the three render sites now folds the unit into the quantity's own already-muted `text-xs text-foreground-muted` element as a trailing bare word (the look: design guide `components/card.mdx`, *Stock numbers and units*):

| Site | Renders |
| --- | --- |
| `ItemCard` | `3 / 4 pack` · `3 (+2) / 4 pack` · `750 / 1000 ml` |
| `GroupCard` | `12 / 20 pack` — the explicit `DEFAULT_PACKAGE_UNIT` from `@/types`, since group totals are genuinely pack-counted |
| `StockProgressRow` | `3 / 4 pack` (its `quantityLabel` comes from `getStockPreview`, which has always spaced the `/`). Its unit word is `packageUnit || 'pack'`, the same as the card, since 2026-11-26; before, an item with no package unit read `3 / 4 unit` here and `3 / 4 pack` on the card |

Because the unit shares one text node with the numbers, tests must query them together — `getByText('1 / 3 bunch')`, never `getByText('bunch')`. See `docs/global/bugs/2026-08-29-bug-unit-badge-contrast.md`.

**`UnitInline`** (`src/components/shared/UnitInline/`) — inline `(unit)` text for form labels. Props: `unit?: string | undefined`, `placeholder?: string` (default `"pack"`). Renders `(unit ?? placeholder)` with parentheses included. Pass `placeholder="?"` for measurement-unit labels where the unit may be unset — the `?` signals an unresolved setting to the user. Used in ItemForm.

## Dialog Layout Pattern

shadcn/ui `Dialog` uses a three-zone layout: `DialogHeader` → `DialogMain` → `DialogFooter`.

**`DialogMain`** (`src/components/ui/dialog.tsx`) — content wrapper between header and footer. Applies `mx-4 my-3`. Use for the main body of any dialog (forms, descriptions, lists).

**`DialogHeader`** — redesigned as a horizontal bar with an inline close button. Renders `flex items-center border-b border-accessory-default px-4 py-3`. The close button (`X` icon) is appended automatically via a flex spacer — do not add a separate close button.

**`DialogFooter`** — has `m-4` for consistent edge spacing.

## InfoForm Pattern

Entity form components (`TagInfoForm`, `RecipeInfoForm`, `VendorInfoForm`, `TagTypeInfoForm`) own their local state and expose a flat callback API:

- **Props**: `entity?` (initial values), `onSave(data)` (called with trimmed values on submit), `isPending?`, `onDirtyChange?(isDirty)`, plus entity-specific options (e.g. `typeReadonly?` on TagInfoForm)
- **The name field** (since catalog names PR 5, task F.2) is a `LocalizedNameField`. The form keeps the whole map, its dirty check compares the whole map (`sameNames`), and `onSave` gets the map, which the route sends in `newNames`. `TagInfoForm` takes `fold?` (default `true`); the Add Tag dialog passes `fold={false}`, so a new tag stores the typed name under the app language. `TagTypeInfoForm` passes `placeholder={t('settings.tags.tagType.namePlaceholder')}`; the other language's name wins over it
- **A template pick** (template fill form task F.6): `TagInfoForm`, `TagTypeInfoForm` and `VendorInfoForm` fill the name through `useNameTemplateFill` (*TemplateSuggestions* above), with no dialog. An edit shows "Was: …" under the name, from the saved map: `committedNames` (`TagInfoForm`), `stored` (`TagTypeInfoForm`), `rowNames(vendor)` (`VendorInfoForm`). The two create forms (Add Tag is `TagInfoForm fold={false}`, New Tag Type is `TagTypeInfoForm` with no `tagType`) show no line; a pick turns their fold on and opens it, so both names show and the create sends both (T12). Stories `AfterTemplatePick` (all three; `TagTypeInfoForm` also `CreateAfterTemplatePick`), with a `play` that types and picks.
- **State**: all field values are internal; parent never needs to track them
- **Dirty**: edit mode compares current values to initial; create mode is dirty as soon as any field is filled
- **Validation**: inline error messages (not toast), submit/Enter blocked when invalid
- **A failed save** (since 2026-11-19, `docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md`): the route catches it and shows a toast with `showSaveError` (`lib/saveError.ts`). `TagInfoForm` and `RecipeInfoForm` mark the edit as saved when Save is pressed, before the save ends, so their `onSave` may return a promise: when it rejects, the form puts the old baseline back, so the edit is unsaved again and Save is enabled. The form swallows that rejection, so the route rethrows after its toast. `VendorInfoForm` compares with the `vendor` prop instead, so its route only shows the toast and does not rethrow
- **Save from the unsaved-changes dialog** (since 2026-11-25). `TagInfoForm`, `VendorInfoForm` and `RecipeInfoForm` take two more props. `onSaveControlChange` gets a `SaveControl` (`hooks/useSaveControl.ts`): `canSave` is the same rule as Save's `disabled`, and `save()` runs the same `submit()` as Save and answers whether it worked. `onSaved` is called after a save from the form's OWN Save worked; the detail pages pass `goBack` there, so `onSave` itself no longer navigates, and a save from the dialog goes where the user pressed. `onSave` must now reject on a failure in all three (the vendor page rethrows since this change). `ItemForm` takes `onSaveControlChange` too, and its `onSubmit` may answer `Promise<boolean>`
- **`ItemForm`** (`components/item/ItemForm`) does not await `onSubmit`, and its `onSubmit` must not reject. Both callers (`routes/items/$id/index.tsx`, `routes/items/$id/stock.tsx`) catch a failed save and show `showSaveError`; they do not bump `savedAt`, so the form stays dirty
