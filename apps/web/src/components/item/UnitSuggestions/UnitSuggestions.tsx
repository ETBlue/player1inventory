// Unit suggestions for a unit name field (catalog names, plan task F.3;
// design decision D20 and Appendix A).
//
// While the person types a unit in the app language, a list shows the rows
// of the built-in unit table (`templateUnits`, 44 rows) whose names contain
// the text, in either language (`namesInclude`). Each row reads
// "app name · other name", for example "piece · 顆". A pick sets the field's
// WHOLE map to the row's names, so both languages are filled at once.
//
// The field stays free text: a unit that is not in the table is fine, and
// the list then simply shows nothing.
//
// How to use it: `useUnitSuggestions` gives the props for a
// `LocalizedNameField` (`onChange`, `inputProps`, `suggestions`). The input
// becomes an ARIA combobox (the same pattern as `NewItemDialog`): focus
// stays on the input, the highlighted row is named by
// `aria-activedescendant`, and the keys are handled on the input:
//
// | Key        | What it does                                         |
// |------------|------------------------------------------------------|
// | ArrowDown  | opens the list, or moves the highlight down          |
// | ArrowUp    | opens the list, or moves the highlight up            |
// | Enter      | picks the highlighted row (only when one is)         |
// | Escape     | closes the list                                      |
//
// No row is highlighted until an arrow key is pressed, so Enter on typed
// text does what it did before (for example, it submits the form).
//
// A Radix dialog closes on Escape in the CAPTURE phase, before the input
// sees the key. A dialog that holds a unit field passes
// `keepDialogOpenForSuggestions` as its `onEscapeKeyDown`, so Escape closes
// the list first and the dialog only on a second press.
import {
  type ComponentProps,
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { type TemplateUnit, templateUnits } from '@/data/units'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { nameFieldText } from '@/lib/nameField'
import { cn } from '@/lib/utils'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  namesInclude,
} from '@/types'

/** The table rows whose names contain `text`, in table order. */
export function matchUnits(text: string): TemplateUnit[] {
  const query = text.trim()
  if (query === '') return []
  return templateUnits.filter((unit) => namesInclude(unit.names, query))
}

/** A row's text: "app name · other name", for example "piece · 顆". */
export function unitRowText(
  names: TemplateUnit['names'],
  language: NameLanguage,
): string {
  const others = NAME_LANGUAGES.filter((lang) => lang !== language)
  return [names[language], ...others.map((lang) => names[lang])].join(' · ')
}

// The data attribute an open list puts on its input. Read by
// `keepDialogOpenForSuggestions`.
const OPEN_ATTRIBUTE = 'data-unit-suggestions-open'

/**
 * For a Radix dialog's `onEscapeKeyDown`: Escape on a unit field with an
 * open list closes only the list (the input's own key handler does that),
 * not the dialog.
 */
export function keepDialogOpenForSuggestions(event: globalThis.KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLElement && target.hasAttribute(OPEN_ATTRIBUTE)) {
    event.preventDefault()
  }
}

export interface UnitSuggestionsProps {
  /** The listbox id; option ids are `${id}-opt-${index}` */
  id: string
  rows: readonly TemplateUnit[]
  /** The highlighted row, or -1 for none */
  activeIndex: number
  language: NameLanguage
  onPick: (unit: TemplateUnit) => void
  onHover: (index: number) => void
}

/** The list itself. Most callers use `useUnitSuggestions` instead. */
export function UnitSuggestions({
  id,
  rows,
  activeIndex,
  language,
  onPick,
  onHover,
}: UnitSuggestionsProps) {
  const { t } = useTranslation()
  return (
    // The list floats over the fields below it, so opening and closing it
    // never moves them. (An inline list that closes on blur would move a
    // button between the press and the release of a click, and the click
    // would be lost.)
    <div className="relative">
      <div
        id={id}
        role="listbox"
        aria-label={t('items.form.unitSuggestions')}
        className="absolute inset-x-0 top-1 z-20 max-h-48 overflow-y-auto rounded-sm border border-accessory bg-background-surface shadow-md divide-y divide-accessory-default"
      >
        {rows.map((unit, index) => {
          const active = index === activeIndex
          return (
            // biome-ignore lint/a11y/useFocusableInteractive: virtual focus via aria-activedescendant on the combobox input
            // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the combobox input's onKeyDown
            <div
              key={unit.key}
              id={`${id}-opt-${index}`}
              role="option"
              aria-selected={active}
              className={cn(
                'px-3 py-1 text-sm cursor-pointer',
                active && 'bg-background-elevated',
              )}
              // Keep the focus on the input, so its blur does not close the
              // list before the click lands
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onHover(index)}
              onClick={() => onPick(unit)}
            >
              {unitRowText(unit.names, language)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export interface UseUnitSuggestionsOptions {
  /** The field's map */
  value: LocalizedNames
  /** The field's own change handler */
  onChange: (next: LocalizedNames) => void
  /** `false` turns the list off (a read-only or disabled field) */
  enabled?: boolean
}

export interface UnitSuggestionsFieldProps {
  onChange: (next: LocalizedNames) => void
  inputProps: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'id'>
  suggestions: React.ReactNode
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
}: UseUnitSuggestionsOptions): UnitSuggestionsFieldProps {
  const language = useAppLanguage()
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const text = nameFieldText(value, language)
  const rows = useMemo(() => matchUnits(text), [text])
  const shown = enabled && open && rows.length > 0

  // A new text gives a new list: no row is highlighted yet.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on every new list
  useEffect(() => {
    setActiveIndex(-1)
  }, [rows])

  // Keep the highlighted row in view in a long list.
  useEffect(() => {
    if (!shown || activeIndex < 0) return
    document
      .getElementById(`${listboxId}-opt-${activeIndex}`)
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [shown, activeIndex, listboxId])

  const pick = (unit: TemplateUnit) => {
    // The WHOLE map: both languages of the row
    onChange({ ...unit.names })
    setOpen(false)
  }

  const handleChange = (next: LocalizedNames) => {
    // Only typing in the app-language input opens the list. A change in
    // the fold leaves it as it is.
    if (nameFieldText(next, language) !== text) setOpen(true)
    onChange(next)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!enabled) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (rows.length === 0) return
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      if (!shown) {
        setOpen(true)
        setActiveIndex(step === 1 ? 0 : rows.length - 1)
        return
      }
      setActiveIndex((prev) =>
        prev < 0
          ? step === 1
            ? 0
            : rows.length - 1
          : (prev + step + rows.length) % rows.length,
      )
    } else if (e.key === 'Enter') {
      const unit = shown && activeIndex >= 0 ? rows[activeIndex] : undefined
      if (!unit) return
      e.preventDefault()
      pick(unit)
    } else if (e.key === 'Escape') {
      if (!shown) return
      e.preventDefault()
      setOpen(false)
    }
  }

  const activeId =
    shown && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined

  return {
    onChange: handleChange,
    inputProps: enabled
      ? {
          role: 'combobox',
          'aria-expanded': shown,
          'aria-autocomplete': 'list',
          autoComplete: 'off',
          ...(shown ? { 'aria-controls': listboxId } : {}),
          ...(activeId ? { 'aria-activedescendant': activeId } : {}),
          ...(shown ? { [OPEN_ATTRIBUTE]: 'true' } : {}),
          onKeyDown: handleKeyDown,
          onBlur: () => setOpen(false),
        }
      : {},
    suggestions: shown ? (
      <UnitSuggestions
        id={listboxId}
        rows={rows}
        activeIndex={activeIndex}
        language={language}
        onPick={pick}
        onHover={setActiveIndex}
      />
    ) : null,
  }
}
