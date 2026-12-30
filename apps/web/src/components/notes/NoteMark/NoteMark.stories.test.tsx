import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteMark.stories'

const { Default } = composeStories(stories)

describe('NoteMark stories smoke tests', () => {
  it('Default says "Has a note" to a screen reader and hides the icon', () => {
    const { container } = render(<Default />)
    expect(screen.getByText('Has a note')).toHaveClass('sr-only')
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  })

  it('Default shows the outline icon, the same graphic as the notes button', () => {
    const { container } = render(<Default />)
    const icon = container.querySelector('svg')
    expect(icon).toHaveClass('lucide-sticky-note')
    expect(icon).not.toHaveClass('fill-current')
  })
})
