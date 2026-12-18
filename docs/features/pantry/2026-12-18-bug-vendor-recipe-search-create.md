# Bug: no Create button in the pantry vendor and recipe views

**Date:** 2026-12-18
**Branch:** `fix/pantry-vendor-recipe-create` (from `develop` at `0c82bead8`)
**Area:** pantry group views (`VendorDetailView`, `RecipeDetailView`)

## Bug description

Owner report, 2026-12-18. On the pantry page grouped by vendor
(`/?groupBy=vendor&id=…`) or by recipe (`/?groupBy=recipe&id=…`), a search that
finds nothing shows no **Create** button in the item list toolbar. The shelf view
(`/?groupBy=shelf&id=…`), the flat pantry list and the cart page show it.

## Root cause

`ItemListToolbar` shows **Create** only when the page passes `onCreateFromSearch`.
`ShelfDetailView` passes it (from `useCreateHere()`) and mounts `NewItemDialog`.
`VendorDetailView` and `RecipeDetailView` passed neither. They were left out when search
Create moved to Add Item (`docs/features/items/2026-12-04-search-create-add-item-design.md`
lists six places; these two views were not among them). With no handler, the toolbar also
showed no "why" note for a household member.

## Fix

Both views now do what the shelf view does:

| | Vendor view | Recipe view |
|---|---|---|
| Who sees Create | `useCreateHere().canCreate` (catalog right AND location right); others see `createReadOnlyNote` | same |
| Where the item is stocked | the active location | the active location |
| What else happens | the create sends `vendorIds: [this vendor]`, like the cart page | Consumable is fixed on (design D6); after the create the item is added to the recipe with `defaultAmount: consumeAmount \|\| 1`, like the recipe's Items tab |
| "No vendor" / "not in a recipe" page | creates only, no vendor | creates only, no recipe |
| A failed follow-up write | none (one write) | `showSaveError`; the item stays created |

One trap: the recipe view's `recipe.items` hides old links to non-consumable items
(`cookingRecipe`). The follow-up appends to the STORED recipe items, so it keeps those links.

The search tail's **Add to recipe** button on the same view does the opposite: it appends to
the hidden list, so its save drops those old non-consumable items from the stored recipe.
**Owner decision (2026-12-19): this is fine.** A recipe holds only Consumable items, so a save
may drop the old ones. Do not add code to keep them.

## Tests

- `apps/web/src/components/pantry/searchCreate.test.tsx`: create from each view, the two
  "none" pages, the old links, and a failed recipe write.
- `apps/web/src/components/pantry/catalogReadOnly.test.tsx`: a member sees the note, a
  manager sees Create, on both views.
- Stories `VendorDetailViewSearchNoMatch` and the new `RecipeDetailViewSearchNoMatch`
  (`routes/index.stories.tsx`) show Create.
- E2E (`local` and `cloud`): `vendors-group.spec.ts` and `recipes-group.spec.ts`, *user can
  create an item from the … view search*.
