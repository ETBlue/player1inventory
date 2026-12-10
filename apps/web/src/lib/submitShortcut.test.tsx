import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  ignoreEscapeWhileComposing,
  isComposingKey,
  isSubmitShortcut,
  pressOnEnter,
  submitFormLikeEnter,
} from './submitShortcut'

// A React keyboard event is not needed for the pure checks: they read only
// these fields.
function key(init: {
  key?: string
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
  keyCode?: number
  isComposing?: boolean
}) {
  return {
    key: init.key ?? 'Enter',
    ctrlKey: init.ctrlKey ?? false,
    metaKey: init.metaKey ?? false,
    shiftKey: init.shiftKey ?? false,
    altKey: init.altKey ?? false,
    keyCode: init.keyCode ?? 13,
    nativeEvent: { isComposing: init.isComposing ?? false },
  }
}

describe('isComposingKey', () => {
  it('is true while an IME composes, and for the Safari keyCode 229', () => {
    expect(isComposingKey(key({ isComposing: true }))).toBe(true)
    expect(isComposingKey(key({ keyCode: 229 }))).toBe(true)
    expect(isComposingKey(key({}))).toBe(false)
  })

  it('reads a native key event too (a Radix onEscapeKeyDown gets one)', () => {
    expect(
      isComposingKey(
        new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }),
      ),
    ).toBe(true)
    expect(
      isComposingKey(
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229 }),
      ),
    ).toBe(true)
    expect(
      isComposingKey(new KeyboardEvent('keydown', { key: 'Escape' })),
    ).toBe(false)
  })
})

describe('ignoreEscapeWhileComposing', () => {
  it('keeps an Escape that ends an IME composition from closing the layer', () => {
    // Given the onEscapeKeyDown of a dialog, with the caller's own handler
    const own = vi.fn()
    const handler = ignoreEscapeWhileComposing(own)

    // When Escape comes while the IME composes (isComposing, or Safari's 229)
    for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        cancelable: true,
        ...init,
      })
      handler(event)

      // Then the layer is told not to close, and the caller never sees it
      expect(event.defaultPrevented).toBe(true)
    }
    expect(own).not.toHaveBeenCalled()
  })

  it('passes a plain Escape on to the caller and leaves it unused', () => {
    const own = vi.fn()
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    })
    ignoreEscapeWhileComposing(own)(event)
    expect(own).toHaveBeenCalledWith(event)
    expect(event.defaultPrevented).toBe(false)
    // No handler of its own: still fine
    ignoreEscapeWhileComposing(undefined)(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('isSubmitShortcut', () => {
  it('is Ctrl+Enter and ⌘+Enter', () => {
    expect(isSubmitShortcut(key({ ctrlKey: true }))).toBe(true)
    expect(isSubmitShortcut(key({ metaKey: true }))).toBe(true)
  })

  it('is not a plain Enter, a Shift+Enter or another key', () => {
    expect(isSubmitShortcut(key({}))).toBe(false)
    expect(isSubmitShortcut(key({ shiftKey: true }))).toBe(false)
    expect(isSubmitShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isSubmitShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false)
    expect(isSubmitShortcut(key({ key: 'a', ctrlKey: true }))).toBe(false)
  })

  it('is never a key pressed while an IME composes', () => {
    expect(isSubmitShortcut(key({ ctrlKey: true, isComposing: true }))).toBe(
      false,
    )
    expect(isSubmitShortcut(key({ metaKey: true, keyCode: 229 }))).toBe(false)
  })
})

describe('submitFormLikeEnter', () => {
  it('submits the form through its submit button', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <form onSubmit={onSubmit} aria-label="f">
        <button type="submit">Save</button>
      </form>,
    )
    const form = screen.getByRole('form', { name: 'f' }) as HTMLFormElement
    expect(submitFormLikeEnter(form)).toBe(true)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('also finds a submit button outside the form, tied by the form attribute', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <>
        <button type="submit" form="outside-form">
          Save
        </button>
        <form id="outside-form" onSubmit={onSubmit} aria-label="f" />
      </>,
    )
    const form = screen.getByRole('form', { name: 'f' }) as HTMLFormElement
    expect(submitFormLikeEnter(form)).toBe(true)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('does nothing when the Save is disabled, or when there is no Save', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <>
        <form onSubmit={onSubmit} aria-label="off">
          <button type="submit" disabled>
            Save
          </button>
        </form>
        <form onSubmit={onSubmit} aria-label="none">
          <button type="button">Cancel</button>
        </form>
      </>,
    )
    expect(
      submitFormLikeEnter(
        screen.getByRole('form', { name: 'off' }) as HTMLFormElement,
      ),
    ).toBe(false)
    expect(
      submitFormLikeEnter(
        screen.getByRole('form', { name: 'none' }) as HTMLFormElement,
      ),
    ).toBe(false)
    expect(submitFormLikeEnter(null)).toBe(false)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('pressOnEnter (a dialog body with no form)', () => {
  function Body({
    onPress,
    disabled = false,
    pickOnEnter = false,
  }: {
    onPress: (value: string) => void
    disabled?: boolean
    pickOnEnter?: boolean
  }) {
    const button = useRef<HTMLButtonElement>(null)
    // The field settles its text on blur, like the quick edit number fields
    const [value, setValue] = useState('')
    return (
      <>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the handler only reads Enter that bubbles up from the fields inside */}
        {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: the same handler; the fields inside are the controls */}
        <div onKeyDown={pressOnEnter(button)}>
          <input
            aria-label="name"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => setValue((v) => v.trim())}
          />
          <input aria-label="amount" type="number" />
          <input aria-label="read only" readOnly />
          <input aria-label="check" type="checkbox" />
          <textarea aria-label="text" />
          <button type="button">Other</button>
          <input
            aria-label="combo"
            onKeyDown={(e) => {
              // A field with its own Enter (a suggestion pick) stops it
              if (pickOnEnter && e.key === 'Enter') e.preventDefault()
            }}
          />
        </div>
        <button
          ref={button}
          type="button"
          disabled={disabled}
          onClick={() => onPress(value)}
        >
          Save
        </button>
      </>
    )
  }

  it('user can submit with Enter in a single-line field, with the value its blur settled', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} />)
    const name = screen.getByLabelText('name')
    name.focus()
    fireEvent.change(name, { target: { value: ' Milk ' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    await waitFor(() => expect(onPress).toHaveBeenCalledTimes(1))
    // The blur trimmed the text before the button was pressed
    expect(onPress).toHaveBeenCalledWith('Milk')
    // And the focus is on the button, as after a pointer press
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  })

  it('Ctrl+Enter in a single-line field and Enter in a number field submit too', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} />)
    fireEvent.keyDown(screen.getByLabelText('name'), {
      key: 'Enter',
      ctrlKey: true,
    })
    fireEvent.keyDown(screen.getByLabelText('amount'), { key: 'Enter' })
    await waitFor(() => expect(onPress).toHaveBeenCalledTimes(2))
  })

  it('a textarea submits only with Ctrl or ⌘', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} />)
    const text = screen.getByLabelText('text')
    // fireEvent returns false when the default action was stopped
    expect(fireEvent.keyDown(text, { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(text, { key: 'Enter', shiftKey: true })).toBe(true)
    fireEvent.keyDown(text, { key: 'Enter', metaKey: true })
    await waitFor(() => expect(onPress).toHaveBeenCalledTimes(1))
  })

  it('does not submit from a button, a checkbox or a read-only field', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Other' }), {
      key: 'Enter',
    })
    fireEvent.keyDown(screen.getByLabelText('check'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('read only'), { key: 'Enter' })
    await new Promise((r) => setTimeout(r, 10))
    expect(onPress).not.toHaveBeenCalled()
  })

  it('leaves an Enter that a field used for itself', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} pickOnEnter />)
    fireEvent.keyDown(screen.getByLabelText('combo'), { key: 'Enter' })
    await new Promise((r) => setTimeout(r, 10))
    expect(onPress).not.toHaveBeenCalled()
  })

  it('an Enter while an IME composes does nothing', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} />)
    const name = screen.getByLabelText('name')
    fireEvent.keyDown(name, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(name, { key: 'Enter', keyCode: 229 })
    fireEvent.keyDown(screen.getByLabelText('text'), {
      key: 'Enter',
      ctrlKey: true,
      isComposing: true,
    })
    await new Promise((r) => setTimeout(r, 10))
    expect(onPress).not.toHaveBeenCalled()
  })

  it('does nothing while the primary button is off, and the field keeps the focus', async () => {
    const onPress = vi.fn()
    render(<Body onPress={onPress} disabled />)
    const name = screen.getByLabelText('name')
    name.focus()
    fireEvent.keyDown(name, { key: 'Enter' })
    await new Promise((r) => setTimeout(r, 10))
    expect(onPress).not.toHaveBeenCalled()
    expect(name).toHaveFocus()
  })
})
