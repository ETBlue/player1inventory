import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  applyShelfFilterPicksBatch,
  type ShelfFilterPicksInput,
} from '@/db/operations'
import {
  GetItemsDocument,
  GetRecipesDocument,
  useApplyShelfFilterPicksMutation,
} from '@/generated/graphql'
import type { PantryItem, RecipeItem } from '@/types'
import { useCloudLocationId } from './useCloudLocationId'
import { useDataMode } from './useDataMode'
import { evictStockLists, stockListRefetches, toStockInput } from './useItems'

/**
 * `item` and `recipe` accept the full `PantryItem`/`RecipeItem` objects for
 * call-site convenience (`ShelfDetailView` already has them to hand from
 * rendering the row) — only `item.id` and `recipe.id` are read below. Neither
 * branch touches `item.tagIds`/`vendorIds`/`consumeAmount` or `recipe.items`:
 * both re-derive the current rows themselves (the Dexie transaction re-reads
 * them; the cloud resolver reads-then-unions server-side).
 */
export interface ApplyShelfFilterPicksVars {
  item: PantryItem
  addTagIds: string[]
  addVendorIds: string[]
  recipe?: { id: string; items: RecipeItem[] }
  /**
   * The item's new Consumable value, when the shelf's Consumable axis was
   * unmet (shelf consumable design, section 6). `false` also removes the item
   * from every recipe. Absent: the flag is not changed.
   */
  consumable?: boolean | undefined
  /**
   * Each location's numbers after "Mark as not consumable": the shape of
   * `UnitSwitchBatchInput.stockConversions`. Only with `consumable: false`;
   * both modes refuse it otherwise (C27).
   */
  stockConversions?: ShelfFilterPicksInput['stockConversions']
}

/**
 * Applies a filter shelf's per-axis picks to one item.
 *
 * LOCAL is atomic — one Dexie transaction over `[db.items, db.itemStocks, db.recipes]`
 * (`applyShelfFilterPicksBatch`), which also re-reads the rows inside the transaction,
 * so `vars.item` / `vars.recipe` are ignored on this path.
 *
 * CLOUD is also atomic — a single `applyShelfFilterPicks` mutation whose resolver does
 * both writes inside one `prisma.$transaction`, reading the current `Item` and `Recipe`
 * rows and unioning the ids server-side.
 *
 * The local `onSuccess` RETURNS its invalidations, so `mutateAsync` resolves only once
 * both refetches have landed — see the "Awaited invalidation" paragraph in
 * `hooks/CLAUDE.md`. The cloud branch awaits `refetchAfterWrite` over the same two
 * queries after the mutation: it waits for the reads too, but a failed read does not
 * reject a write that worked (the shelf filter dialog showed an inline error before). Two keys, not four: invalidation matches by PREFIX, so `['items']`
 * covers `useItems` and `useStockedItems` alike and `['recipes']` covers `['recipes', id]`.
 *
 * Since shelf consumable task B.4 a press can also set the Consumable flag and,
 * for "Mark as not consumable", convert the item's stock rows. So local mode
 * also invalidates `['itemStocks']` (the pantry and the Stock tab; `['items']`
 * does not cover it), and cloud mode, when rows were converted, evicts the two
 * stock list fields and refetches the active location's `PantryData` and the
 * mounted `ItemStocksForItem`, the same as `useApplyUnitSwitch`.
 */
export function useApplyShelfFilterPicks() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const resolveCloudLocationId = useCloudLocationId()

  const localMutation = useMutation({
    mutationFn: async (vars: ApplyShelfFilterPicksVars) => {
      await applyShelfFilterPicksBatch({
        itemId: vars.item.id,
        addTagIds: vars.addTagIds,
        addVendorIds: vars.addVendorIds,
        ...(vars.recipe ? { addRecipeId: vars.recipe.id } : {}),
        consumable: vars.consumable,
        stockConversions: vars.stockConversions,
      })
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['items'] }),
        queryClient.invalidateQueries({ queryKey: ['recipes'] }),
        queryClient.invalidateQueries({ queryKey: ['itemStocks'] }),
      ]),
  })

  const [cloudApply, { loading: cloudApplyLoading }] =
    useApplyShelfFilterPicksMutation()

  if (mode === 'cloud') {
    return {
      mutateAsync: async (vars: ApplyShelfFilterPicksVars) => {
        const conversions = vars.stockConversions ?? []
        // Resolved BEFORE the write, as `useApplyUnitSwitch` does. It only
        // names the pantry to read again; the conversions carry their own
        // location ids.
        const pantryLocationId =
          conversions.length > 0 ? await resolveCloudLocationId() : undefined
        await cloudApply({
          variables: {
            input: {
              itemId: vars.item.id,
              addTagIds: vars.addTagIds,
              addVendorIds: vars.addVendorIds,
              addRecipeId: vars.recipe?.id ?? null,
              // `null`: do not change the flag
              consumable: vars.consumable ?? null,
              ...(conversions.length > 0
                ? {
                    stockConversions: conversions.map((conversion) => ({
                      locationId: conversion.locationId,
                      quantities: toStockInput(conversion.quantities),
                    })),
                  }
                : {}),
            },
          },
          // The result is the item, never the stock rows, so the cached stock
          // lists that are not on screen are dropped and read again on mount.
          ...(conversions.length > 0
            ? { update: (cache) => evictStockLists(cache) }
            : {}),
        })
        await refetchAfterWrite([
          { query: GetItemsDocument },
          { query: GetRecipesDocument },
          // A press can add the item to a recipe, or (Mark as not
          // consumable) remove it from every recipe. `useSetItemRecipes`
          // reads the counts again for the same reason.
          'ItemCountByRecipe',
          // Only a converted item changes stock. No pantry to refetch in a
          // household with no location.
          ...(pantryLocationId === undefined
            ? []
            : stockListRefetches(pantryLocationId)),
        ])
      },
      isPending: cloudApplyLoading || isRefetching,
    }
  }

  return localMutation
}
