import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  isComposingKey,
  isSubmitShortcut,
  submitFormLikeEnter,
  submitOnEnter,
  submitOnModEnter,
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

describe('submitOnModEnter (a textarea)', () => {
  function Note({
    onSubmit,
    disabled,
  }: {
    onSubmit: () => void
    disabled?: boolean
  }) {
    return (
      <textarea
        aria-label="note"
        onKeyDown={submitOnModEnter(onSubmit, { disabled })}
      />
    )
  }

  it('user can submit with Ctrl+Enter or ⌘+Enter', () => {
    const onSubmit = vi.fn()
    render(<Note onSubmit={onSubmit} />)
    const field = screen.getByLabelText('note')
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it('a plain Enter or Shift+Enter is a new line, not a submit', () => {
    const onSubmit = vi.fn()
    render(<Note onSubmit={onSubmit} />)
    const field = screen.getByLabelText('note')
    // fireEvent returns false when the default action was stopped
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(field, { key: 'Enter', shiftKey: true })).toBe(
      true,
    )
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('an Enter while an IME composes does nothing', () => {
    const onSubmit = vi.fn()
    render(<Note onSubmit={onSubmit} />)
    const field = screen.getByLabelText('note')
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true, isComposing: true })
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true, keyCode: 229 })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does nothing while the Save is disabled', () => {
    const onSubmit = vi.fn()
    render(<Note onSubmit={onSubmit} disabled />)
    fireEvent.keyDown(screen.getByLabelText('note'), {
      key: 'Enter',
      ctrlKey: true,
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('submitOnEnter (a dialog body)', () => {
  function Body({
    onSubmit,
    disabled,
    pickOnEnter,
  }: {
    onSubmit: () => void
    disabled?: boolean
    pickOnEnter?: boolean
  }) {
    return (
      // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the handler only reads Enter that bubbles up from the fields inside
      // biome-ignore lint/a11y/noStaticElementInteractions: the same handler; the fields inside are the controls
      <div onKeyDown={submitOnEnter(onSubmit, { disabled })}>
        <input aria-label="name" />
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
    )
  }

  it('user can submit with Enter in a single-line field', () => {
    const onSubmit = vi.fn()
    render(<Body onSubmit={onSubmit} />)
    fireEvent.keyDown(screen.getByLabelText('name'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('amount'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('name'), {
      key: 'Enter',
      ctrlKey: true,
    })
    expect(onSubmit).toHaveBeenCalledTimes(3)
  })

  it('a textarea submits only with Ctrl or ⌘', () => {
    const onSubmit = vi.fn()
    render(<Body onSubmit={onSubmit} />)
    const text = screen.getByLabelText('text')
    fireEvent.keyDown(text, { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.keyDown(text, { key: 'Enter', metaKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('does not submit from a button, a checkbox or a read-only field', () => {
    const onSubmit = vi.fn()
    render(<Body onSubmit={onSubmit} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Other' }), {
      key: 'Enter',
    })
    fireEvent.keyDown(screen.getByLabelText('check'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('read only'), { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('leaves an Enter that a field used for itself', () => {
    const onSubmit = vi.fn()
    render(<Body onSubmit={onSubmit} pickOnEnter />)
    fireEvent.keyDown(screen.getByLabelText('combo'), { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('an Enter while an IME composes does nothing', () => {
    const onSubmit = vi.fn()
    render(<Body onSubmit={onSubmit} />)
    fireEvent.keyDown(screen.getByLabelText('name'), {
      key: 'Enter',
      isComposing: true,
    })
    fireEvent.keyDown(screen.getByLabelText('name'), {
      key: 'Enter',
      keyCode: 229,
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does nothing while the primary button is disabled', () => {
    const onSubmit = vi.fn()
    render(<Body onSubmit={onSubmit} disabled />)
    fireEvent.keyDown(screen.getByLabelText('name'), { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
