// The name proposals of ONE catalog row, for its Info tab (catalog templates
// plan PR M2c). Both modes.
//
// | Mode  | AI suggestion (pending only)       | Template proposal              |
// |-------|------------------------------------|--------------------------------|
// | cloud | `useNameSuggestions('pending')`    | `rowNameProposals` (template)  |
// | local | none (no server)                   | `rowNameProposals` (template)  |
//
// The proposals come from the STORED row, so only a language that is empty
// in the stored row gets any. They stay while the person types in that
// field, and go once a Save has filled the language (the row reads again).
//
// `enabled: false` (a household member, a read-only field): no request,
// no template load, and no proposals. `NameSuggestions` is in
// `QUERIES_BY_KIND.CATALOG`, so a suggestion an AI agent sends while the tab
// is open arrives live (the "New" mark, `components/shared/NameProposals`).
//
// The template loads on demand (`useTemplate`). A recipe or a shelf has no
// template rows, so it never starts the load.
import { useMemo } from 'react'
import {
  type NameProposalKind,
  type NameProposalRow,
  NO_ROW_PROPOSALS,
  type RowNameProposals,
  rowNameProposals,
} from '@/lib/nameProposals'
import { useTemplate } from '@/lib/templateLoader'
import { useNameSuggestions } from './useNameSuggestions'

export interface UseNameProposalsOptions {
  kind: NameProposalKind
  /** The stored row; `undefined` while it loads (no proposals) */
  row: NameProposalRow | undefined
  /** `false`: no proposals at all (a read-only field) */
  enabled: boolean
}

export function useNameProposals({
  kind,
  row,
  enabled,
}: UseNameProposalsOptions): RowNameProposals {
  const needsTemplate = kind !== 'recipe' && kind !== 'shelf'
  const template = useTemplate({ load: enabled && needsTemplate })
  const { data: pending } = useNameSuggestions('pending', { skip: !enabled })
  return useMemo(() => {
    if (!enabled || !row) return NO_ROW_PROPOSALS
    return rowNameProposals(
      kind,
      row,
      pending ?? [],
      needsTemplate ? template : undefined,
    )
  }, [enabled, row, kind, pending, template, needsTemplate])
}
