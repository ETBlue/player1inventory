// The rules of the Links field (catalog templates plan task L2.4, design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md, 5.1.2
// and 5.2). Pure functions, so `LinksField`, `ItemForm` and `VendorInfoForm`
// share them and the tests can call them alone.
//
// | Rule | Where |
// |---|---|
// | an empty row is dropped on save, no error | `linksForSave` |
// | a row that is not an `https://` link with a host, or longer than 2000 | `linkRowError` → `'invalid'`; Save is off |
// | a row with the same address as an earlier row | `linkRowError` → `'repeated'`; Save is off |
// | a kind this app does not know (a newer app wrote it), or a vendor link with no kind | `isOtherLink`: listed under "Other links", kept as it is, not checked (design 5.1.2, rule 4) |
// | at most 10 links | the Add button is off at 10 |
// | a title longer than 100 code points, after cleaning | `linkTitleError` → `'tooLong'`; Save is off (plan PR L2c) |
// | a blank title | no title: `linksForSave` drops it, `sameLinks` reads it as none |
import {
  checkLinks,
  isLinkUrl,
  LINK_KINDS,
  LINK_TITLE_MAX_LENGTH,
  type Link,
  type LinkEntity,
  normalizeText,
  textLength,
} from '@/types'

export type LinkFieldEntity = Extract<LinkEntity, 'item' | 'vendor'>

/** True for a link the form cannot edit: shown under "Other links" and kept. */
export function isOtherLink(link: Link, entity: LinkFieldEntity): boolean {
  if (link.kind === undefined) return entity === 'vendor'
  return !LINK_KINDS[entity].includes(link.kind)
}

export type LinkRowError = 'invalid' | 'repeated'

/** The error of the row at `index`, or `undefined`. An empty row has none. */
export function linkRowError(
  links: readonly Link[],
  index: number,
): LinkRowError | undefined {
  const url = links[index]?.url.trim() ?? ''
  if (url === '') return undefined
  if (!isLinkUrl(url)) return 'invalid'
  const earlier = links.slice(0, index).some((link) => link.url.trim() === url)
  return earlier ? 'repeated' : undefined
}

/**
 * The length of a link title as the server counts it: the CLEANED text
 * (`normalizeText`: trimmed, line ends made `\n`), in code points. So an
 * emoji counts 1, and a blank title counts 0.
 */
export function linkTitleLength(title: string | undefined): number {
  return textLength(normalizeText(title) ?? '')
}

export type LinkTitleError = 'tooLong'

/** The error of a link's title, or `undefined` (plan PR L2c). */
export function linkTitleError(link: Link): LinkTitleError | undefined {
  return linkTitleLength(link.title) > LINK_TITLE_MAX_LENGTH
    ? 'tooLong'
    : undefined
}

/** True when any row has an error: Save is off. */
export function linksHaveError(links: readonly Link[]): boolean {
  return links.some(
    (link, index) =>
      linkRowError(links, index) !== undefined ||
      linkTitleError(link) !== undefined,
  )
}

/**
 * True when two lists hold the same links in the same order (the dirty check).
 * The titles are compared CLEANED (plan PR L2c): a blank title, `''` and no
 * title are the same, so opening an empty title field does not turn Save on.
 */
export function sameLinks(a: readonly Link[], b: readonly Link[]): boolean {
  if (a.length !== b.length) return false
  return a.every((link, i) => {
    const other = b[i]
    return (
      other !== undefined &&
      link.url === other.url &&
      link.kind === other.kind &&
      normalizeText(link.title) === normalizeText(other.title)
    )
  })
}

/**
 * The list a Save sends: trimmed, empty rows dropped, the order kept, every
 * kind kept (an unknown one too). Rows with an error never reach here, because
 * Save is off while one is shown.
 */
export function linksForSave(
  links: readonly Link[],
  entity: LinkFieldEntity,
): Link[] {
  return checkLinks(links, { entity, keepUnknownKinds: true }).links
}
