import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SearchInput } from './SearchInput'

// The search rules (design guide, *Patterns › Search*): the list filters on
// committed text only, Escape clears the text first, the × button clears,
// and a key pressed while an IME composes is the IME's.

function Harness({
  initial = '',
  onValueChange,
  onEnter,
}: {
  initial?: string
  onValueChange?: (text: string) => void
  onEnter?: () => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <SearchInput
        label="Search items..."
        value={value}
        onValueChange={(text) => {
          setValue(text)
          onValueChange?.(text)
        }}
        {...(onEnter ? { onEnter } : {})}
      />
      <output aria-label="filter">{value}</output>
      <button type="button" onClick={() => setValue('from outside')}>
        set from outside
      </button>
    </>
  )
}

const field = () => screen.getByRole('textbox', { name: 'Search items...' })
const filter = () => screen.getByRole('status', { name: 'filter' })

describe('SearchInput', () => {
  it('is named by its label, which is also the placeholder', () => {
    render(<Harness />)
    expect(field()).toHaveAttribute('placeholder', 'Search items...')
  })

  it('user can type a search, and the list filters on each key', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    render(<Harness onValueChange={onValueChange} />)

    await user.type(field(), 'mi')

    expect(onValueChange).toHaveBeenNthCalledWith(1, 'm')
    expect(onValueChange).toHaveBeenNthCalledWith(2, 'mi')
    expect(filter()).toHaveTextContent('mi')
  })

  it('user sees no filtering on a half-composed IME text, only on the picked characters', () => {
    // Given a person typing 牛 with Zhuyin
    const onValueChange = vi.fn()
    render(<Harness onValueChange={onValueChange} />)

    // When the IME shows the symbols it is composing
    fireEvent.compositionStart(field())
    fireEvent.change(field(), { target: { value: 'ㄋㄧㄡ' } })

    // Then the field shows them, but the list does not filter on them
    expect(field()).toHaveValue('ㄋㄧㄡ')
    expect(onValueChange).not.toHaveBeenCalled()
    expect(filter()).toHaveTextContent('')

    // When the person picks the character
    fireEvent.change(field(), { target: { value: '牛' } })
    fireEvent.compositionEnd(field())

    // Then the list filters on it
    expect(onValueChange).toHaveBeenLastCalledWith('牛')
    expect(filter()).toHaveTextContent('牛')
  })

  it('user can clear the text with Escape, and the key is marked as used', async () => {
    render(<Harness initial="milk" />)
    field().focus()

    const notPrevented = fireEvent.keyDown(field(), { key: 'Escape' })

    expect(notPrevented).toBe(false)
    expect(field()).toHaveValue('')
    expect(filter()).toHaveTextContent('')
  })

  it('an Escape on an empty field is left for the page (it closes a popover, ends Select mode)', () => {
    render(<Harness />)
    field().focus()

    const notPrevented = fireEvent.keyDown(field(), { key: 'Escape' })

    expect(notPrevented).toBe(true)
  })

  for (const [name, init] of [
    ['isComposing', { key: 'Escape', isComposing: true }],
    ['keyCode 229', { key: 'Escape', keyCode: 229 }],
  ] as const) {
    it(`an Escape during an IME composition does not clear the text (${name})`, () => {
      render(<Harness initial="milk" />)
      field().focus()

      fireEvent.keyDown(field(), init)

      expect(field()).toHaveValue('milk')
      expect(filter()).toHaveTextContent('milk')
    })
  }

  it('user can press Enter to run the field action', () => {
    const onEnter = vi.fn()
    render(<Harness initial="milk" onEnter={onEnter} />)

    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(onEnter).toHaveBeenCalledTimes(1)
  })

  for (const [name, init] of [
    ['isComposing', { key: 'Enter', isComposing: true }],
    ['keyCode 229', { key: 'Enter', keyCode: 229 }],
  ] as const) {
    it(`an Enter during an IME composition does not run the action (${name})`, () => {
      const onEnter = vi.fn()
      render(<Harness initial="milk" onEnter={onEnter} />)

      fireEvent.keyDown(field(), init)

      expect(onEnter).not.toHaveBeenCalled()
    })
  }

  it('user can clear the text with the × button, and the focus goes back to the field', async () => {
    const user = userEvent.setup()
    render(<Harness initial="milk" />)

    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(field()).toHaveValue('')
    expect(field()).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: 'Clear search' }),
    ).not.toBeInTheDocument()
  })

  it('shows no × button while the field is empty', () => {
    render(<Harness />)
    expect(
      screen.queryByRole('button', { name: 'Clear search' }),
    ).not.toBeInTheDocument()
  })

  it('shows a value set from outside (Back to a URL with ?q=)', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'set from outside' }))

    expect(field()).toHaveValue('from outside')
  })
})
