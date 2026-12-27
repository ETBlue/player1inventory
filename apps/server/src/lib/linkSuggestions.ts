import {
  isLinkUrl,
  LINK_KINDS,
  LINK_TITLE_MAX_LENGTH,
  type Link,
  LINKS_MAX,
  linkUrlKey,
  normalizeText,
  storedLinksOf,
  textLength,
} from '@p1i/types'
import type { Prisma } from '@prisma/client'
import type { Context } from '../context.js'
import { requireCatalogIds, requireHouseholdRole } from './authz.js'
import { type McpCaller, mcpContext } from './mcp/context.js'
import { ToolError } from './mcp/shared.js'
import { prisma as globalPrisma } from './prisma.js'
import { publishHouseholdChange } from './publishChange.js'
import { LONG_TRANSACTION } from './transactionLimits.js'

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

// ── suggest_links (design 4.5) ───────────────────────────────────────────────

/** Entries per `suggest_links` call. */
export const MAX_LINK_SUGGESTIONS_PER_CALL = 50
/** Pending link suggestions per household; a call that would pass it is refused. */
export const MAX_PENDING_LINK_SUGGESTIONS = 500
/** The refusal over MAX_PENDING_LINK_SUGGESTIONS (design 4.5, step 4). */
export const TOO_MANY_PENDING_LINKS = 'Too many link suggestions wait for review.'

export interface LinkSuggestionEntry {
  vendorId: string
  url: string
  kind: string
  title?: string | null
}

export type LinkSkipReason =
  | 'TARGET_NOT_FOUND'
  | 'URL_INVALID'
  | 'KIND_INVALID'
  | 'TITLE_TOO_LONG'
  | 'ALREADY_LINKED'
  | 'REJECTED_BEFORE'
  | 'DUPLICATE_IN_CALL'
  | 'VENDOR_FULL'

export interface CreateLinkSuggestionsAnswer {
  added: number
  replaced: number
  skipped: { index: number; reason: LinkSkipReason }[]
}

export interface CreateLinkSuggestionsDeps {
  /** For tests: the publish call. Default `publishHouseholdChange`. */
  publish?: (ctx: Context, householdId: string) => Promise<void>
}

/**
 * Add link suggestions for the token's household (design 4.5). `caller` is
 * the token's person and pinned household. A SERVER FUNCTION, not a GraphQL
 * mutation run through `runQuery`: the token's household pin holds only for
 * a query (root CLAUDE.md, *MCP*). It writes ONLY `LinkSuggestion` rows
 * (`suggestLinks.writeOnly.test.ts`).
 *
 * 1. `requireCatalogIds(…, 'vendor', …, { missing: 'allow' })`, BEFORE the
 *    transaction (it reads with the global client): another household's id
 *    refuses the WHOLE call (`FORBIDDEN`); a missing id is skipped.
 * 2. In one transaction: `requireHouseholdRole(…, 'member', tx)`; the skip
 *    rules per entry; the pending cap; then the writes. A waiting row is
 *    replaced (its kind and title) by id while it is still pending; a
 *    rejected row is never changed (`REJECTED_BEFORE`). Every new row goes
 *    in ONE `createMany`, so the query count does not grow with the entries
 *    (except one per replaced row). Limits: `LONG_TRANSACTION`.
 * 3. After the commit: one household-level `CATALOG` event, if anything was
 *    written. `suggest_links` is not a `Mutation` field, so the live-publish
 *    guard cannot see it; `linkSuggestions.test.ts` checks the event.
 */
export async function createLinkSuggestions(
  prisma: { $transaction: typeof globalPrisma.$transaction },
  caller: McpCaller,
  entries: readonly LinkSuggestionEntry[],
  deps: CreateLinkSuggestionsDeps = {},
): Promise<CreateLinkSuggestionsAnswer> {
  const ctx = mcpContext(caller)
  const { householdId, userId } = caller
  if (entries.length > MAX_LINK_SUGGESTIONS_PER_CALL) {
    throw new ToolError(`At most ${MAX_LINK_SUGGESTIONS_PER_CALL} link suggestions per call.`)
  }
  const vendorIds = [...new Set(entries.map((e) => e.vendorId))]
  await requireCatalogIds(ctx, householdId, 'vendor', vendorIds, { missing: 'allow' })

  const answer: CreateLinkSuggestionsAnswer = { added: 0, replaced: 0, skipped: [] }
  await prisma.$transaction(async (tx) => {
    await requireHouseholdRole(ctx, householdId, 'member', tx)

    const links = await vendorLinksOf(tx, householdId, vendorIds)
    const stored =
      vendorIds.length === 0
        ? []
        : ((await tx.linkSuggestion.findMany({
            where: { householdId, vendorId: { in: vendorIds } },
          })) as LinkSuggestionRow[])
    const rowOf = new Map(stored.map((row) => [`${row.vendorId} ${row.urlKey}`, row]))
    // Per vendor: its links plus its pending suggestions, the count the
    // 10-link limit reads (design 4.5, VENDOR_FULL). Grows as this call adds.
    const used = new Map<string, number>()
    for (const [id, list] of links) used.set(id, list.length)
    for (const row of stored) if (row.state === 'pending') used.set(row.vendorId, (used.get(row.vendorId) ?? 0) + 1)

    const writes: {
      index: number
      entry: LinkSuggestionEntry
      url: string
      urlKey: string
      title: string | null
      existing: LinkSuggestionRow | undefined
    }[] = []
    const seen = new Set<string>()
    entries.forEach((entry, index) => {
      const skip = (reason: LinkSkipReason) => answer.skipped.push({ index, reason })
      const vendorLinks = links.get(entry.vendorId)
      if (!vendorLinks) return skip('TARGET_NOT_FOUND')
      const url = entry.url.trim()
      if (!isLinkUrl(url)) return skip('URL_INVALID')
      if (!LINK_KINDS.vendor.includes(entry.kind)) return skip('KIND_INVALID')
      const title = normalizeText(entry.title)
      if (title !== null && textLength(title) > LINK_TITLE_MAX_LENGTH) return skip('TITLE_TOO_LONG')
      const urlKey = linkUrlKey(url)
      if (urlKeysOf(vendorLinks).has(urlKey)) return skip('ALREADY_LINKED')
      const key = `${entry.vendorId} ${urlKey}`
      const row = rowOf.get(key)
      if (row?.state === 'rejected') return skip('REJECTED_BEFORE')
      if (seen.has(key)) return skip('DUPLICATE_IN_CALL')
      // A waiting row is replaced: it takes no new place.
      if (!row) {
        const count = used.get(entry.vendorId) ?? 0
        if (count >= LINKS_MAX) return skip('VENDOR_FULL')
        used.set(entry.vendorId, count + 1)
      }
      seen.add(key)
      writes.push({ index, entry, url, urlKey, title, existing: row })
    })

    const pending = await tx.linkSuggestion.count({ where: { householdId, state: 'pending' } })
    const newPending = writes.filter((w) => !w.existing).length
    if (pending + newPending > MAX_PENDING_LINK_SUGGESTIONS) throw new ToolError(TOO_MANY_PENDING_LINKS)

    // A waiting row is updated by id, only while it is still pending: a
    // row a manager rejected meanwhile is skipped and never changed. Every
    // new row goes in ONE statement; the unique key (vendorId, urlKey) still
    // refuses a row that another call added meanwhile (P2002).
    const creates: Prisma.LinkSuggestionCreateManyInput[] = []
    for (const { index, entry, url, urlKey, title, existing } of writes) {
      if (!existing) {
        creates.push({ householdId, vendorId: entry.vendorId, url, urlKey, kind: entry.kind, title, suggestedById: userId })
        continue
      }
      const { count } = await tx.linkSuggestion.updateMany({
        where: { id: existing.id, state: 'pending' },
        data: { url, kind: entry.kind, title, suggestedById: userId },
      })
      if (count === 1) answer.replaced += 1
      else answer.skipped.push({ index, reason: 'REJECTED_BEFORE' })
    }
    if (creates.length > 0) await tx.linkSuggestion.createMany({ data: creates })
    answer.added += creates.length
    answer.skipped.sort((a, b) => a.index - b.index)
  }, LONG_TRANSACTION)

  if (answer.added + answer.replaced > 0) {
    await (deps.publish ?? ((c, h) => publishHouseholdChange(c, ['CATALOG'], h)))(ctx, householdId)
  }
  return answer
}
