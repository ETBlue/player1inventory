import type { KeyboardEvent } from 'react'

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
 * an `input`. These helpers cover the rest: a textarea
 * (`submitOnModEnter`, `submitFormLikeEnter`) and a dialog with no `<form>`
 * (`submitOnEnter` on its body).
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

/**
 * True while an IME (Zhuyin, Pinyin) composes. Safari sends `keyCode` 229
 * and no `isComposing` for the Enter that ends the composition.
 */
export function isComposingKey(e: KeyLike): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229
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
 * The `onKeyDown` of a textarea: Ctrl+Enter or ⌘+Enter calls `submit`.
 * Enter alone and Shift+Enter stay a new line. With `disabled` (the primary
 * button is off) the key does nothing.
 */
export function submitOnModEnter(
  submit: () => void,
  { disabled = false }: { disabled?: boolean | undefined } = {},
) {
  return (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isSubmitShortcut(e)) return
    e.preventDefault()
    if (disabled) return
    submit()
  }
}

/**
 * The `onKeyDown` of a dialog body that has no `<form>` (the quick edit
 * dialog, bulk edit, Add Item). The key bubbles up from the field:
 *
 * - Enter in a single-line field that is not read only calls `submit`.
 * - Ctrl+Enter or ⌘+Enter in a textarea calls `submit`.
 * - A key a field used for itself (`preventDefault`, for example a
 *   suggestion list that picks a row) is left alone.
 * - Nothing happens while an IME composes or while `disabled` is true.
 */
export function submitOnEnter(
  submit: () => void,
  { disabled = false }: { disabled?: boolean | undefined } = {},
) {
  return (e: KeyboardEvent<HTMLElement>) => {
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
    if (disabled) return
    submit()
  }
}
