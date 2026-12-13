// Template suggestions for a catalog name field (catalog names, plan task
// P.2; design *Template suggestions* and *Which name fields get it*,
// decisions D6 and D16).
//
// While the person types a name in the app-language input, a list shows the
// template entries of the SAME kind whose names contain the text, in any
// language (`suggest` in `lib/templateSuggestions.ts`; the item and store
// rows once the template has loaded, `useTemplate`). Each row reads
// "app name · other name", for example "牛奶 · Milk".
//
// **The hook does not change the field.** It calls `onPick(entry)`; the
// caller fills its form with the template (template fill form, tasks F.6 to
// F.8; `useNameTemplateFill` for a name field). The person can also ignore
// the list and keep typing.
//
// Which fields get it: item, tag, tag type and vendor names. Not recipes or
// shelves (the template has none, issue #454) and not search boxes (D16).
// Not for a household `member`: a caller passes `onPick` only when
// `usePermissions().canEditCatalog` is true, and `enabled: false` for a
// read-only field.
//
// The list is the shared `SuggestionList` (the same combobox and popover as
// the unit list). How to use it: spread the returned props on the field:
// `<LocalizedNameField … {...useTemplateSuggestions({ kind, value, onChange, onPick })} />`.
//
// `proposals` (catalog templates plan PR M2c): the AI and template
// proposals of the row's empty languages (`useNameProposals`). The ones for
// the APP language join this list, as its first group, and the list opens
// on focus while it has any (`useProposalCombobox`). The rest (the fold
// languages) come back as `proposals`, so the spread passes them on to the
// field. A pick of a proposal puts its text in the app-language input only;
// it is not a template fill.
import { type KeyboardEventHandler, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProposalCombobox } from '@/components/shared/NameProposals'
import type { SuggestionCombobox } from '@/components/shared/SuggestionList'
import { useCommittedText } from '@/hooks/useCommittedText'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { nameFieldText, withNameFieldText } from '@/lib/nameField'
import type { NameFieldProposals, NameProposal } from '@/lib/nameProposals'
import { useTemplate } from '@/lib/templateLoader'
import {
  suggest,
  suggestionText,
  type TemplateKind,
  type TemplateSuggestion,
} from '@/lib/templateSuggestions'
import type { LocalizedNames, NameLanguage } from '@/types'

export interface UseTemplateSuggestionsOptions<K extends TemplateKind> {
  /** Which template rows to suggest: the field's own kind only */
  kind: K
  /** The field's map */
  value: LocalizedNames
  /** The field's own change handler. The list never calls it. */
  onChange: (next: LocalizedNames) => void
  /**
   * A row was picked. The field does not change. No `onPick`: no list (a
   * household member, or a caller that does not offer templates).
   */
  onPick?: ((entry: TemplateSuggestion<K>) => void) | undefined
  /** `false` turns the list off (a read-only field) */
  enabled?: boolean
  /** The caller's own key handler (a create dialog saves on Enter) */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement> | undefined
  /** The proposals of the row's empty languages (plan PR M2c) */
  proposals?: NameFieldProposals | undefined
  /** The field's `inputClassName`, for the proposal texts */
  textClassName?: string | undefined
  /** A proposal was picked (plan PR M2c, `useNameProposalFills`) */
  onProposalPick?:
    | ((lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
}

export interface TemplateSuggestionsFieldProps {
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
 * The props that give a `LocalizedNameField` the template list. Spread
 * them on the field.
 */
export function useTemplateSuggestions<K extends TemplateKind>({
  kind,
  value,
  onChange,
  onPick,
  enabled = true,
  onKeyDown,
  proposals,
  textClassName,
  onProposalPick,
}: UseTemplateSuggestionsOptions<K>): TemplateSuggestionsFieldProps {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const text = nameFieldText(value, language)
  // The list waits while an IME composes (design guide *Patterns › Search*)
  const { committed, compositionProps } = useCommittedText(text)
  // Item and store rows need the template, which loads on demand: this
  // starts the load and renders again when it is in
  const template = useTemplate()
  const rows = useMemo(
    // `template` is read so the list is built again once the template is in
    () =>
      template || kind === 'tag' || kind === 'tagType'
        ? suggest(kind, committed)
        : [],
    [kind, committed, template],
  )

  const combobox = useProposalCombobox<TemplateSuggestion<K>>({
    proposals: proposals?.[language],
    language,
    enabled,
    onPickProposal: (picked, proposal) => {
      onChange(withNameFieldText(value, language, picked))
      onProposalPick?.(language, proposal)
    },
    textClassName,
    search: {
      rows,
      enabled: enabled && onPick !== undefined,
      label: t('common.templateSuggestions'),
      rowKey: (entry) => entry.key,
      renderRow: (entry) => suggestionText(entry.names, language),
      // The hook does not change the field: the caller fills its form
      onPick: (entry) => onPick?.(entry),
    },
    onKeyDown,
  })

  // The app language is handled here; the field gets the rest
  const foldProposals = useMemo(() => {
    if (!proposals) return undefined
    const { [language]: _app, ...rest } = proposals
    return rest
  }, [proposals, language])

  return {
    onChange: (next) => {
      // Only typing in the app-language input opens the list. A change in
      // the fold leaves it as it is.
      if (nameFieldText(next, language) !== text) {
        combobox.typed()
        combobox.open()
      }
      onChange(next)
    },
    inputProps: { ...combobox.inputProps, ...compositionProps },
    suggestions: combobox.suggestions,
    proposals: foldProposals,
    onProposalPick,
  }
}
