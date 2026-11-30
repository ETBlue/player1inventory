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
// text does what it did before (for example, it submits the form). A key
// pressed while an IME is composing (for example Zhuyin) is left to the IME.
//
// The list is a Radix Popover, rendered in a portal and placed under the
// field, or above it when there is no room below. So it is never cut off by
// a parent with `overflow: hidden` (the quick edit dialog's Stock settings
// accordion), and opening or closing it never moves the fields below. The
// popover is its own Radix layer: inside a dialog, Escape closes the list
// first, and only a second Escape closes the dialog. It takes no focus; the
// focus stays on the input.
//
// `fold: false` (a field with no "Other languages" fold, such as a create
// dialog): the person cannot see the other language, so typing keeps ONLY
// the app language. A pick still sets both languages; the picked map holds
// until the text changes again.
import * as Popover from '@radix-ui/react-popover'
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
import { nameFieldText, withNameFieldText } from '@/lib/nameField'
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

export interface UnitSuggestionsProps {
  /** The listbox id; option ids are `${id}-opt-${index}` */
  id: string
  rows: readonly TemplateUnit[]
  /** The highlighted row, or -1 for none */
  activeIndex: number
  language: NameLanguage
  onPick: (unit: TemplateUnit) => void
  onHover: (index: number) => void
  /** Radix closed the list (Escape, or a press outside it) */
  onClose: () => void
}

/**
 * The list itself, in a Radix Popover anchored right under the field.
 * Most callers use `useUnitSuggestions` instead. Render it only while the
 * list shows.
 */
export function UnitSuggestions({
  id,
  rows,
  activeIndex,
  language,
  onPick,
  onHover,
  onClose,
}: UnitSuggestionsProps) {
  const { t } = useTranslation()
  // The input that owns the list names it in `aria-controls`. A press on
  // that input is not "outside": it must not close the list.
  const isOwnInput = (target: EventTarget | null) =>
    target instanceof Element &&
    target.closest(`[aria-controls="${CSS.escape(id)}"]`) !== null
  return (
    <Popover.Root
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      {/* An empty block right under the input: the list's place and width */}
      <Popover.Anchor asChild>
        <div className="h-0" />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          // The popover's own `role="dialog"` and id are replaced: the
          // content IS the listbox the input controls
          id={id}
          role="listbox"
          aria-label={t('items.form.unitSuggestions')}
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          // The focus stays on the input, before and after
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (isOwnInput(e.target)) e.preventDefault()
          }}
          // On the listbox, not on each row: a press anywhere in the list,
          // its scrollbar too, keeps the focus on the input, so the input's
          // blur does not close the list before a click lands
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            'z-50 w-[var(--radix-popover-trigger-width)] overflow-y-auto',
            'max-h-[min(12rem,var(--radix-popover-content-available-height))]',
            'rounded-sm border border-accessory bg-background-surface shadow-md',
            'divide-y divide-accessory-default',
          )}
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
                onMouseEnter={() => onHover(index)}
                onClick={() => onPick(unit)}
              >
                {unitRowText(unit.names, language)}
              </div>
            )
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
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
  fold = true,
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
    const typed = nameFieldText(next, language)
    // Only typing in the app-language input opens the list. A change in
    // the fold leaves it as it is.
    if (typed === text) {
      onChange(next)
      return
    }
    setOpen(true)
    // With no fold, a hidden other language (from an earlier pick) must not
    // be saved under a new text the person typed
    onChange(fold ? next : withNameFieldText({}, language, typed))
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!enabled) return
    // An IME (Zhuyin, Pinyin) is composing: Enter and the arrows are its own
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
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
        onClose={() => setOpen(false)}
      />
    ) : null,
  }
}
