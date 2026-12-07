import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { expectTopBarIconButton } from '@/test/topBarButton'
import { TopBarSaveButton } from '.'

describe('TopBarSaveButton', () => {
  it('renders nothing when there is no slot', () => {
    render(
      <TopBarSaveButton
        saveSlot={null}
        onClick={() => {}}
        disabled={false}
        isLoading={false}
      />,
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('renders Save in place when no slot is given', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <div data-testid="bar">
        <TopBarSaveButton
          onClick={onClick}
          disabled={false}
          isLoading={false}
        />
      </div>,
    )
    const button = screen.getByRole('button', { name: 'Save' })
    expect(screen.getByTestId('bar')).toContainElement(button)
    expectTopBarIconButton(button, 'Save')
    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('renders Save inside the slot, as a plain button that calls onClick', async () => {
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    const onClick = vi.fn()
    render(
      <TopBarSaveButton
        saveSlot={slot}
        onClick={onClick}
        disabled={false}
        isLoading={false}
      />,
    )
    const button = screen.getByRole('button', { name: 'Save' })
    expect(slot).toContainElement(button)
    expect(button).toHaveAttribute('type', 'button')
    expect(button).not.toHaveAttribute('form')
    expect(button).toHaveClass('shrink-0')
    // An icon with its name on a phone (the top bar rule)
    expectTopBarIconButton(button, 'Save')
    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
    slot.remove()
  })

  it('is off while disabled or saving', () => {
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    const { rerender } = render(
      <TopBarSaveButton
        saveSlot={slot}
        onClick={() => {}}
        disabled
        isLoading={false}
      />,
    )
    expect(screen.getByRole('button')).toBeDisabled()
    rerender(
      <TopBarSaveButton
        saveSlot={slot}
        onClick={() => {}}
        disabled={false}
        isLoading
      />,
    )
    expect(screen.getByRole('button')).toBeDisabled()
    slot.remove()
  })
})
