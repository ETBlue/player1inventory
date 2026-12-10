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

  it('Default shows the filled icon, the same as a notes button with a note', () => {
    const { container } = render(<Default />)
    expect(container.querySelector('svg')).toHaveClass('fill-current')
  })
})
