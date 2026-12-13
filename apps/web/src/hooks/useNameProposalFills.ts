// Saving a picked AI suggestion from an Info tab the way Approve on the
// Missing names page saves it (owner decision 2026-12-13, plan PR M2c): with
// `applyNames` and the suggestion's id. The server fills the EMPTY language,
// deletes the pending suggestion of that slot, records `NAMES_FILLED` and
// publishes `CATALOG`.
//
// How a form uses it:
//
// 1. Pass `onPick(field)` to the name field (and to its template or unit
//    hook) as `onProposalPick`. A pick of an AI option (`ai` or `both`)
//    remembers the suggestion for that field and language; a pick of the
//    template option forgets it.
// 2. On Save, `plan(maps)` gives the maps WITHOUT the remembered languages
//    and the fills for them. The page's own mutation sends those maps, so
//    the language is written once, by `applyNames`.
// 3. After the page's mutation worked, `apply(fills)`. It rejects when
//    `applyNames` fails; the form shows the error (`showSaveError`) and puts
//    the name baseline back, so the name is unsaved again.
//
// The rules match the Missing names page (`useApproveMissingNames`):
//
// | Case | What is sent |
// |---|---|
// | the person picked the AI option and kept its text | `applyNames` with the text and `suggestionId` |
// | the person picked it, then edited the text | the edited text, still with `suggestionId` (the page sends a line's suggestion id with whatever text is in the field) |
// | the person picked it, then emptied the field | nothing for that language |
// | a template pick, or typed text with no AI pick | the page's normal Save, no `applyNames` |
// | `applyNames` answers `skipped` (someone filled it first) | a toast: "N names were filled by someone else in the meantime." |
//
// The order matters: `applyNames` fills only an EMPTY language, and the
// page's mutation sends the whole map, so it goes first and leaves the
// language out. One exception: the `names` map would be empty without the
// language (the person cleared the other name). Then the page's mutation
// keeps the language (a row must have a name), and no `applyNames` is sent.
//
// Cloud only: local mode has no stored suggestions, so `plan` gives no fill.
import { useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { MissingNameField } from '@/lib/missingNames'
import type { NameProposal, NameProposalKind } from '@/lib/nameProposals'
import { type LocalizedNames, type NameLanguage, normaliseNames } from '@/types'
import { useDataMode } from './useDataMode'
import { type NameFill, useNameSuggestionWrites } from './useNameSuggestions'

export type NameMaps = Partial<Record<MissingNameField, LocalizedNames>>

export interface NameFillPlan<M extends NameMaps> {
  /** The maps for the page's own mutation: without the filled languages */
  maps: M
  /** The fills for `applyNames`, empty when there is none */
  fills: NameFill[]
}

export interface NameProposalFills {
  /** The `onProposalPick` of the field (or hook) of one name map */
  onPick: (
    field: MissingNameField,
  ) => (lang: NameLanguage, proposal: NameProposal) => void
  /** Splits the maps the form is about to save. See the header */
  plan: <M extends NameMaps>(maps: M) => NameFillPlan<M>
  /** Sends the fills. Rejects when `applyNames` fails */
  apply: (fills: readonly NameFill[]) => Promise<void>
}

export function useNameProposalFills({
  kind,
  targetId,
}: {
  kind: NameProposalKind
  targetId: string | undefined
}): NameProposalFills {
  const { t } = useTranslation()
  const { mode } = useDataMode()
  const { apply: applyNames } = useNameSuggestionWrites()
  // field:lang → the suggestion id of the AI option picked last
  const picks = useRef(new Map<string, string>())

  const onPick = useCallback(
    (field: MissingNameField) =>
      (lang: NameLanguage, proposal: NameProposal) => {
        const key = `${field}:${lang}`
        if (proposal.source !== 'template' && proposal.suggestionId) {
          picks.current.set(key, proposal.suggestionId)
        } else {
          picks.current.delete(key)
        }
      },
    [],
  )

  const plan = useCallback(
    <M extends NameMaps>(maps: M): NameFillPlan<M> => {
      if (mode !== 'cloud' || !targetId || picks.current.size === 0) {
        return { maps, fills: [] }
      }
      const out: NameMaps = { ...maps }
      const fills: NameFill[] = []
      for (const [key, suggestionId] of picks.current) {
        const [field, lang] = key.split(':') as [MissingNameField, NameLanguage]
        const map = out[field]
        if (!map) continue
        const text = (map[lang] ?? '').trim()
        if (text === '') continue
        const { [lang]: _filled, ...rest } = map
        const stripped = normaliseNames(rest)
        // A row needs a name: keep the language in the page's write
        if (field === 'names' && Object.keys(stripped).length === 0) continue
        out[field] = stripped
        fills.push({ kind, targetId, field, lang, text, suggestionId })
      }
      return { maps: out as M, fills }
    },
    [mode, kind, targetId],
  )

  const apply = useCallback(
    async (fills: readonly NameFill[]) => {
      if (fills.length === 0) return
      const { skipped } = await applyNames(fills)
      for (const fill of fills) {
        picks.current.delete(`${fill.field}:${fill.lang}`)
      }
      if (skipped.length > 0) {
        toast.info(t('missingNames.filledMeanwhile', { count: skipped.length }))
      }
    },
    [applyNames, t],
  )

  return { onPick, plan, apply }
}
