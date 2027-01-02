import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PreferencesPanel } from '.'

afterEach(() => localStorage.clear())

describe('PreferencesPanel', () => {
  it('user sees theme and language in Preferences, and no data mode card', () => {
    // Given local mode
    // When the Preferences panel renders
    render(<PreferencesPanel />)

    // Then theme and language are there
    expect(screen.getByText('Theme')).toBeInTheDocument()
    expect(screen.getByText('Language')).toBeInTheDocument()

    // And the data mode card is not: it lives in Account
    expect(screen.queryByText('Offline Mode')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Switch...' }),
    ).not.toBeInTheDocument()
  })

  it('user in cloud mode sees no account details and no data mode card in Preferences', () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When the Preferences panel renders
    render(<PreferencesPanel />)

    // Then only theme and language show
    expect(screen.getByText('Theme')).toBeInTheDocument()
    expect(screen.getByText('Language')).toBeInTheDocument()
    expect(screen.queryByText('Cloud Mode')).not.toBeInTheDocument()
    expect(screen.queryByText('Account details')).not.toBeInTheDocument()
  })
})
