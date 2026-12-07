import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UserSidebar } from './UserSidebar'

describe('UserSidebar', () => {
  it('puts Back first, then the heading, then the cards, with focus on Back', () => {
    // Given local mode
    // When the Preferences view renders
    render(<UserSidebar view="preferences" onBack={vi.fn()} />)

    // Then Back comes before the heading, and the heading before the cards
    const back = screen.getByRole('button', { name: 'Back' })
    const heading = screen.getByRole('heading', { name: 'Preferences' })
    const theme = screen.getByText('Theme')
    expect(
      back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      heading.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // And focus is on Back, because the button that opened the view is gone
    expect(back).toHaveFocus()
  })

  it('user sees Back as an icon in the same row as the heading', () => {
    // Given the user view
    render(<UserSidebar view="preferences" onBack={vi.fn()} />)

    // Then Back keeps its accessible name, but shows no text, only its icon
    const back = screen.getByRole('button', { name: 'Back' })
    expect(back).toHaveAttribute('aria-label', 'Back')
    expect(back).toHaveTextContent(/^$/)
    expect(back.querySelector('svg')).not.toBeNull()

    // And Back and the heading share one flex row
    const heading = screen.getByRole('heading', { name: 'Preferences' })
    const row = back.parentElement
    expect(row).toBe(heading.parentElement)
    expect(row).toHaveClass('flex')
  })

  it('calls onBack when Back is pressed', async () => {
    // Given the user view
    const onBack = vi.fn()
    render(<UserSidebar view="preferences" onBack={onBack} />)

    // When the user presses Back
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))

    // Then the sidebar is told to go back
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('user sees the Account heading and only the data mode card in the local Account view', () => {
    // Given local mode
    // When the Account view renders
    render(<UserSidebar view="account" onBack={vi.fn()} />)

    // Then the heading says Account, and the panel is the Account panel
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument()
    expect(screen.getByText('Offline Mode')).toBeInTheDocument()
    expect(screen.queryByText('Theme')).not.toBeInTheDocument()
  })

  it('user sees the Preferences heading and no data mode card in the Preferences view', () => {
    // Given local mode
    // When the Preferences view renders
    render(<UserSidebar view="preferences" onBack={vi.fn()} />)

    // Then the heading says Preferences, and the panel holds theme and
    // language only
    expect(
      screen.getByRole('heading', { name: 'Preferences' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Language')).toBeInTheDocument()
    expect(screen.queryByText('Offline Mode')).not.toBeInTheDocument()
  })
})
