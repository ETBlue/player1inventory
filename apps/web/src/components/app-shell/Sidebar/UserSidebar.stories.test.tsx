import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as stories from './UserSidebar.stories'

// composeStories does not run a story's `beforeEach`, so each test sets the
// data mode itself.
const { AccountLocalMode, AccountCloudMode, Preferences } =
  composeStories(stories)

afterEach(() => localStorage.removeItem('data-mode'))

describe('UserSidebar stories smoke tests', () => {
  it('AccountLocalMode renders Back, the Account heading and the data mode card', () => {
    localStorage.setItem('data-mode', 'local')
    render(<AccountLocalMode />)
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument()
    expect(screen.getByText('Offline Mode')).toBeInTheDocument()
  })

  it('AccountCloudMode renders the account card', () => {
    localStorage.setItem('data-mode', 'cloud')
    render(<AccountCloudMode />)
    expect(screen.getByText('Account details')).toBeInTheDocument()
    expect(screen.getByText('Cloud Mode')).toBeInTheDocument()
  })

  it('Preferences renders the Preferences heading and the theme card', () => {
    render(<Preferences />)
    expect(
      screen.getByRole('heading', { name: 'Preferences' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Theme')).toBeInTheDocument()
  })
})
