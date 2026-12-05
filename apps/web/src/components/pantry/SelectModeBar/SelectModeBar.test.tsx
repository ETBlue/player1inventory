import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SelectModeBar } from '.'

function renderBar(count: number) {
  const props = {
    count,
    onEdit: vi.fn(),
    onCancel: vi.fn(),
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

  it('Edit is off above 200 picks, with a note that says why (review M1)', () => {
    renderBar(201)
    const edit = screen.getByRole('button', { name: 'Edit' })
    expect(edit).toBeDisabled()
    expect(edit).toHaveAccessibleDescription(
      'You can edit up to 200 items at once.',
    )
    expect(
      screen.getByText('You can edit up to 200 items at once.'),
    ).toBeVisible()
  })

  it('Edit is on at exactly 200 picks, with no note', () => {
    renderBar(200)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled()
    expect(screen.queryByText(/up to 200 items/)).toBeNull()
  })

  it('Edit is off with nothing picked', () => {
    renderBar(0)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('0 selected')
  })

  it('user can press Edit and Cancel', async () => {
    const user = userEvent.setup()
    const props = renderBar(2)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(props.onEdit).toHaveBeenCalledTimes(1)
    expect(props.onCancel).toHaveBeenCalledTimes(1)
  })

  it('has no Select all shown button (it is a checkbox under row 2)', () => {
    renderBar(2)
    expect(
      screen.queryByRole('button', { name: /select all/i }),
    ).not.toBeInTheDocument()
  })

  it('Cancel is the red ghost button of every top bar (design guide, Button)', () => {
    // The top bar Cancel rule: destructive-ghost, like the cart and cooking bars
    renderBar(2)
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    expect(cancel).toHaveClass(
      'border-transparent',
      'text-importance-destructive-foreground',
    )
    expect(cancel).not.toHaveClass('border-importance-neutral-background')
  })

  it('Cancel and Edit are icon buttons on a phone and keep their names', () => {
    // The top bar rule: an icon with a name below lg, the text from lg up
    renderBar(2)
    for (const name of ['Cancel', 'Edit']) {
      const button = screen.getByRole('button', { name })
      expect(button).toHaveClass('h-8', 'w-8', 'lg:w-auto')
      expect(button.querySelector('svg')).not.toBeNull()
      expect(button.querySelector('span.hidden.lg\\:inline')).toHaveTextContent(
        name,
      )
    }
  })
})
