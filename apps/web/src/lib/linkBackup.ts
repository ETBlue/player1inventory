// Links in a backup file (catalog templates plan task L2.5; design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md, 5.2
// and 5.3 step S2).
//
// | The row has | The list |
// |---|---|
// | `links` (a file from plan PR L2 on) | the list, checked; `wikidataUrl` is ignored |
// | an item with only `wikidataUrl`, a text (an older file) | a one-link list |
// | an item with `wikidataUrl: null` or `''`, or neither key | no list: on `replace` the stored one stays |
//
// A link that breaks a rule (`http://`, too long, a vendor or cart link with no
// kind, an eleventh link) is DROPPED from its row and counted; the file is never
// refused for it (design 5.2, owner answer Q7). A kind this app does not know
// is kept as text (design 5.1.2, rule 5). The cloud server checks again with
// its own kinds (`linksForWrite`, `forImport: true`).
//
// A link title over 100 characters (plan PR L1b) drops only the title: the
// link is imported, so it is NOT counted as a dropped link.
import {
  checkLinks,
  firstWikidataUrl,
  LINK_TITLE_TOO_LONG,
  type Link,
  type LinkEntity,
  type LinkInputLike,
} from '@/types'
import { cartTextOf } from './cartBackup'

type BackupEntity = Extract<LinkEntity, 'item' | 'vendor' | 'cart'>

/** The row's list (or none) and how many of its links were dropped. */
export function backupLinksOf(
  row: Record<string, unknown>,
  entity: BackupEntity,
): { links?: Link[]; dropped: number } {
  let input: LinkInputLike[] | undefined
  if (Array.isArray(row.links)) {
    input = row.links.filter(
      (link): link is LinkInputLike =>
        link !== null && typeof link === 'object',
    )
  } else if (
    entity === 'item' &&
    typeof row.wikidataUrl === 'string' &&
    row.wikidataUrl.trim() !== ''
  ) {
    input = [{ url: row.wikidataUrl }]
  }
  if (input === undefined) return { dropped: 0 }
  const checked = checkLinks(input, { entity, keepUnknownKinds: true })
  const dropped = checked.problems.filter(
    (problem) => problem.reason !== LINK_TITLE_TOO_LONG,
  ).length
  return { links: checked.links, dropped }
}

/** The `links` field of an import INPUT (`ItemInput`, `VendorInput`, `ShoppingCartInput`): the list, or no key. */
export function linkImportField(
  row: Record<string, unknown>,
  entity: BackupEntity,
): { links?: Link[] } {
  const { links } = backupLinksOf(row, entity)
  return links === undefined ? {} : { links }
}

/**
 * A backup row as Dexie stores it: the checked list and, for an item, the
 * `wikidataUrl` mirror (the first Wikidata link; no key when there is none).
 * A row with no list is returned as it is: the read boundary
 * (`withItemNames`, `withVendorRow`) reads a missing list.
 */
export function withBackupLinks<T extends object>(
  row: T,
  entity: BackupEntity,
): T {
  const { links } = backupLinksOf(row as Record<string, unknown>, entity)
  if (links === undefined) return row
  if (entity !== 'item') return { ...row, links }
  const { wikidataUrl: _old, ...rest } = row as T & { wikidataUrl?: unknown }
  const mirror = firstWikidataUrl(links)
  return (
    mirror === null
      ? { ...rest, links }
      : { ...rest, links, wikidataUrl: mirror }
  ) as T
}

/** How many links of the file's items, vendors and carts an import drops. */
export function countDroppedBackupLinks(payload: {
  items?: readonly unknown[]
  vendors?: readonly unknown[]
  shoppingCarts?: readonly unknown[]
}): number {
  let dropped = 0
  for (const row of payload.items ?? []) {
    dropped += backupLinksOf(row as Record<string, unknown>, 'item').dropped
  }
  for (const row of payload.vendors ?? []) {
    dropped += backupLinksOf(row as Record<string, unknown>, 'vendor').dropped
  }
  for (const row of payload.shoppingCarts ?? []) {
    dropped += backupLinksOf(
      cartTextOf(row as Record<string, unknown>),
      'cart',
    ).dropped
  }
  return dropped
}
