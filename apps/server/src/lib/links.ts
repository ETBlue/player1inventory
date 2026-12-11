import {
  checkLinks,
  isLinkUrl,
  kindOfLink,
  type Link,
  type LinkEntity,
  type LinkInputLike,
  LINKS_MAX,
} from '@p1i/types'
import { GraphQLError } from 'graphql'

// ── The write rule for links (catalog templates design 2026-12-10, 5.1 to
// 5.3; plan PR L1) ──
//
// Every writer of a `links` column runs its input through one helper here and
// spreads the answer into the Prisma `data` object, next to `namesForWrite`
// (lib/catalogNames.ts) and `descriptionForWrite` (lib/longText.ts). The pure
// rule, `checkLinks`, lives in `@p1i/types`, so the web uses the same rule.
// The JSON is always the helper's answer, never the input as it came.
//
// | The write sends | The answer |
// |---|---|
// | no `links` key, or `null` | `{}`: a spread writes nothing, the stored list stays |
// | a list | `{ links: <checked list> }`; `[]` clears the list |
// | a list with a broken link (direct write) | `BAD_USER_INPUT`, reason `LINK_URL_INVALID`, `LINKS_TOO_MANY` or `LINK_KIND_INVALID` |
// | a list with a broken link (`forImport`) | the link is DROPPED, the row is written (design 5.2, owner answer Q7) |
//
// `null` keeps the list, the same rule as `tagIds` and `vendorIds`: an
// optional list input that is `null` means "not sent".
//
// Kinds: the server checks every kind against ITS OWN list (`LINK_KINDS`),
// never `keepUnknownKinds`. A web bundle older than the server sends back only
// kinds the server knows. A kind a NEWER server added is unknown here only
// during a rollback; then the write is refused (direct) or the link is
// dropped (import), as design 5.1.2 rule 5 says.

/** The `{ links }` part of a Prisma `data` object, or `{}` to keep the stored list. */
export type LinksWrite = { links?: Link[] }

export interface LinksForWriteOptions {
  entity: LinkEntity
  /** Drop a broken link instead of refusing the write (imports and backups). */
  forImport?: boolean
}

/** The refusal of a direct write with a broken link. */
function refusal(reason: string, index: number, url: string): GraphQLError {
  const what =
    reason === 'LINKS_TOO_MANY'
      ? `At most ${LINKS_MAX} links.`
      : reason === 'LINK_KIND_INVALID'
        ? `Link ${index + 1} has no kind, or a kind this field does not take.`
        : `Link ${index + 1} must be an https:// URL of at most 2000 characters.`
  return new GraphQLError(what, {
    // The URL is not in the message: it is text a person typed.
    extensions: { code: 'BAD_USER_INPUT', reason, field: 'links', index, length: url.length },
  })
}

/**
 * The `links` part of a Prisma `data` object for the entity's rule.
 *
 * ```ts
 * data: { ...namesForWrite({ names, name }), ...linksForWrite({ links }, { entity: 'vendor' }) }
 * ```
 */
export function linksForWrite(
  { links }: { links?: readonly LinkInputLike[] | null },
  { entity, forImport = false }: LinksForWriteOptions,
): LinksWrite {
  if (links === undefined || links === null) return {}
  const checked = checkLinks(links, { entity })
  const first = checked.problems[0]
  if (first !== undefined && !forImport) throw refusal(first.reason, first.index, first.url)
  return { links: checked.links }
}

/**
 * A stored `links` column read back as a list. A value that is not a list of
 * `{ url }` objects (hand-edited data) reads as no links, item by item.
 */
export function storedLinksOf(value: unknown): Link[] {
  if (!Array.isArray(value)) return []
  const out: Link[] = []
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object') continue
    const { url, kind } = entry as { url?: unknown; kind?: unknown }
    if (typeof url !== 'string') continue
    out.push(typeof kind === 'string' && kind !== '' ? { url, kind } : { url })
  }
  return out
}

/** The URL of the first link whose kind (given or read) is `wikidata`, else `null`. */
export function mirrorWikidataUrl(links: readonly Link[]): string | null {
  return links.find((link) => kindOfLink(link) === 'wikidata')?.url ?? null
}

/** The `links` and `wikidataUrl` part of a Prisma `data` object for an item. */
export type ItemLinksWrite = { links?: Link[]; wikidataUrl?: string | null }

/**
 * The item links AND their mirror, `wikidataUrl` (design 5.3, step S1).
 *
 * | The write sends | `links` | `wikidataUrl` |
 * |---|---|---|
 * | `links` (a new bundle; `wikidataUrl` is then ignored) | the checked list | the URL of the first link whose kind (given or read) is `wikidata`, else `null` |
 * | only `wikidataUrl`, a URL (an old bundle) | the stored list with its Wikidata entries replaced by this one link, at the place of the first one (else at the end); the other links stay | as sent |
 * | only `wikidataUrl`, `null` or blank | the stored list without its Wikidata entries | as sent |
 * | neither | not written (`{}`) | not written |
 *
 * `stored` is the stored `links` column (`undefined` for a create: no list).
 *
 * The old-bundle path never refuses: an old web form took `http://` too, and
 * the old server stored any text. So `wikidataUrl` is written as sent, as
 * before. The link list gets the URL only when it passes the rules
 * (`isLinkUrl`) and there is room (10 links). Otherwise the list has no
 * Wikidata entry and the mirror differs from it until the next write of
 * `links`. Plan PR L4 drops the column, which ends this.
 */
export function itemLinksForWrite(
  {
    links,
    wikidataUrl,
    stored,
  }: { links?: readonly LinkInputLike[] | null; wikidataUrl?: string | null; stored?: unknown },
  { forImport = false }: { forImport?: boolean } = {},
): ItemLinksWrite {
  if (links !== undefined && links !== null) {
    const write = linksForWrite({ links }, { entity: 'item', forImport })
    const list = write.links ?? []
    return { links: list, wikidataUrl: mirrorWikidataUrl(list) }
  }
  if (wikidataUrl === undefined) return {}

  const url = (wikidataUrl ?? '').trim()
  const isWikidata = (link: Link) => kindOfLink(link) === 'wikidata'
  // The links that stay: every link that is not a Wikidata link, and not the
  // new URL itself (one URL is stored once).
  const keeps = (link: Link) => !isWikidata(link) && link.url !== url
  const current = storedLinksOf(stored)
  const others = current.filter(keeps)
  if (url === '' || !isLinkUrl(url)) return { links: current.filter((link) => !isWikidata(link)), wikidataUrl }
  // A list already full of other links (10) has no room: the URL stays in the
  // mirror column only.
  if (others.length >= LINKS_MAX) return { links: others, wikidataUrl }

  const at = current.findIndex(isWikidata)
  // The place of the first old Wikidata link, counted among the links that stay.
  const place = at === -1 ? others.length : current.slice(0, at).filter(keeps).length
  return { links: [...others.slice(0, place), { url }, ...others.slice(place)], wikidataUrl }
}
