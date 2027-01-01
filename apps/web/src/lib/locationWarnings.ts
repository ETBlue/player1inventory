// The location warning mark, the pure part (sub-locations plan PR W3, task
// W3.4; design 4.7, N14, N15). The counts of ONE location come from the
// server (`locationWarnings`) or from Dexie (`getLocalLocationWarnings`),
// with the shared rule `locationWarningCounts` (`@p1i/types`). This file adds
// a location's sub-locations by the person's view choice, and builds the
// mark's name.

import {
  type LocationWarningCounts,
  type LocationWarningSwitches,
  NOT_CHECKED_DAYS_DEFAULT,
} from '@p1i/types'
import type { TFunction } from 'i18next'
import type { SubLocationViewChoice } from '@/lib/subLocationView'
import type { Location } from '@/types'

export const NO_WARNINGS: LocationWarningCounts = {
  expiring: 0,
  notChecked: 0,
  low: 0,
}

/** A location's switches, with the defaults for a row stored before them. */
export function locationSwitchesOf(
  location: Pick<
    Location,
    'warnExpiring' | 'warnNotChecked' | 'notCheckedDays' | 'warnLowStock'
  >,
): LocationWarningSwitches {
  return {
    warnExpiring: location.warnExpiring === true,
    warnNotChecked: location.warnNotChecked === true,
    notCheckedDays: location.notCheckedDays ?? NOT_CHECKED_DAYS_DEFAULT,
    warnLowStock: location.warnLowStock === true,
  }
}

/** Is at least one of the three switches on? */
export function hasWarningSwitch(
  location: Pick<Location, 'warnExpiring' | 'warnNotChecked' | 'warnLowStock'>,
): boolean {
  return (
    location.warnExpiring === true ||
    location.warnNotChecked === true ||
    location.warnLowStock === true
  )
}

export function warningTotal(counts: LocationWarningCounts): number {
  return counts.expiring + counts.notChecked + counts.low
}

function add(
  a: LocationWarningCounts,
  b: LocationWarningCounts,
): LocationWarningCounts {
  return {
    expiring: a.expiring + b.expiring,
    notChecked: a.notChecked + b.notChecked,
    low: a.low + b.low,
  }
}

/**
 * The counts each location's mark shows (design 4.7): its OWN counts, plus
 * the own counts of every location below it only when the person's choice
 * for THAT location is "Include sub-locations" AND "Show warnings from
 * sub-locations" (Q56, Q66). With "{name} only" the sub-locations never
 * count. A location with no own row counts 0.
 *
 * `rows` is the location list (a row's `parentId` names its parent; a parent
 * not in the list makes a top row). `choiceOf` gives one location's choice.
 */
export function shownLocationWarnings(
  rows: readonly Pick<Location, 'id' | 'parentId'>[],
  own: ReadonlyMap<string, LocationWarningCounts>,
  choiceOf: (locationId: string) => SubLocationViewChoice,
): Map<string, LocationWarningCounts> {
  const ids = new Set(rows.map((row) => row.id))
  const children = new Map<string, string[]>()
  for (const row of rows) {
    const parent = row.parentId
    if (parent && ids.has(parent)) {
      children.set(parent, [...(children.get(parent) ?? []), row.id])
    }
  }
  const below = (id: string, seen: Set<string>): LocationWarningCounts => {
    let sum = NO_WARNINGS
    for (const child of children.get(id) ?? []) {
      // A loop cannot be stored, but a broken list must not hang the page
      if (seen.has(child)) continue
      seen.add(child)
      sum = add(sum, add(own.get(child) ?? NO_WARNINGS, below(child, seen)))
    }
    return sum
  }
  const shown = new Map<string, LocationWarningCounts>()
  for (const row of rows) {
    const mine = own.get(row.id) ?? NO_WARNINGS
    const choice = choiceOf(row.id)
    const withBags =
      choice.includeSubLocations && choice.includeSubLocationWarnings
    shown.set(
      row.id,
      withBags ? add(mine, below(row.id, new Set([row.id]))) : mine,
    )
  }
  return shown
}

/**
 * The locations whose warnings feed one location's mark and its warning
 * panel, by the rule of `shownLocationWarnings`: the location first, then
 * (only with "Include sub-locations" AND "Show warnings from sub-locations")
 * every location below it, depth first in list order.
 */
export function warningPlaceIds(
  rows: readonly Pick<Location, 'id' | 'parentId'>[],
  locationId: string,
  choiceOf: (locationId: string) => SubLocationViewChoice,
): string[] {
  const choice = choiceOf(locationId)
  if (!(choice.includeSubLocations && choice.includeSubLocationWarnings))
    return [locationId]
  const ids = new Set(rows.map((row) => row.id))
  const children = new Map<string, string[]>()
  for (const row of rows) {
    const parent = row.parentId
    if (parent && ids.has(parent)) {
      children.set(parent, [...(children.get(parent) ?? []), row.id])
    }
  }
  const result = [locationId]
  const seen = new Set(result)
  const walk = (id: string) => {
    for (const child of children.get(id) ?? []) {
      // A loop cannot be stored, but a broken list must not hang the page
      if (seen.has(child)) continue
      seen.add(child)
      result.push(child)
      walk(child)
    }
  }
  walk(locationId)
  return result
}

/**
 * The mark's accessible name and tooltip, for example "Needs attention: 2
 * expiring, 1 not checked" (design 4.7, N15). Only the kinds above 0.
 */
export function warningLabel(
  t: TFunction,
  counts: LocationWarningCounts,
): string {
  const parts = [
    counts.expiring > 0
      ? t('locationWarnings.expiring', { n: counts.expiring })
      : null,
    counts.notChecked > 0
      ? t('locationWarnings.notChecked', { n: counts.notChecked })
      : null,
    counts.low > 0 ? t('locationWarnings.low', { n: counts.low }) : null,
  ].filter((part): part is string => part !== null)
  return t('locationWarnings.label', {
    parts: parts.join(t('locationWarnings.separator')),
  })
}

/** The three warnings, in the order of their marks and of the list. */
export const WARNING_KINDS = ['expiring', 'notChecked', 'low'] as const
export type WarningKind = (typeof WARNING_KINDS)[number]

/**
 * The order of the warning panel's one list (design guide *Patterns ›
 * Notes*, *The warning panel*): first the items that are expiring, then the
 * ones not checked for a while, then the low ones, each by its FIRST warning
 * in `WARNING_KINDS`; by name inside each group. Equal rows keep their input
 * order (the location first, then its sub-locations).
 */
export function orderWarningEntries<
  T extends { kinds: readonly WarningKind[] },
>(entries: readonly T[], nameOf: (entry: T) => string): T[] {
  const rank = (entry: T) => {
    const index = WARNING_KINDS.findIndex((kind) => entry.kinds.includes(kind))
    return index === -1 ? WARNING_KINDS.length : index
  }
  return entries
    .map((entry, index) => ({
      entry,
      index,
      rank: rank(entry),
      label: nameOf(entry),
    }))
    .sort(
      (a, b) =>
        a.rank - b.rank || a.label.localeCompare(b.label) || a.index - b.index,
    )
    .map(({ entry }) => entry)
}
