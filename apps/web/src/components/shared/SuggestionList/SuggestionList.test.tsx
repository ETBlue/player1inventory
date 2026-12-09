import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useMemo, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  type UseSuggestionComboboxOptions,
  useSuggestionCombobox,
} from './SuggestionList'

// The four optional options added for the entity switcher (2026-12-05).
// Without them the combobox must behave as before: the unit list and the
// template list leave them out.

type Row = { id: string; group?: string }

const ROWS: Row[] = [
  { id: 'Apple', group: 'Fruit' },
  { id: 'Banana', group: 'Fruit' },
  { id: 'Carrot', group: 'Veg' },
]

function Field(
  props: Partial<UseSuggestionComboboxOptions<Row>> & {
    onPick?: (row: Row) => void
  },
) {
  const [text, setText] = useState('')
  const rows = useMemo(() => ROWS, [])
  const combobox = useSuggestionCombobox<Row>({
    rows,
    enabled: true,
    label: 'Fruit list',
    rowKey: (row) => row.id,
    renderRow: (row) => row.id,
    onPick: props.onPick ?? vi.fn(),
    ...props,
  })
  return (
    <div>
      <input
        aria-label="Name"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          combobox.open()
        }}
        {...combobox.inputProps}
      />
      {combobox.suggestions}
      <button type="button">After</button>
    </div>
  )
}

describe('useSuggestionCombobox defaults (the unit and template lists)', () => {
  it('shows no list until the person types, highlights nothing, and closes on blur', async () => {
    const user = userEvent.setup()
    render(<Field />)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.type(screen.getByRole('combobox', { name: 'Name' }), 'a')
    const list = screen.getByRole('listbox', { name: 'Fruit list' })
    expect(
      within(list).queryByRole('option', { selected: true }),
    ).not.toBeInTheDocument()
    // No group without `groupLabel`
    expect(within(list).queryByRole('group')).not.toBeInTheDocument()

    await user.tab()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('Escape closes only the list', async () => {
    const user = userEvent.setup()
    render(<Field />)
    const input = screen.getByRole('combobox', { name: 'Name' })
    await user.type(input, 'a')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveFocus()
  })
})

describe('useSuggestionCombobox options for the entity switcher', () => {
  it('alwaysOpen shows the list at once and keeps it after a blur and Escape', async () => {
    const user = userEvent.setup()
    render(<Field alwaysOpen />)
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'Name' }))
    await user.keyboard('{Escape}')
    await user.tab()

    // The popover around it owns closing, not the list
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('initialActiveIndex highlights that row, and Enter picks it', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    render(<Field alwaysOpen initialActiveIndex={1} onPick={onPick} />)

    expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
      'Banana',
    )
    await user.click(screen.getByRole('combobox', { name: 'Name' }))
    await user.keyboard('{ArrowDown}{Enter}')

    expect(onPick).toHaveBeenCalledWith(ROWS[2])
  })

  it('groupLabel puts rows with one label in a named group, keeping the flat order', async () => {
    const user = userEvent.setup()
    render(<Field alwaysOpen groupLabel={(row) => row.group} />)

    const fruit = screen.getByRole('group', { name: 'Fruit' })
    expect(
      within(fruit)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Apple', 'Banana'])
    expect(screen.getByRole('group', { name: 'Veg' })).toHaveTextContent(
      'Carrot',
    )
    // The keys walk the flat list across groups
    await user.click(screen.getByRole('combobox', { name: 'Name' }))
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
      'Carrot',
    )
  })

  it('with the list off, a key pressed while an IME composes does not reach the caller', () => {
    // Given the list turned off (a New vendor or New tag dialog with no
    // template list), and the caller's own Enter handler
    const onKeyDown = vi.fn()
    render(<Field enabled={false} onKeyDown={onKeyDown} />)
    const field = screen.getByRole('textbox', { name: 'Name' })

    // When Enter comes while the IME composes (isComposing, or keyCode 229)
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 })

    // Then the caller never sees it
    expect(onKeyDown).not.toHaveBeenCalled()

    // And a plain Enter still reaches it (the positive control)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })

  it('listClassName is merged onto the listbox', () => {
    render(<Field alwaysOpen listClassName="max-h-80 border-0" />)
    const list = screen.getByRole('listbox')
    expect(list).toHaveClass('max-h-80', 'border-0')
    expect(list).not.toHaveClass('max-h-48')
  })
})
