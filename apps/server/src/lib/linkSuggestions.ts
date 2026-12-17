import { type Link, linkUrlKey, storedLinksOf } from '@p1i/types'
import type { Prisma } from '@prisma/client'

// Link suggestions (vendor links design 2026-12-17, section 4; plan PR V1b).
// The writers:
//
// | Writer | Where | Role |
// |---|---|---|
// | `suggest_links` (MCP) | `createLinkSuggestions` below | household `member` |
// | `acceptLinkSuggestions`, `rejectLinkSuggestions`, `restoreLinkSuggestions`, `deleteLinkSuggestions` | resolvers/linkSuggestion.resolver.ts | household `manager` |
// | `updateVendor` | resolvers/vendor.resolver.ts | household `manager`: deletes the PENDING suggestions whose address the person added by hand |
//
// ONE ROW PER VENDOR AND ADDRESS KEY, in every state (`@@unique([vendorId,
// urlKey])`). The key is `linkUrlKey(url)` (`@p1i/types`). A rejected address
// stays until a manager deletes it forever or restores it, and
// `suggest_links` skips it (`REJECTED_BEFORE`).

/** At most this many ids per accept, reject, restore or delete. */
export const MAX_LINK_SUGGESTION_IDS = 500

/** A stored suggestion row, as the writers and the query read it. */
export interface LinkSuggestionRow {
  id: string
  householdId: string
  vendorId: string
  url: string
  urlKey: string
  kind: string
  title: string | null
  suggestedById: string
  state: 'pending' | 'rejected'
  rejectedAt: Date | null
  createdAt: Date
}

type Db = Prisma.TransactionClient

/** The stored links of the household's vendors, by vendor id. A missing id is not in the map. */
export async function vendorLinksOf(
  db: Db,
  householdId: string,
  vendorIds: readonly string[],
): Promise<Map<string, Link[]>> {
  const out = new Map<string, Link[]>()
  if (vendorIds.length === 0) return out
  const rows = await db.vendor.findMany({
    where: { id: { in: [...new Set(vendorIds)] }, householdId },
    select: { id: true, links: true },
  })
  for (const row of rows) out.set(row.id, storedLinksOf(row.links))
  return out
}

/** The address keys of a list of links. */
export function urlKeysOf(links: readonly Link[]): Set<string> {
  return new Set(links.map((link) => linkUrlKey(link.url)))
}

/** The suggestion as a link: `{ url, kind, title? }`. */
export function linkOf(row: Pick<LinkSuggestionRow, 'url' | 'kind' | 'title'>): Link {
  return row.title ? { url: row.url, kind: row.kind, title: row.title } : { url: row.url, kind: row.kind }
}
