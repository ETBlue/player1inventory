// Emergency packs in "Add from template" (emergency supplies addendum,
// docs/global/catalog-templates/2026-12-10-emergency-supplies-addendum.md,
// sections 4.3 and 4.4; plan PR T4, task T4.1).
//
// Pure functions only. A pack is the set of template rows whose `emergency`
// entry names the pack. The page ticks them; `planTemplateAdd` asks
// `packStockTarget` for the target of each row it stocks, so the preview
// and the write use the same numbers.
//
// The target rule (addendum 4.4):
// - a sourced amount: `perPerson × people`, or `perPersonPerDay × days ×
//   people`, rounded UP to whole packages;
// - a tool (`consumable: false`) with no amount: 1 package per bag (one for
//   the whole home stockpile);
// - any other row: 1 package per person (Q34), "set your own amount";
// - the refill level is the target, so any missing unit goes on the
//   shopping list.
// The target is stored in the item's tracking unit (`targetUnit`): packages,
// or the measurement unit (1,200 mL for two 600 mL bottles).

import type {
  CareGroup,
  EmergencyPack,
  EmergencySourceKey,
  TemplateItem,
} from '@/data/template/types'
import { topOf } from '@/types'

/** What the person typed in the pack settings */
export interface PackSettings {
  pack: EmergencyPack
  /** Whole people, at least 1 */
  people: number
  /** Home stockpile only (Q32). The go bag uses `GO_BAG_DAYS` */
  days: number
  /** "Also for" (Q36): the care groups whose rows join the pack */
  care: readonly CareGroup[]
  /** The bottle size of the home water row, in litres (Q33) */
  bottleLitres: number
}

/** The defaults of the pack settings (Q32, Q33; addendum 4.3) */
export const PACK_DEFAULTS = {
  people: 1,
  days: 7,
  bottleLitres: 2,
} as const

/**
 * The days of a go bag, for a row with a per-day amount. No go bag row has
 * one today; the sources say 1 to 3 days (M) and about 3 (N) (addendum 4.1)
 */
export const GO_BAG_DAYS = 3

/** The home water row: its bottle size comes from the pack settings (Q33) */
export const HOME_WATER_KEY = 'drinking-water-large'

/** Every care group, in the order of the pack settings */
export const CARE_GROUPS: readonly CareGroup[] = [
  'baby',
  'older-adult',
  'pet',
  'period',
]

/** The rows of a pack, care rows only when their box is on */
export function packItems(
  templateItems: readonly TemplateItem[],
  settings: Pick<PackSettings, 'pack' | 'care'>,
): TemplateItem[] {
  return templateItems.filter((item) => {
    const emergency = item.emergency
    if (!emergency || !emergency.packs[settings.pack]) return false
    return (
      emergency.care === undefined || settings.care.includes(emergency.care)
    )
  })
}

/** How one item is counted: the item's own unit setup */
export interface ItemUnits {
  targetUnit: 'package' | 'measurement'
  amountPerPackage?: number | undefined
  /**
   * True when the item's measurement unit is the one the template amount
   * is in. A household item in other units cannot take a measured amount.
   */
  sameMeasurementUnit: boolean
}

/** Why a target is what it is, for the preview line */
export type PackRule =
  | {
      kind: 'perPerson'
      amount: number
      in: 'package' | 'measurement'
      people: number
    }
  | {
      kind: 'perPersonPerDay'
      amount: number
      in: 'package' | 'measurement'
      days: number
      people: number
    }
  /** No source gives an amount (Q34): "set your own amount" */
  | { kind: 'onePerPerson'; people: number }
  /** A tool: one per bag, or one for the home */
  | { kind: 'onePerBag' }

export interface PackTarget {
  /** In the item's `targetUnit` */
  targetQuantity: number
  /** The same as the target (addendum 4.4) */
  refillThreshold: number
  /** Whole packages */
  packages: number
  rule: PackRule
  sources: EmergencySourceKey[]
}

/** Up to a whole number, without a float error making 2 into 3 */
function ceilWhole(value: number): number {
  return Math.ceil(value - 1e-9)
}

/**
 * The target of one pack row at the pack location, or `undefined` when the
 * row is not in the pack. `units` is the item's own setup: the template's
 * for a new item (`templateItemUnits`), the household item's for one it has.
 */
export function packStockTarget(
  item: TemplateItem,
  settings: PackSettings,
  units: ItemUnits,
): PackTarget | undefined {
  const emergency = item.emergency
  const amount = emergency?.packs[settings.pack]
  if (!emergency || !amount) return undefined
  const people = Math.max(1, Math.floor(settings.people))
  const days = settings.pack === 'go-bag' ? GO_BAG_DAYS : settings.days
  const perPackage =
    units.amountPerPackage !== undefined && units.amountPerPackage > 0
      ? units.amountPerPackage
      : undefined
  const result = (packages: number, rule: PackRule): PackTarget => {
    const target =
      units.targetUnit === 'measurement' && perPackage !== undefined
        ? packages * perPackage
        : packages
    return {
      targetQuantity: target,
      refillThreshold: target,
      packages,
      rule,
      sources: [...emergency.sources],
    }
  }

  const sourced = amount.perPerson ?? amount.perPersonPerDay
  if (sourced !== undefined) {
    const rule: PackRule =
      amount.perPerson !== undefined
        ? { kind: 'perPerson', amount: sourced, in: amount.in, people }
        : {
            kind: 'perPersonPerDay',
            amount: sourced,
            in: amount.in,
            days,
            people,
          }
    const total =
      rule.kind === 'perPerson' ? sourced * people : sourced * days * people
    if (amount.in === 'package') return result(ceilWhole(total), rule)
    if (units.sameMeasurementUnit && perPackage !== undefined) {
      return result(ceilWhole(total / perPackage), rule)
    }
    // A measured amount the item cannot count: the plain rule below
  }
  if (item.consumable === false) return result(1, { kind: 'onePerBag' })
  return result(people, { kind: 'onePerPerson', people })
}

/**
 * The unit setup of a NEW item made from the row: the template's, with the
 * bottle size of the pack settings on the home water row (Q33).
 */
export function templateItemUnits(
  item: TemplateItem,
  settings: Pick<PackSettings, 'pack' | 'bottleLitres'>,
): ItemUnits {
  const bottle =
    item.key === HOME_WATER_KEY &&
    settings.pack === 'home-stockpile' &&
    settings.bottleLitres > 0
      ? settings.bottleLitres
      : undefined
  return {
    targetUnit: item.targetUnit,
    amountPerPackage: bottle ?? item.amountPerPackage,
    sameMeasurementUnit: true,
  }
}

/** True when the settings can make a pack (the Next button of the form) */
export function validPackSettings(settings: PackSettings): boolean {
  const whole = (value: number) => Number.isInteger(value) && value >= 1
  if (!whole(settings.people)) return false
  if (settings.pack === 'go-bag') return true
  return whole(settings.days) && settings.bottleLitres > 0
}

/** A visible location the pack can stock at, by the name the person typed */
export interface PackLocationCandidate {
  id: string
  name: string
  /** The person may write stock there (`participant` or above in cloud) */
  canStock: boolean
  /** The parent location; absent or null for a top location */
  parentId?: string | null | undefined
}

/**
 * Where the pack stocks (T4.2): an existing location with the same name
 * (trimmed, case ignored) that the person may stock is reused, so a second
 * run with the same name creates no second location. Else a new location.
 *
 * With `parentId` (the "A new sub-location" choice, sub-locations plan
 * W4.1) only a location with that name INSIDE the parent is reused, and a
 * new one is made inside the parent.
 */
export function packLocationTarget(
  name: string,
  locations: readonly PackLocationCandidate[],
  parentId?: string,
):
  | { kind: 'existing'; id: string; name: string }
  | { kind: 'new'; name: string; parentId?: string } {
  const wanted = name.trim()
  const key = wanted.toLocaleLowerCase()
  const found = locations.find(
    (location) =>
      location.canStock &&
      (parentId === undefined || location.parentId === parentId) &&
      location.name.trim().toLocaleLowerCase() === key,
  )
  if (found) return { kind: 'existing', id: found.id, name: found.name }
  return parentId === undefined
    ? { kind: 'new', name: wanted }
    : { kind: 'new', name: wanted, parentId }
}

/**
 * The three warning switches of a location a pack makes (sub-locations
 * design, decision N9): all on, and "Not checked" keeps 180 days. A
 * location the pack only reuses keeps its own switches.
 */
export const PACK_LOCATION_WARNINGS = {
  warnExpiring: true,
  warnNotChecked: true,
  notCheckedDays: 180,
  warnLowStock: true,
} as const

/**
 * True when the "A new sub-location" choice may show (sub-locations design
 * 6; plan W4.1): the person may create a sub-location somewhere. Cloud:
 * an organizer of a top location (the server's rule for `createLocation`
 * with a parent, owner answer N1). Local mode passes no `isOrganizerAt`:
 * one person, every right, so any location will do.
 */
export function canMakePackSubLocation(
  rows: readonly { id: string; parentId?: string | null | undefined }[],
  isOrganizerAt?: (topId: string) => boolean,
): boolean {
  if (!isOrganizerAt) return rows.length > 0
  return rows.some(
    (row) => topOf(rows, row.id) === row.id && isOrganizerAt(row.id),
  )
}

/**
 * The parent the choice starts with: the active location when it can take
 * one more level, else the first that can, else `null` (none can).
 */
export function defaultPackParent(
  targets: readonly { id: string | null; status: string }[],
  activeId: string | undefined,
): string | null {
  const ok = targets.filter(
    (target): target is { id: string; status: string } =>
      target.id !== null && target.status === 'ok',
  )
  return (ok.find((target) => target.id === activeId) ?? ok[0])?.id ?? null
}
