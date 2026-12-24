import {
  checkLinks,
  kindOfLink,
  type Link,
  type LinkEntity,
  type LinkInputLike,
  LINK_TITLE_MAX_LENGTH,
  LINKS_MAX,
  storedLinksOf,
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
// | a list with a broken link (direct write) | `BAD_USER_INPUT`, reason `LINK_URL_INVALID`, `LINKS_TOO_MANY`, `LINK_KIND_INVALID` or `LINK_TITLE_TOO_LONG` |
// | a list with a broken link (`forImport`) | the link is DROPPED, the row is written (design 5.2, owner answer Q7) |
// | a title over 100 code points (`forImport`) | the link is KEPT without its title (plan PR L1b) |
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
      : reason === 'LINK_TITLE_TOO_LONG'
        ? `The title of link ${index + 1} is longer than ${LINK_TITLE_MAX_LENGTH} characters.`
        : reason === 'LINK_KIND_INVALID'
          ? `Link ${index + 1} has no kind, or a kind this field does not take.`
          : `Link ${index + 1} must be an https:// URL of at most 2000 characters.`
  return new GraphQLError(what, {
    // The URL and the title are not in the message: they are text a person typed.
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

// `storedLinksOf` (a stored `links` column read back as a list) moved to
// `@p1i/types` in plan PR L2, so the web reads Dexie rows and backup files by
// the same rule. Re-exported here for the resolvers that import it from here.
export { storedLinksOf }

/** The URL of the first link whose kind (given or read) is `wikidata`, else `null`. */
export function mirrorWikidataUrl(links: readonly Link[]): string | null {
  return links.find((link) => kindOfLink(link) === 'wikidata')?.url ?? null
}

/** The `links` and `wikidataUrl` part of a Prisma `data` object for an item. */
export type ItemLinksWrite = { links?: Link[]; wikidataUrl?: string | null }

/**
 * The item links AND their mirror, `wikidataUrl` (design 5.3, steps S1 and S3).
 *
 * | The write sends | `links` | `wikidataUrl` (the column) |
 * |---|---|---|
 * | `links` | the checked list | the URL of the first link whose kind (given or read) is `wikidata`, else `null` |
 * | no `links` | not written (`{}`) | not written |
 *
 * Since plan PR L3 (client API level 2) no GraphQL input has a `wikidataUrl`
 * field, so an old bundle cannot send one and the old "only `wikidataUrl`"
 * path is gone. The column is still written as a mirror until plan PR L4
 * drops it.
 */
export function itemLinksForWrite(
  { links }: { links?: readonly LinkInputLike[] | null },
  { forImport = false }: { forImport?: boolean } = {},
): ItemLinksWrite {
  if (links === undefined || links === null) return {}
  const write = linksForWrite({ links }, { entity: 'item', forImport })
  const list = write.links ?? []
  return { links: list, wikidataUrl: mirrorWikidataUrl(list) }
}
