// Links in the local writers (catalog templates plan task L2.2, design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md, 5.1.2,
// 5.2 and 5.3 step S2). The local twin of the server's `linksForWrite` and
// `itemLinksForWrite` (`apps/server/src/lib/links.ts`). The pure rules are in
// `@p1i/types` (`checkLinks`, `firstWikidataUrl`, `linksWithWikidataUrl`), so
// both modes store the same list.
//
// | The write sends | `links` | the item mirror `wikidataUrl` |
// |---|---|---|
// | no `links` key, or `null` | kept | kept |
// | a list | the checked list; `[]` clears | the first link whose kind (given or read) is `wikidata`; none deletes the key |
// | a list with a broken link | throws `LinksInvalidError` with the server's reason; nothing is written | – |
// | items only: `wikidataUrl` and no list (an old caller) | the stored list with its Wikidata links replaced | as sent; blank deletes the key |
//
// ONE difference from the server, on purpose (design 5.1.2, rule 4): a kind
// this bundle does not know is KEPT (`keepUnknownKinds`). The forms offer only
// the kinds they know, so only a link the person did not touch can carry an
// unknown kind, and a save must not drop it. A vendor link with NO kind is
// refused either way.
import {
  checkLinks,
  firstWikidataUrl,
  type Link,
  type LinkEntity,
  type LinkInputLike,
  LinksInvalidError,
  linksWithWikidataUrl,
  storedLinksOf,
} from '@/types'

/** The checked list of a local write. Throws `LinksInvalidError` on a broken link. */
export function linksForLocalWrite(
  links: readonly LinkInputLike[],
  entity: LinkEntity,
): Link[] {
  const checked = checkLinks(links, { entity, keepUnknownKinds: true })
  const first = checked.problems[0]
  if (first !== undefined) throw new LinksInvalidError(first)
  return checked.links
}

/**
 * The stored list of an item row. A row with no list (an E2E seed, a row
 * written before Dexie v25) reads its old `wikidataUrl` as a one-link list.
 */
export function itemLinksOf(row: {
  links?: unknown
  wikidataUrl?: unknown
}): Link[] {
  if (Array.isArray(row.links)) return storedLinksOf(row.links)
  const url = typeof row.wikidataUrl === 'string' ? row.wikidataUrl.trim() : ''
  return url === '' ? [] : [{ url }]
}

/** `{ links, wikidataUrl? }` of a new item: the list and its mirror. */
export function itemLinksForCreate(
  links: readonly LinkInputLike[] | null | undefined,
  wikidataUrl: string | null | undefined,
): { links: Link[]; wikidataUrl?: string } {
  if (links !== undefined && links !== null) {
    const list = linksForLocalWrite(links, 'item')
    const mirror = firstWikidataUrl(list)
    return mirror === null
      ? { links: list }
      : { links: list, wikidataUrl: mirror }
  }
  const url = (wikidataUrl ?? '').trim()
  if (url === '') return { links: [] }
  return { links: linksWithWikidataUrl([], url), wikidataUrl: url }
}

/**
 * The update with its `links` (and, for an item, `wikidataUrl`) rewritten by
 * the table above. Other keys pass through. A key set to `undefined` is
 * deleted by Dexie's `update`. `readStored` must await only a Dexie promise,
 * so this is safe inside a transaction; it is called only for an item write
 * with `wikidataUrl` and no list.
 */
export async function withLinksUpdate(
  fields: Record<string, unknown>,
  readStored: () => Promise<object | undefined>,
  entity: 'item' | 'vendor',
): Promise<Record<string, unknown>> {
  const out = { ...fields }
  const links = fields.links as readonly LinkInputLike[] | null | undefined
  if (links !== undefined && links !== null) {
    const list = linksForLocalWrite(links, entity)
    out.links = list
    if (entity === 'item') out.wikidataUrl = firstWikidataUrl(list) ?? undefined
    return out
  }
  // `null` means "not sent", as on the server: the stored list stays
  delete out.links
  if (entity !== 'item' || !('wikidataUrl' in fields)) {
    if (entity === 'vendor') delete out.wikidataUrl
    return out
  }
  const sent = fields.wikidataUrl as string | null | undefined
  const stored = (await readStored()) as
    | { links?: unknown; wikidataUrl?: unknown }
    | undefined
  out.links = linksWithWikidataUrl(itemLinksOf(stored ?? {}), sent ?? null)
  const url = (sent ?? '').trim()
  out.wikidataUrl = url === '' ? undefined : url
  return out
}
