# Routes: Settings shelves

> Full reference for part of `apps/web/src/routes/settings/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### The shelf list row shows a filter count

`settings/household/shelves/index.tsx`'s `SortableShelfRow` renders its `CardMetadata` as
`<type icon> N filters · M items` — the item count stays last, separated by the
muted `·` span idiom `components/shared/GroupCard/GroupCard.tsx` uses between its
own metadata segments. The texts are i18n keys: `settings.shelves.filterCount` and
`pantry.shelfCard.items`, both with plural forms.

**The filter count is selected OPTIONS, not axes.** It comes from
`countSelectedFilters()` (`lib/shelfUtils.ts`) — `tagIds.length +
vendorIds.length + recipeIds.length`, plus 1 when the shelf has a Consumable rule
(since shelf consumable task B.1, decision C22), i.e. exactly the badges the user
toggled on the Filters tab, plus the rule. It is deliberately **not** `deriveFilterAxes().length`, which
collapses every tag of one tag type into a single axis and would report 2 where
three badges are lit. A filter shelf whose `filterConfig` is absent, `{}`, or
all-empty reads 0 and still renders "0 filters" — it is still a filter shelf.
Fields are normalised with `?? []` (not destructuring defaults) because a
restored backup can carry `null` on any of the three arrays; see
`matchesFilterConfig` for the same trap.

**Selection shelves omit the count entirely.** Membership there is manual, so a
"0 filters" would be noise rather than information. The virtual "Unsorted" row is
untouched.

The pantry `ShelfList` / `GroupCard` surface is unrelated and unchanged — the
filter count lives only on the settings page row.

### Shelves list: the empty state and the Unsorted row (since 2026-12-03)

`/settings/household/shelves` shows the empty state ("No shelves yet") only when there is
no shelf AND no item, after both lists have loaded. Then the virtual **Unsorted** row would
only say "0 items", so it is left out. In every other case the Unsorted row shows last, as
before (also "0 items" when shelves exist and hold every item). For a household member the
empty state's text is the `settings.catalogReadOnly` note, so the separate note above the
list is not shown with it. Until 2026-12-03 `hasUnsorted` was always `true`, so the empty
state never showed. Bug doc: `docs/features/shelf/2026-12-03-bug-shelf-list-empty-state.md`.
Tests: `shelves/index.test.tsx` (*empty state*), `household/catalogReadOnly.test.tsx`,
`shelves/index.stories.test.tsx` (`Empty`), `household/settingsTexts.tw.test.tsx`, E2E in `e2e/tests/settings/shelves.spec.ts`.

### Shelves for a household member (cloud, households H5 task F.5)

There is no shelves `CLAUDE.md`, so the member rules are here. A household `member` gets no Add shelf, no delete and no drag handles on `/settings/household/shelves`, with the `settings.catalogReadOnly` note above the list. The shelf Info tab is read only with the `settings.catalogReadOnlyItem` note. The Items tab checkboxes are disabled. On a filter shelf's Filters tab every badge (tag, vendor, recipe) shows what is selected, is `aria-disabled`, is not in the Tab order, and a press writes nothing. The Consumable radio group shows the rule, turned off (`disabled`), and names the `settings.catalogReadOnlyItem` note above it in `aria-describedby` (since shelf consumable PR B task B.5); since task B.8 each radio names it too. While the role is unknown: design guide `patterns/permissions.mdx`, *While the role is unknown*. Tests: `routes/settings/household/catalogReadOnly.test.tsx`, `catalogDetailReadOnly.test.tsx`, `catalogItemsReadOnly.test.tsx`.

### Shelf filters tab: the draft and the top bar Save (since 2026-12-19)

Owner request 2026-12-19. Design: `docs/features/shelf/2026-12-19-shelf-filters-save-design.md`.
The Consumable choice and every badge change a draft (`useFilterConfigDraft`). Save in the shelf
layout's top bar (`TopBarSaveButton` into `useShelfLayout().saveSlot`, through
`useLayoutTabSave`) sends ONE `updateShelf` with `draft.config`. Leaving with a draft opens the
layout's `UnsavedChangesDialog`; its Save runs the same save. A failed save shows `showSaveError`
and keeps the draft. A household member gets no Save. Tests: `filters.test.tsx`,
`useFilterConfigDraft.test.ts`; E2E `e2e/tests/shelf-filter-consumable.spec.ts`.

### Shelf filters tab: the Consumable rule (shelf consumable PR B, task B.5)

Design `docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`, decisions C17 to C21.

| Part | What |
|---|---|
| Consumable section | FIRST on the tab. A `RadioGroup` (labelled by its heading) with All, Consumable and Not consumable (`itemFilters.consumable.*`), each with a count from `filterItemsByConsumable` over `useItems()`. A draft, saved with the top bar Save (since 2026-12-19; until then saved at once). All is no rule |
| Recipes while Not consumable | the note `settings.shelves.filters.recipesNeedConsumable` under the heading. Each recipe badge names it in `aria-describedby`. An unselected badge is `aria-disabled` and faded, and `toggleRecipe` refuses to ADD. A selected badge (old data) can still be pressed to remove it |
| Not consumable with recipes chosen | `ClearRecipeFiltersDialog` asks first (the recipes SHOWN in the draft). Cancel changes nothing. Confirm sets the rule and takes every recipe out, in the draft; Save then writes ONE `filterConfig` with the rule and no `recipeIds` |
| while the Save runs | every control and Save are off (the form lock, `useFormLock`, plus `updateShelf.isPending`). The badges stay in the Tab order |
| every save | `buildFilterConfig(shelf.filterConfig, patch)` (`lib/shelfUtils.ts`); the Filters tab gets it from `useFilterConfigDraft().config`. The Info tab's rename uses `buildFilterConfig(shelf.filterConfig, {})`. A hand-made copy would drop the rule, and in cloud `toGqlFilterConfig` then sends `consumable: null`, which deletes it |

`AddShelfDialog` has the same rule: a `ConsumableFilterDropdown` after the recipe dropdown, the recipe dropdown turned off (`disabled`) with the same note, and the same question. Tests: `filters.test.tsx` (*consumable rule*), `$shelfId/index.test.tsx` (the rename keeps the rule), `components/shelf/AddShelfDialog/AddShelfDialog.test.tsx`.

### Shelf filters tab: the badges work with the keyboard (since 2026-12-03)

Each tag, vendor and recipe badge is a `Badge` (a `<div>`) with `role="button"` and
`aria-pressed`. For an owner or manager it has `tabIndex={0}`, and Enter or Space press
it (`pressOnEnterOrSpace`, `lib/pressKeys.ts`), the same as the item page's badges. It
stays in the Tab order while a save runs and while it is `aria-disabled` (a Not consumable
shelf's recipes): a browser moves the focus away from an element that leaves the Tab
order, so the badge just pressed would lose it. A member's badges are not in the Tab
order. Bug doc: `docs/features/shelf/2026-12-03-bug-filter-badges-keyboard.md`. Tests:
`filters.test.tsx` (*Filters Tab keyboard*), E2E in `e2e/tests/shelf-filter-consumable.spec.ts`.

### Shelf filters tab shows global counts

`settings/household/shelves/$shelfId/filters.tsx` renders ` (N)` after every tag, vendor
and recipe badge, so the user can see how many items each filter option selects.
The counts come from the map-shaped hooks `useTagItemCounts()`,
`useVendorItemCounts()` and `useRecipeItemCounts()` (`src/hooks/CLAUDE.md`) —
per-id helpers like `getItemCountByTag` are one async query each and cannot be
called in a badge loop.

**The tag count expands descendants.** The shelf tag filter selects a tag *and
all its descendants* (`lib/shelfUtils.ts`, `getTagAndDescendantIds`), so a
direct-assignment count would report 0 for a parent tag that in fact selects a
dozen items. `useTagItemCounts()` runs the same expansion; vendors and recipes
have no hierarchy and count plain membership.

These are **per-entity** counts ("how many items carry this tag"), not a preview
of the composed filter — whose real semantics are OR-within-tag-type,
AND-between-types.
