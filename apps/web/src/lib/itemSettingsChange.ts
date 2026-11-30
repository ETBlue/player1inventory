import type { TrackedQuantities } from '@/lib/quantityUtils'
import {
  convertTrackedQuantities,
  toNonConsumableQuantities,
} from '@/lib/quantityUtils'
import type { Item, ItemStock, Location, Recipe, RecipeItem } from '@/types'
import { isConsumable } from '@/types'

// What else a change to an item's stock settings rewrites: the recipe
// amounts that hold the item, and the numbers of every location it is
// stocked in. Moved out of the Info tab (`routes/items/$id/index.tsx`) so the
// quick edit dialog can use the same rule (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.1). Pure functions: no hook, no write.

export type Adjustment = {
  recipeId: string
  recipeName: string
  oldAmount: number
  newAmount: number
}

// One location's tracked quantities before and after a unit switch. Every
// location the item is stocked in gets one, because the conversion factor
// (`amountPerPackage`) is global — see convertTrackedQuantities.
export type StockConversion = {
  locationId: string
  locationName: string
  before: TrackedQuantities
  after: TrackedQuantities
}

// The item's stock settings AFTER the change. `amountPerPackage` is the form
// value (a string while typed, `''` when empty) or a stored number.
export interface ItemSettingsNext {
  consumable: boolean
  consumeAmount: number
  targetUnit: 'package' | 'measurement'
  amountPerPackage: number | string | undefined
  packageUnit: string
}

export interface ItemSettingsPlan {
  adjustments: Adjustment[]
  conversions: StockConversion[]
  // The change turns Consumable off: opened stock is removed, not "now
  // tracking in {unit}".
  toNonConsumable: boolean
  // How many recipes the item leaves. Only consumable items can be in a
  // recipe (owner decision 2026-11-26), so turning Consumable off removes
  // the item from every recipe that holds it, in both modes. 0 says nothing.
  removedFromRecipes: number
}

type PlanItem = Pick<Item, 'id' | 'targetUnit' | 'consumeAmount' | 'consumable'>
type PlanRecipe = Pick<Recipe, 'id' | 'name' | 'items'>
type PlanStock = Pick<
  ItemStock,
  'locationId' | 'unpackedQuantity' | 'targetQuantity' | 'refillThreshold'
>
type PlanLocation = Pick<Location, 'id' | 'name'>

export function calcNewDefault(
  oldDefault: number,
  newConsumeAmount: number,
): number {
  if (oldDefault === 0) return 0
  const nearest = Math.round(oldDefault / newConsumeAmount) * newConsumeAmount
  return nearest === 0 ? newConsumeAmount : nearest
}

export function calcRecipeDefaultAfterUnitSwitch(
  oldDefault: number,
  amountPerPackage: number,
  newTargetUnit: 'measurement' | 'package',
  newConsumeAmount: number,
): number {
  if (oldDefault === 0) return 0
  const ratio =
    newTargetUnit === 'measurement'
      ? oldDefault * amountPerPackage
      : oldDefault / amountPerPackage
  const nearest = Math.round(ratio / newConsumeAmount) * newConsumeAmount
  return nearest === 0 ? newConsumeAmount : nearest
}

export function sameQuantities(
  a: TrackedQuantities,
  b: TrackedQuantities,
): boolean {
  return (
    a.unpackedQuantity === b.unpackedQuantity &&
    a.targetQuantity === b.targetQuantity &&
    a.refillThreshold === b.refillThreshold
  )
}

// A recipe's `defaultAmount` is stored in the item's own unit and snapped to
// its consume amount, so changing either invalidates it. A unit switch
// invalidates the per-location quantities for the same reason: they are all
// held in whichever unit the item is tracked in. Since v16 the factor
// (`amountPerPackage`) is global, so every location converts by the same
// factor. `packedQuantity` is never converted: it counts sealed packages,
// which are packages in either mode.
//
// `recipes` or `stocks` may still be loading (`undefined`). Then that part of
// the plan is empty. The caller must not save on such a plan (bug
// 2026-11-26, `docs/features/items/2026-11-26-bug-save-before-recipes-load.md`).
export function planItemSettingsChange({
  item,
  next,
  recipes,
  stocks,
  locations,
}: {
  item: PlanItem
  next: ItemSettingsNext
  recipes: PlanRecipe[] | undefined
  stocks: PlanStock[] | undefined
  locations: PlanLocation[] | undefined
}): ItemSettingsPlan {
  const itemId = item.id
  const oldConsumeAmount = item.consumeAmount ?? 0
  const newConsumeAmount = next.consumeAmount
  const targetUnitChanged = item.targetUnit !== next.targetUnit
  // Turning Consumable off (owner decision 2026-11-26): at EVERY location
  // opened stock is dropped, and the target and the refill threshold become
  // whole packs. Turning it on again changes no stock.
  const toNonConsumable = isConsumable(item) && !next.consumable

  // Recipes the item leaves. The write deletes the links itself (local
  // `applyUnitSwitchBatch` / `updateItem`, the server's `applyUnitSwitch` /
  // `updateItem`); this count is only for the warning.
  const removedFromRecipes = toNonConsumable
    ? (recipes ?? []).filter((r) => r.items.some((ri) => ri.itemId === itemId))
        .length
    : 0

  const buildAdjustments = (): Adjustment[] => {
    // The item leaves every recipe, so no recipe amount is adjusted.
    if (!recipes || toNonConsumable) return []
    const affectedRecipes = recipes.filter((r) =>
      r.items.some((ri) => ri.itemId === itemId),
    )
    if (targetUnitChanged) {
      const amountPerPackage = Number(next.amountPerPackage)
      if (!amountPerPackage || amountPerPackage <= 0) return []
      return affectedRecipes.flatMap((r) => {
        const ri = r.items.find((ri) => ri.itemId === itemId)
        if (!ri) return []
        const newDefault = calcRecipeDefaultAfterUnitSwitch(
          ri.defaultAmount,
          amountPerPackage,
          next.targetUnit,
          newConsumeAmount,
        )
        if (newDefault === ri.defaultAmount) return []
        return [
          {
            recipeId: r.id,
            recipeName: r.name,
            oldAmount: ri.defaultAmount,
            newAmount: newDefault,
          },
        ]
      })
    }
    // When targetUnit also changed, the unit-switch branch above already snaps
    // to newConsumeAmount, so a separate consume-amount adjustment is not needed.
    if (oldConsumeAmount !== newConsumeAmount) {
      return affectedRecipes.flatMap((r) => {
        const ri = r.items.find((ri) => ri.itemId === itemId)
        if (!ri) return []
        const newDefault = calcNewDefault(ri.defaultAmount, newConsumeAmount)
        if (newDefault === ri.defaultAmount) return []
        return [
          {
            recipeId: r.id,
            recipeName: r.name,
            oldAmount: ri.defaultAmount,
            newAmount: newDefault,
          },
        ]
      })
    }
    return []
  }

  // One entry per stocked location whose numbers actually move. Built from
  // each ItemStock row's OWN stored values, never from a form: a form holds
  // the ACTIVE location's quantities (already rescaled in its local state by
  // the toggle), which are the wrong numbers for every other row.
  const buildStockConversions = (): StockConversion[] => {
    if ((!targetUnitChanged && !toNonConsumable) || !stocks) return []
    const amountPerPackage = Number(next.amountPerPackage)
    const order = new Map(locations?.map((l, i) => [l.id, i]))
    return stocks
      .flatMap((stock) => {
        const before: TrackedQuantities = {
          unpackedQuantity: stock.unpackedQuantity,
          targetQuantity: stock.targetQuantity,
          refillThreshold: stock.refillThreshold,
        }
        // To non-consumable: the stored numbers are in the item's OLD unit
        // (`item.targetUnit`), and the switch to packages (the Info tab turns
        // "Track in measurement" off with it) is folded into the same
        // divide-by-amountPerPackage rule. Even an item already tracked in
        // packages gets a row when it holds opened stock or a fraction.
        const after = toNonConsumable
          ? toNonConsumableQuantities(before, {
              targetUnit: item.targetUnit,
              ...(amountPerPackage > 0 ? { amountPerPackage } : {}),
            })
          : convertTrackedQuantities(before, amountPerPackage, next.targetUnit)
        // No usable factor (missing / zero / negative amountPerPackage), or
        // nothing actually moves (all-zero row, 1:1 package size): leave the
        // row alone rather than list a no-op for the user to reason about.
        if (!after || sameQuantities(before, after)) return []
        return [
          {
            locationId: stock.locationId,
            locationName:
              locations?.find((l) => l.id === stock.locationId)?.name ??
              stock.locationId,
            before,
            after,
          },
        ]
      })
      .sort(
        (a, b) =>
          (order.get(a.locationId) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(b.locationId) ?? Number.MAX_SAFE_INTEGER),
      )
  }

  return {
    adjustments: buildAdjustments(),
    conversions: buildStockConversions(),
    toNonConsumable,
    removedFromRecipes,
  }
}

// Each adjusted recipe's full item list, with the new amount for this item.
// Resolved before any write: the Dexie batch must be handed finished rows
// (see applyUnitSwitchBatch on why it may not await anything of its own).
export function recipeUpdatesFor(
  plan: Pick<ItemSettingsPlan, 'adjustments'>,
  recipes: PlanRecipe[] | undefined,
  itemId: string,
): { recipeId: string; items: RecipeItem[] }[] {
  return plan.adjustments.flatMap((adj) => {
    const recipe = recipes?.find((r) => r.id === adj.recipeId)
    if (!recipe) return []
    return [
      {
        recipeId: adj.recipeId,
        items: recipe.items.map((ri) =>
          ri.itemId === itemId ? { ...ri, defaultAmount: adj.newAmount } : ri,
        ),
      },
    ]
  })
}

// The three settings the quick edit dialog can change (plan, decision 3).
export interface StockSettingsValues {
  consumable: boolean
  packageUnit: string
  consumeAmount: number
}

// The item's STORED settings, in the shape the fields show them: a missing
// package unit is `''`, a missing Consumable is on (`isConsumable`).
export function storedStockSettings(
  item: Pick<Item, 'consumable' | 'packageUnit' | 'consumeAmount'>,
): StockSettingsValues {
  return {
    consumable: isConsumable(item),
    packageUnit: item.packageUnit ?? '',
    consumeAmount: item.consumeAmount,
  }
}

// Only the settings whose local value differs from the STORED value (plan,
// decision 2). A value typed back to the original is not a change. The
// package unit is compared as typed, with no trim, the same as the Info
// tab's `buildInfoUpdates`. `{}` when nothing changed.
export function changedStockSettings(
  item: Pick<Item, 'consumable' | 'packageUnit' | 'consumeAmount'>,
  local: StockSettingsValues,
): Partial<StockSettingsValues> {
  const stored = storedStockSettings(item)
  const changed: Partial<StockSettingsValues> = {}
  if (local.consumable !== stored.consumable) {
    changed.consumable = local.consumable
  }
  if (local.packageUnit !== stored.packageUnit) {
    changed.packageUnit = local.packageUnit
  }
  if (local.consumeAmount !== stored.consumeAmount) {
    changed.consumeAmount = local.consumeAmount
  }
  return changed
}
