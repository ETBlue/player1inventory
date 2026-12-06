// The Unit filter of the item lists (design
// docs/features/items/2026-12-06-tracking-unit-filter-design.md).
//
// It keeps the items tracked in packages, or the items tracked in ONE
// measurement unit. Its goal: "Select all" after picking one choice gives a
// selection where `sameTrackingUnit` is true, so Bulk edit can show Unpacked
// (`unpackedAllowed` in lib/bulkItemEdit.ts).
//
// | Value | In the URL (`f_unit`) | Keeps |
// |---|---|---|
// | All | no param | every item |
// | Packages | `package` | `targetUnit` is `package`, or missing (read as packages, the rule of `sameTrackingUnit`) |
// | one measurement unit | `en:g\|tw:克` (`trackingUnitParam`) | the items whose unit map fits that unit (`fitsUnit`) |
//
// A measurement unit is kept as its whole name map, trimmed and lower-cased
// (`canonicalUnit`), never as the name in one language. So the URL does not
// change meaning when the app language changes.
//
// Why "fits" is stricter than `sameUnitNames`: `sameUnitNames` is not
// transitive. `{ en: 'g', tw: '克' }` and `{ en: 'g', tw: '公克' }` each agree
// with `{ en: 'g' }`, but not with each other. A filter that kept every item
// agreeing with `{ en: 'g' }` could give a list where `sameTrackingUnit` is
// false. So an item fits a unit when its map agrees with the unit
// (`sameUnitNames`), holds no language the unit lacks, and holds the unit's
// first language (its "anchor"). Two items that fit one unit then share the
// anchor and cannot differ in any language, so they always agree.

import { rowUnitNames, type UnitRow } from '@/lib/catalogNameRows'
import {
  isNameLanguage,
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  normaliseNames,
  sameUnitNames,
} from '@/types'

export type TrackingUnitFilter =
  | { kind: 'all' }
  | { kind: 'package' }
  /** `unit` is a canonical map (`canonicalUnit`): trimmed, lower-cased. */
  | { kind: 'measurement'; unit: LocalizedNames }

export const ALL_TRACKING_UNITS: TrackingUnitFilter = { kind: 'all' }

/** The fields of an item the filter reads. */
export interface TrackingUnitFilterItem extends UnitRow {
  targetUnit?: 'package' | 'measurement' | null | undefined
}

/** A unit map trimmed (`normaliseNames`) and lower-cased. */
export function canonicalUnit(
  names: LocalizedNames | null | undefined,
): LocalizedNames {
  const clean = normaliseNames(names)
  const out: LocalizedNames = {}
  for (const lang of NAME_LANGUAGES) {
    const value = clean[lang]
    if (value !== undefined) out[lang] = value.toLowerCase()
  }
  return out
}

function languagesOf(names: LocalizedNames): NameLanguage[] {
  return NAME_LANGUAGES.filter((lang) => names[lang] !== undefined)
}

/** The first language of a map in NAME_LANGUAGES order. */
function anchorOf(names: LocalizedNames): NameLanguage | undefined {
  return languagesOf(names)[0]
}

/**
 * `true` when a measurement unit map fits `unit` (see the header): it agrees
 * with `unit` (`sameUnitNames`), holds no language `unit` lacks, and holds
 * `unit`'s anchor language. An empty map fits nothing.
 */
export function fitsUnit(
  names: LocalizedNames | null | undefined,
  unit: LocalizedNames,
): boolean {
  const clean = normaliseNames(names)
  const anchor = anchorOf(unit)
  if (anchor === undefined || clean[anchor] === undefined) return false
  if (languagesOf(clean).some((lang) => unit[lang] === undefined)) return false
  return sameUnitNames(clean, unit)
}

function isPackageItem(item: TrackingUnitFilterItem): boolean {
  return (item.targetUnit ?? 'package') === 'package'
}

/** Keeps the items that match the Unit filter. All keeps every item. */
export function filterItemsByTrackingUnit<T extends TrackingUnitFilterItem>(
  items: T[],
  filter: TrackingUnitFilter,
): T[] {
  if (filter.kind === 'all') return items
  if (filter.kind === 'package') return items.filter(isPackageItem)
  return items.filter(
    (item) =>
      !isPackageItem(item) &&
      fitsUnit(rowUnitNames(item, 'measurementUnit'), filter.unit),
  )
}

/** One measurement unit the menu offers. */
export interface MeasurementUnitOption {
  /** The canonical map: the filter value. */
  unit: LocalizedNames
  /** The same unit as an item wrote it (case kept), for the label. */
  names: LocalizedNames
  /** `trackingUnitParam` of the filter: a stable key. */
  key: string
}

/**
 * The measurement units in use among `items`, one option per unit. Two items
 * share an option exactly when one map fits the other's widest form: a unit
 * written `{ en: 'g' }` on one item and `{ en: 'g', tw: '克' }` on another is
 * ONE option, `{ en: 'g', tw: '克' }`. An option is a map no other map in use
 * contains (same anchor, more languages). Items with no unit name are in no
 * option. The order is the order of first use; the menu sorts by label.
 */
export function measurementUnitOptions(
  items: readonly TrackingUnitFilterItem[],
): MeasurementUnitOption[] {
  const seen = new Map<string, MeasurementUnitOption>()
  for (const item of items) {
    if (isPackageItem(item)) continue
    const names = normaliseNames(rowUnitNames(item, 'measurementUnit'))
    const unit = canonicalUnit(names)
    if (anchorOf(unit) === undefined) continue
    const key = measurementParam(unit)
    if (!seen.has(key)) seen.set(key, { unit, names, key })
  }
  const all = [...seen.values()]
  return all.filter(
    (option) =>
      !all.some(
        (other) =>
          other.key !== option.key &&
          anchorOf(other.unit) === anchorOf(option.unit) &&
          fitsUnit(option.unit, other.unit),
      ),
  )
}

// `%`, `|` and `:` are written as `%25`, `%7C` and `%3A` inside a name, so a
// name holding them still reads back whole. Other characters stay as they
// are; URLSearchParams escapes them for the address bar.
function escapePart(value: string): string {
  return value.replace(/[%|:]/g, (c) => encodeURIComponent(c))
}

/**
 * The `f_unit` value of a filter: `package`, or the canonical map as
 * `en:g|tw:克` (languages in NAME_LANGUAGES order). `null` for All.
 */
export function trackingUnitParam(filter: TrackingUnitFilter): string | null {
  if (filter.kind === 'all') return null
  if (filter.kind === 'package') return 'package'
  return measurementParam(filter.unit)
}

function measurementParam(unit: LocalizedNames): string {
  return languagesOf(unit)
    .map((lang) => `${lang}:${escapePart(unit[lang] ?? '')}`)
    .join('|')
}

/**
 * Reads an `f_unit` value back. A missing, empty or broken value (an unknown
 * language, a part with no `:`, a blank name) reads as All.
 */
export function trackingUnitFromParam(
  value: string | null,
): TrackingUnitFilter {
  if (value === null || value === '') return ALL_TRACKING_UNITS
  if (value === 'package') return { kind: 'package' }
  const raw: Record<string, string> = {}
  for (const part of value.split('|')) {
    const colon = part.indexOf(':')
    if (colon <= 0) return ALL_TRACKING_UNITS
    const lang = part.slice(0, colon)
    if (!isNameLanguage(lang) || lang in raw) return ALL_TRACKING_UNITS
    let name: string
    try {
      name = decodeURIComponent(part.slice(colon + 1))
    } catch {
      return ALL_TRACKING_UNITS
    }
    raw[lang] = name
  }
  const unit = canonicalUnit(raw)
  if (languagesOf(unit).length !== Object.keys(raw).length) {
    return ALL_TRACKING_UNITS
  }
  return { kind: 'measurement', unit }
}
