import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SelectModeBar } from '.'

function renderBar(count: number) {
  const props = {
    count,
    onEdit: vi.fn(),
    onCancel: vi.fn(),
    onSelectAllShown: vi.fn(),
  }
  render(<SelectModeBar {...props} />)
  return props
}

describe('SelectModeBar (bulk edit items, design B6, B7)', () => {
  it('user hears the count in a polite live region', () => {
    renderBar(3)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('3 selected')
    expect(status).toHaveAttribute('aria-live', 'polite')
  })

  it('Edit is off with nothing picked', () => {
    renderBar(0)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('0 selected')
  })

  it('user can press Edit, Cancel and Select all shown', async () => {
    const user = userEvent.setup()
    const props = renderBar(2)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Select all shown' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(props.onEdit).toHaveBeenCalledTimes(1)
    expect(props.onSelectAllShown).toHaveBeenCalledTimes(1)
    expect(props.onCancel).toHaveBeenCalledTimes(1)
  })
})
