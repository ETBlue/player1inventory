import type { TFunction } from 'i18next'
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
  /**
   * The whole heading, for a block whose heading is not "About {placeName}"
   * in every language (a cart, see `cartAboutOf`).
   */
  heading?: string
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

/**
 * The about block of a CART (one vendor at one location). `vendor` is the name
 * the page shows, `location` the stored name. The heading is its own sentence:
 * TW Mandarin says "關於在My Home的Costco購物車", which does not fit in
 * "About {name}". `placeName` still names the link list.
 */
export function cartAboutOf(
  cart: AboutRow | null | undefined,
  names: { vendor: string; location: string },
  t: TFunction,
): NoteAboutContent | undefined {
  const about = aboutOf(cart, t('notes.cartAbout', names))
  return about && { ...about, heading: t('notes.cartAboutHeading', names) }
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
