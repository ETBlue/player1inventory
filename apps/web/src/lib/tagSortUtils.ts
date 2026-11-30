import { compareRowsByName } from '@/lib/catalogNameRows'
import type { Language } from '@/lib/language'
import type { Tag, TagType } from '@/types'

/**
 * Sort tags by their shown names in `language` (the app language), then by
 * id (catalog names, task D.4).
 */
export function sortTagsByName(tags: Tag[], language: Language): Tag[] {
  return [...tags].sort((a, b) => compareRowsByName(a, b, language))
}

/**
 * Sort tags by the shown name of their tag type, then by their own shown
 * name. A tag whose type is missing goes to the end.
 */
export function sortTagsByTypeAndName(
  tags: Tag[],
  tagTypes: TagType[],
  language: Language,
): Tag[] {
  // Create map for O(1) typeId lookup
  const typeMap = new Map(tagTypes.map((type) => [type.id, type]))

  return [...tags].sort((a, b) => {
    const typeA = typeMap.get(a.typeId)
    const typeB = typeMap.get(b.typeId)

    // Handle missing type: sort to end
    if (!typeA && !typeB) return compareRowsByName(a, b, language)
    if (!typeA) return 1
    if (!typeB) return -1

    // Compare tag types first (two types with one name: by id), then tags
    return (
      compareRowsByName(typeA, typeB, language) ||
      compareRowsByName(a, b, language)
    )
  })
}
