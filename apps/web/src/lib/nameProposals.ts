// The proposals for the EMPTY name languages of ONE catalog row (catalog
// templates plan PR M2c; owner clarification of #636, 2026-12-13).
//
// The "Missing names" page lists every row at once (`lib/missingNames.ts`).
// The Info tabs (item, tag, tag type, vendor, recipe, shelf) show the same
// proposals for their own row, in a dropdown under each empty language
// field (`components/shared/NameProposals`). This module reuses the page's
// rules, so both places always agree:
//
// - `missingNamesOfRow` runs `missingNames` on a catalog of ONE row, so a
//   template proposal follows the same match, copy and unit rules.
// - `withSuggestions` attaches the stored PENDING AI suggestion of each
//   slot (cloud only). A rejected AI suggestion is never shown here.
// - `proposalsOfLines` turns the lines into one short list per field and
//   language: the AI suggestion first, then the template proposal. When the
//   two texts are the same (case and outer spaces ignored), ONE proposal
//   names both sources (`'both'`), as on the Missing names page.
//
// A language that is filled in the STORED row has no line, so it gets no
// proposal. A template proposal a person rejected (plan PR M2b: stored in
// both modes) is left out by `withoutRejectedProposals`, as on the Missing
// names page.
import {
  type MissingName,
  type MissingNameCatalog,
  type MissingNameField,
  type MissingNameItem,
  type MissingNameShelf,
  type MissingNameTemplate,
  missingNames,
  type NameProposalRejectionView,
  type NameSuggestionView,
  templateProposals,
  withoutRejectedProposals,
  withSuggestions,
} from '@/lib/missingNames'
import type { NameLanguage } from '@/types'

/** The catalog kinds with an Info tab. A unit is a field of its item. */
export type NameProposalKind =
  | 'item'
  | 'tag'
  | 'tagType'
  | 'vendor'
  | 'recipe'
  | 'shelf'

/** One proposal for one empty language of one field. */
export interface NameProposal {
  /** `both`: the AI text and the template text are the same */
  source: 'ai' | 'template' | 'both'
  text: string
  /**
   * An AI proposal: the name of the person whose token sent it, `null` for
   * a deleted account ("AI" alone).
   */
  by?: string | null
  /**
   * An AI proposal: the id of the stored suggestion. A Save of a picked AI
   * proposal sends it to `applyNames` (`useNameProposalFills`), as Approve
   * on the Missing names page does.
   */
  suggestionId?: string
  /**
   * An AI proposal: `id:text` of the stored suggestion. A new id or text
   * is a new suggestion (the "New" mark, `useNameProposalList`).
   */
  suggestionKey?: string
}

/** The proposals of one name field, by empty language. */
export type NameFieldProposals = Partial<Record<NameLanguage, NameProposal[]>>

/** The proposals of one row, by field. A field with none is `{}`. */
export type RowNameProposals = Record<MissingNameField, NameFieldProposals>

/** The stored row, as the Info tab has it. */
export type NameProposalRow = MissingNameItem & MissingNameShelf

export const NO_ROW_PROPOSALS: RowNameProposals = {
  names: {},
  packageUnitNames: {},
  measurementUnitNames: {},
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** The missing names of ONE row: `missingNames` on a one-row catalog. */
export function missingNamesOfRow(
  kind: NameProposalKind,
  row: NameProposalRow,
  template?: MissingNameTemplate,
): MissingName[] {
  const catalog: MissingNameCatalog = {
    items: kind === 'item' ? [row] : [],
    tags: kind === 'tag' ? [row] : [],
    tagTypes: kind === 'tagType' ? [row] : [],
    vendors: kind === 'vendor' ? [row] : [],
    recipes: kind === 'recipe' ? [row] : [],
    shelves: kind === 'shelf' ? [row] : [],
  }
  return missingNames(catalog, template)
}

/**
 * The proposals of one line: AI first, then the template, or one `both`. A
 * unit with a TW name of two rows has two template proposals (罐: "can",
 * then "jar"); the one the AI also sent becomes the `both` row.
 */
export function proposalsOfLine(line: MissingName): NameProposal[] {
  const ai = line.suggestion
  const templates = templateProposals(line)
  const list: NameProposal[] = []
  const same =
    ai === undefined
      ? -1
      : templates.findIndex((text) => sameText(ai.text, text))
  if (ai) {
    list.push({
      source: same >= 0 ? 'both' : 'ai',
      text: ai.text,
      by: ai.by,
      suggestionId: ai.id,
      suggestionKey: `${ai.id}:${ai.text}`,
    })
  }
  templates.forEach((text, index) => {
    if (index !== same) list.push({ source: 'template', text })
  })
  return list
}

/** The lines of one row, as proposals by field and language. */
export function proposalsOfLines(
  lines: readonly MissingName[],
): RowNameProposals {
  const out: RowNameProposals = {
    names: {},
    packageUnitNames: {},
    measurementUnitNames: {},
  }
  for (const line of lines) {
    const list = proposalsOfLine(line)
    if (list.length > 0) out[line.field][line.missing] = list
  }
  return out
}

/**
 * Everything at once: the proposals of one row, with the household's
 * PENDING suggestions (`[]` in local mode), without the rejected template
 * proposals.
 */
export function rowNameProposals(
  kind: NameProposalKind,
  row: NameProposalRow,
  pending: readonly NameSuggestionView[],
  template?: MissingNameTemplate,
  rejections: readonly NameProposalRejectionView[] = [],
): RowNameProposals {
  const lines = withoutRejectedProposals(
    missingNamesOfRow(kind, row, template),
    rejections,
  )
  return proposalsOfLines(withSuggestions(lines, pending))
}

/** `true` when the field has at least one proposal for this language. */
export function hasProposals(
  proposals: NameFieldProposals | undefined,
  lang: NameLanguage,
): boolean {
  return (proposals?.[lang]?.length ?? 0) > 0
}
