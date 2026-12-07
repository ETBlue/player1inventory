import { decimalPlaces } from '@p1i/types'
import type { ItemNameMaps } from '@/lib/catalogNameInput'
import { rowUnitNames, shownName, type UnitRow } from '@/lib/catalogNameRows'
import type { Language } from '@/lib/language'
import { sameNames } from '@/lib/nameField'
import type { TrackedQuantities } from '@/lib/quantityUtils'
import {
  convertTrackedQuantities,
  roundToStep,
  toNonConsumableQuantities,
} from '@/lib/quantityUtils'
import type {
  ExpirationMode,
  Item,
  ItemStock,
  LocalizedNames,
  Location,
  Recipe,
  RecipeItem,
} from '@/types'
import { displayName, isConsumable, normaliseNames } from '@/types'

// What else a change to an item's stock settings rewrites: the recipe
// amounts that hold the item, and the numbers of every location it is
// stocked in. Moved out of the Info tab (`routes/items/$id/index.tsx`) so the
// quick edit dialog can use the same rule (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.1). Pure functions: no hook, no write.

export type Adjustment = {
  recipeId: string
  // The recipe's name as shown in the app language (catalog names, D.4).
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
type PlanRecipe = Pick<Recipe, 'id' | 'name' | 'names' | 'items'>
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
  // Rounded to the consume amount's own decimal places: in JavaScript
  // `Math.round(3 / 1.1) * 1.1` is 3.3000000000000003, and that noise would be
  // stored as the recipe amount.
  const nearest = roundToStep(
    Math.round(oldDefault / newConsumeAmount) * newConsumeAmount,
    newConsumeAmount,
  )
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
  // The same noise fix as `calcNewDefault`.
  const nearest = roundToStep(
    Math.round(ratio / newConsumeAmount) * newConsumeAmount,
    newConsumeAmount,
  )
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
  language,
}: {
  item: PlanItem
  next: ItemSettingsNext
  recipes: PlanRecipe[] | undefined
  stocks: PlanStock[] | undefined
  locations: PlanLocation[] | undefined
  // The app language: the recipe names of the plan are shown in it.
  language: Language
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
            recipeName: shownName(r, language),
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
            recipeName: shownName(r, language),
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

// The editable conversion table (shelf design C29, C30, C33; plan
// `docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md`, PR E).
//
// When Consumable goes off, each location's new Target and Refill are a
// round-up (`toNonConsumableQuantities`), not a choice the person made. So the
// dialogs that show the plan let the person type other whole numbers. Only a
// `toNonConsumable` plan is editable: a plain unit switch can give decimals
// in a measurement unit, and its rows stay text.
//
// The edits are kept as TEXT, by location id, because a field holds text
// while it is typed ('', '1.').
export type ConversionEdits = Record<
  string,
  { targetQuantity: string; refillThreshold: string }
>

export type ConversionEditField = 'targetQuantity' | 'refillThreshold'

// Per location, the fields whose text is not a whole number, 0 or more.
// A location with no error has no key.
export type ConversionEditErrors = Record<
  string,
  Partial<Record<ConversionEditField, 'wholeNumber'>>
>

// The suggested values (`after`) as text: what the fields show when the
// dialog opens. `{}` for a plan that is not editable.
export function editsFromPlan(
  plan: Pick<ItemSettingsPlan, 'conversions' | 'toNonConsumable'>,
): ConversionEdits {
  if (!plan.toNonConsumable) return {}
  return Object.fromEntries(
    plan.conversions.map((c) => [
      c.locationId,
      {
        targetQuantity: String(c.after.targetQuantity),
        refillThreshold: String(c.after.refillThreshold),
      },
    ]),
  )
}

// The fields after a NEW set of suggested values arrives (the plan was built
// again from fresher stock). A field the person has not changed (its text is
// still the suggestion it was seeded with) takes the new suggestion. A field
// the person changed keeps their text. A location with no field yet gets the
// suggestion; a location no longer in the plan is dropped. Shelf consumable
// design, section 6 (B.6 review).
export function reseedEdits(
  edits: ConversionEdits,
  seededFrom: ConversionEdits,
  suggested: ConversionEdits,
): ConversionEdits {
  const fields: ConversionEditField[] = ['targetQuantity', 'refillThreshold']
  return Object.fromEntries(
    Object.entries(suggested).map(([locationId, next]) => {
      const current = edits[locationId]
      const seed = seededFrom[locationId]
      if (!current) return [locationId, next]
      const merged = { ...current }
      for (const field of fields) {
        if (current[field] === seed?.[field]) merged[field] = next[field]
      }
      return [locationId, merged]
    }),
  )
}

// The number a field's text means, or `null` when it is not a whole number,
// 0 or more. `Number('')` is 0, so empty text is checked first.
function wholeNumberOf(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const n = Number(trimmed)
  return Number.isInteger(n) && n >= 0 ? n : null
}

// The edit of one row, or the suggested values when the row has none.
function editOf(c: StockConversion, edits: ConversionEdits) {
  return (
    edits[c.locationId] ?? {
      targetQuantity: String(c.after.targetQuantity),
      refillThreshold: String(c.after.refillThreshold),
    }
  )
}

// The fields that cannot be saved. `{}` for a plan that is not editable.
export function conversionEditErrors(
  plan: Pick<ItemSettingsPlan, 'conversions' | 'toNonConsumable'>,
  edits: ConversionEdits,
): ConversionEditErrors {
  if (!plan.toNonConsumable) return {}
  const errors: ConversionEditErrors = {}
  for (const c of plan.conversions) {
    const edit = editOf(c, edits)
    const rowErrors: Partial<Record<ConversionEditField, 'wholeNumber'>> = {}
    if (wholeNumberOf(edit.targetQuantity) === null) {
      rowErrors.targetQuantity = 'wholeNumber'
    }
    if (wholeNumberOf(edit.refillThreshold) === null) {
      rowErrors.refillThreshold = 'wholeNumber'
    }
    if (Object.keys(rowErrors).length > 0) errors[c.locationId] = rowErrors
  }
  return errors
}

// The conversions to send: `plan.conversions`, with each Target and Refill
// replaced by the edited number. Unpacked stays as planned (0). A row with
// no edit, or a field that is not a whole number, keeps the planned value:
// the caller turns the save off on an error (`conversionEditErrors`), so that
// fallback is never written. A plan that is not editable comes back as is.
export function conversionsWithEdits(
  plan: Pick<ItemSettingsPlan, 'conversions' | 'toNonConsumable'>,
  edits: ConversionEdits,
): StockConversion[] {
  if (!plan.toNonConsumable) return plan.conversions
  return plan.conversions.map((c) => {
    const edit = edits[c.locationId]
    if (!edit) return c
    return {
      ...c,
      after: {
        ...c.after,
        targetQuantity:
          wholeNumberOf(edit.targetQuantity) ?? c.after.targetQuantity,
        refillThreshold:
          wholeNumberOf(edit.refillThreshold) ?? c.after.refillThreshold,
      },
    }
  })
}

// The locations of the plan the person may not write (C33): a `viewer`, or
// a role the web does not know yet. Their rows are read-only, and the save is
// off before any write. A location with no conversion is not listed: its row
// does not change, so it does not block. Local mode: `canEditLocation` is
// always true, so nothing is listed.
export function lockedConversionLocations(
  plan: Pick<ItemSettingsPlan, 'conversions'>,
  canEditLocation: (locationId: string) => boolean,
): string[] {
  return plan.conversions
    .map((c) => c.locationId)
    .filter((locationId) => !canEditLocation(locationId))
}

// Whether the person's location roles are known. Cloud: `GetLocations` may
// not have answered yet, or may have failed with nothing cached; then
// `canEditLocation` is false for every location, which is not "view only".
// Local mode: always `ready`.
export type LocationRolesStatus = 'ready' | 'loading' | 'failed'

export function locationRolesStatus(locations: {
  data: unknown
  isError: boolean
}): LocationRolesStatus {
  if (locations.data !== undefined) return 'ready'
  return locations.isError ? 'failed' : 'loading'
}

// The one "may this conversion be saved?" rule of the dialogs that show an
// editable table (shelf design C29, C33): the quick edit confirm, the Info
// tab's dialog, and the shelf "Add to shelf" dialog (PR B).
//
// - `lockedLocationIds`: rows the person may not write. Each one blocks.
// - `lockedReason`: what the locked rows say. `viewOnly` once the roles are
//   known (`common.locationViewOnly`); `loading` while they load
//   (`common.loadingData`); `readFailed` when they could not be read
//   (`common.locationsReadFailed`). `null` when no row is locked.
// - `errors`: fields that are not a whole number, 0 or more. Only the rows
//   the person can edit count: a locked row and a row in
//   `readOnlyLocationIds` (shown as text by the caller) are left out.
// - `blocked`: the save button is off.
export type ConversionLockReason = 'viewOnly' | 'loading' | 'readFailed'

export interface ConversionEditState {
  lockedLocationIds: string[]
  lockedReason: ConversionLockReason | null
  errors: ConversionEditErrors
  blocked: boolean
}

export function conversionEditState(
  plan: Pick<ItemSettingsPlan, 'conversions' | 'toNonConsumable'>,
  edits: ConversionEdits,
  canEditLocation: (locationId: string) => boolean,
  {
    readOnlyLocationIds = [],
    locationRoles = 'ready',
  }: {
    readOnlyLocationIds?: readonly string[]
    locationRoles?: LocationRolesStatus
  } = {},
): ConversionEditState {
  const lockedLocationIds = lockedConversionLocations(plan, canEditLocation)
  const errors = Object.fromEntries(
    Object.entries(conversionEditErrors(plan, edits)).filter(
      ([locationId]) =>
        !lockedLocationIds.includes(locationId) &&
        !readOnlyLocationIds.includes(locationId),
    ),
  )
  const lockedReason: ConversionLockReason | null =
    lockedLocationIds.length === 0
      ? null
      : locationRoles === 'loading'
        ? 'loading'
        : locationRoles === 'failed'
          ? 'readFailed'
          : 'viewOnly'
  return {
    lockedLocationIds,
    lockedReason,
    errors,
    blocked: lockedLocationIds.length > 0 || Object.keys(errors).length > 0,
  }
}

// The key of the note a locked row shows, by `lockedReason`.
export const CONVERSION_LOCK_NOTE_KEY: Record<ConversionLockReason, string> = {
  viewOnly: 'common.locationViewOnly',
  loading: 'common.loadingData',
  readFailed: 'common.locationsReadFailed',
}

// The unit the item is counted in after a settings change, for the
// conversion line of the change summary ("Now tracking in {unit}."). A
// measurement item names its measurement unit; a package item names its
// package unit, or the default unit when that is empty, so the line never
// reads "Now tracking in ." The Info tab and the quick edit confirm both use
// it (plan task Q.7).
//
// The units are the SHOWN ones, in the app language (catalog names, D.5):
// the caller reads them with `useUnitName`, and passes the translated
// default (`defaultPackageUnit`, "pack" / 包).
export function switchedToUnitOf({
  targetUnit,
  shownMeasurementUnit,
  shownPackageUnit,
  defaultPackageUnit,
}: {
  targetUnit: 'package' | 'measurement'
  shownMeasurementUnit: string
  shownPackageUnit: string
  defaultPackageUnit: string
}): string {
  return targetUnit === 'measurement'
    ? shownMeasurementUnit
    : shownPackageUnit || defaultPackageUnit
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

// The settings the quick edit dialog can change: the three of the Info
// tab's "Stock Settings" block (plan, decision 3), and since 2026-12-04 the
// six of its "Advanced Stock Settings" block (quick edit settings UX, design
// `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`,
// decisions Q6 to Q10). The units are their MAPS of names (catalog names,
// D.5): a field edits the app language only, and the other language is kept.
//
// The three numbers that may be empty are `undefined` when empty, as the
// Info tab's `buildInfoUpdates` sends them. `estimatedDueDays` counts only
// in "days from purchase" mode (`effectiveDueDays`).
export interface StockSettingsValues {
  consumable: boolean
  packageUnitNames: LocalizedNames
  consumeAmount: number
  targetUnit: 'package' | 'measurement'
  measurementUnitNames: LocalizedNames
  amountPerPackage: number | undefined
  expirationMode: ExpirationMode
  estimatedDueDays: number | undefined
  expirationThreshold: number | undefined
}

// The stock settings fields of an item, as `storedStockSettings` reads them.
// Only the consume amount is required: an old row may miss the rest.
type StockSettingsItem = Pick<Item, 'consumeAmount'> &
  Partial<
    Pick<
      Item,
      | 'consumable'
      | 'targetUnit'
      | 'amountPerPackage'
      | 'expirationMode'
      | 'estimatedDueDays'
      | 'expirationThreshold'
    >
  > &
  UnitRow & { dueDate?: Date | undefined }

// The expiration mode of a stored item. A row from before the field was
// added has none: it is inferred from what it holds, the same rule the
// Info tab's form uses (`itemToFormValues`).
export function storedExpirationMode(item: {
  expirationMode?: ExpirationMode | undefined
  estimatedDueDays?: number | undefined
  dueDate?: Date | undefined
}): ExpirationMode {
  return (
    item.expirationMode ??
    (item.estimatedDueDays != null
      ? 'days from purchase'
      : item.dueDate
        ? 'date'
        : 'disabled')
  )
}

// The days count only in "days from purchase" mode (decision Q10): the
// Info tab sends no days in any other mode, which clears them.
function effectiveDueDays(
  mode: ExpirationMode,
  days: number | undefined,
): number | undefined {
  return mode === 'days from purchase' ? days : undefined
}

// The item's STORED settings, in the shape the fields show them: a missing
// unit map is filled from the old field (`rowUnitNames`), a missing
// Consumable is on (`isConsumable`), a missing unit is packages.
export function storedStockSettings(
  item: StockSettingsItem,
): StockSettingsValues {
  const expirationMode = storedExpirationMode(item)
  // `?? undefined`: a cloud item answers `null` for an empty number, though
  // the type says `undefined`. A `null` here would differ from the dialog's
  // `undefined`, and every Update would send it as a change (found by
  // `quickEditSettings.cloud.test.tsx`).
  return {
    consumable: isConsumable(item),
    packageUnitNames: rowUnitNames(item, 'packageUnit'),
    consumeAmount: item.consumeAmount,
    targetUnit: item.targetUnit ?? 'package',
    measurementUnitNames: rowUnitNames(item, 'measurementUnit'),
    amountPerPackage: item.amountPerPackage ?? undefined,
    expirationMode,
    estimatedDueDays: effectiveDueDays(
      expirationMode,
      item.estimatedDueDays ?? undefined,
    ),
    expirationThreshold: item.expirationThreshold ?? undefined,
  }
}

// Only the settings whose local value differs from the STORED value (plan,
// decision 2). A value typed back to the original is not a change. The
// unit maps are compared after trimming (`sameNames`), the same as the Info
// tab's form (catalog names, D.5). `{}` when nothing changed.
//
// The consume amount is compared to 12 significant figures. A value stored
// before the steps cleaned their sums can hold float noise
// (`0.30000000000000004`). `+` then `−` gives the clean `0.3`, and that must
// not count as a change. A NaN still counts as a change (NaN is never equal
// to anything), so the caller must keep an invalid value from being saved.
//
// An emptied number is a change to `undefined`, with the key PRESENT: the
// write then clears it (`settingsToItemUpdates`).
export function changedStockSettings(
  item: StockSettingsItem,
  local: StockSettingsValues,
): Partial<StockSettingsValues> {
  const stored = storedStockSettings(item)
  const changed: Partial<StockSettingsValues> = {}
  if (local.consumable !== stored.consumable) {
    changed.consumable = local.consumable
  }
  if (!sameNames(local.packageUnitNames, stored.packageUnitNames)) {
    changed.packageUnitNames = local.packageUnitNames
  }
  if (
    toTwelveFigures(local.consumeAmount) !==
    toTwelveFigures(stored.consumeAmount)
  ) {
    changed.consumeAmount = local.consumeAmount
  }
  if (local.targetUnit !== stored.targetUnit) {
    changed.targetUnit = local.targetUnit
  }
  if (!sameNames(local.measurementUnitNames, stored.measurementUnitNames)) {
    changed.measurementUnitNames = local.measurementUnitNames
  }
  if (local.amountPerPackage !== stored.amountPerPackage) {
    changed.amountPerPackage = local.amountPerPackage
  }
  if (local.expirationMode !== stored.expirationMode) {
    changed.expirationMode = local.expirationMode
  }
  const localDays = effectiveDueDays(
    local.expirationMode,
    local.estimatedDueDays,
  )
  if (localDays !== stored.estimatedDueDays) {
    changed.estimatedDueDays = localDays
  }
  if (local.expirationThreshold !== stored.expirationThreshold) {
    changed.expirationThreshold = local.expirationThreshold
  }
  return changed
}

// What moving "Track in measurement" does to the amounts held in the
// tracked unit (unpacked, target, refill, consume amount): times the
// amount per package to the measurement unit, divided by it back to
// packages, rounded to 3 places. `null` when nothing converts: no
// measurement unit, or no amount per package above 0.
//
// The one rule for the Info tab (`ItemForm`'s `handleTargetUnitChange`)
// and the quick edit dialog (quick edit settings UX, decisions Q3 and Q7).
export function unitToggleScale({
  toMeasurement,
  amountPerPackage,
  hasMeasurementUnit,
}: {
  toMeasurement: boolean
  amountPerPackage: number | string | undefined
  hasMeasurementUnit: boolean
}): ((value: number) => number) | null {
  const amount = Number(amountPerPackage)
  if (!amountPerPackage || !hasMeasurementUnit || !(amount > 0)) return null
  const factor = toMeasurement ? amount : 1 / amount
  return (value) => Math.round(value * factor * 1000) / 1000
}

// The amounts the quick edit dialog holds in the tracked unit: the three
// per-location numbers and the consume amount.
export interface TrackedAmounts extends TrackedQuantities {
  consumeAmount: number
}

// The dialog's amounts in `targetUnit`, worked out from the amounts in the
// item's STORED unit (review of the quick edit settings UX, 2026-12-04,
// decision Q15). The three per-location numbers use
// `convertTrackedQuantities`, the rule `planItemSettingsChange` uses for
// every OTHER location, so the active location gets the same numbers. The
// consume amount uses `unitToggleScale`, the Info tab's rule.
//
// - `targetUnit` is the stored unit: the stored amounts, exactly. No inverse
//   scale, so switching away and back never gives 99.999 for 100.
// - Nothing converts (no measurement unit, no package size above 0): the
//   stored amounts, unchanged. They convert as soon as both are there.
export function amountsInTrackedUnit(
  stored: TrackedAmounts,
  {
    storedUnit,
    targetUnit,
    amountPerPackage,
    hasMeasurementUnit,
  }: {
    storedUnit: 'package' | 'measurement'
    targetUnit: 'package' | 'measurement'
    amountPerPackage: number | string | undefined
    hasMeasurementUnit: boolean
  },
): TrackedAmounts {
  if (targetUnit === storedUnit) return stored
  const scale = unitToggleScale({
    toMeasurement: targetUnit === 'measurement',
    amountPerPackage,
    hasMeasurementUnit,
  })
  const tracked = scale
    ? convertTrackedQuantities(stored, Number(amountPerPackage), targetUnit)
    : null
  if (!scale || !tracked) return stored
  return { ...tracked, consumeAmount: scale(stored.consumeAmount) }
}

// The changed settings in the groups of the item form, for the quick edit
// confirm (owner request 6 of 2026-12-04, design decision Q14): each group
// is its heading key and the label keys of its CHANGED fields, in form
// order. A group with no changed field is left out.
export interface SettingsChangeGroup {
  headingKey: string
  fieldKeys: string[]
}

const SETTINGS_GROUPS: {
  headingKey: string
  fields: [keyof StockSettingsValues, string][]
}[] = [
  {
    headingKey: 'items.form.stockSettingsHeading',
    fields: [
      ['consumable', 'items.form.consumable.label'],
      ['packageUnitNames', 'items.form.packageUnit.label'],
      ['consumeAmount', 'items.form.consumeAmount.label'],
    ],
  },
  {
    headingKey: 'items.form.advancedStockSettingsHeading',
    fields: [
      ['targetUnit', 'items.form.trackInMeasurement.label'],
      ['measurementUnitNames', 'items.form.measurementUnit.label'],
      ['amountPerPackage', 'items.form.amountPerPackage.label'],
      ['expirationMode', 'items.form.expirationMode.label'],
      ['estimatedDueDays', 'items.form.estimatedDueDays.label'],
      ['expirationThreshold', 'items.form.expirationThreshold.label'],
    ],
  },
]

export function changedSettingGroups(
  updates: Partial<StockSettingsValues>,
): SettingsChangeGroup[] {
  return SETTINGS_GROUPS.flatMap(({ headingKey, fields }) => {
    // `in`, not `!== undefined`: an emptied number is a change to undefined
    const fieldKeys = fields
      .filter(([field]) => field in updates)
      .map(([, labelKey]) => labelKey)
    return fieldKeys.length > 0 ? [{ headingKey, fieldKeys }] : []
  })
}

// The 12 significant figures rule `convertTrackedQuantities` already uses.
// It removes float noise such as 0.30000000000000004 and keeps every digit a
// person can type.
function toTwelveFigures(n: number): number {
  return Number(n.toPrecision(12))
}

// The lowest consume amount: the `min` of its input. The `−` button turns off
// when a step would go below it (plan, decision 1c).
export const CONSUME_AMOUNT_MIN = 0.01

// The size of one press of the consume amount `+` / `−` (owner decision P3,
// plan decision 1c). Read from the form's CURRENT values on the Info tab, so
// the step follows "Track in measurement" and "Amount per Package" before
// Save.
//
// | The item                                             | Step              |
// |------------------------------------------------------|-------------------|
// | tracked in packages                                  | 0.1               |
// | tracked in a measurement unit, amount per package > 0 | 0.1 × that amount |
// | tracked in a measurement unit, no usable amount       | 1                 |
//
// The step is cleaned to 12 significant figures: `0.1 * 3.5` is
// 0.35000000000000003, and with that step `stepConsumeAmount` would round to
// 17 places, which removes no noise.
export function consumeAmountStep({
  targetUnit,
  amountPerPackage,
}: {
  targetUnit: 'package' | 'measurement'
  amountPerPackage: number | string | undefined
}): number {
  if (targetUnit === 'package') return 0.1
  const perPackage = Number(amountPerPackage)
  if (!Number.isFinite(perPackage) || perPackage <= 0) return 1
  return toTwelveFigures(0.1 * perPackage)
}

// One press of the consume amount stepper: `value + delta`, rounded to the
// larger of the value's and the step's decimal places. So `0.2 + 0.1` is 0.3,
// not 0.30000000000000004, and a typed `0.25` becomes 0.35, not 0.4: no
// digit of a typed value is lost (`roundToStep(n, 0.1)` would lose it).
//
// The value's places are counted after cleaning it to 12 significant
// figures, so an old stored value with noise (17 places) still gives a clean
// sum.
export function stepConsumeAmount(
  value: number,
  delta: number,
  step: number,
): number {
  const places = Math.max(
    decimalPlaces(toTwelveFigures(value)),
    decimalPlaces(step),
  )
  const factor = 10 ** places
  return Math.round((value + delta) * factor) / factor
}

// The stock values the quick edit dialog hands its caller on Update. `dueDate`
// is OPTIONAL on purpose: the key is present only when the dialog rendered the
// field (see the comment on `QuickUpdateDialogProps`).
export interface QuickUpdateStockValues {
  packedQuantity: number
  unpackedQuantity: number
  targetQuantity: number
  refillThreshold: number
  isActive: boolean
  dueDate?: Date | undefined
}

// A settings change as the quick edit dialog hands it over: only the CHANGED
// settings (`changedStockSettings`), and the plan the dialog showed in its
// confirm. The plan is kept from the moment the confirm opened, so a refetch
// cannot change what is written.
//
// `stockConversions` are the location numbers to write with the settings
// (shelf design C29, C34; plan PR E, task E.3): `plan.conversions` with the
// person's edits (`conversionsWithEdits`), and the ACTIVE location's row set
// to the numbers typed in the dialog itself, which the dialog's own stock
// write sets too.
export interface QuickUpdateSettingsChange {
  updates: Partial<StockSettingsValues>
  plan: ItemSettingsPlan
  stockConversions: StockConversion[]
}

// What the quick edit dialog needs to show and check the three stock
// settings (plan decisions 5 and 7). Built by `useQuickUpdateSave`. It lives
// here, not in the hook, so the dialog and its tests can import the type
// without the hook.
export interface QuickUpdateSettingsAccess {
  // The person may change the settings: `canEditCatalog` in cloud, always in
  // local mode. `false` while the role loads.
  canEdit: boolean
  // Show "Only a household owner or manager can change this.": the role is
  // known, and it is not owner or manager.
  showReadOnlyNote: boolean
  // Who shares the settings: every location of the household (cloud) or
  // every location on this device (local). Picks the confirm's wording.
  scope: 'household' | 'device'
  // Builds the plan of a change from the dialog's local values. `null` while
  // the recipes or the item's stock rows are not read yet: a plan made then
  // counts no recipe and no location (bug 2026-11-26).
  plan: ((next: StockSettingsValues) => ItemSettingsPlan) | null
  // A read the plan needs failed, and nothing is cached. It never fills in
  // by itself, so the dialog says why Update is off.
  readsFailed: boolean
  // The person may write this location's stock (`usePermissions()
  // .canEditLocation`; always true in local mode). A location of the plan
  // they may not write makes the confirm's row read-only and Apply off
  // (shelf design C33).
  canEditLocation: (locationId: string) => boolean
  // Whether the location roles behind `canEditLocation` are known yet
  // (`locationRolesStatus`). While not, a locked row says why instead of
  // "view only".
  locationRoles: LocationRolesStatus
  // The name of the location whose stock the dialog edits (the item's
  // `locationId`). The stock numbers' heading says "At {location} (only
  // this location)" (owner request 2026-12-06). `''` while the location
  // list is not read yet.
  locationName: string
}

// The plan rewrites more than the item: recipe amounts, other locations'
// numbers, or recipe links. Then the write must be the unit switch (one
// transaction), not a plain item update. The same rule as the Info tab's
// `handleSubmit`.
export function planRewritesMore(plan: ItemSettingsPlan): boolean {
  return (
    plan.adjustments.length > 0 ||
    plan.conversions.length > 0 ||
    plan.removedFromRecipes > 0
  )
}

// The changed settings as an item write, the Info tab's rule
// (`buildInfoUpdates` and `infoNameMaps`, catalog names D.5):
//
// - a changed unit goes in `newNames` as its trimmed map, and in
//   `updates.packageUnit` / `updates.measurementUnit` as the unit shown in
//   `language` (the mirror a local write stores; the server ignores it when
//   a map is sent);
// - an empty unit, amount, days or threshold is sent with the key present
//   and the value `undefined`: cloud sends `null` and local `updateItem`
//   clears it.
//
// `newNames` is absent when no unit changed.
export interface StockSettingsItemUpdates {
  consumable?: boolean
  packageUnit?: string | undefined
  consumeAmount?: number
  targetUnit?: 'package' | 'measurement'
  measurementUnit?: string | undefined
  amountPerPackage?: number | undefined
  expirationMode?: ExpirationMode
  estimatedDueDays?: number | undefined
  expirationThreshold?: number | undefined
}

export function settingsToItemUpdates(
  updates: Partial<StockSettingsValues>,
  language: Language,
): {
  updates: StockSettingsItemUpdates
  newNames?: ItemNameMaps
} {
  const result: StockSettingsItemUpdates = {}
  const newNames: ItemNameMaps = {}
  if (updates.consumable !== undefined) result.consumable = updates.consumable
  if (updates.packageUnitNames !== undefined) {
    const map = normaliseNames(updates.packageUnitNames)
    const shown = displayName(map, language)
    // `undefined` with the key present clears the unit.
    Object.assign(result, { packageUnit: shown ? shown : undefined })
    newNames.packageUnitNames = map
  }
  if (updates.consumeAmount !== undefined) {
    result.consumeAmount = updates.consumeAmount
  }
  if (updates.targetUnit !== undefined) result.targetUnit = updates.targetUnit
  if (updates.measurementUnitNames !== undefined) {
    const map = normaliseNames(updates.measurementUnitNames)
    const shown = displayName(map, language)
    Object.assign(result, { measurementUnit: shown ? shown : undefined })
    newNames.measurementUnitNames = map
  }
  if (updates.expirationMode !== undefined) {
    result.expirationMode = updates.expirationMode
  }
  // The three numbers: the key decides, because `undefined` means "clear".
  for (const key of [
    'amountPerPackage',
    'estimatedDueDays',
    'expirationThreshold',
  ] as const) {
    if (key in updates) Object.assign(result, { [key]: updates[key] })
  }
  return Object.keys(newNames).length > 0
    ? { updates: result, newNames }
    : { updates: result }
}
