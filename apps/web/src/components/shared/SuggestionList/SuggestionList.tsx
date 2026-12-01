// A suggestion list under a text field: an ARIA combobox with a listbox in a
// Radix Popover (catalog names PR 5 task F.3, made shared in PR 6 task P.2).
//
// Two lists use it: the unit list (`UnitSuggestions`, a pick sets both unit
// languages) and the template list (`TemplateSuggestions`, a pick opens the
// apply dialog and does not change the field). Both behave the same:
//
// - The focus stays on the input. The highlighted row is named by
//   `aria-activedescendant`, and the keys are handled on the input:
//
//   | Key        | What it does                                         |
//   |------------|------------------------------------------------------|
//   | ArrowDown  | opens the list, or moves the highlight down          |
//   | ArrowUp    | opens the list, or moves the highlight up            |
//   | Enter      | picks the highlighted row (only when one is)         |
//   | Escape     | closes the list                                      |
//
// - No row is highlighted until an arrow key is pressed, so Enter on typed
//   text does what it did before (for example, it submits the form). A key
//   that the list does not use goes on to the caller's own `onKeyDown`.
// - A key pressed while an IME is composing (for example Zhuyin) is left to
//   the IME. It is not passed on to the caller's `onKeyDown` either.
// - The list opens only when the caller says so (`open()`, after the person
//   typed) and closes on a pick, Escape, a press outside it, or a blur.
// - The list is a Radix Popover, rendered in a portal and placed under the
//   field, or above it when there is no room below. So it is never cut off
//   by a parent with `overflow: hidden` (the quick edit dialog's accordion),
//   and opening or closing it never moves the fields below. The popover is
//   its own Radix layer: inside a dialog, Escape closes the list first, and
//   only a second Escape closes the dialog. It takes no focus.
// - The listbox, not each row, prevents `mousedown`, so a press anywhere in
//   the list (its scrollbar too) keeps the focus on the input, and the
//   input's blur does not close the list before a click lands.
import * as Popover from '@radix-ui/react-popover'
import {
  type ComponentProps,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react'
import { cn } from '@/lib/utils'

export interface SuggestionListProps<T> {
  /** The listbox id; option ids are `${id}-opt-${index}` */
  id: string
  /** The listbox's accessible name */
  label: string
  rows: readonly T[]
  rowKey: (row: T) => string
  renderRow: (row: T) => ReactNode
  /** The highlighted row, or -1 for none */
  activeIndex: number
  onPick: (row: T) => void
  onHover: (index: number) => void
  /** Radix closed the list (Escape, or a press outside it) */
  onClose: () => void
}

/**
 * The list itself, in a Radix Popover anchored right under the field.
 * Most callers use `useSuggestionCombobox` instead. Render it only while
 * the list shows.
 */
export function SuggestionList<T>({
  id,
  label,
  rows,
  rowKey,
  renderRow,
  activeIndex,
  onPick,
  onHover,
  onClose,
}: SuggestionListProps<T>) {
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
          aria-label={label}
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
          // On the listbox, not on each row: see the header
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            'z-50 w-[var(--radix-popover-trigger-width)] overflow-y-auto',
            'max-h-[min(12rem,var(--radix-popover-content-available-height))]',
            'rounded-sm border border-accessory bg-background-surface shadow-md',
            'divide-y divide-accessory-default',
          )}
        >
          {rows.map((row, index) => {
            const active = index === activeIndex
            return (
              // biome-ignore lint/a11y/useFocusableInteractive: virtual focus via aria-activedescendant on the combobox input
              // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the combobox input's onKeyDown
              <div
                key={rowKey(row)}
                id={`${id}-opt-${index}`}
                role="option"
                aria-selected={active}
                className={cn(
                  'px-3 py-1 text-sm cursor-pointer',
                  active && 'bg-background-elevated',
                )}
                onMouseEnter={() => onHover(index)}
                onClick={() => onPick(row)}
              >
                {renderRow(row)}
              </div>
            )
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export interface UseSuggestionComboboxOptions<T> {
  /**
   * The rows for the text now in the field. Keep the same array while the
   * text is the same (`useMemo`): a new array clears the highlight.
   */
  rows: readonly T[]
  /** `false` turns the list off (a read-only field, no right to use it) */
  enabled: boolean
  /** The listbox's accessible name */
  label: string
  rowKey: (row: T) => string
  renderRow: (row: T) => ReactNode
  /** A row was picked (click, or Enter on the highlighted row) */
  onPick: (row: T) => void
  /** The caller's own key handler, for the keys the list does not use */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement> | undefined
}

export interface SuggestionCombobox {
  /** Open the list (call it when the person typed in the field) */
  open: () => void
  /** Props for the input (`LocalizedNameField`'s `inputProps`) */
  inputProps: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'id'>
  /** The list, for `LocalizedNameField`'s `suggestions` slot */
  suggestions: ReactNode
}

/** The combobox state and props for one field with a suggestion list. */
export function useSuggestionCombobox<T>({
  rows,
  enabled,
  label,
  rowKey,
  renderRow,
  onPick,
  onKeyDown,
}: UseSuggestionComboboxOptions<T>): SuggestionCombobox {
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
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

  const pick = (row: T) => {
    setOpen(false)
    onPick(row)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // An IME (Zhuyin, Pinyin) is composing: Enter and the arrows are its own
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (rows.length > 0) {
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        if (!shown) {
          setOpen(true)
          setActiveIndex(step === 1 ? 0 : rows.length - 1)
        } else {
          setActiveIndex((prev) =>
            prev < 0
              ? step === 1
                ? 0
                : rows.length - 1
              : (prev + step + rows.length) % rows.length,
          )
        }
        return
      }
    } else if (e.key === 'Enter') {
      const row = shown && activeIndex >= 0 ? rows[activeIndex] : undefined
      if (row !== undefined) {
        e.preventDefault()
        pick(row)
        return
      }
    } else if (e.key === 'Escape') {
      if (shown) {
        e.preventDefault()
        setOpen(false)
        return
      }
    }
    onKeyDown?.(e)
  }

  const activeId =
    shown && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined

  return {
    open: () => setOpen(true),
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
      : onKeyDown
        ? { onKeyDown }
        : {},
    suggestions: shown ? (
      <SuggestionList
        id={listboxId}
        label={label}
        rows={rows}
        rowKey={rowKey}
        renderRow={renderRow}
        activeIndex={activeIndex}
        onPick={pick}
        onHover={setActiveIndex}
        onClose={() => setOpen(false)}
      />
    ) : null,
  }
}
