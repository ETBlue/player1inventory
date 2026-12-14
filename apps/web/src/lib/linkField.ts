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
// | a Custom link with a blank title | `linkTitleError` → `'missing'`; Save is off (plan PR L2d) |
// | a blank title on a stored link | no title: `linksForSave` drops it, `sameLinks` reads it as none |
//
// **"Custom"** (plan PR L2d, owner request 2026-12-12) is NOT a stored kind.
// A link is Custom when it has a title (`title !== undefined` in the form,
// so `''` is a Custom link whose title is not typed yet). The stored `kind`
// stays as it was, so no server or schema change is needed: a vendor link
// keeps the kind the server requires, and an item link keeps its kind (or
// none, read from the host). `linkKindChoice` reads the dropdown value,
// `withLinkKind` writes a pick back.
import {
  checkLinks,
  isLinkUrl,
  LINK_KIND_REQUIRED,
  LINK_KINDS,
  LINK_TITLE_MAX_LENGTH,
  type Link,
  type LinkEntity,
  linkKindOf,
  normalizeText,
  textLength,
} from '@/types'

export type LinkFieldEntity = Extract<LinkEntity, 'item' | 'vendor' | 'cart'>

/**
 * True for the entities that use the vendor kinds (Website, Online shop, Store
 * list): a vendor and a cart (one vendor at one location). Their links must
 * store a kind. An item link may have none: it is read from the address.
 */
export function hasVendorKinds(entity: LinkFieldEntity): boolean {
  return LINK_KIND_REQUIRED[entity]
}

/** True for a link the form cannot edit: shown under "Other links" and kept. */
export function isOtherLink(link: Link, entity: LinkFieldEntity): boolean {
  if (link.kind === undefined) return hasVendorKinds(entity)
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

export type LinkTitleError = 'tooLong' | 'missing'

/**
 * The error of a link's title, or `undefined` (plan PRs L2c and L2d):
 * `'tooLong'` over 100 code points, `'missing'` for a Custom link (a title
 * field is open) whose title is blank.
 */
export function linkTitleError(link: Link): LinkTitleError | undefined {
  if (link.title === undefined) return undefined
  if (normalizeText(link.title) === null) return 'missing'
  return linkTitleLength(link.title) > LINK_TITLE_MAX_LENGTH
    ? 'tooLong'
    : undefined
}

/** The dropdown value of "Custom". Never stored: see the top of this file. */
export const CUSTOM_LINK_KIND = '__custom'

/** True for a Custom link: one with a title (plan PR L2d). */
export function isCustomLink(link: Link): boolean {
  return link.title !== undefined
}

/**
 * The value the kind dropdown shows for a link (plan PR L2d):
 *
 * | Link | Value |
 * |---|---|
 * | has a title | `CUSTOM_LINK_KIND` (also a known kind WITH a title, from L2c or the API) |
 * | a stored kind | that kind |
 * | an item link with no kind and a valid address | the kind read from the host |
 * | an item link with no kind and no valid address yet | `''`: the dropdown shows "New link" |
 */
export function linkKindChoice(link: Link, entity: LinkFieldEntity): string {
  if (isCustomLink(link)) return CUSTOM_LINK_KIND
  if (link.kind !== undefined) return link.kind
  if (hasVendorKinds(entity)) return ''
  const url = link.url.trim()
  return isLinkUrl(url) ? linkKindOf(url) : ''
}

/**
 * The link after the person picks `choice` in the kind dropdown (plan PR L2d):
 *
 * - **Custom**: the stored kind is KEPT and the title field opens (`title:
 *   ''`, or the title it had). A vendor link so keeps the kind the server
 *   needs.
 * - **A kind**: the title is REMOVED (the person left Custom). A vendor link
 *   stores the kind. An item link stores no kind when the pick is the kind
 *   the host gives, so it keeps following the address; any other pick is
 *   stored.
 */
export function withLinkKind(
  link: Link,
  choice: string,
  entity: LinkFieldEntity,
): Link {
  if (choice === CUSTOM_LINK_KIND) return { ...link, title: link.title ?? '' }
  const { title: _title, kind: _kind, ...rest } = link
  const url = link.url.trim()
  if (entity === 'item' && isLinkUrl(url) && linkKindOf(url) === choice) {
    return rest
  }
  return { ...rest, kind: choice }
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
