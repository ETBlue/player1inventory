import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { selectAllState } from '@/hooks/useSelectMode'
import { SelectAllCheckbox } from '.'

describe('selectAllState (select-all checkbox, design section 2)', () => {
  it('is checked when every shown id is picked', () => {
    expect(selectAllState(['a', 'b'], (id) => id !== 'c')).toBe(true)
  })

  it('is unchecked when no shown id is picked', () => {
    expect(selectAllState(['a', 'b'], () => false)).toBe(false)
  })

  it('is indeterminate when some shown ids are picked', () => {
    expect(selectAllState(['a', 'b'], (id) => id === 'a')).toBe('indeterminate')
  })

  it('ignores a pick that is not shown', () => {
    // Given c picked but hidden, and a and b shown and not picked
    expect(selectAllState(['a', 'b'], (id) => id === 'c')).toBe(false)
  })

  it('is unchecked with nothing shown', () => {
    expect(selectAllState([], () => true)).toBe(false)
  })
})

function renderBox(
  props: Partial<Parameters<typeof SelectAllCheckbox>[0]> = {},
) {
  const all = {
    checked: false as boolean | 'indeterminate',
    disabled: false,
    onSelectShown: vi.fn(),
    onDeselectShown: vi.fn(),
    ...props,
  }
  render(<SelectAllCheckbox {...all} />)
  return all
}

describe('SelectAllCheckbox', () => {
  it('user sees an unchecked "Select all shown" checkbox', () => {
    renderBox()
    const box = screen.getByRole('checkbox', { name: 'Select all shown' })
    expect(box).toHaveAttribute('aria-checked', 'false')
  })

  it('user hears "mixed" when some shown items are picked', () => {
    renderBox({ checked: 'indeterminate' })
    expect(
      screen.getByRole('checkbox', { name: 'Select all shown' }),
    ).toHaveAttribute('aria-checked', 'mixed')
  })

  it('user selects every shown item from unchecked', async () => {
    const user = userEvent.setup()
    const props = renderBox()
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown' }))
    expect(props.onSelectShown).toHaveBeenCalledTimes(1)
    expect(props.onDeselectShown).not.toHaveBeenCalled()
  })

  it('user selects every shown item from mixed', async () => {
    const user = userEvent.setup()
    const props = renderBox({ checked: 'indeterminate' })
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown' }))
    expect(props.onSelectShown).toHaveBeenCalledTimes(1)
    expect(props.onDeselectShown).not.toHaveBeenCalled()
  })

  it('user deselects every shown item from checked', async () => {
    const user = userEvent.setup()
    const props = renderBox({ checked: true })
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown' }))
    expect(props.onDeselectShown).toHaveBeenCalledTimes(1)
    expect(props.onSelectShown).not.toHaveBeenCalled()
  })

  it('user can press the label text too', async () => {
    const user = userEvent.setup()
    const props = renderBox()
    await user.click(screen.getByText('Select all shown'))
    expect(props.onSelectShown).toHaveBeenCalledTimes(1)
  })

  it('is disabled with no shown items', async () => {
    const user = userEvent.setup()
    const props = renderBox({ disabled: true })
    const box = screen.getByRole('checkbox', { name: 'Select all shown' })
    expect(box).toBeDisabled()
    await user.click(box)
    expect(props.onSelectShown).not.toHaveBeenCalled()
  })

  it('lines up with the item card checkbox: 16px gutter, 24px gap', () => {
    // ItemCard: card ml-10, content pl-4, checkbox -ml-10 → the checkbox
    // starts 16px from the list edge and the text at 56px
    renderBox()
    const row = screen.getByRole('checkbox').parentElement
    expect(row).toHaveClass('px-4', 'gap-6')
  })
})
