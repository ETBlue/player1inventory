// The rows of the entity switchers (`components/shared/EntitySwitcher`), built
// from the list each switcher must copy (design
// `docs/global/navigation/2026-12-05-entity-switcher-design.md`). Pure
// functions: the caller passes the rows in list order and the name helpers.

import type {
  EntitySwitcherEntry,
  EntitySwitcherGroup,
} from '@/components/shared/EntitySwitcher'
import { type NamedRow, rowNames } from '@/lib/catalogNameRows'
import type { TagListGroup } from '@/lib/entityListOrder'

/** A row with an id and catalog names. */
export type SwitcherRow = NamedRow & { id: string }

/** One switcher row for a catalog row: its shown name, and every name for search. */
export function switcherEntry(
  row: SwitcherRow,
  displayName: (row: NamedRow) => string,
  depth?: number,
): EntitySwitcherEntry {
  return {
    id: row.id,
    label: displayName(row),
    names: rowNames(row),
    ...(depth ? { depth } : {}),
  }
}

/**
 * The switcher of a Pantry shelf, vendor or recipe view: the entries of its
 * group list (`usePantry…Groups().entries`), in that order. The unsorted
 * pseudo-group (`row: null`) gets `unsortedLabel`.
 */
export function pantrySwitcherGroups<T extends SwitcherRow>(
  entries: readonly { id: string; row: T | null }[],
  displayName: (row: NamedRow) => string,
  unsortedLabel: string,
): EntitySwitcherGroup[] {
  return [
    {
      id: 'all',
      entries: entries.map((entry) =>
        entry.row
          ? switcherEntry(entry.row, displayName)
          : { id: entry.id, label: unsortedLabel },
      ),
    },
  ]
}

/** A switcher with one group: the rows, in the order given. */
export function rowSwitcherGroups(
  rows: readonly SwitcherRow[],
  displayName: (row: NamedRow) => string,
): EntitySwitcherGroup[] {
  return [
    { id: 'all', entries: rows.map((row) => switcherEntry(row, displayName)) },
  ]
}

/**
 * The switcher of a Settings tag page: one group per tag type, as Settings ›
 * Tags groups them (`tagListGroups`), with the tag type's name as the
 * heading. A child tag is indented by its depth. Each tag carries its tag
 * type's color, so it shows as a colored pill. A type with no tag is left
 * out.
 */
export function tagSwitcherGroups(
  groups: readonly TagListGroup[],
  displayName: (row: NamedRow) => string,
): EntitySwitcherGroup[] {
  return groups
    .filter((group) => group.tags.length > 0)
    .map((group) => ({
      id: group.tagType.id,
      heading: displayName(group.tagType),
      entries: group.tags.map((tag) => ({
        ...switcherEntry(tag, displayName, tag.depth),
        color: group.tagType.color,
      })),
    }))
}
