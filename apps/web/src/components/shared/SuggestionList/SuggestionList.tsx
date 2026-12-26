// A suggestion list under a text field: an ARIA combobox with a listbox
// right under it (catalog names PR 5 task F.3, made shared in PR 6 task P.2).
//
// Two lists use it: the unit list (`UnitSuggestions`, a pick sets both unit
// languages) and the template list (`TemplateSuggestions`, the caller fills
// its form on a pick). Both behave the same:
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
//   typed) and closes on a pick, Escape, or when the input loses the focus
//   (a press outside it, Tab).
// - The list is IN the page flow, right under the field: it pushes the
//   content below it down, and it never lies on top of anything. Until
//   2026-12-02 it was a Radix Popover in a portal, on top of the page. Then
//   it covered the button under the field (a dialog's "Add Vendor", the Add
//   item dialog's "Create"), and a person who typed a name and pressed that
//   button pressed a suggestion row instead. Inside the quick edit dialog's
//   accordion the list is not cut off: the open section's height is `auto`.
// - Escape: Radix dialogs listen for Escape on the document, in the capture
//   phase, before the input's own handler. So while the list shows, a
//   capture listener on `window` (which runs first) takes Escape: the first
//   Escape closes only the list, and a second one closes the dialog.
// - A press outside the list moves the focus, so the input's blur closes
//   the list. But the list is in the flow: closing it on `mousedown` would
//   move a button below it up before the `mouseup`, and the click would
//   miss. So a blur that comes while a pointer is down closes the list only
//   after the pointer is released (after the click).
// - The listbox, not each row, prevents `mousedown`, so a press anywhere in
//   the list (its scrollbar too) keeps the focus on the input, and the
//   input's blur does not close the list before a click lands.
//
// A third user since 2026-12-05: the entity switcher in the top bar
// (`EntitySwitcher`, design
// `docs/global/navigation/2026-12-05-entity-switcher-design.md`). It puts the
// search box and the list in a popover, so it uses four OPTIONAL options the
// first two users leave out, and nothing changes for them:
//
// | Option              | What it does                                          |
// |---------------------|-------------------------------------------------------|
// | `alwaysOpen`        | the list shows whenever it has rows: no open state,   |
// |                     | and Escape and the blur are left to the popover       |
// | `initialActiveIndex`| the row highlighted when a new list comes (default    |
// |                     | -1, none): the switcher starts on the current entry   |
// | `groupLabel`        | rows in a row with the same label are a `role=group`  |
// |                     | with a visible heading (the tag types)                |
// | `listClassName`     | classes merged onto the listbox (no border in a       |
// |                     | popover, a taller list)                               |
//
// Since catalog templates plan PR M2c the name proposals of an empty name
// field go through it too (`useProposalCombobox`, `components/shared/
// NameProposals`): the proposals are rows of their own, before the template
// or unit rows of the same input, and `groupLabel` names the two parts.
import {
  type ComponentProps,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type ReactNode,
  useEffect,
  useId,
  useRef,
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
  /**
   * The group of a row. Rows next to each other with the same label are
   * one `role="group"`, named by a visible heading. Left out: one flat list.
   */
  groupLabel?: ((row: T) => string | undefined) | undefined
  /** Classes merged onto the listbox */
  className?: string | undefined
}

/**
 * The list itself, in the page flow right under the field. Most callers use
 * `useSuggestionCombobox` instead. Render it only while the list shows.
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
  groupLabel,
  className,
}: SuggestionListProps<T>) {
  const renderOption = (row: T, index: number) => {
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
  }

  // Rows next to each other with the same group label, in list order. The
  // option ids keep the FLAT index, so `aria-activedescendant` and the keys
  // work the same with and without groups.
  const groups: { label: string | undefined; start: number; rows: T[] }[] = []
  if (groupLabel) {
    rows.forEach((row, index) => {
      const label = groupLabel(row)
      const last = groups[groups.length - 1]
      if (last && last.label === label) last.rows.push(row)
      else groups.push({ label, start: index, rows: [row] })
    })
  }

  return (
    <div
      id={id}
      role="listbox"
      aria-label={label}
      // On the listbox, not on each row: see the header
      onMouseDown={(e) => e.preventDefault()}
      className={cn(
        'mt-1 max-h-48 overflow-y-auto',
        'rounded-sm border border-accessory bg-background-surface',
        'divide-y divide-accessory-default',
        className,
      )}
    >
      {groupLabel
        ? groups.map((group, g) =>
            group.label === undefined ? (
              group.rows.map((row, i) => renderOption(row, group.start + i))
            ) : (
              // A listbox group (WAI-ARIA): a <fieldset> is a form group and
              // is not allowed inside a listbox
              // biome-ignore lint/a11y/useSemanticElements: see the line above
              <div
                key={`${group.label}-${group.start}`}
                role="group"
                aria-labelledby={`${id}-group-${g}`}
              >
                <div
                  id={`${id}-group-${g}`}
                  role="presentation"
                  className="px-3 pt-2 pb-1 text-xs font-medium text-foreground-muted"
                >
                  {group.label}
                </div>
                {group.rows.map((row, i) => renderOption(row, group.start + i))}
              </div>
            ),
          )
        : rows.map((row, index) => renderOption(row, index))}
    </div>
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
  /**
   * The list shows whenever it has rows (a search box in a popover). There
   * is no open state: Escape and the blur are left to the popover. Default
   * `false`: the list opens on `open()` and closes on a pick, Escape or blur
   */
  alwaysOpen?: boolean | undefined
  /** The row highlighted when a new list comes. Default -1: none */
  initialActiveIndex?: number | undefined
  /** See `SuggestionListProps.groupLabel` */
  groupLabel?: ((row: T) => string | undefined) | undefined
  /** Classes merged onto the listbox */
  listClassName?: string | undefined
}

export interface SuggestionCombobox {
  /** Open the list (call it when the person typed in the field) */
  open: () => void
  /** Props for the input (`LocalizedNameField`'s `inputProps`) */
  inputProps: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'id'>
  /** The list, for `LocalizedNameField`'s `suggestions` slot */
  suggestions: ReactNode
  /**
   * The highlighted row, or -1 for none. The entity switcher reads it for
   * the keys it handles itself (ArrowRight and ArrowLeft open and fold a
   * location row).
   */
  activeIndex: number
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
  alwaysOpen = false,
  initialActiveIndex = -1,
  groupLabel,
  listClassName,
}: UseSuggestionComboboxOptions<T>): SuggestionCombobox {
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(initialActiveIndex)
  const shown = enabled && (alwaysOpen || open) && rows.length > 0

  // A new text gives a new list: no row is highlighted yet (or the caller's
  // starting row, with `initialActiveIndex`).
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on every new list
  useEffect(() => {
    setActiveIndex(initialActiveIndex)
  }, [rows])

  // Keep the highlighted row in view in a long list.
  useEffect(() => {
    if (!shown || activeIndex < 0) return
    document
      .getElementById(`${listboxId}-opt-${activeIndex}`)
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [shown, activeIndex, listboxId])

  // Escape closes only the list, also inside a Radix dialog: see the header.
  // `window` capture runs before the dialog's `document` capture listener.
  useEffect(() => {
    if (!shown || alwaysOpen) return
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return
      const target = e.target
      if (
        !(target instanceof Element) ||
        target.getAttribute('aria-controls') !== listboxId
      )
        return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('keydown', onEscape, { capture: true })
    return () =>
      window.removeEventListener('keydown', onEscape, { capture: true })
  }, [shown, alwaysOpen, listboxId])

  // Is a pointer (mouse button, finger) down right now? Read by the blur.
  const pointerDown = useRef(false)
  useEffect(() => {
    if (!shown) return
    const down = () => {
      pointerDown.current = true
    }
    const up = () => {
      pointerDown.current = false
    }
    window.addEventListener('pointerdown', down, { capture: true })
    window.addEventListener('pointerup', up, { capture: true })
    window.addEventListener('pointercancel', up, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', down, { capture: true })
      window.removeEventListener('pointerup', up, { capture: true })
      window.removeEventListener('pointercancel', up, { capture: true })
    }
  }, [shown])

  // The focus left the input. With a pointer down (a press on a button
  // below the list), close the list only after the release and its click,
  // so the button does not move before the click lands.
  const handleBlur = () => {
    if (!pointerDown.current) {
      setOpen(false)
      return
    }
    const closeAfterRelease = () => {
      window.removeEventListener('pointerup', closeAfterRelease, true)
      window.removeEventListener('pointercancel', closeAfterRelease, true)
      // The click comes right after the `pointerup`, in the same task
      setTimeout(() => setOpen(false), 0)
    }
    window.addEventListener('pointerup', closeAfterRelease, true)
    window.addEventListener('pointercancel', closeAfterRelease, true)
  }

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
    }
    onKeyDown?.(e)
  }

  const activeId =
    shown && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined

  return {
    activeIndex: shown ? activeIndex : -1,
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
          // With `alwaysOpen` the popover owns closing: no blur handler
          ...(alwaysOpen ? {} : { onBlur: handleBlur }),
        }
      : onKeyDown
        ? {
            // The list is off, but the IME rule still holds: a key pressed
            // while it composes is not passed on (a create dialog's Enter)
            onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return
              onKeyDown(e)
            },
          }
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
        groupLabel={groupLabel}
        className={listClassName}
      />
    ) : null,
  }
}
