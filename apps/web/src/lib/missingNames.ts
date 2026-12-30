// The list of the "Missing names" page (catalog templates design 8; plan PR
// T3, task T3.1).
//
// A catalog row holds one name per language (`names`, catalog names design).
// A row with a name in one language only is "missing" the other one. This
// module lists every such row, in BOTH directions (owner answer Q10): a row
// with only an EN name misses its TW name, and a row with only a TW name
// misses its EN name. The app language does not matter.
//
// Rules:
// - Rows: items, tags, tag types, vendors, recipes, shelves (not the system
//   shelf: its name is a translated text, not a stored name), and each
//   item's two units. A unit with an EMPTY map is "no unit", not a missing
//   name (the `useUnitName` rule). Nutrients and effects join in phase 3.
// - A row with no name at all is not listed: there is nothing to translate.
// - A proposal comes from the template only (phase 1), computed here and
//   never stored. Rows match by `templateMatchKey` (design 6.4). When two
//   template rows match with different names, there is no proposal.
// - Units use the unit table with the rule of the one-time fill
//   (`lib/catalogNameFill.ts`): TW to EN always; EN to TW only for an EN
//   name of ONE unit, so "piece" and "bunch" get no proposal. A TW name of
//   two rows (罐: can, jar; 把: bunch, piece) gets BOTH EN names: the line
//   holds `proposal` and `moreProposals`, and the person picks one (owner
//   request of 2026-12-31). Read them with `templateProposals`.
// - A proposal only ever fills an EMPTY language.
// - A copy is not a translation: a proposal equal to the existing name is
//   dropped, except for vendors, whose names are often the same in both
//   languages (IKEA, 7-ELEVEN).
// - Phase 2 (design 9.6, plan PR M2): stored AI suggestions join the lines
//   through `withSuggestions`. A line can then hold an AI suggestion AND a
//   template proposal; the page shows both and the person picks one.
// - A template proposal a person rejected is stored (plan PR M2b: cloud
//   `NameProposalRejection`, local Dexie v27) and hidden by
//   `withoutRejectedProposals`, until the person restores it. The match is
//   the row, field, language and the TRIMMED text: a rejection of one text
//   does not hide another.

import { templateUnits } from '@/data/units'
import { type FillPair, unitNamePairs } from '@/lib/catalogNameFill'
import { namesOrLegacy } from '@/lib/catalogRows'
import type { Template } from '@/lib/templateLoader'
import { templateMatchKey } from '@/lib/templateMatch'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  namesFromLegacyName,
  normaliseNames,
} from '@/types'

/** The kinds of the page, in the order of its tables. */
export const MISSING_NAME_KINDS = [
  'item',
  'unit',
  'tag',
  'tagType',
  'vendor',
  'recipe',
  'shelf',
] as const
export type MissingNameKind = (typeof MISSING_NAME_KINDS)[number]

/** Which map of the row the name belongs to. Units live on the item. */
export type MissingNameField =
  | 'names'
  | 'packageUnitNames'
  | 'measurementUnitNames'

/** One line of the page: one row (or one unit), one empty language. */
export interface MissingName {
  /** Unique on the page: `kind:rowId:field` (`missingNameKey`). */
  key: string
  kind: MissingNameKind
  /** The id of the row. For a unit, the id of its item. */
  rowId: string
  field: MissingNameField
  /** The stored map, cleaned. Approve writes it with the new language. */
  names: LocalizedNames
  /** The name the row has (in the other language). */
  existing: string
  /** The empty language. */
  missing: NameLanguage
  /** A unit only: the names of its item, so the line can say whose unit. */
  ownerNames?: LocalizedNames
  /** The proposed name, if the template knows one. */
  proposal?: string
  /**
   * More template proposals, after `proposal`. Only a unit line with a TW
   * name of two rows has them (罐: "can", then "jar"). Never an empty list.
   */
  moreProposals?: string[]
  /** Where the proposal came from: the template (phase 1). */
  source?: 'template'
  /** A stored AI suggestion waiting for review (phase 2, design 9.6). */
  suggestion?: LineSuggestion
}

/** The part of a stored suggestion a line shows. */
export interface LineSuggestion {
  id: string
  text: string
  /** The name of the person whose token sent it; `null` for a gone account. */
  by: string | null
}

/**
 * A stored name suggestion (`nameSuggestions`), in the shape the page needs.
 * `kind` is the server's `CatalogKind`: an item unit is kind `item` with a
 * unit `field`. `nutrient` and `effect` are listed by the server but have no
 * line on this page yet (plan PR N3 adds nutrient names to the web).
 */
export interface NameSuggestionView {
  id: string
  kind: string
  targetId: string
  field: MissingNameField
  lang: string
  text: string
  by: string | null
  createdAt: string
  /** ISO 8601; set on a rejected suggestion only. */
  rejectedAt: string | null
}

/** A rejected suggestion with the line it belongs to (the Rejected list). */
export interface RejectedSuggestion {
  suggestion: NameSuggestionView
  line: MissingName
}

/**
 * A rejected TEMPLATE proposal (plan PR M2b): cloud `rejectedNameProposals`,
 * local Dexie v27. `kind` is the server's `CatalogKind`. `text` is trimmed.
 */
export interface NameProposalRejectionView {
  id: string
  kind: string
  targetId: string
  field: MissingNameField
  lang: string
  text: string
  /** The person who rejected it; `null` for a gone account and in local mode. */
  by: string | null
  /** ISO 8601. */
  rejectedAt: string
}

/** A rejected template proposal with the line it belongs to (the Rejected list). */
export interface RejectedProposal {
  rejection: NameProposalRejectionView
  line: MissingName
}

/** The page kind of a suggestion: an item's unit field is a `unit` line. */
export function lineKindOfSuggestion(
  suggestion: Pick<NameSuggestionView, 'kind' | 'field'>,
): MissingNameKind | undefined {
  if (suggestion.kind === 'item' && suggestion.field !== 'names') return 'unit'
  return (MISSING_NAME_KINDS as readonly string[]).includes(suggestion.kind)
    ? (suggestion.kind as MissingNameKind)
    : undefined
}

/** The server's `CatalogKind` of a line: a unit is a field of its item. */
export function catalogKindOfLine(line: Pick<MissingName, 'kind'>): string {
  return line.kind === 'unit' ? 'item' : line.kind
}

/** The key of one empty language of one row: `kind:rowId:field:lang`. */
function slotKey(
  kind: MissingNameKind,
  rowId: string,
  field: MissingNameField,
  lang: string,
): string {
  return `${kind}:${rowId}:${field}:${lang}`
}

function slotOfSuggestion(
  suggestion: Pick<NameSuggestionView, 'kind' | 'targetId' | 'field' | 'lang'>,
): string | undefined {
  const kind = lineKindOfSuggestion(suggestion)
  if (!kind) return undefined
  return slotKey(kind, suggestion.targetId, suggestion.field, suggestion.lang)
}

/**
 * The lines with their PENDING suggestion attached. A suggestion with no
 * line (its language is filled now, its row is gone, or it is a nutrient or
 * an effect) is left out: the server keeps it, and a write deletes it.
 */
export function withSuggestions(
  lines: readonly MissingName[],
  pending: readonly NameSuggestionView[],
): MissingName[] {
  if (pending.length === 0) return [...lines]
  const bySlot = new Map<string, NameSuggestionView>()
  for (const suggestion of pending) {
    const slot = slotOfSuggestion(suggestion)
    if (slot) bySlot.set(slot, suggestion)
  }
  return lines.map((line) => {
    const found = bySlot.get(
      slotKey(line.kind, line.rowId, line.field, line.missing),
    )
    if (!found) return line
    return {
      ...line,
      suggestion: { id: found.id, text: found.text, by: found.by },
    }
  })
}

/**
 * The REJECTED suggestions with the line each belongs to. A suggestion whose
 * language is filled now has no line and is left out: a restore would
 * delete it anyway (design 9.3).
 */
export function rejectedSuggestions(
  lines: readonly MissingName[],
  rejected: readonly NameSuggestionView[],
): RejectedSuggestion[] {
  const bySlot = new Map<string, MissingName>()
  for (const line of lines) {
    bySlot.set(slotKey(line.kind, line.rowId, line.field, line.missing), line)
  }
  const out: RejectedSuggestion[] = []
  for (const suggestion of rejected) {
    const slot = slotOfSuggestion(suggestion)
    const line = slot ? bySlot.get(slot) : undefined
    if (line) out.push({ suggestion, line })
  }
  return out
}

/**
 * The rejection key of one template proposal: the slot and the TRIMMED text,
 * the cloud's unique key (the server stores `cleanNameText(text)`).
 */
function rejectionKey(slot: string, text: string): string {
  return `${slot}:${text.trim()}`
}

/**
 * The lines without the template proposals a person rejected (plan PR M2b,
 * design 9.6 decision 3). A line keeps its AI suggestion; only `proposal`
 * (and `source`) go. A rejection of ANOTHER text for the same slot does not
 * hide this one.
 */
export function withoutRejectedProposals(
  lines: readonly MissingName[],
  rejections: readonly NameProposalRejectionView[],
): MissingName[] {
  if (rejections.length === 0) return [...lines]
  const rejected = new Set<string>()
  for (const rejection of rejections) {
    const slot = slotOfSuggestion(rejection)
    if (slot) rejected.add(rejectionKey(slot, rejection.text))
  }
  return lines.map((line) => {
    if (line.proposal === undefined) return line
    const slot = slotKey(line.kind, line.rowId, line.field, line.missing)
    const all = templateProposals(line)
    const kept = all.filter((text) => !rejected.has(rejectionKey(slot, text)))
    if (kept.length === all.length) return line
    const {
      proposal: _proposal,
      moreProposals: _more,
      source: _source,
      ...rest
    } = line
    const [first, ...more] = kept
    if (first === undefined) return rest
    return {
      ...rest,
      proposal: first,
      ...(more.length > 0 && { moreProposals: more }),
      source: 'template' as const,
    }
  })
}

/**
 * The rejected TEMPLATE proposals with the line each belongs to. A
 * rejection whose language is filled now (or whose row is gone) has no line
 * and is left out, like `rejectedSuggestions`.
 */
export function rejectedProposals(
  lines: readonly MissingName[],
  rejections: readonly NameProposalRejectionView[],
): RejectedProposal[] {
  const bySlot = new Map<string, MissingName>()
  for (const line of lines) {
    bySlot.set(slotKey(line.kind, line.rowId, line.field, line.missing), line)
  }
  const out: RejectedProposal[] = []
  for (const rejection of rejections) {
    const slot = slotOfSuggestion(rejection)
    const line = slot ? bySlot.get(slot) : undefined
    if (line) out.push({ rejection, line })
  }
  return out
}

interface NamedRow {
  id: string
  names?: LocalizedNames | null
  /** The old single name, read only when `names` holds nothing. */
  name?: string | null
}

export interface MissingNameItem extends NamedRow {
  packageUnitNames?: LocalizedNames | null
  packageUnit?: string | null
  measurementUnitNames?: LocalizedNames | null
  measurementUnit?: string | null
}

export interface MissingNameShelf extends NamedRow {
  type?: string
}

/** The household catalog, as the read hooks return it. */
export interface MissingNameCatalog {
  items: readonly MissingNameItem[]
  tags: readonly NamedRow[]
  tagTypes: readonly NamedRow[]
  vendors: readonly NamedRow[]
  recipes: readonly NamedRow[]
  shelves: readonly MissingNameShelf[]
}

/** The template parts the proposals read. */
export type MissingNameTemplate = Pick<
  Template,
  'templateItems' | 'templateTags' | 'templateTagTypes' | 'templateVendors'
>

export function missingNameKey(
  kind: MissingNameKind,
  rowId: string,
  field: MissingNameField,
): string {
  return `${kind}:${rowId}:${field}`
}

/** One template row's names, as the match reads them. */
type TemplateNames = { names: Required<LocalizedNames> }

/**
 * The missing name from the ONE template name it matches, or `undefined`
 * when no row or rows with different names match.
 */
function templateProposal(
  existing: string,
  missing: NameLanguage,
  rows: readonly TemplateNames[],
): string | undefined {
  const wanted = templateMatchKey(existing)
  if (wanted === '') return undefined
  const found = new Set<string>()
  for (const row of rows) {
    const matches = NAME_LANGUAGES.some(
      (lang) => templateMatchKey(row.names[lang]) === wanted,
    )
    if (matches) found.add(row.names[missing])
  }
  const [only] = found
  return found.size === 1 ? only : undefined
}

let unitPairs: { twToEn: FillPair[]; enToTw: FillPair[] } | undefined

/**
 * The unit proposals: the rule of the one-time fill (D20). EN to TW only
 * from an EN name of one row. TW to EN gives the EN name of every row with
 * that TW name: one for most, two for 罐 (can, jar) and 把 (bunch, piece),
 * in table order.
 */
function unitProposals(existing: string, missing: NameLanguage): string[] {
  if (!unitPairs) {
    unitPairs = unitNamePairs()
  }
  const from: NameLanguage = missing === 'tw' ? 'en' : 'tw'
  const pairs = missing === 'tw' ? unitPairs.enToTw : unitPairs.twToEn
  const wanted = existing.trim().toLowerCase()
  const texts = pairs
    .filter((pair) => pair[from].trim().toLowerCase() === wanted)
    .map((pair) => pair[missing])
  if (missing === 'tw' && texts.length !== 1) return []
  // `twToEn` is sorted by EN; put the texts back in table order
  return [...new Set(texts)].sort(
    (a, b) => unitTableIndex(a) - unitTableIndex(b),
  )
}

/** The index of the first table row with this EN name. */
function unitTableIndex(en: string): number {
  return templateUnits.findIndex((unit) => unit.names.en === en)
}

/** Every template proposal of a line: `proposal`, then `moreProposals`. */
export function templateProposals(line: MissingName): string[] {
  if (line.proposal === undefined) return []
  return [line.proposal, ...(line.moreProposals ?? [])]
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** The template proposals for one empty language: none, one, or (a unit) two. */
type Propose = (existing: string, missing: NameLanguage) => string[]

/** The lines of one map: one per empty language, when another one is set. */
function linesOf(
  kind: MissingNameKind,
  rowId: string,
  field: MissingNameField,
  names: LocalizedNames,
  propose: Propose,
  ownerNames?: LocalizedNames,
): MissingName[] {
  const set = NAME_LANGUAGES.filter((lang) => names[lang] !== undefined)
  const [firstSet] = set
  if (firstSet === undefined) return []
  const lines: MissingName[] = []
  for (const missing of NAME_LANGUAGES) {
    if (names[missing] !== undefined) continue
    const existing = names[firstSet] ?? ''
    // A copy is not a translation, except for a store name
    const [proposal, ...moreProposals] = propose(existing, missing).filter(
      (text) => kind === 'vendor' || !sameText(text, existing),
    )
    lines.push({
      key: missingNameKey(kind, rowId, field),
      kind,
      rowId,
      field,
      names,
      existing,
      missing,
      ...(ownerNames && { ownerNames }),
      ...(proposal !== undefined && { proposal }),
      ...(moreProposals.length > 0 && { moreProposals }),
      ...(proposal !== undefined && { source: 'template' as const }),
    })
  }
  return lines
}

/** A unit map, or the old single value when there is no map. */
function unitNames(
  map: LocalizedNames | null | undefined,
  legacy: string | null | undefined,
): LocalizedNames {
  return map ? normaliseNames(map) : namesFromLegacyName(legacy)
}

/**
 * Every missing name of the catalog, in the page order (`MISSING_NAME_KINDS`,
 * then the catalog order). Pass the template for proposals; without it the
 * lines have none (the sidebar count needs no proposal, so it never loads
 * the template).
 */
export function missingNames(
  catalog: MissingNameCatalog,
  template?: MissingNameTemplate,
): MissingName[] {
  const none: Propose = () => []
  const from =
    (rows: readonly TemplateNames[] | undefined): Propose =>
    (existing, missing) => {
      const text = rows ? templateProposal(existing, missing, rows) : undefined
      return text === undefined ? [] : [text]
    }
  const named = (
    kind: MissingNameKind,
    rows: readonly NamedRow[],
    propose: Propose,
  ) =>
    rows.flatMap((row) =>
      linesOf(
        kind,
        row.id,
        'names',
        namesOrLegacy(row.names, row.name),
        propose,
      ),
    )

  const items = named('item', catalog.items, from(template?.templateItems))
  // The unit table is not the template, but the page shows a unit proposal
  // only where it shows the others: with the template passed
  const unitPropose: Propose = template ? unitProposals : none
  const units = catalog.items.flatMap((item) => {
    const owner = namesOrLegacy(item.names, item.name)
    return [
      ...linesOf(
        'unit',
        item.id,
        'packageUnitNames',
        unitNames(item.packageUnitNames, item.packageUnit),
        unitPropose,
        owner,
      ),
      ...linesOf(
        'unit',
        item.id,
        'measurementUnitNames',
        unitNames(item.measurementUnitNames, item.measurementUnit),
        unitPropose,
        owner,
      ),
    ]
  })
  return [
    ...items,
    ...units,
    ...named('tag', catalog.tags, from(template?.templateTags)),
    ...named('tagType', catalog.tagTypes, from(template?.templateTagTypes)),
    ...named('vendor', catalog.vendors, from(template?.templateVendors)),
    ...named('recipe', catalog.recipes, none),
    ...named(
      'shelf',
      catalog.shelves.filter((shelf) => shelf.type !== 'system'),
      none,
    ),
  ]
}
