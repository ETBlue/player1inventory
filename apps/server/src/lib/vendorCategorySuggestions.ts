import { isVendorCategory } from '@p1i/types'
import type { Prisma } from '@prisma/client'
import type { Context } from '../context.js'
import { requireCatalogIds, requireHouseholdRole } from './authz.js'
import { type McpCaller, mcpContext } from './mcp/context.js'
import { ToolError } from './mcp/shared.js'
import { prisma as globalPrisma } from './prisma.js'
import { publishHouseholdChange } from './publishChange.js'
import { LONG_TRANSACTION } from './transactionLimits.js'
import { storedVendorCategoriesOf } from './vendorCategories.js'

// Vendor category suggestions and rejections (vendor categories design
// 2026-12-19, 5.2 to 5.4 and 6.3; plan PR VC1b, decision P3: ONE model). The
// writers of `VendorCategorySuggestion`:
//
// | Writer | Where | Role |
// |---|---|---|
// | `suggest_vendor_categories` (MCP) | `createVendorCategorySuggestions` below | household `member` |
// | `addVendorCategories`, `rejectVendorCategories`, `restoreVendorCategorySuggestions`, `deleteVendorCategorySuggestions` | resolvers/vendorCategorySuggestion.resolver.ts | household `manager` |
// | `updateVendor` | resolvers/vendor.resolver.ts | household `manager`: deletes the PENDING agent rows whose category the save stores |
//
// ONE ROW PER VENDOR AND CATEGORY, in every state and from both sources
// (`@@unique([vendorId, category])`). A rejected row, from either source,
// stays until a manager deletes it forever or restores it, and
// `suggest_vendor_categories` skips its key (`REJECTED_BEFORE`).

/** At most this many entries or ids per add, reject, restore or delete. */
export const MAX_VENDOR_CATEGORY_IDS = 500

/** A stored row, as the writers and the query read it. */
export interface VendorCategorySuggestionRow {
  id: string
  householdId: string
  vendorId: string
  category: string
  source: 'template' | 'agent'
  state: 'pending' | 'rejected'
  suggestedById: string | null
  rejectedById: string | null
  rejectedAt: Date | null
  createdAt: Date
}

type Db = Prisma.TransactionClient

/** The stored categories of the household's vendors, by vendor id. A missing id is not in the map. */
export async function vendorCategoriesOf(
  db: Db,
  householdId: string,
  vendorIds: readonly string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (vendorIds.length === 0) return out
  const rows = await db.vendor.findMany({
    where: { id: { in: [...new Set(vendorIds)] }, householdId },
    select: { id: true, categories: true },
  })
  for (const row of rows) out.set(row.id, storedVendorCategoriesOf(row.categories))
  return out
}

/** The compare key of one vendor and one category. */
export function entryKey(vendorId: string, category: string): string {
  return `${vendorId} ${category}`
}

// ── suggest_vendor_categories (design 6.3) ───────────────────────────────────

/** Entries per `suggest_vendor_categories` call. */
export const MAX_VENDOR_CATEGORY_SUGGESTIONS_PER_CALL = 50
/** Pending category suggestions per household; a call that would pass it is refused. */
export const MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS = 500
/** The refusal over MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS. */
export const TOO_MANY_PENDING_CATEGORIES = 'Too many category suggestions wait for review.'

export interface VendorCategorySuggestionEntry {
  vendorId: string
  category: string
}

export type VendorCategorySkipReason =
  | 'TARGET_NOT_FOUND'
  | 'CATEGORY_INVALID'
  | 'ALREADY_SET'
  | 'ALREADY_SUGGESTED'
  | 'REJECTED_BEFORE'
  | 'DUPLICATE_IN_CALL'

export interface CreateVendorCategorySuggestionsAnswer {
  added: number
  skipped: { index: number; reason: VendorCategorySkipReason }[]
}

export interface CreateVendorCategorySuggestionsDeps {
  /** For tests: the publish call. Default `publishHouseholdChange`. */
  publish?: (ctx: Context, householdId: string) => Promise<void>
}

/**
 * Add category suggestions for the token's household (design 6.3). `caller`
 * is the token's person and pinned household. A SERVER FUNCTION, not a
 * GraphQL mutation run through `runQuery`: the token's household pin holds
 * only for a query (root CLAUDE.md, *MCP*). It writes ONLY
 * `VendorCategorySuggestion` rows (`suggestVendorCategories.writeOnly.test.ts`).
 *
 * 1. `requireCatalogIds(…, 'vendor', …, { missing: 'allow' })`, BEFORE the
 *    transaction (it reads with the global client): another household's id
 *    refuses the WHOLE call (`FORBIDDEN`); a missing id is skipped.
 * 2. In one transaction: `requireHouseholdRole(…, 'member', tx)`; the skip
 *    rules per entry; the pending cap; then ONE `createMany`. A fixed number
 *    of queries, whatever the number of entries. A row that another call
 *    added meanwhile clashes on the unique key (P2002), and the call fails.
 * 3. After the commit: one household-level `CATALOG` event, if a row was
 *    written. `suggest_vendor_categories` is not a `Mutation` field, so the
 *    live-publish guard cannot see it; `vendorCategorySuggestions.test.ts`
 *    checks the event.
 */
export async function createVendorCategorySuggestions(
  prisma: { $transaction: typeof globalPrisma.$transaction },
  caller: McpCaller,
  entries: readonly VendorCategorySuggestionEntry[],
  deps: CreateVendorCategorySuggestionsDeps = {},
): Promise<CreateVendorCategorySuggestionsAnswer> {
  const ctx = mcpContext(caller)
  const { householdId, userId } = caller
  if (entries.length > MAX_VENDOR_CATEGORY_SUGGESTIONS_PER_CALL) {
    throw new ToolError(`At most ${MAX_VENDOR_CATEGORY_SUGGESTIONS_PER_CALL} category suggestions per call.`)
  }
  const vendorIds = [...new Set(entries.map((e) => e.vendorId))]
  await requireCatalogIds(ctx, householdId, 'vendor', vendorIds, { missing: 'allow' })

  const answer: CreateVendorCategorySuggestionsAnswer = { added: 0, skipped: [] }
  await prisma.$transaction(async (tx) => {
    await requireHouseholdRole(ctx, householdId, 'member', tx)

    const categories = await vendorCategoriesOf(tx, householdId, vendorIds)
    const stored =
      vendorIds.length === 0
        ? []
        : ((await tx.vendorCategorySuggestion.findMany({
            where: { householdId, vendorId: { in: vendorIds } },
          })) as VendorCategorySuggestionRow[])
    const rowOf = new Map(stored.map((row) => [entryKey(row.vendorId, row.category), row]))

    const creates: Prisma.VendorCategorySuggestionCreateManyInput[] = []
    const seen = new Set<string>()
    entries.forEach((entry, index) => {
      const skip = (reason: VendorCategorySkipReason) => answer.skipped.push({ index, reason })
      const vendorCategories = categories.get(entry.vendorId)
      if (!vendorCategories) return skip('TARGET_NOT_FOUND')
      if (!isVendorCategory(entry.category)) return skip('CATEGORY_INVALID')
      if (vendorCategories.includes(entry.category)) return skip('ALREADY_SET')
      const key = entryKey(entry.vendorId, entry.category)
      const row = rowOf.get(key)
      // A rejection from EITHER source blocks the key (design 6.3).
      if (row?.state === 'rejected') return skip('REJECTED_BEFORE')
      if (row) return skip('ALREADY_SUGGESTED')
      if (seen.has(key)) return skip('DUPLICATE_IN_CALL')
      seen.add(key)
      creates.push({
        householdId,
        vendorId: entry.vendorId,
        category: entry.category,
        source: 'agent',
        state: 'pending',
        suggestedById: userId,
      })
    })

    if (creates.length > 0) {
      const pending = await tx.vendorCategorySuggestion.count({ where: { householdId, state: 'pending' } })
      if (pending + creates.length > MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS) {
        throw new ToolError(TOO_MANY_PENDING_CATEGORIES)
      }
      await tx.vendorCategorySuggestion.createMany({ data: creates })
    }
    answer.added = creates.length
  }, LONG_TRANSACTION)

  if (answer.added > 0) {
    await (deps.publish ?? ((c, h) => publishHouseholdChange(c, ['CATALOG'], h)))(ctx, householdId)
  }
  return answer
}
