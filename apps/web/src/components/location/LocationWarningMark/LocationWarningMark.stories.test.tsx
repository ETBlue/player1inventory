import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LocationWarningMark.stories'

const { NoWarnings, OneKind, AllKinds } = composeStories(stories)

describe('LocationWarningMark stories', () => {
  it('user sees no mark when nothing needs attention', () => {
    render(<NoWarnings />)
    expect(screen.getByText('Go bag')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('user sees the warning icon named with the one kind that counts', () => {
    render(<OneKind />)
    const mark = screen.getByRole('img', {
      name: 'Needs attention: 2 expiring',
    })
    // The item card's warning icon, not a text mark (owner review of #763)
    expect(mark.querySelector('svg.lucide-triangle-alert')).not.toBeNull()
    // Its own name, not only the tooltip: a screen reader on a phone may
    // not read `title`. The same text is its tooltip (N15)
    expect(mark).toHaveAttribute('aria-label', 'Needs attention: 2 expiring')
    expect(mark).toHaveAttribute('title', 'Needs attention: 2 expiring')
  })

  it('user sees every kind in the name, in a fixed order', () => {
    render(<AllKinds />)
    expect(
      screen.getByRole('img', {
        name: 'Needs attention: 2 expiring, 1 not checked, 3 low',
      }),
    ).toHaveClass('text-status-warning-foreground')
  })
})
