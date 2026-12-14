import type { Link } from '@/types'

// What the household wrote about one place of the notes panel (notes
// descriptions design, P1 to P5, P9; plan PR B): its description, and for a
// vendor its links. It is not a note: it has no author, no time and no "new"
// dot, and it never fills the notes icon (P8).

export interface NoteAboutContent {
  /**
   * The place's name as the page shows it (already through `useDisplayName`
   * for a catalog row): names the link list. Not a row's `name`.
   */
  placeName: string
  description?: string | null | undefined
  links?: readonly Link[] | null | undefined
}

interface AboutRow {
  description?: string | null | undefined
  links?: readonly Link[] | null | undefined
}

/**
 * The about block of a location, vendor, shelf or recipe row, or `undefined`
 * when there is no row (a "none" group: `vendor:none`, `shelf:none`,
 * `recipe:none`, P4). `placeName` is the name the page shows (`useDisplayName()`
 * for a catalog row, as stored for a location).
 */
export function aboutOf(
  row: AboutRow | null | undefined,
  placeName: string,
): NoteAboutContent | undefined {
  if (!row) return undefined
  return {
    placeName,
    ...(row.description ? { description: row.description } : {}),
    ...(row.links && row.links.length > 0 ? { links: row.links } : {}),
  }
}

/** True when the block shows something: a description or a link (P5). */
export function hasAboutContent(about: NoteAboutContent | undefined): boolean {
  if (!about) return false
  return (
    (about.description?.trim() ?? '') !== '' || (about.links?.length ?? 0) > 0
  )
}

/**
 * The blocks of one place as a list: `about` may be one block, a list, or
 * nothing. A missing block is left out. The list keeps its order.
 */
export function aboutBlocks(
  about: NoteAboutContent | (NoteAboutContent | undefined)[] | undefined,
): NoteAboutContent[] {
  const list = Array.isArray(about) ? about : [about]
  return list.filter((b): b is NoteAboutContent => b !== undefined)
}
