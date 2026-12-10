# Design: the entity switcher in the top bar

Date: 2026-12-05. Status: owner answers recorded (brainstorming log, same folder:
`2026-12-05-brainstorming-entity-switcher.md`). Plan: `2026-12-05-entity-switcher-plan.md`.
Branch: `feature/entity-switcher`, from `develop` at `7a05f8e3`. Web only. No server change,
no Dexie change, no GraphQL change. One new web dependency, `@radix-ui/react-popover` (see *Risks*; the first build also added `cmdk`, dropped by the owner the same day, see *As built* row 9).

## The problem

To look at another shelf, vendor, recipe, tag or cart, the user goes Back to the list, finds
the row and opens it. On a phone that is two taps and a scroll for each look.

## What the user gets

| Stakeholder | Want | So that |
|---|---|---|
| household owner, manager or member | the entity name in the top bar opens a list of the other entities of the same kind | they can open the next shelf, vendor, recipe, tag or cart without going back to the list |
| location viewer, household member | the same switcher, also where they can only read | switching is navigation, not a write |
| any user | Back after a switch goes to the list | many switches do not fill Back with entity pages |

Pages:

| Page | The switcher lists |
|---|---|
| Pantry › a shelf view (`/?groupBy=shelf&id=…`) | the shelves as the Pantry shelf list shows them at the active location, with **Unsorted** |
| Pantry › a vendor view | the vendors as the Pantry vendor list shows them, with **No vendor** when the list shows it |
| Pantry › a recipe view | the recipes as the Pantry recipe list shows them, with **Not added to recipe** when the list shows it |
| Shopping › a cart (`/shopping/$vendorId`) | the carts as the Shopping list shows them, in its sort and direction, with **No vendor** when the list shows it |
| Settings › a shelf, any tab | the shelves as Settings › Shelves shows them (no Unsorted: it has no page) |
| Settings › a vendor or a recipe, any tab | the rows of Settings › Vendors or Settings › Recipes, by name |
| Settings › a tag, any tab | the tags of Settings › Tags, grouped by tag type in the same order, children under their parent |

Each list has a search box at the top. Search matches every name of a row, in any language
(`rowNameIncludes`), so "milk" finds 牛奶. The current entry has a check mark.

## What the developer gets

- ONE component, `components/shared/EntitySwitcher`, for all seven pages: one look, one
  keyboard behaviour, one set of a11y rules.
- The list pages and the switchers share their order code, so they cannot drift:

  | List page | Shared code |
  |---|---|
  | Pantry shelf, vendor and recipe lists | `hooks/usePantryGroups.ts`: `usePantryShelfGroups`, `usePantryVendorGroups`, `usePantryRecipeGroups`, each returning `entries` in list order with `stockedHere`. The group views render from it |
  | Shopping list | `hooks/useShoppingCartList.ts` (`useShoppingCartList(sort, dir)`) |
  | Settings › Shelves | `settingsShelfRows` (`lib/entityListOrder.ts`) |
  | Settings › Vendors, Recipes | `sortRowsByName` (already shared) |
  | Settings › Tags | `tagListGroups` (`lib/entityListOrder.ts`) |

- The four Settings detail layouts share one leave guard, `useDetailLeaveGuard`
  (`hooks/useDetailLeaveGuard.ts`): a tab click, Back and a switch all ask first when the Info
  form has unsaved changes. Before, each layout had its own copy.
- Cost: one new dependency, and the group views now read their data through a hook.

## The component

```tsx
<h1 className="flex-1 min-w-0 …">
  <EntitySwitcher
    kind="shelf"                       // picks the texts: hint, search label, list label
    currentId={shelfId}
    currentLabel={shelfName}           // the trigger text
    groups={[{ id: 'all', entries }]}  // in list order
    onSelect={(id) => navigate({ …, replace: true })}
    nameClassName="capitalize"         // or "normal-case" for vendors
  />
</h1>
```

| Prop | Type | Meaning |
|---|---|---|
| `kind` | `'shelf' \| 'vendor' \| 'recipe' \| 'tag' \| 'cart'` | picks the i18n keys |
| `currentId` | `string` | the entry with the check mark |
| `currentLabel` | `string` | the trigger text |
| `groups` | `{ id, heading?, entries: { id, label, searchNames, depth?, nameClassName? }[] }[]` | the rows in list order. A heading only for tags (the tag type) |
| `onSelect` | `(id: string) => void` | called with the picked id. Not called for the current one |
| `nameClassName` | `string?` | `capitalize` (shelves, recipes, tags) or `normal-case` (vendors, carts) |

- The trigger is a ghost button with the name (truncated) and a chevron. On a phone it
  truncates; the popover is at most `calc(100vw - 2rem)` wide, so it fits a 320 px screen.
- The popover holds a search input (`role="combobox"`) and a listbox, built on the app's one
  combobox, `useSuggestionCombobox` (`components/shared/SuggestionList`). Arrow keys move,
  Enter picks, Esc closes. Filtering is ours, so the order never changes while typing.
- A pick closes the popover and calls `onSelect`. Focus returns to the trigger.

### Accessibility

| Topic | Rule |
|---|---|
| one `<h1>` | the button is inside the page `<h1>`. The heading text is the entity name only |
| the button's name | the entity name (WCAG 2.5.3 Label in Name). Radix adds `aria-haspopup="dialog"` and `aria-expanded` |
| the hint | "Switch to another shelf" as the button's `title` (its accessible description, and a tooltip). Not a span: any span in the button is part of the `h1`'s text |
| the popover | `role="dialog"` with an `aria-label` ("Shelves") |
| the current entry | a check mark (`aria-hidden`) at the RIGHT end of the row (since 2026-12-06; it was on the left), and a visually hidden "(current)" in the option's text |
| tag rows | since 2026-12-06 (owner request): the tag's colored pill in the tag tree, like the tag filter dropdown (`TagTypeDropdown`), with no checkbox and no count. The current tag is the filled pill, the others the `-inverse` pill. While the search box has text the tree lines are left out (a parent may be hidden), the indent stays. In light mode the pills fail `color-contrast`: the known tag palette defect (`KNOWN_TAG_PILL_CONTRAST`, `e2e/helpers/axe.ts`) |
| axe | scan the page closed, then the popover alone (a Radix portal makes a whole-page scan fail `aria-hidden-focus`; see `e2e/CLAUDE.md`) |

## History: a switch replaces

Every switch navigates with `replace: true`. The tracker (`lib/navigationHistory.ts`) then
replaces the last entry: rule R4 (same `__TSR_index`) for a new pathname, or R6 (same
pathname) for the Pantry views, which all live on `/`. So the history after Pantry list →
shelf A → (switch) shelf B is `[/?groupBy=shelf, /?groupBy=shelf&id=B]`, and Back from B finds
the list. The browser's own Back skips the replaced entry too.

| Page | Back after a switch |
|---|---|
| a Pantry view | its **Go back** is a fixed link to the Pantry list of that kind (unchanged) |
| a cart | `backTarget`: the Shopping list it came from, with its sort |
| a Settings entity page | `backTarget`: the list it came from (or the item that opened it) |

## State after a switch

| Page | Kept | Reset |
|---|---|---|
| a Pantry view | the sort (saved per view in `localStorage`, as today) | search, filters (URL), Select mode and picks (the view is keyed by its id) |
| a cart | the sort (saved, as today) | search, filters (URL), open dialogs (the page is keyed by the vendor id) |
| a Settings entity page | the tab (Info, Items, Filters); a shelf tab the new shelf does not have opens Info | the form, the Items tab's search and filters (the layout and its provider are keyed by the id) |

Unsaved changes on the Info tab: a pick opens the existing **Unsaved changes** dialog
(Cancel · Discard · Save). Discard or a good Save then switches, still with `replace`.

## i18n keys (TW texts are drafts for the owner)

| Key | EN | TW (draft) |
|---|---|---|
| `entitySwitcher.shelf.hint` | Switch to another shelf | 切換到其他貨架 |
| `entitySwitcher.shelf.search` | Search shelves | 搜尋貨架 |
| `entitySwitcher.shelf.list` | Shelves | 貨架 |
| `entitySwitcher.vendor.hint` | Switch to another vendor | 切換到其他供應商 |
| `entitySwitcher.vendor.search` | Search vendors | 搜尋供應商 |
| `entitySwitcher.vendor.list` | Vendors | 供應商 |
| `entitySwitcher.recipe.hint` | Switch to another recipe | 切換到其他食譜 |
| `entitySwitcher.recipe.search` | Search recipes | 搜尋食譜 |
| `entitySwitcher.recipe.list` | Recipes | 食譜 |
| `entitySwitcher.tag.hint` | Switch to another tag | 切換到其他標籤 |
| `entitySwitcher.tag.search` | Search tags | 搜尋標籤 |
| `entitySwitcher.tag.list` | Tags | 標籤 |
| `entitySwitcher.cart.hint` | Switch to another cart | 切換到其他購物車 |
| `entitySwitcher.cart.search` | Search carts | 搜尋購物車 |
| `entitySwitcher.cart.list` | Carts | 購物車 |
| `entitySwitcher.empty` | No match | 沒有符合的項目 |
| `entitySwitcher.current` | (current) | （目前） |

## Risks

| Risk | What we do |
|---|---|
| one new dependency (`@radix-ui/react-popover`) | the shadcn standard; 1.1.15 shares its Radix parts with the dialog and menu already here |
| a list page and its switcher drift | one shared hook or function per list; tests use fixtures whose list order differs from name order |
| the cart switcher reads the sort from the page history | when the history has no Shopping list (a cart opened from a link), it uses the cart's Back fallback order: most recent first |
| keying a page by its id remounts it | the data is cached (TanStack Query, Apollo), so no spinner; the scroll goes to the top, which is right for a new list |

## Out of scope

Item pages and location pages (not asked). The location switcher and the household switcher
stay as they are.

## As built (2026-12-05, tasks E.1–E.9)

Built on `feature/entity-switcher`, from `develop` at `7a05f8e3`. Not merged, not deployed.

| # | The design said | What was built | Why |
|---|---|---|---|
| 1 | (silent) where the row lists are built | `lib/entitySwitcherGroups.ts`: `switcherEntry`, `pantrySwitcherGroups`, `rowSwitcherGroups`, `tagSwitcherGroups` (pure) | the seven pages build their rows the same way |
| 2 | the cart reads the sort from the page history | `lib/shoppingListSort.ts`: `shoppingListSortForBack(history, current)` (through `backTarget`), `parseShoppingListSearch` (now the Shopping route's `validateSearch`), `CART_BACK_FALLBACK` | one parser for the list and the cart |
| 3 | the list height | `max-h-80` for the list, the popover at most `--radix-popover-content-available-height` | `lib/pageHeightRule.test.ts` refuses a `vh` unit outside `Layout` (the first version used `60vh`) |
| 4 | (silent) a long title on a Settings page | `LayoutInnerPages`' `h1` got `min-w-0`, and the trigger's focus outline is drawn inside (`-outline-offset-2`) | the `h1` has `truncate` (`overflow: hidden`), which would cut an outside outline |
| 5 | (silent) the vendor page title | `normal-case` on the trigger text | a bug found: the vendor page title had the `h1`'s `capitalize`, so "iHerb" showed as "IHerb" |
| 6 | Pantry Select mode resets | the three detail views are keyed by their id in `routes/index.tsx`; the cart page by its vendor id; each Settings layout provider by its id | a new id on the same route kept React state before |
| 7 | the cart page state reset | built (`key={vendorId}`), but no test pins it | listed as a known gap |
| 8 | the hint is a `hidden` span named by `aria-describedby` | the hint is the button's `title` | a `hidden` span inside the button is still part of the `h1`'s text content, so E2E `toHaveText` on the shelf view's `h1` read "Fruit ShelfSwitch to another shelf" (`shelves.spec.ts:256`). A portal to the body fixed that but broke the unmount of whole-app tests (`locationViewer.test.tsx`, "The node to be removed is not a child of this node") |
| 9 | a Radix `Popover` with a `cmdk` list (`components/ui/command.tsx`) | the search box and the list are built on `useSuggestionCombobox` (`components/shared/SuggestionList`); `cmdk` and `command.tsx` are removed | owner decision (2026-12-05): "use SuggestionList and drop cmdk". One combobox in the app instead of two; its keys and its IME handling are already tested (and used by the unit and template lists); one new library instead of two. `SuggestionList` got four optional options (`alwaysOpen`, `initialActiveIndex`, `groupLabel`, `listClassName`); its two older users leave them out and behave as before |

---

## Follow-up 2026-12-10: every page with a Back button in its top bar

Owner requests, 2026-12-10:

- "Settings > location page: add a dropdown switcher to the top bar, like the Settings > shelf page."
- "Settings > General / Members / …: add a dropdown switcher to the top bar page title too."
- "Add to the design guide: for pages with a Back button in the top bar, the user should be able to quickly switch to same-level pages by clicking the page title in the top bar."

What was built (branch `feature/title-switchers`):

| Page | Rows | Order |
|---|---|---|
| Settings › a location | the location pages the person can open (`canOpenLocationPage`): owner or manager every location, "No access" too; a member only where they hold a role | Settings › Locations, in the person's Sort by |
| Settings › General, Members, Locations, Shelves, Vendors, Recipes, Tags, Activity, on a phone | the household sidebar's pages, with its rules (no Members or Activity in local mode; Activity only with `canReadActivity`) | the sidebar's order |

- The sidebar, the mobile `/settings` accordion and the title switcher read ONE list, `HOUSEHOLD_SETTINGS_PAGES` (`apps/web/src/lib/householdSettingsPages.ts`).
- On desktop the household settings pages have no Back in their top bar, so their title stays plain text.
- Left out, with the reason in the design guide (*Patterns › Entity Switcher*, *Pages with a Back button and no switcher*): the item page (no one list of the same level; an owner question), the onboarding steps, the join page, and the desktop user panel (its Back is in the sidebar, not a top bar).
