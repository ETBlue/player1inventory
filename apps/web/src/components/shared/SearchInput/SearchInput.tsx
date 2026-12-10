import { X } from 'lucide-react'
import {
  type InputHTMLAttributes,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isComposingKey } from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'

/**
 * The one search field of the app (design guide, *Patterns › Search*). Every
 * search or filter field uses it, so they all behave the same:
 *
 * | What | Rule |
 * |---|---|
 * | name | `label` is the accessible name and the placeholder |
 * | typing | `onValueChange` gets the text after each key, but NOT while an IME composes: the list filters on the picked characters, never on half-composed symbols (ㄋㄧㄡ) |
 * | Escape, with text | clears the text and marks the key as used, so a dialog, popover or Select mode around it stays. Also inside a Radix layer: a `window` capture listener runs before Radix's `document` one |
 * | Escape, empty | left alone: the popover closes, Select mode ends |
 * | Enter | `onEnter` (Create, Add Item), never while an IME composes |
 * | × button | shown while there is text; clears it and puts the focus back in the field |
 *
 * The parent holds the committed text in `value` (often the URL, `?q=`); the
 * field keeps its own draft while the IME composes.
 */
export interface SearchInputProps {
  /** The committed search text. A change from outside (Back) is shown. */
  value: string
  /** Called with the committed text: after each key, never mid-composition. */
  onValueChange: (text: string) => void
  /** The accessible name and the placeholder, already translated. */
  label: string
  /** Enter, when no IME composes. */
  onEnter?: () => void
  autoFocus?: boolean
  /** Classes for the input. */
  className?: string
  /**
   * More attributes for the input (a combobox's role and keys). Its
   * `onKeyDown` runs first; the field's own Enter runs only when that one did
   * not call `preventDefault`.
   */
  inputProps?: InputHTMLAttributes<HTMLInputElement>
}

export function SearchInput({
  value,
  onValueChange,
  label,
  onEnter,
  autoFocus,
  className,
  inputProps,
}: SearchInputProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value)
  const composing = useRef(false)
  // The last text this field sent. A `value` that differs came from outside
  // (Back, the toggle that hides the row): show it. One that is still the
  // text sent before the last key must not overwrite the newer draft.
  const lastSent = useRef(value)

  useEffect(() => {
    if (value === lastSent.current) return
    lastSent.current = value
    if (!composing.current) setDraft(value)
  }, [value])

  const send = (text: string) => {
    if (text === lastSent.current) return
    lastSent.current = text
    onValueChange(text)
  }

  const clear = () => {
    setDraft('')
    send('')
  }

  // Escape with text clears it, before a Radix dialog or popover around the
  // field closes. Radix listens on `document` in the capture phase, so this
  // listens on `window`, which runs first (the same as `SuggestionList`).
  const hasText = draft !== ''
  useEffect(() => {
    if (!hasText) return
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.target !== inputRef.current) return
      // The IME's Escape cancels the composition, nothing else
      if (isComposingKey(e)) return
      e.preventDefault()
      e.stopPropagation()
      setDraft('')
      if (lastSent.current !== '') {
        lastSent.current = ''
        onValueChange('')
      }
    }
    window.addEventListener('keydown', onEscape, { capture: true })
    return () =>
      window.removeEventListener('keydown', onEscape, { capture: true })
  }, [hasText, onValueChange])

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    inputProps?.onKeyDown?.(e)
    if (e.defaultPrevented || isComposingKey(e)) return
    if (e.key === 'Enter' && onEnter) onEnter()
  }

  return (
    <>
      <Input
        {...inputProps}
        ref={inputRef}
        aria-label={label}
        placeholder={label}
        value={draft}
        autoFocus={autoFocus}
        onChange={(e) => {
          setDraft(e.target.value)
          if (!composing.current) send(e.target.value)
        }}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={(e) => {
          composing.current = false
          setDraft(e.currentTarget.value)
          send(e.currentTarget.value)
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          'border-none shadow-none bg-transparent h-auto py-2 text-sm',
          className,
        )}
      />
      {hasText && (
        <Button
          type="button"
          size="icon"
          variant="neutral-ghost"
          className="h-6 w-6 shrink-0"
          onClick={() => {
            clear()
            inputRef.current?.focus()
          }}
          aria-label={t('itemListToolbar.clearSearch')}
        >
          <X />
        </Button>
      )}
    </>
  )
}
