import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './PreferencesPanel.stories'

const { Default, Compact } = composeStories(stories)

describe('PreferencesPanel stories smoke tests', () => {
  it('Default renders the theme and language cards', () => {
    render(<Default />)
    expect(screen.getByText('Theme')).toBeInTheDocument()
    expect(screen.getByText('Language')).toBeInTheDocument()
    expect(screen.queryByText('Offline Mode')).not.toBeInTheDocument()
  })

  it('Compact renders the small theme buttons', () => {
    render(<Compact />)
    const dark = screen.getByRole('button', { name: 'Dark' })
    expect(dark).toHaveClass('h-7')
    expect(dark.parentElement).not.toHaveClass('ml-9')
  })
})
