// One name field for a catalog row, in every name language (catalog names,
// plan task F.1; design *The form*, decisions D3, D5 and D17).
//
// - The first field edits the name in the APP language. When that name is
//   missing, it shows the other name as a grey placeholder. The placeholder
//   is not a value: it is not sent and it does not make the form dirty (D5).
// - With `fold` (the default, for edit forms) a closed "Other languages"
//   fold follows, with one field per other language. Its summary shows the
//   other name: "Other languages · Milk" (D3). Create dialogs pass
//   `fold={false}`: they show the app-language field only.
// - `required` (the default) follows D5: the field is required only when no
//   language has a name. Unit fields pass `required={false}`.
//
// The field holds no state. The caller keeps the map; every change gives
// the whole map back, with only the edited language changed
// (`withNameFieldText` in `lib/nameField.ts`). A blank field removes its
// language. The text is not trimmed here, so a space can be typed;
// `nameSave` / `normaliseNames` trim when the map is saved.
import type { KeyboardEventHandler, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  hasAnyName,
  nameFieldPlaceholder,
  nameFieldText,
  withNameFieldText,
} from '@/lib/nameField'
import { cn } from '@/lib/utils'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  normaliseNames,
} from '@/types'

export interface LocalizedNameFieldProps {
  /** The id of the app-language input. A fold input gets `${id}-${lang}`. */
  id: string
  /** The visible label of the field, already translated */
  label: string
  /** The whole map. Missing languages are simply absent. */
  value: LocalizedNames
  /** Gets the whole map, with only the edited language changed */
  onChange: (next: LocalizedNames) => void
  /**
   * `true` (the default): the field is required when no language has a
   * name (D5), and then shows the required error. `false`: never required
   * (the unit fields: an item may have no unit).
   */
  required?: boolean
  /**
   * `true` (the default): show the "Other languages" fold. Create dialogs
   * pass `false` (D3).
   */
  fold?: boolean
  /**
   * The error under the app-language input. When not given, the field
   * shows `validation.required` while a required map is empty.
   */
  error?: string | undefined
  /**
   * The placeholder when the other language has no name to show, for
   * example "e.g. bottle" for a unit. The other name always wins (D5).
   */
  placeholder?: string | undefined
  /**
   * Shown right under the app-language input: the suggestion list of
   * plan tasks F.3 and P.2.
   */
  suggestions?: ReactNode
  /** Every input is `readOnly`; the fold can still be opened */
  readOnly?: boolean | undefined
  /** Every input is disabled */
  disabled?: boolean | undefined
  autoFocus?: boolean | undefined
  /** Classes for every input, for example `capitalize` for item names */
  inputClassName?: string | undefined
  /** For the app-language input: a create dialog saves on Enter */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement> | undefined
}

export function LocalizedNameField({
  id,
  label,
  value,
  onChange,
  required = true,
  fold = true,
  error,
  placeholder,
  suggestions,
  readOnly,
  disabled,
  autoFocus,
  inputClassName,
  onKeyDown,
}: LocalizedNameFieldProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const others = NAME_LANGUAGES.filter((lang) => lang !== language)

  // Required only when no language has a name (D5)
  const missing = required && !hasAnyName(value)
  const shownError = error ?? (missing ? t('validation.required') : undefined)

  // The summary names the other values: "Other languages · Milk" (D3)
  const clean = normaliseNames(value)
  const otherValues = others
    .map((lang) => clean[lang])
    .filter((name): name is string => name !== undefined)
  const summary = [t('common.otherLanguages'), ...otherValues].join(' · ')

  const languageName = (lang: NameLanguage) => t(`common.nameLanguages.${lang}`)

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          value={nameFieldText(value, language)}
          placeholder={nameFieldPlaceholder(value, language) ?? placeholder}
          onChange={(e) =>
            onChange(withNameFieldText(value, language, e.target.value))
          }
          readOnly={readOnly}
          disabled={disabled}
          autoFocus={autoFocus}
          onKeyDown={onKeyDown}
          aria-required={missing || undefined}
          aria-invalid={shownError !== undefined || undefined}
          className={inputClassName}
          error={shownError}
        />
        {suggestions}
      </div>

      {fold && others.length > 0 && (
        <details className="group rounded-sm border border-accessory">
          <summary
            className={cn(
              'cursor-pointer select-none px-2 py-1 text-sm',
              'text-foreground-muted',
            )}
          >
            {summary}
          </summary>
          <div className="space-y-2 px-2 pb-2">
            {others.map((lang) => (
              <div key={lang} className="space-y-1">
                <Label htmlFor={`${id}-${lang}`}>{languageName(lang)}</Label>
                <Input
                  id={`${id}-${lang}`}
                  // The visible label says only the language; the name also
                  // says which field, because a form can have three folds
                  aria-label={t('common.nameInLanguage', {
                    label,
                    language: languageName(lang),
                  })}
                  value={nameFieldText(value, lang)}
                  onChange={(e) =>
                    onChange(withNameFieldText(value, lang, e.target.value))
                  }
                  readOnly={readOnly}
                  disabled={disabled}
                  className={inputClassName}
                />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
