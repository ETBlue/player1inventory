import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'

/**
 * Enter submits a form (design guide, *Patterns › Forms*, *Enter submits
 * the form*; owner request 2026-12-10):
 *
 * | Field | Enter | Ctrl+Enter / ⌘+Enter |
 * |---|---|---|
 * | single-line (`input`) | submits | submits |
 * | multi-line (`textarea`) | a new line | submits |
 *
 * A submit does what a press on the primary button does. While that button
 * is off, the key does nothing. A key pressed while an IME composes is the
 * IME's and never submits.
 *
 * A real `<form>` with a `type="submit"` button already submits on Enter in
 * an `input`. These helpers cover the rest: a textarea (`isSubmitShortcut`,
 * `submitFormLikeEnter`) and a dialog with no `<form>` (`pressOnEnter` on
 * its body).
 */

/** The value of `aria-keyshortcuts` on a textarea that submits. */
export const SUBMIT_KEYSHORTCUTS = 'Control+Enter Meta+Enter'

/** The fields of a key event these helpers read. */
interface KeyLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  keyCode: number
  nativeEvent: { isComposing: boolean }
}

/** The fields of a native key event `isComposingKey` reads. */
interface NativeKeyLike {
  keyCode: number
  isComposing: boolean
}

/**
 * True while an IME (Zhuyin, Pinyin) composes. Safari sends `keyCode` 229
 * and no `isComposing` for the Enter or Escape that ends the composition.
 * Takes a React key event or a native one (a Radix `onEscapeKeyDown`, a
 * `document` listener).
 */
export function isComposingKey(
  e: Pick<KeyLike, 'keyCode' | 'nativeEvent'> | NativeKeyLike,
): boolean {
  const composing =
    'nativeEvent' in e ? e.nativeEvent.isComposing : e.isComposing
  return composing || e.keyCode === 229
}

/**
 * The `onEscapeKeyDown` of a Radix layer (Dialog, AlertDialog, Popover).
 * Radix listens for Escape on the `document` in the capture phase, so it
 * gets the key before the focused field. An Escape pressed while an IME
 * composes only cancels the composition: this marks it as used
 * (`preventDefault`), so the layer stays open, and does not call `handler`.
 * Any other Escape goes to `handler`, the caller's own `onEscapeKeyDown`.
 * The `components/ui` wrappers use it, so no dialog needs its own guard.
 */
export function ignoreEscapeWhileComposing(
  handler: ((event: KeyboardEvent) => void) | undefined,
) {
  return (event: KeyboardEvent) => {
    if (isComposingKey(event)) {
      event.preventDefault()
      return
    }
    handler?.(event)
  }
}

/** Ctrl+Enter or ⌘+Enter, with no Shift or Alt, and not from an IME. */
export function isSubmitShortcut(e: KeyLike): boolean {
  return (
    e.key === 'Enter' &&
    (e.ctrlKey || e.metaKey) &&
    !e.shiftKey &&
    !e.altKey &&
    !isComposingKey(e)
  )
}

// `input` types that hold one line of text. A checkbox, a radio or a button
// has its own Enter.
const SINGLE_LINE_TYPES = new Set([
  'text',
  'search',
  'number',
  'url',
  'email',
  'tel',
  'password',
  'date',
  'datetime-local',
  'month',
  'week',
  'time',
])

function isSingleLineField(el: EventTarget | null): el is HTMLInputElement {
  return el instanceof HTMLInputElement && SINGLE_LINE_TYPES.has(el.type)
}

function isSubmitButton(
  el: Element,
): el is HTMLButtonElement | HTMLInputElement {
  return (
    (el instanceof HTMLButtonElement && el.type === 'submit') ||
    (el instanceof HTMLInputElement &&
      (el.type === 'submit' || el.type === 'image'))
  )
}

/**
 * Submit `form` the way Enter in one of its `input`s does: through its first
 * submit button, also one outside the form that names it with the `form`
 * attribute (`TopBarSaveButton`, `DialogSaveButton`). No submit button, or a
 * disabled one: nothing happens, and the answer is `false`.
 */
export function submitFormLikeEnter(form: HTMLFormElement | null): boolean {
  if (!form) return false
  const button = Array.from(form.elements).find(isSubmitButton)
  if (!button || button.disabled) return false
  form.requestSubmit(button)
  return true
}

/**
 * The `onKeyDown` of a dialog body that has no `<form>` (the quick edit
 * dialog, bulk edit, Add Item). It presses `buttonRef`, the dialog's
 * primary button, the way a pointer does. The key bubbles up from the field:
 *
 * - Enter in a single-line field that is not read only presses it.
 * - Ctrl+Enter or ⌘+Enter in a textarea presses it.
 * - A key a field used for itself (`preventDefault`, for example a
 *   suggestion list that picks a row) is left alone.
 * - Nothing happens while an IME composes.
 *
 * A pointer press first takes the focus from the field, so the field's
 * `onBlur` settles its value (a number field rounds and clamps there). So
 * this does the same: the field loses the focus, and one task later, after
 * React has drawn the settled value, the button gets the focus and is
 * clicked. A button that is off then (nothing changed, an error, a save
 * running) is not clicked, and the focus goes back to the field.
 */
export function pressOnEnter(buttonRef: RefObject<HTMLButtonElement | null>) {
  return (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.defaultPrevented || isComposingKey(e)) return
    const target = e.target
    const fromInput =
      isSingleLineField(target) && !target.readOnly && !target.disabled
    const fromTextarea =
      target instanceof HTMLTextAreaElement &&
      !target.readOnly &&
      isSubmitShortcut(e)
    if (!fromInput && !fromTextarea) return
    e.preventDefault()
    if (!buttonRef.current || buttonRef.current.disabled) return
    target.blur()
    setTimeout(() => {
      const button = buttonRef.current
      if (!button || button.disabled) {
        if (target.isConnected) target.focus()
        return
      }
      button.focus()
      button.click()
    }, 0)
  }
}
