import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './WarningDot.stories'

const { OnNotesButton, OnSwitcherButton, SplitWithNew } =
  composeStories(stories)

describe('WarningDot stories smoke tests', () => {
  it('OnNotesButton shows a dot hidden from screen readers', () => {
    render(<OnNotesButton />)
    const button = screen.getByRole('button', {
      name: 'Notes, needs attention',
    })
    const dot = screen.getByTestId('warning-dot')
    expect(button).toContainElement(dot)
    expect(dot).toHaveAttribute('aria-hidden', 'true')
    expect(dot).toHaveClass('bg-status-warning-background')
  })

  it('OnSwitcherButton shows the dot on the letter button', () => {
    render(<OnSwitcherButton />)
    expect(
      screen.getByRole('button', {
        name: 'Switch location (current: House), needs attention',
      }),
    ).toContainElement(screen.getByTestId('warning-dot'))
  })

  it('SplitWithNew shows one dot split in half', () => {
    render(<SplitWithNew />)
    const dot = screen.getByTestId('warning-dot')
    expect(dot).toHaveAttribute('data-split', 'true')
    expect(dot).toHaveClass('from-50%', 'to-50%')
  })
})
