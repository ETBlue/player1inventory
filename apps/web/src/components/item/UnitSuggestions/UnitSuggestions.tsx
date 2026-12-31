// Unit suggestions for a unit name field (catalog names, plan task F.3;
// design decision D20 and Appendix A).
//
// While the person types a unit in the app language, a list shows the rows
// of the built-in unit table (`templateUnits`, 60 rows) whose names contain
// the text, in either language (`namesInclude`). Each row reads
// "app name · other name", for example "piece · 顆". A pick sets the field's
// WHOLE map to the row's names, so both languages are filled at once.
//
// The field stays free text: a unit that is not in the table is fine, and
// the list then simply shows nothing.
//
// How to use it: `useUnitSuggestions` gives the props for a
// `LocalizedNameField` (`onChange`, `inputProps`, `suggestions`). The input
// becomes an ARIA combobox with the shared `SuggestionList`
// (`components/shared/SuggestionList`): the keys, the IME guard, the
// popover in a portal and the focus rules are written there.
//
// `fold: false` (a field with no "Other languages" fold, such as a create
// dialog): the person cannot see the other language, so typing keeps ONLY
// the app language. A pick still sets both languages; the picked map holds
// until the text changes again.
//
// `proposals` (catalog templates plan PR M2c): the AI and template
// proposals of the item's empty unit languages (`useNameProposals`). The
// ones for the APP language join this list as its first group; a pick puts
// the text in the app-language input only (not both languages, unlike a
// row of the table). The rest come back as `proposals` for the field's fold.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProposalCombobox } from '@/components/shared/NameProposals'
import type { SuggestionCombobox } from '@/components/shared/SuggestionList'
import { type TemplateUnit, templateUnits } from '@/data/units'
import { useCommittedText } from '@/hooks/useCommittedText'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { nameFieldText, withNameFieldText } from '@/lib/nameField'
import type { NameFieldProposals, NameProposal } from '@/lib/nameProposals'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  namesInclude,
} from '@/types'

/**
 * The table rows whose names, or EN aliases (none now: "jar" became a row
 * of its own on 2026-12-31), contain `text`,
 * in table order.
 */
export function matchUnits(text: string): TemplateUnit[] {
  const query = text.trim()
  if (query === '') return []
  return templateUnits.filter(
    (unit: TemplateUnit) =>
      namesInclude(unit.names, query) ||
      (unit.aliases?.en ?? []).some((alias) =>
        namesInclude({ en: alias }, query),
      ),
  )
}

/** A row's text: "app name · other name", for example "piece · 顆". */
export function unitRowText(
  names: TemplateUnit['names'],
  language: NameLanguage,
): string {
  const others = NAME_LANGUAGES.filter((lang) => lang !== language)
  return [names[language], ...others.map((lang) => names[lang])].join(' · ')
}

export interface UseUnitSuggestionsOptions {
  /** The field's map */
  value: LocalizedNames
  /** The field's own change handler */
  onChange: (next: LocalizedNames) => void
  /** `false` turns the list off (a read-only or disabled field) */
  enabled?: boolean
  /**
   * The same `fold` as the field (default `true`). `false`: typing keeps
   * only the app language, because the person cannot see the other one.
   */
  fold?: boolean
  /** The proposals of the item's empty unit languages (plan PR M2c) */
  proposals?: NameFieldProposals | undefined
  /** A proposal was picked (plan PR M2c, `useNameProposalFills`) */
  onProposalPick?:
    | ((lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
}

export interface UnitSuggestionsFieldProps {
  onChange: (next: LocalizedNames) => void
  inputProps: SuggestionCombobox['inputProps']
  suggestions: SuggestionCombobox['suggestions']
  /** The proposals of the fold languages, for the field (plan PR M2c) */
  proposals: NameFieldProposals | undefined
  /** Passed on to the field, for the picks in the fold */
  onProposalPick:
    | ((lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
}

/**
 * The props that turn a `LocalizedNameField` into a unit field with
 * suggestions. Spread them on the field:
 * `<LocalizedNameField … {...useUnitSuggestions({ value, onChange })} />`.
 */
export function useUnitSuggestions({
  value,
  onChange,
  enabled = true,
  fold = true,
  proposals,
  onProposalPick,
}: UseUnitSuggestionsOptions): UnitSuggestionsFieldProps {
  const { t } = useTranslation()
  const language = useAppLanguage()

  const text = nameFieldText(value, language)
  // The list waits while an IME composes (design guide *Patterns › Search*)
  const { committed, compositionProps } = useCommittedText(text)
  const rows = useMemo(() => matchUnits(committed), [committed])

  const combobox = useProposalCombobox<TemplateUnit>({
    proposals: proposals?.[language],
    language,
    enabled,
    // One language only: the proposal is for this empty language
    onPickProposal: (picked, proposal) => {
      onChange(withNameFieldText(value, language, picked))
      onProposalPick?.(language, proposal)
    },
    search: {
      rows,
      enabled,
      label: t('items.form.unitSuggestions'),
      rowKey: (unit) => unit.key,
      renderRow: (unit) => unitRowText(unit.names, language),
      // The WHOLE map: both languages of the row
      onPick: (unit) => onChange({ ...unit.names }),
    },
  })

  // The app language is handled here; the field gets the rest
  const foldProposals = useMemo(() => {
    if (!proposals) return undefined
    const { [language]: _app, ...rest } = proposals
    return rest
  }, [proposals, language])

  const handleChange = (next: LocalizedNames) => {
    const typed = nameFieldText(next, language)
    // Only typing in the app-language input opens the list. A change in
    // the fold leaves it as it is.
    if (typed === text) {
      onChange(next)
      return
    }
    combobox.typed()
    combobox.open()
    // With no fold, a hidden other language (from an earlier pick) must not
    // be saved under a new text the person typed
    onChange(fold ? next : withNameFieldText({}, language, typed))
  }

  return {
    onChange: handleChange,
    inputProps: { ...combobox.inputProps, ...compositionProps },
    suggestions: combobox.suggestions,
    proposals: foldProposals,
    onProposalPick,
  }
}
