import { isNameLanguage, type LocalizedNames, textLength, toNamePairs } from '@p1i/types'
import type { NameSuggestionField, Prisma } from '@prisma/client'
import { GraphQLError } from 'graphql'
import type { Context } from '../context.js'
import { requireCatalogIds, requireHouseholdRole } from './authz.js'
import { storedNames, namesForWrite, unitNamesForWrite } from './catalogNames.js'
import { type McpCaller, mcpContext } from './mcp/context.js'
import { ToolError } from './mcp/shared.js'
import { prisma as globalPrisma } from './prisma.js'
import { publishHouseholdChange } from './publishChange.js'

// Name suggestions (catalog templates design 2026-12-10, section 9; plan PRs
// M1 and M1b). The rules both writers share:
//
// | Writer | Where | Role |
// |---|---|---|
// | `suggest_names` (MCP) | `createNameSuggestions` below | household `member` |
// | `applyNames`, `rejectNameSuggestions`, `restoreNameSuggestions`, `deleteNameSuggestions`, `rejectNameProposals`, `restoreNameProposals` | resolvers/nameSuggestion.resolver.ts | household `manager` |
//
// `createNameSuggestions` is a SERVER FUNCTION, not a GraphQL mutation run
// through `runQuery`: the token's household pin holds only for a query
// (`forgetRolesAroundEach` forgets it around every `Mutation` field; root
// CLAUDE.md, *MCP*). It writes ONLY `NameSuggestion` rows
// (`suggestNames.writeOnly.test.ts` proves it with a client whose other
// write methods throw).
//
// A rejected suggestion stays until a manager deletes it forever
// (`deleteNameSuggestions`) or restores it (owner decision 2026-12-13, plan
// PR M1b). Until then every write deleted rejected rows older than 30 days;
// that delete is gone. A rejected TEMPLATE proposal is a
// `NameProposalRejection` row, and `suggest_names` skips its text too.

export const CATALOG_KINDS = ['item', 'tag', 'tagType', 'vendor', 'recipe', 'shelf', 'nutrient', 'effect'] as const
export type CatalogKind = (typeof CATALOG_KINDS)[number]

/** The `NameSuggestion` column that points at a row of each kind. */
export const TARGET_COLUMN = {
  item: 'itemId',
  tag: 'tagId',
  tagType: 'tagTypeId',
  vendor: 'vendorId',
  recipe: 'recipeId',
  shelf: 'shelfId',
  nutrient: 'nutrientId',
  effect: 'effectId',
} as const satisfies Record<CatalogKind, string>
export type TargetColumn = (typeof TARGET_COLUMN)[CatalogKind]

export type NameField = NameSuggestionField

/** A suggestion text: 1 to this many code points, one line. */
export const MAX_SUGGESTION_TEXT = 100
/** Entries per `suggest_names` call. */
export const MAX_SUGGESTIONS_PER_CALL = 100
/** Pending suggestions per household; a call that would pass it is refused. */
export const MAX_PENDING_SUGGESTIONS = 2000
/** The refusal over MAX_PENDING_SUGGESTIONS (design 9.5). */
export const TOO_MANY_PENDING = 'Too many suggestions wait for review.'

/** The stored names of one target row, as the writers read them. */
export interface TargetNames {
  id: string
  names: LocalizedNames
  packageUnitNames: LocalizedNames
  measurementUnitNames: LocalizedNames
}

/** A stored suggestion row, as the writers and the query read it. */
export interface SuggestionRow {
  id: string
  householdId: string
  itemId: string | null
  tagId: string | null
  tagTypeId: string | null
  vendorId: string | null
  recipeId: string | null
  shelfId: string | null
  nutrientId: string | null
  effectId: string | null
  field: NameField
  lang: string
  text: string
  source: string
  suggestedById: string
  state: 'pending' | 'rejected'
  rejectedAt: Date | null
  createdAt: Date
}

/** The kind and target id of a stored row (the CHECK says exactly one is set). */
export function targetOf(row: Record<TargetColumn, string | null>): { kind: CatalogKind; targetId: string } {
  for (const kind of CATALOG_KINDS) {
    const id = row[TARGET_COLUMN[kind]]
    if (id !== null) return { kind, targetId: id }
  }
  throw new Error('NameSuggestion: a row with no target')
}

/** True when `field` exists on rows of `kind`: the unit maps are on items only. */
export function fieldAllowed(kind: CatalogKind, field: NameField): boolean {
  return field === 'names' || kind === 'item'
}

/** The text of one language of one field, or '' when it is empty. */
export function filledText(target: TargetNames, field: NameField, lang: string): string {
  return (target[field] as Record<string, string | undefined>)[lang] ?? ''
}

/**
 * A suggestion or fill text, cleaned: trimmed, one line, 1 to
 * MAX_SUGGESTION_TEXT code points. `null` when it breaks a rule.
 */
export function cleanNameText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '' || /[\r\n]/.test(trimmed)) return null
  if (textLength(trimmed) > MAX_SUGGESTION_TEXT) return null
  return trimmed
}

/** Two names are the same text, whatever the case and the outer spaces. */
export function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** `BAD_USER_INPUT` with a reason, for the resolvers. */
export function badInput(message: string, reason: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', reason } })
}

type Db = Prisma.TransactionClient

/** A stored rejected template proposal (`NameProposalRejection`). */
export interface ProposalRejectionRow {
  id: string
  householdId: string
  itemId: string | null
  tagId: string | null
  tagTypeId: string | null
  vendorId: string | null
  recipeId: string | null
  shelfId: string | null
  nutrientId: string | null
  effectId: string | null
  field: NameField
  lang: string
  text: string
  rejectedById: string
  rejectedAt: Date
}

const NAMES_ONLY = { id: true, names: true } as const

/**
 * The stored names of the household's rows of one kind, by id. A missing id
 * (deleted, or never there) is not in the map. Only rows of `householdId`.
 */
export async function readTargets(
  db: Db,
  householdId: string,
  kind: CatalogKind,
  ids: readonly string[],
): Promise<Map<string, TargetNames>> {
  const out = new Map<string, TargetNames>()
  if (ids.length === 0) return out
  const where = { id: { in: [...ids] }, householdId }
  let rows: { id: string; names: unknown; packageUnitNames?: unknown; measurementUnitNames?: unknown }[]
  switch (kind) {
    case 'item':
      rows = await db.item.findMany({
        where,
        select: { id: true, names: true, packageUnitNames: true, measurementUnitNames: true },
      })
      break
    case 'tag':
      rows = await db.tag.findMany({ where, select: NAMES_ONLY })
      break
    case 'tagType':
      rows = await db.tagType.findMany({ where, select: NAMES_ONLY })
      break
    case 'vendor':
      rows = await db.vendor.findMany({ where, select: NAMES_ONLY })
      break
    case 'recipe':
      rows = await db.recipe.findMany({ where, select: NAMES_ONLY })
      break
    case 'shelf':
      rows = await db.shelf.findMany({ where, select: NAMES_ONLY })
      break
    case 'nutrient':
      rows = await db.nutrient.findMany({ where, select: NAMES_ONLY })
      break
    case 'effect':
      rows = await db.effect.findMany({ where, select: NAMES_ONLY })
      break
  }
  for (const row of rows) {
    out.set(row.id, {
      id: row.id,
      names: storedNames(row.names),
      packageUnitNames: storedNames(row.packageUnitNames),
      measurementUnitNames: storedNames(row.measurementUnitNames),
    })
  }
  return out
}

/**
 * Write one field of one target row: the whole new map, through the name
 * rules (`namesForWrite` or `unitNamesForWrite`, which also write the mirror
 * column). An own nutrient or effect has no mirror column, so its `name` is
 * dropped. Scoped by `householdId` too.
 */
export async function writeTargetField(
  db: Db,
  householdId: string,
  kind: CatalogKind,
  id: string,
  field: NameField,
  map: LocalizedNames,
): Promise<void> {
  const pairs = toNamePairs(map)
  const where = { id, householdId }
  if (field !== 'names') {
    if (kind !== 'item') throw new Error(`writeTargetField: ${field} on ${kind}`)
    const unit = field === 'packageUnitNames' ? 'packageUnit' : 'measurementUnit'
    await db.item.updateMany({ where, data: { ...unitNamesForWrite(unit, { names: pairs }) } })
    return
  }
  const written = namesForWrite({ names: pairs })
  if (!written) throw new Error('writeTargetField: no names')
  const data = { names: written.names, name: written.name }
  switch (kind) {
    case 'item':
      await db.item.updateMany({ where, data })
      return
    case 'tag':
      await db.tag.updateMany({ where, data })
      return
    case 'tagType':
      await db.tagType.updateMany({ where, data })
      return
    case 'vendor':
      await db.vendor.updateMany({ where, data })
      return
    case 'recipe':
      await db.recipe.updateMany({ where, data })
      return
    case 'shelf':
      await db.shelf.updateMany({ where, data })
      return
    // No mirror column on an own nutrient or effect (schema.prisma).
    case 'nutrient':
      await db.nutrient.updateMany({ where, data: { names: written.names } })
      return
    case 'effect':
      await db.effect.updateMany({ where, data: { names: written.names } })
      return
  }
}

// ── suggest_names (design 9.5) ──────────────────────────────────────────────

export interface SuggestionEntry {
  kind: CatalogKind
  targetId: string
  field: NameField
  lang: string
  text: string
}

export type SkipReason =
  | 'TARGET_NOT_FOUND'
  | 'FIELD_NOT_ON_KIND'
  | 'UNKNOWN_LANGUAGE'
  | 'TEXT_INVALID'
  | 'ALREADY_FILLED'
  | 'REJECTED_BEFORE'
  | 'COPY_OF_OTHER_LANGUAGE'
  | 'ALREADY_PENDING'
  | 'DUPLICATE_IN_CALL'

export interface CreateSuggestionsAnswer {
  added: number
  replaced: number
  skipped: { index: number; reason: SkipReason }[]
}

export interface CreateSuggestionsDeps {
  /** For tests: the publish call. Default `publishHouseholdChange`. */
  publish?: (ctx: Context, householdId: string) => Promise<void>
}

/**
 * Add suggestions for the token's household (design 9.5). `caller` is the
 * token's person and pinned household.
 *
 * 1. `requireCatalogIds(…, { missing: 'allow' })` per kind: another
 *    household's id refuses the WHOLE call (`FORBIDDEN`); a missing id is
 *    skipped.
 * 2. In one transaction: `requireHouseholdRole(…, 'member', tx)`; the skip
 *    rules per entry (a text rejected before, as an AI suggestion OR as a
 *    template proposal, is `REJECTED_BEFORE`); the pending cap; one upsert
 *    per entry by its unique key (a new text replaces the stored one, and a
 *    rejected row with another text becomes pending again).
 * 3. After the commit: one household-level `CATALOG` event, if anything was
 *    written.
 */
export async function createNameSuggestions(
  prisma: { $transaction: typeof globalPrisma.$transaction },
  caller: McpCaller,
  entries: readonly SuggestionEntry[],
  deps: CreateSuggestionsDeps = {},
): Promise<CreateSuggestionsAnswer> {
  const ctx = mcpContext(caller)
  const { householdId, userId } = caller
  if (entries.length > MAX_SUGGESTIONS_PER_CALL) {
    throw new ToolError(`At most ${MAX_SUGGESTIONS_PER_CALL} suggestions per call.`)
  }

  const idsByKind = new Map<CatalogKind, string[]>()
  for (const entry of entries) idsByKind.set(entry.kind, [...(idsByKind.get(entry.kind) ?? []), entry.targetId])
  for (const [kind, ids] of idsByKind) {
    await requireCatalogIds(ctx, householdId, kind, [...new Set(ids)], { missing: 'allow' })
  }

  const answer: CreateSuggestionsAnswer = { added: 0, replaced: 0, skipped: [] }
  await prisma.$transaction(async (tx) => {
    await requireHouseholdRole(ctx, householdId, 'member', tx)

    const targets = new Map<CatalogKind, Map<string, TargetNames>>()
    const stored = new Map<string, SuggestionRow>()
    // The texts of rejected TEMPLATE proposals, per target, field and language.
    const rejectedProposals = new Map<string, string[]>()
    for (const [kind, ids] of idsByKind) {
      targets.set(kind, await readTargets(tx, householdId, kind, ids))
      const where = { householdId, [TARGET_COLUMN[kind]]: { in: ids } }
      const rows = (await tx.nameSuggestion.findMany({ where })) as SuggestionRow[]
      for (const row of rows) stored.set(keyOf(kind, row[TARGET_COLUMN[kind]] ?? '', row.field, row.lang), row)
      const rejections = await tx.nameProposalRejection.findMany({
        where,
        select: { [TARGET_COLUMN[kind]]: true, field: true, lang: true, text: true },
      })
      for (const row of rejections as unknown as ProposalRejectionRow[]) {
        const key = keyOf(kind, row[TARGET_COLUMN[kind]] ?? '', row.field, row.lang)
        rejectedProposals.set(key, [...(rejectedProposals.get(key) ?? []), row.text])
      }
    }

    const writes: { entry: SuggestionEntry; text: string; existing: SuggestionRow | undefined }[] = []
    const seen = new Set<string>()
    entries.forEach((entry, index) => {
      const skip = (reason: SkipReason) => answer.skipped.push({ index, reason })
      const target = targets.get(entry.kind)?.get(entry.targetId)
      if (!target) return skip('TARGET_NOT_FOUND')
      if (!fieldAllowed(entry.kind, entry.field)) return skip('FIELD_NOT_ON_KIND')
      if (!isNameLanguage(entry.lang)) return skip('UNKNOWN_LANGUAGE')
      const text = cleanNameText(entry.text)
      if (text === null) return skip('TEXT_INVALID')
      if (filledText(target, entry.field, entry.lang) !== '') return skip('ALREADY_FILLED')
      const key = keyOf(entry.kind, entry.targetId, entry.field, entry.lang)
      if (seen.has(key)) return skip('DUPLICATE_IN_CALL')
      const existing = stored.get(key)
      if (existing && existing.state === 'rejected' && sameText(existing.text, text)) return skip('REJECTED_BEFORE')
      // A template proposal a manager rejected (plan PR M1b): the same "no".
      if ((rejectedProposals.get(key) ?? []).some((t) => sameText(t, text))) return skip('REJECTED_BEFORE')
      if (existing && existing.state === 'pending' && existing.text === text) return skip('ALREADY_PENDING')
      // A copy is not a translation, except for a store name (owner answer Q10).
      const others = Object.entries(target[entry.field]).filter(([lang]) => lang !== entry.lang)
      if (entry.kind !== 'vendor' && others.some(([, value]) => value && sameText(value, text))) {
        return skip('COPY_OF_OTHER_LANGUAGE')
      }
      seen.add(key)
      writes.push({ entry, text, existing })
    })

    const pending = await tx.nameSuggestion.count({ where: { householdId, state: 'pending' } })
    const newPending = writes.filter((w) => w.existing?.state !== 'pending').length
    if (pending + newPending > MAX_PENDING_SUGGESTIONS) throw new ToolError(TOO_MANY_PENDING)

    for (const { entry, text, existing } of writes) {
      const column = TARGET_COLUMN[entry.kind]
      await tx.nameSuggestion.upsert({
        where: uniqueWhere(column, entry.targetId, entry.field, entry.lang),
        create: {
          householdId,
          [column]: entry.targetId,
          field: entry.field,
          lang: entry.lang,
          text,
          source: 'mcp',
          suggestedById: userId,
        },
        update: { text, source: 'mcp', suggestedById: userId, state: 'pending', rejectedAt: null },
        select: { id: true },
      })
      if (existing) answer.replaced += 1
      else answer.added += 1
    }
  })

  if (answer.added + answer.replaced > 0) {
    await (deps.publish ?? ((c, h) => publishHouseholdChange(c, ['CATALOG'], h)))(ctx, householdId)
  }
  return answer
}

function keyOf(kind: CatalogKind, id: string, field: string, lang: string): string {
  return `${kind}:${id}:${field}:${lang}`
}

/** The upsert `where` of one target's compound unique key. */
/** The upsert `where` of one rejected template proposal's compound unique key. */
export function proposalUniqueWhere(
  column: TargetColumn,
  targetId: string,
  field: NameField,
  lang: string,
  text: string,
): Prisma.NameProposalRejectionWhereUniqueInput {
  const key = { [`${column}_field_lang_text`]: { [column]: targetId, field, lang, text } }
  return key as unknown as Prisma.NameProposalRejectionWhereUniqueInput
}

export function uniqueWhere(
  column: TargetColumn,
  targetId: string,
  field: NameField,
  lang: string,
): Prisma.NameSuggestionWhereUniqueInput {
  const key = { [`${column}_field_lang`]: { [column]: targetId, field, lang } }
  return key as unknown as Prisma.NameSuggestionWhereUniqueInput
}
