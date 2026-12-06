// The order of the Settings shelf and tag lists, in one place: the list
// pages render from these, and so do the entity switchers on the detail pages
// (design `docs/global/navigation/2026-12-05-entity-switcher-design.md`).
// The vendor and recipe lists use `sortRowsByName` (`lib/catalogNameRows.ts`).

import { sortRowsByName } from '@/lib/catalogNameRows'
import type { Language } from '@/lib/language'
import { sortTagsByName } from '@/lib/tagSortUtils'
import { buildDepthFirstTagList } from '@/lib/tagUtils'
import type { Tag, TagType } from '@/types'

/**
 * The rows of Settings › Shelves, in the order the shelves are given (their
 * `order`). A row with no `type` is not a user shelf and is left out. The
 * list's "Unsorted" row is not a link and is not one of these rows.
 */
export function settingsShelfRows<T extends { type?: unknown }>(
  shelves: readonly T[],
): T[] {
  return shelves.filter((s) => s.type !== undefined)
}

export interface TagListGroup {
  tagType: TagType
  /** The tags of this type, parent before its children, by name at each level. */
  tags: Array<Tag & { depth: number }>
  /** How many tags the type has. */
  tagCount: number
}

/**
 * The groups of Settings › Tags: the tag types by name, each with its tags
 * in depth-first order (a parent before its children, by name at each
 * level).
 */
export function tagListGroups(
  tagTypes: readonly TagType[],
  tags: readonly Tag[],
  language: Language,
): TagListGroup[] {
  const tagsWithDepth = buildDepthFirstTagList([...tags], language)
  return sortRowsByName([...tagTypes], language).map((tagType) => {
    const typeTags = tags.filter((tag) => tag.typeId === tagType.id)
    const typeTagsWithDepth = tagsWithDepth.filter(
      (tag) => tag.typeId === tagType.id,
    )
    return {
      tagType,
      tags:
        typeTagsWithDepth.length > 0
          ? typeTagsWithDepth
          : sortTagsByName(typeTags, language).map((tag) => ({
              ...tag,
              depth: 0,
            })),
      tagCount: typeTags.length,
    }
  })
}
