import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './SourceList.stories'

const { ThreeSources, OneSource } = composeStories(stories)

describe('SourceList stories', () => {
  it('user sees the sources folded as "3 sources", and can open and close them', async () => {
    // Given three sources
    render(<ThreeSources />)
    const user = userEvent.setup()
    const toggle = screen.getByRole('button', { name: '3 sources' })

    // Then they are folded: the button says so, and no link is shown
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link')).toBeNull()

    // When the user opens them
    await user.click(toggle)

    // Then the three sources show, each named by what it is about
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('link')).toHaveLength(3)
    expect(
      screen.getByRole('link', {
        name: 'Meta-analysis: fish oil and inflammation markers (opens in a new tab)',
      }),
    ).toBeInTheDocument()
    // And the button controls the list
    const controls = toggle.getAttribute('aria-controls') ?? ''
    expect(document.getElementById(controls)).toContainElement(
      screen.getByRole('list', { name: 'Links of EPA and DHA' }),
    )

    // When the user closes them again
    await user.click(toggle)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('user can open the sources with the keyboard', async () => {
    render(<OneSource />)
    const user = userEvent.setup()
    await user.tab()
    expect(screen.getByRole('button', { name: '1 source' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(
      screen.getByRole('link', {
        name: 'Taiwan nutrition claim rules (opens in a new tab)',
      }),
    ).toBeInTheDocument()
  })

  it('user sees the count in TW', async () => {
    await i18n.changeLanguage('tw')
    try {
      render(<ThreeSources />)
      expect(
        screen.getByRole('button', { name: '3 個來源' }),
      ).toBeInTheDocument()
    } finally {
      await i18n.changeLanguage('en')
    }
  })
})
