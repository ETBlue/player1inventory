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
//
// The error shows under the app-language input with the id `${id}-error`,
// and that input names it in `aria-describedby`. `inputProps` and the ref
// reach the app-language input only (a suggestion list needs combobox
// attributes, focus events and a ref, plan task F.3).
//
// `proposals` (catalog templates plan PR M2c): the AI and template
// proposals of each EMPTY language of the stored row (`useNameProposals`).
// An input with proposals gets them as a dropdown under it
// (`components/shared/NameProposals`); a pick puts the text in that input
// only. A caller whose app-language input already has a list of its own
// (`useTemplateSuggestions`, `useUnitSuggestions`) gives the proposals to
// that hook instead: the hook merges them into its list and hands back the
// rest (the fold languages) as `proposals` for this field.
import {
  type ComponentProps,
  forwardRef,
  type KeyboardEventHandler,
  type ReactNode,
  useLayoutEffect,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useProposalCombobox } from '@/components/shared/NameProposals'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  hasAnyName,
  nameFieldPlaceholder,
  nameFieldText,
  withNameFieldText,
} from '@/lib/nameField'
import type { NameFieldProposals, NameProposal } from '@/lib/nameProposals'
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
  /**
   * `true`: React's `autoFocus`. `'whenIdle'`: focus the app-language input
   * on mount only when nothing else has the focus. For a form that mounts
   * after its data has loaded: on a slow network the person may already be
   * somewhere else (the title switcher's search box), and a late focus
   * would take it away and close that list (bug doc
   * docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md).
   */
  autoFocus?: boolean | 'whenIdle' | undefined
  /** Classes for every input, for example `capitalize` for item names */
  inputClassName?: string | undefined
  /** For the app-language input: a create dialog saves on Enter */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement> | undefined
  /**
   * More props for the app-language input, spread after the component's
   * own, so they win (for example `role="combobox"`, `aria-expanded`,
   * `autoComplete="off"`, `onFocus`, `onBlur`, or an `onKeyDown` that
   * replaces the prop above). Its `aria-describedby` is joined with the
   * error id, not replaced.
   */
  inputProps?: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'id'>
  /**
   * A line right under the app-language input, before the error, for
   * example "Was: milk" after a template pick (template fill form, task
   * F.1). Its id is `${id}-was`, and the input names it in
   * `aria-describedby` after the `inputProps` id and before the error id.
   */
  description?: ReactNode
  /**
   * Makes the fold controlled: `true` opens it, `false` closes it. Left
   * out, the fold opens and closes on its own, as before.
   */
  foldOpen?: boolean | undefined
  /** Called with the new state when the fold opens or closes */
  onFoldOpenChange?: ((open: boolean) => void) | undefined
  /**
   * The picked items of a bulk edit hold different names (design 2026-12-05
   * bulk edit items, B9). The app-language input shows the placeholder
   * "Mixed" (it wins over every other placeholder), and names a hidden
   * "Mixed" text, id `${id}-mixed`, in `aria-describedby`, after the
   * `inputProps` id. The caller passes an empty map as `value`.
   */
  mixed?: boolean | undefined
  /**
   * The proposals of each empty language of the STORED row (plan PR M2c).
   * Each input with proposals gets a dropdown of them. Ignored on a
   * read-only or disabled field. See the header.
   */
  proposals?: NameFieldProposals | undefined
  /**
   * A proposal was picked in one language (plan PR M2c). A form passes
   * `useNameProposalFills().onPick(field)`, so Save can send a picked AI
   * suggestion through `applyNames`.
   */
  onProposalPick?:
    | ((lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
}

export const LocalizedNameField = forwardRef<
  HTMLInputElement,
  LocalizedNameFieldProps
>(function LocalizedNameField(
  {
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
    inputProps,
    description,
    foldOpen,
    onFoldOpenChange,
    mixed = false,
    proposals,
    onProposalPick,
  },
  ref,
) {
  // `'whenIdle'` (see the prop). A layout effect, so it runs after the old
  // page's elements are gone (their focus has moved to the body) and before
  // the passive effects: `NameProposals` still sees this as the mount focus
  // and keeps its list closed. Inside a dialog (Add Tag) the field always
  // takes the focus, as with `autoFocus`: the person just opened that dialog,
  // and the dialog keeps a focus that is already inside it. On a page, a
  // focus anywhere else (the title switcher's list) is left alone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on mount only
  useLayoutEffect(() => {
    if (autoFocus !== 'whenIdle') return
    const input = document.getElementById(id)
    if (!input) return
    const active = document.activeElement
    const dialog = input.closest('[role="dialog"]')
    const idle = dialog !== null || !active || active === document.body
    if (idle) input.focus()
  }, [])

  const { t } = useTranslation()
  const language = useAppLanguage()
  const others = NAME_LANGUAGES.filter((lang) => lang !== language)
  const proposalsOn = !readOnly && !disabled
  // The app-language input's own proposals list (a caller with a list of
  // its own handles this language itself, and leaves it out here)
  const appProposals = useProposalCombobox({
    proposals: proposals?.[language],
    language,
    enabled: proposalsOn,
    onPickProposal: (text, proposal) => {
      onChange(withNameFieldText(value, language, text))
      onProposalPick?.(language, proposal)
    },
    textClassName: inputClassName,
    // The list takes the keys it uses; the rest go to the caller's handler
    onKeyDown,
  })

  // Required only when no language has a name (D5)
  const missing = required && !hasAnyName(value)
  const shownError = error ?? (missing ? t('validation.required') : undefined)

  // The summary names the other values: "Other languages · Milk" (D3)
  const clean = normaliseNames(value)
  const otherValues = others
    .map((lang) => clean[lang])
    .filter((name): name is string => name !== undefined)
  const errorId = `${id}-error`
  const wasId = `${id}-was`
  const mixedId = `${id}-mixed`
  const hasDescription =
    description !== undefined && description !== null && description !== ''
  // The order matters (design section 9): the caller's own id, then the
  // description, then the error
  const describedBy =
    [
      inputProps?.['aria-describedby'],
      appProposals.inputProps['aria-describedby'],
      mixed ? mixedId : undefined,
      hasDescription ? wasId : undefined,
      shownError ? errorId : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined

  const languageName = (lang: NameLanguage) => t(`common.nameLanguages.${lang}`)

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <Input
          ref={ref}
          id={id}
          value={nameFieldText(value, language)}
          placeholder={
            mixed
              ? t('pantry.bulkEdit.mixed')
              : (nameFieldPlaceholder(value, language) ?? placeholder)
          }
          onChange={(e) => {
            appProposals.typed()
            appProposals.open()
            onChange(withNameFieldText(value, language, e.target.value))
          }}
          readOnly={readOnly}
          disabled={disabled}
          autoFocus={autoFocus === true}
          onKeyDown={
            onKeyDown &&
            ((e) => {
              // A key pressed while an IME composes is the IME's: its Enter
              // picks the characters and must not save the dialog (New
              // recipe, Add shelf). Safari sends keyCode 229 instead
              if (e.nativeEvent.isComposing || e.keyCode === 229) return
              onKeyDown(e)
            })
          }
          aria-required={missing || undefined}
          aria-invalid={shownError !== undefined || undefined}
          className={cn(
            inputClassName,
            // The same red border as `Input`'s own `error` prop. The text is
            // rendered below, because `Input` gives its error text no id.
            shownError && 'border-importance-destructive-foreground',
          )}
          {...appProposals.inputProps}
          {...inputProps}
          aria-describedby={describedBy}
        />
        {mixed && (
          <span id={mixedId} className="sr-only">
            {t('pantry.bulkEdit.mixed')}
          </span>
        )}
        {hasDescription && (
          <p id={wasId} className="text-xs text-foreground-muted">
            {description}
          </p>
        )}
        {shownError && (
          <p
            id={errorId}
            className="text-sm text-importance-destructive-foreground mt-1"
          >
            {shownError}
          </p>
        )}
        {suggestions}
        {appProposals.suggestions}
      </div>

      {fold && others.length > 0 && (
        <details
          className="group rounded-sm border border-accessory"
          // Controlled only when the caller passes `foldOpen`. The browser
          // still toggles the element on a summary click; `onToggle` tells
          // the caller, which then passes the new state back.
          {...(foldOpen !== undefined ? { open: foldOpen } : {})}
          onToggle={(e) => onFoldOpenChange?.(e.currentTarget.open)}
        >
          <summary
            className={cn(
              'cursor-pointer select-none px-2 py-1 text-sm',
              'text-foreground-muted',
            )}
          >
            {t('common.otherLanguages')}
            {otherValues.length > 0 && (
              <>
                {' · '}
                {/* The same classes as the inputs, so "capitalize" shows
                    "Milk" here too */}
                <span className={inputClassName}>
                  {otherValues.join(' · ')}
                </span>
              </>
            )}
          </summary>
          <div className="space-y-2 px-2 pb-2">
            {others.map((lang) => (
              <FoldNameInput
                key={lang}
                id={`${id}-${lang}`}
                lang={lang}
                // The visible label says only the language; the name also
                // says which field, because a form can have three folds
                accessibleName={t('common.nameInLanguage', {
                  label,
                  language: languageName(lang),
                })}
                languageName={languageName(lang)}
                text={nameFieldText(value, lang)}
                onTextChange={(text) =>
                  onChange(withNameFieldText(value, lang, text))
                }
                onProposalPick={(proposal) => onProposalPick?.(lang, proposal)}
                readOnly={readOnly}
                disabled={disabled}
                className={inputClassName}
                proposals={proposals?.[lang]}
                proposalsOn={proposalsOn}
              />
            ))}
          </div>
        </details>
      )}
    </div>
  )
})

interface FoldNameInputProps {
  id: string
  lang: NameLanguage
  accessibleName: string
  languageName: string
  text: string
  onTextChange: (text: string) => void
  onProposalPick: (proposal: NameProposal) => void
  readOnly: boolean | undefined
  disabled: boolean | undefined
  className: string | undefined
  proposals: readonly NameProposal[] | undefined
  proposalsOn: boolean
}

/** One input of the "Other languages" fold, with its proposals (PR M2c). */
function FoldNameInput({
  id,
  lang,
  accessibleName,
  languageName,
  text,
  onTextChange,
  onProposalPick,
  readOnly,
  disabled,
  className,
  proposals,
  proposalsOn,
}: FoldNameInputProps) {
  const combobox = useProposalCombobox({
    proposals,
    language: lang,
    enabled: proposalsOn,
    onPickProposal: (text, proposal) => {
      onTextChange(text)
      onProposalPick(proposal)
    },
    textClassName: className,
  })
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{languageName}</Label>
      <Input
        id={id}
        aria-label={accessibleName}
        value={text}
        onChange={(e) => {
          combobox.typed()
          combobox.open()
          onTextChange(e.target.value)
        }}
        readOnly={readOnly}
        disabled={disabled}
        className={className}
        {...combobox.inputProps}
      />
      {combobox.suggestions}
    </div>
  )
}
