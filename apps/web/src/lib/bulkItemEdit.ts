// The pure rules of bulk edit (design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, decisions B9 to
// B17; plan task B.3). No hook, no write: the dialog (task B.5) calls these,
// and they are unit tested in `bulkItemEdit.test.ts`.
//
// | Function | Decision | What |
// |---|---|---|
// | `bulkFieldState` | B9 | one field across the picked items: the same value, or Mixed |
// | `numbersEnabled` | B10, B12 | may Target, Refill and Amount per Consume be changed? |
// | `numberUnitLabel` | B10 | the unit after those three labels |
// | `wholeNumbersOnly` | B11 | Target and Refill take whole numbers only |
// | `plansForConsumableOff` | B13 | one plan per picked item that turns Consumable off |
// | `plansForConsumeAmount` | B17 | one plan per picked item whose consume amount changes |
// | `mergeRecipeUpdates` | B17 | one full item list per recipe, from every item's plan |
// | `stockConversionsFromPlans` | B14 | the conversion rows to send, with the typed numbers |
// | `bulkInput` | B9, Q4 | the save's input, with only the changed keys |
// | `bulkCanEditCatalog` | B21, B22 | show the catalog sections? |
// | `bulkLinkState` | #715 | one tag or vendor across the picked items: all, none or some |
// | `nextLinkChoice` | #715 | what a tap on a tag or vendor row does |
// | `bulkLinkChanges` | #715 | the rows to add and to remove |
// | `unpackedAllowed` | BP18 | may Unpacked show? |
// | `packedMustBeWhole` | BP19 | does Packed take whole numbers only? |
// | `packedUnitLabel` | BP18 | the unit after the Packed label |
//
// The amounts (Packed, Unpacked) come from bulk edit polish
// (docs/features/items/2026-12-05-bulk-edit-polish-design.md, BP17 to BP20).

import type {
  BulkItemSettings,
  BulkItemStock,
  BulkUpdateItemsBatchInput,
} from '@/db/operations'
import { rowUnitNames, type UnitRow } from '@/lib/catalogNameRows'
import {
  CONSUME_AMOUNT_MIN,
  type ConversionEdits,
  conversionsWithEdits,
  type ItemSettingsPlan,
  planItemSettingsChange,
  storedExpirationMode,
  unitToggleScale,
} from '@/lib/itemSettingsChange'
import type { Language } from '@/lib/language'
import { sameNames } from '@/lib/nameField'
import type {
  ExpirationMode,
  Item,
  ItemStock,
  LocalizedNames,
  Location,
  Recipe,
  RecipeItem,
} from '@/types'
import {
  displayName,
  isConsumable,
  isStockActive,
  normaliseNames,
  sameTrackingUnit,
} from '@/types'

/**
 * A picked item as the list hands it over: the item joined with its row at
 * the ACTIVE location (a `PantryItem`). Only the fields the rules read.
 */
export interface BulkItem extends UnitRow {
  id: string
  name?: string
  names?: LocalizedNames
  targetUnit: Item['targetUnit']
  consumeAmount: number
  amountPerPackage?: number | undefined
  consumable?: boolean | undefined
  expirationMode?: ExpirationMode | undefined
  estimatedDueDays?: number | undefined
  expirationThreshold?: number | undefined
  targetQuantity: number
  refillThreshold: number
  /** The row's amounts at the active location (BP17) */
  packedQuantity: number
  unpackedQuantity: number
  isActive?: boolean | undefined
  dueDate?: Date | undefined
  /** The item's tags and vendors (issue #715). Left out: none */
  tagIds?: readonly string[] | undefined
  vendorIds?: readonly string[] | undefined
}

/** The values a bulk edit can change, read from one item. */
export interface BulkFieldValues {
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number
  isActive: boolean
  consumable: boolean
  consumeAmount: number
  packageUnitNames: LocalizedNames
  expirationMode: ExpirationMode
  estimatedDueDays: number | undefined
  expirationThreshold: number | undefined
}

export type BulkField = keyof BulkFieldValues

/** One item's values, the way the fields show them. */
export function bulkFieldValues(item: BulkItem): BulkFieldValues {
  const expirationMode = storedExpirationMode({
    expirationMode: item.expirationMode,
    estimatedDueDays: item.estimatedDueDays ?? undefined,
    dueDate: item.dueDate,
  })
  return {
    targetQuantity: item.targetQuantity,
    refillThreshold: item.refillThreshold,
    packedQuantity: item.packedQuantity,
    unpackedQuantity: item.unpackedQuantity,
    isActive: isStockActive(item),
    consumable: isConsumable(item),
    consumeAmount: item.consumeAmount,
    packageUnitNames: normaliseNames(rowUnitNames(item, 'packageUnit')),
    expirationMode,
    // "Expires in" counts only in "days from purchase" mode (quick edit Q10)
    estimatedDueDays:
      expirationMode === 'days from purchase'
        ? (item.estimatedDueDays ?? undefined)
        : undefined,
    expirationThreshold: item.expirationThreshold ?? undefined,
  }
}

function sameValue<F extends BulkField>(
  field: F,
  a: BulkFieldValues[F],
  b: BulkFieldValues[F],
): boolean {
  if (field === 'packageUnitNames') {
    return sameNames(a as LocalizedNames, b as LocalizedNames)
  }
  return a === b
}

export type BulkFieldState<F extends BulkField> =
  | { kind: 'same'; value: BulkFieldValues[F] }
  | { kind: 'mixed' }

/**
 * One field across the picked items (B9): `same` with the value every item
 * holds, or `mixed`. No item: `mixed` (there is nothing to show).
 */
export function bulkFieldState<F extends BulkField>(
  items: readonly BulkItem[],
  field: F,
): BulkFieldState<F> {
  const [first, ...rest] = items.map((item) => bulkFieldValues(item)[field])
  if (first === undefined && items.length === 0) return { kind: 'mixed' }
  const value = first as BulkFieldValues[F]
  return rest.every((other) => sameValue(field, value, other))
    ? { kind: 'same', value }
    : { kind: 'mixed' }
}

/**
 * May Target, Refill and Amount per Consume be changed (B10, B12)? Only when
 * every item counts in the same kind of unit (`sameTrackingUnit`, the rule
 * the server checks too), and Consumable is not changed in this dialog.
 */
export function numbersEnabled(
  items: readonly BulkItem[],
  consumableChanged: boolean,
): boolean {
  if (consumableChanged) return false
  return sameTrackingUnit(
    items.map((item) => ({
      targetUnit: item.targetUnit,
      measurementUnitNames: rowUnitNames(item, 'measurementUnit'),
    })),
  )
}

/**
 * The unit after the three number labels (B10):
 *
 * | Items | Answer |
 * |---|---|
 * | the same shown unit name ("g", or "bag" for every item) | `{ kind: 'unit', unit }` |
 * | in packages, with different names or none | `{ kind: 'packs' }`: the dialog shows "packs" |
 * | in one measurement unit, shown differently (one has no name in this language) | `{ kind: 'none' }` |
 * | the numbers are off (`numbersEnabled` false) | `{ kind: 'none' }` |
 */
export type NumberUnit =
  | { kind: 'unit'; unit: string }
  | { kind: 'packs' }
  | { kind: 'none' }

export function numberUnitLabel(
  items: readonly BulkItem[],
  language: Language,
): NumberUnit {
  if (items.length === 0 || !numbersEnabled(items, false)) {
    return { kind: 'none' }
  }
  const inPackages = (items[0]?.targetUnit ?? 'package') === 'package'
  const field = inPackages ? 'packageUnit' : 'measurementUnit'
  const shown = items.map((item) =>
    displayName(rowUnitNames(item, field), language),
  )
  const first = shown[0] ?? ''
  if (first !== '' && shown.every((name) => name === first)) {
    return { kind: 'unit', unit: first }
  }
  return inPackages ? { kind: 'packs' } : { kind: 'none' }
}

/**
 * May Unpacked show (BP18)? Only when every picked item is consumable AND
 * tracked in one unit (`sameTrackingUnit`): Unpacked is in the tracking unit,
 * so one number for "g" and "ml" items would be wrong, and a non-consumable
 * item holds no opened stock. Otherwise the dialog hides it and says why.
 */
export function unpackedAllowed(items: readonly BulkItem[]): boolean {
  return (
    items.every((item) => isConsumable(item)) && numbersEnabled(items, false)
  )
}

/**
 * Packed takes whole numbers only when any picked item is not consumable
 * (BP19): such an item counts whole pieces. The dialog turns Packed off
 * while Consumable changes, so the next Consumable value does not count.
 */
export function packedMustBeWhole(
  items: readonly Pick<BulkItem, 'consumable'>[],
): boolean {
  return items.some((item) => !isConsumable(item))
}

/**
 * The unit after the Packed label (BP18): the package unit name every picked
 * item shows in this language, else "packs". A package is a package whatever
 * the item is tracked in, so a "g" item counts here too.
 */
export function packedUnitLabel(
  items: readonly BulkItem[],
  language: Language,
): { kind: 'unit'; unit: string } | { kind: 'packs' } {
  const shown = items.map((item) =>
    displayName(rowUnitNames(item, 'packageUnit'), language),
  )
  const first = shown[0] ?? ''
  return first !== '' && shown.every((name) => name === first)
    ? { kind: 'unit', unit: first }
    : { kind: 'packs' }
}

/**
 * Target and Refill take whole numbers only (B11) when any picked item is,
 * or will be, not consumable. `consumableNext`: the dialog's Consumable
 * value, `undefined` when it is not changed.
 */
export function wholeNumbersOnly(
  items: readonly Pick<BulkItem, 'consumable'>[],
  consumableNext: boolean | undefined,
): boolean {
  if (consumableNext === false) return true
  if (consumableNext === true) return false
  return items.some((item) => !isConsumable(item))
}

/** One picked item's change when Consumable goes off (B13). */
export interface ConsumableOffPlan {
  itemId: string
  plan: ItemSettingsPlan
  /**
   * What differs per item (the server's `perItem`): an item tracked in a
   * measurement unit moves to packages, with its consume amount divided by
   * the package size (quick edit Q3). Absent for an item in packages.
   */
  perItem?: { itemId: string; targetUnit: 'package'; consumeAmount?: number }
}

/**
 * One plan per picked item that is consumable now (B13). An item already
 * not consumable needs none. `stocksByItem` holds every location's row of
 * each item; `recipes` every recipe. Both must have loaded: the caller keeps
 * Update off until then (bug 2026-11-26).
 */
export function plansForConsumableOff({
  items,
  recipes,
  stocksByItem,
  locations,
  language,
}: {
  items: readonly BulkItem[]
  recipes: Pick<Recipe, 'id' | 'name' | 'names' | 'items'>[]
  stocksByItem: ReadonlyMap<
    string,
    Pick<
      ItemStock,
      'locationId' | 'unpackedQuantity' | 'targetQuantity' | 'refillThreshold'
    >[]
  >
  locations: Pick<Location, 'id' | 'name'>[] | undefined
  language: Language
}): ConsumableOffPlan[] {
  return items.flatMap((item) => {
    if (!isConsumable(item)) return []
    const inMeasurement = item.targetUnit === 'measurement'
    let consumeAmount = item.consumeAmount
    if (inMeasurement) {
      const scale = unitToggleScale({
        toMeasurement: false,
        amountPerPackage: item.amountPerPackage,
        hasMeasurementUnit:
          Object.keys(normaliseNames(rowUnitNames(item, 'measurementUnit')))
            .length > 0,
      })
      // Never below the smallest consume amount: the server refuses 0
      if (scale)
        consumeAmount = Math.max(scale(consumeAmount), CONSUME_AMOUNT_MIN)
    }
    const plan = planItemSettingsChange({
      item: {
        id: item.id,
        targetUnit: item.targetUnit,
        consumeAmount: item.consumeAmount,
        // A missing value means consumable; this item is consumable here
        consumable: true,
      },
      next: {
        consumable: false,
        consumeAmount,
        targetUnit: 'package',
        amountPerPackage: item.amountPerPackage,
      },
      recipes,
      stocks: stocksByItem.get(item.id) ?? [],
      locations,
      language,
    })
    const perItem = inMeasurement
      ? {
          itemId: item.id,
          targetUnit: 'package' as const,
          ...(consumeAmount !== item.consumeAmount ? { consumeAmount } : {}),
        }
      : undefined
    return [{ itemId: item.id, plan, ...(perItem ? { perItem } : {}) }]
  })
}

/**
 * One plan per picked item whose Amount per Consume changes (B17). The plan
 * holds the recipe amounts snapped to the new consume amount
 * (`calcNewDefault`, through `planItemSettingsChange`). Consumable and the
 * tracked unit do not change here: B12 turns the numbers off while
 * Consumable changes. An item that already has this consume amount gets no
 * plan. `recipes` must have loaded (the caller keeps Update off until then).
 */
export function plansForConsumeAmount({
  items,
  consumeAmount,
  recipes,
  language,
}: {
  items: readonly BulkItem[]
  consumeAmount: number
  recipes: Pick<Recipe, 'id' | 'name' | 'names' | 'items'>[]
  language: Language
}): { itemId: string; plan: ItemSettingsPlan }[] {
  return items.flatMap((item) => {
    if (item.consumeAmount === consumeAmount) return []
    const plan = planItemSettingsChange({
      item: {
        id: item.id,
        targetUnit: item.targetUnit,
        consumeAmount: item.consumeAmount,
        consumable: isConsumable(item),
      },
      next: {
        consumable: isConsumable(item),
        consumeAmount,
        targetUnit: item.targetUnit,
        amountPerPackage: item.amountPerPackage,
      },
      recipes,
      // No unit change and no Consumable change: no location row moves
      stocks: [],
      locations: undefined,
      language,
    })
    return [{ itemId: item.id, plan }]
  })
}

/**
 * The conversion rows to send when Consumable goes off (B14): every row of
 * every plan, with the whole numbers the person typed in the converted
 * amounts step (`editsByItem`: item id → the table's edits). A row keeps
 * the plan's numbers when it has no edit. No `isActive` key: the server
 * joins the `stock` keys to the row at the active location itself.
 */
export function stockConversionsFromPlans(
  plans: readonly Pick<ConsumableOffPlan, 'itemId' | 'plan'>[],
  editsByItem: Readonly<Record<string, ConversionEdits>>,
): NonNullable<BulkUpdateItemsBatchInput['stockConversions']> {
  return plans.flatMap(({ itemId, plan }) =>
    conversionsWithEdits(plan, editsByItem[itemId] ?? {}).map((c) => ({
      itemId,
      locationId: c.locationId,
      quantities: {
        unpackedQuantity: c.after.unpackedQuantity,
        targetQuantity: c.after.targetQuantity,
        refillThreshold: c.after.refillThreshold,
      },
    })),
  )
}

/**
 * One FULL item list per recipe, with the new amount of every picked item
 * the recipe holds (B17). A recipe may hold several picked items, so the
 * adjustments of all plans are put into one list; a per-item list would
 * keep only the last item's change.
 */
export function mergeRecipeUpdates(
  plans: readonly {
    itemId: string
    plan: Pick<ItemSettingsPlan, 'adjustments'>
  }[],
  recipes: readonly Pick<Recipe, 'id' | 'items'>[],
): { recipeId: string; items: RecipeItem[] }[] {
  // recipe id → (item id → new amount), in the order first met
  const changes = new Map<string, Map<string, number>>()
  for (const { itemId, plan } of plans) {
    for (const adjustment of plan.adjustments) {
      const byItem = changes.get(adjustment.recipeId) ?? new Map()
      byItem.set(itemId, adjustment.newAmount)
      changes.set(adjustment.recipeId, byItem)
    }
  }
  return [...changes].flatMap(([recipeId, byItem]) => {
    const recipe = recipes.find((r) => r.id === recipeId)
    if (!recipe) return []
    return [
      {
        recipeId,
        items: recipe.items.map((ri) => {
          const amount = byItem.get(ri.itemId)
          return amount === undefined ? ri : { ...ri, defaultAmount: amount }
        }),
      },
    ]
  })
}

/** The changed fields of the dialog. A field left out is "not changed". */
export interface BulkChanges {
  targetQuantity?: number
  refillThreshold?: number
  packedQuantity?: number
  unpackedQuantity?: number
  isActive?: boolean
  consumable?: boolean
  consumeAmount?: number
  packageUnitNames?: LocalizedNames
  expirationMode?: ExpirationMode
  /** `null`: emptied, which clears it */
  estimatedDueDays?: number | null
  /** `null`: emptied, which clears it */
  expirationThreshold?: number | null
  /** Tags and vendors to give to, or take from, every picked item (#715) */
  addTagIds?: string[]
  removeTagIds?: string[]
  addVendorIds?: string[]
  removeVendorIds?: string[]
}

/**
 * The save's input (B9, owner answer Q4): ONLY the changed keys. `stock`
 * and `locationId` are sent only when an "At {location}" field changed, the
 * settings only when a catalog field changed.
 *
 * `consumableOff`: when Consumable goes off, each plan's `perItem` and the
 * conversion rows (the plan's rows with the person's edits). `recipeUpdates`:
 * the merged lists (`mergeRecipeUpdates`); left out when empty.
 */
export function bulkInput({
  itemIds,
  changes,
  locationId,
  consumableOff,
  recipeUpdates,
}: {
  itemIds: readonly string[]
  changes: BulkChanges
  locationId?: string | undefined
  consumableOff?:
    | {
        plans: readonly Pick<ConsumableOffPlan, 'perItem'>[]
        stockConversions: BulkUpdateItemsBatchInput['stockConversions']
      }
    | undefined
  recipeUpdates?: { recipeId: string; items: RecipeItem[] }[] | undefined
}): BulkUpdateItemsBatchInput {
  const input: BulkUpdateItemsBatchInput = { itemIds: [...itemIds] }
  // B12 (review M1): while Consumable changes, Target, Refill and Amount per
  // Consume are locked, and so are Packed and Unpacked (BP19). A number typed before the change is dropped here
  // too, because the server refuses a conversion and `stock` that both set
  // Target, and `perItem` with `settings.consumeAmount`.
  const numbersLocked = changes.consumable !== undefined

  const stock: BulkItemStock = {}
  if (!numbersLocked && changes.targetQuantity !== undefined) {
    stock.targetQuantity = changes.targetQuantity
  }
  if (!numbersLocked && changes.refillThreshold !== undefined) {
    stock.refillThreshold = changes.refillThreshold
  }
  // The amounts: the server refuses them with any stock conversion (its
  // check 9), and a conversion comes only with a Consumable change.
  if (!numbersLocked && changes.packedQuantity !== undefined) {
    stock.packedQuantity = changes.packedQuantity
  }
  if (!numbersLocked && changes.unpackedQuantity !== undefined) {
    stock.unpackedQuantity = changes.unpackedQuantity
  }
  if (changes.isActive !== undefined) stock.isActive = changes.isActive
  if (Object.keys(stock).length > 0) {
    input.stock = stock
    if (locationId !== undefined) input.locationId = locationId
  }

  const settings: BulkItemSettings = {}
  if (changes.consumable !== undefined) {
    settings.consumable = changes.consumable
  }
  if (!numbersLocked && changes.consumeAmount !== undefined) {
    settings.consumeAmount = changes.consumeAmount
  }
  if (changes.packageUnitNames !== undefined) {
    // The whole map (B16, O1); an empty map clears the unit
    settings.packageUnitNames = normaliseNames(changes.packageUnitNames)
  }
  if (changes.expirationMode !== undefined) {
    settings.expirationMode = changes.expirationMode
  }
  if (changes.estimatedDueDays !== undefined) {
    settings.estimatedDueDays = changes.estimatedDueDays
  }
  if (changes.expirationThreshold !== undefined) {
    settings.expirationThreshold = changes.expirationThreshold
  }
  if (Object.keys(settings).length > 0) input.settings = settings

  if (changes.consumable === false && consumableOff) {
    const perItem = consumableOff.plans.flatMap((p) =>
      p.perItem ? [p.perItem] : [],
    )
    if (perItem.length > 0) input.perItem = perItem
    if (consumableOff.stockConversions?.length) {
      input.stockConversions = consumableOff.stockConversions
    }
  }
  if (recipeUpdates && recipeUpdates.length > 0) {
    input.recipeUpdates = recipeUpdates
  }
  // Tags and vendors (issue #715): an empty list asks for nothing, so it is
  // left out
  for (const key of LINK_KEYS) {
    const ids = changes[key]
    if (ids && ids.length > 0) input[key] = [...ids]
  }
  return input
}

const LINK_KEYS = [
  'addTagIds',
  'removeTagIds',
  'addVendorIds',
  'removeVendorIds',
] as const

/**
 * One tag or vendor across the picked items (issue #715): every item has
 * it (`all`, a tick), none has it (`none`, empty), or some have it
 * (`some`, a dash).
 */
export type BulkLinkState = 'all' | 'none' | 'some'

export function bulkLinkState(
  items: readonly BulkItem[],
  key: 'tagIds' | 'vendorIds',
  id: string,
): BulkLinkState {
  const having = items.filter((item) => (item[key] ?? []).includes(id)).length
  if (having === 0) return 'none'
  return having === items.length ? 'all' : 'some'
}

/** A tap's result: give the row to every picked item, or take it away */
export type BulkLinkChoice = 'add' | 'remove'

/**
 * What a tap on a tag or vendor row does (issue #715). `undefined` is "not
 * touched": the row stays as each item has it. A tap that brings the row
 * back to how it started is "not touched" again, so a row can always be
 * undone without a Reset button:
 *
 * | Start | Taps go through |
 * |---|---|
 * | dash (`some`) | ticked (add), empty (remove), the dash |
 * | ticked (`all`) | empty (remove), ticked |
 * | empty (`none`) | ticked (add), empty |
 */
export function nextLinkChoice(
  start: BulkLinkState,
  choice: BulkLinkChoice | undefined,
): BulkLinkChoice | undefined {
  if (start === 'all') return choice === undefined ? 'remove' : undefined
  if (start === 'none') return choice === undefined ? 'add' : undefined
  if (choice === undefined) return 'add'
  return choice === 'add' ? 'remove' : undefined
}

/**
 * The rows to add and to remove. A row no longer in `existingIds` (another
 * tab deleted it while the dialog was open) is dropped: the server refuses
 * an add of a missing row.
 */
export function bulkLinkChanges(
  choices: Readonly<Record<string, BulkLinkChoice>>,
  existingIds: readonly string[],
): { add: string[]; remove: string[] } {
  const exists = new Set(existingIds)
  const add: string[] = []
  const remove: string[] = []
  for (const [id, choice] of Object.entries(choices)) {
    if (!exists.has(id)) continue
    if (choice === 'add') add.push(id)
    else remove.push(id)
  }
  return { add, remove }
}

/**
 * Show the two catalog sections (Stock Settings, Advanced Stock Settings)?
 * Only to a person who may change the catalog (B21, B22): an owner or a
 * manager, once the role is known. Local mode: always (`permissionsFor`
 * says `canEditCatalog` and `roleKnown` there).
 */
export function bulkCanEditCatalog(permissions: {
  roleKnown: boolean
  canEditCatalog: boolean
}): boolean {
  return permissions.roleKnown && permissions.canEditCatalog
}
