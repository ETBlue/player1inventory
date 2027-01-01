// The one-time fill index (plan docs/features/items/2026-11-29-catalog-name-i18n-plan.md,
// *The one-time fill index (task T.5)*; design decisions D9, D14 and D20).
//
// A row written before catalog names had two languages holds one name. The
// one-time fill gives it the second language when the name is a template name.
// The names are a FROZEN copy of the template of 2026-11-29
// (`data/catalogNameFillPairs.ts`), not the live template: template v2 adds
// rows, drops stores and loads on demand (catalog templates plan PR T1a).
// Two places run that fill, and both read the lists built here:
// - the Postgres migration (PR 2, task S.2) holds a frozen copy, printed once by
//   `catalogNameFillSql()` (see apps/web/scripts/print-catalog-name-fill.ts);
// - the Dexie v23 upgrade (PR 3, task W.2) calls `fillMissingName`.
//
// Rules:
// - Whole names only, trimmed and case-insensitive (D14). "Organic Milk" is not
//   "Milk".
// - Only a missing language is set. A set language is never overwritten.
// - A name that is the same in both languages (IKEA) is one pair like any other,
//   so it gets the second language too (D9).
// - Units: TW to EN always fills, because each TW unit of the frozen copy is
//   one row. EN to TW fills only for an EN name of ONE row. "piece" (14 rows)
//   and "bunch" (2 rows) have no single TW name, so they are left out of
//   `unitsEnToTw` (D20). The LIVE table has TW names of two rows (把, and 罐
//   since "jar" became a row on 2026-12-31). The fill never reads it, and
//   `fillMissingName` fills nothing when two pairs match.

import {
  FILL_ITEMS,
  FILL_TAG_TYPES,
  FILL_TAGS,
  FILL_UNITS,
  FILL_VENDORS,
  type FrozenPair,
} from '@/data/catalogNameFillPairs'
import { type TemplateUnit, templateUnits } from '@/data/units'
import type { LocalizedNames } from '@/types'

export type FillPair = { en: string; tw: string }

export interface CatalogNameFill {
  tagTypes: FillPair[]
  tags: FillPair[]
  items: FillPair[]
  vendors: FillPair[]
  // The 44 frozen units (`FILL_UNITS`). Matched on `tw` only: its `en` repeats ("piece", "bunch").
  unitsTwToEn: FillPair[]
  // Only the units whose EN name is used by one row: 28.
  unitsEnToTw: FillPair[]
}

function key(text: string): string {
  return text.trim().toLowerCase()
}

// Code-point order, not `localeCompare`, so the printed SQL is the same on
// every machine. Ties (the shared EN unit names) go by `tw`.
function byEn(a: FillPair, b: FillPair): number {
  if (a.en !== b.en) return a.en < b.en ? -1 : 1
  if (a.tw !== b.tw) return a.tw < b.tw ? -1 : 1
  return 0
}

function pairsOf(
  rows: readonly { names: { en: string; tw: string } }[],
): FillPair[] {
  return rows.map((row) => ({ en: row.names.en, tw: row.names.tw })).sort(byEn)
}

function frozen(pairs: readonly FrozenPair[]): FillPair[] {
  return pairs.map(([en, tw]) => ({ en, tw })).sort(byEn)
}

/** Both unit lists of one unit table: TW to EN all, EN to TW only an EN name of one row */
function unitLists(units: FillPair[]): {
  twToEn: FillPair[]
  enToTw: FillPair[]
} {
  const enCount = new Map<string, number>()
  for (const unit of units) {
    enCount.set(key(unit.en), (enCount.get(key(unit.en)) ?? 0) + 1)
  }
  return {
    twToEn: units,
    enToTw: units.filter((unit) => enCount.get(key(unit.en)) === 1),
  }
}

export function catalogNameFill(): CatalogNameFill {
  const units = unitLists(frozen(FILL_UNITS))
  return {
    tagTypes: frozen(FILL_TAG_TYPES),
    tags: frozen(FILL_TAGS),
    items: frozen(FILL_ITEMS),
    vendors: frozen(FILL_VENDORS),
    unitsTwToEn: units.twToEn,
    unitsEnToTw: units.enToTw,
  }
}

/**
 * The same two unit lists, from the LIVE unit table (`data/units.ts`), for
 * the unit name proposals of the Missing names page. The one-time fill keeps
 * its frozen copy (`FILL_UNITS`).
 *
 * `twToEn` holds two pairs for a TW name of two rows: 罐 (can, jar) and 把
 * (bunch, piece). The page proposes both (`unitProposals` in
 * `lib/missingNames.ts`). EN "jar" is a row's own EN name, so it is in
 * `enToTw` and proposes 罐.
 */
export function unitNamePairs(): { twToEn: FillPair[]; enToTw: FillPair[] } {
  const { twToEn, enToTw } = unitLists(pairsOf(templateUnits))
  // An EN alias proposes the row's TW name. TW to EN keeps the row's own EN
  // name. No row has an alias now ("jar" became a row on 2026-12-31).
  const aliases: FillPair[] = templateUnits.flatMap((unit: TemplateUnit) =>
    (unit.aliases?.en ?? []).map((en) => ({ en, tw: unit.names.tw })),
  )
  return { twToEn, enToTw: [...enToTw, ...aliases].sort(byEn) }
}

function isSet(value: string | undefined): boolean {
  return value !== undefined && value.trim() !== ''
}

// Sets each language that `names` does not have yet, from the ONE pair whose
// other language equals `name` (trimmed, case-insensitive). When no pair or more
// than one pair matches, that language stays missing. So a caller that passes
// `unitsTwToEn` for a stored "piece" gets no TW name either, the same as with
// `unitsEnToTw`. Returns `names` itself when nothing changes.
export function fillMissingName(
  names: LocalizedNames,
  name: string,
  pairs: readonly FillPair[],
): LocalizedNames {
  const wanted = key(name)
  if (wanted === '') return names
  let out = names
  const directions = [
    { fill: 'tw', from: 'en' },
    { fill: 'en', from: 'tw' },
  ] as const
  for (const { fill, from } of directions) {
    if (isSet(names[fill])) continue
    const matches = pairs.filter((pair) => key(pair[from]) === wanted)
    const [only] = matches
    if (only === undefined || matches.length !== 1) continue
    out = { ...out, [fill]: only[fill] }
  }
  return out
}

function sqlString(text: string): string {
  return `'${text.replace(/'/g, "''")}'`
}

// The six lists as SQL `(VALUES …)` texts, for the migration of PR 2 (task S.2).
// Each list starts with a comment line that names it. The columns are
// `(en, tw)`, so the migration writes `… AS v(en, tw)` after each list.
// Postgres `lower()` and JS `toLowerCase()` agree on these names: they hold
// only Latin and Han text.
export function catalogNameFillSql(): string {
  const fill = catalogNameFill()
  const lists: [string, FillPair[]][] = Object.entries(fill)
  return lists
    .map(([list, pairs]) => {
      const rows = pairs
        .map((pair) => `  (${sqlString(pair.en)}, ${sqlString(pair.tw)})`)
        .join(',\n')
      return `-- ${list} (${pairs.length} rows, columns en, tw)\n(VALUES\n${rows}\n)`
    })
    .join('\n\n')
}
