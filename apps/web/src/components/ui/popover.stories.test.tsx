import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './popover.stories'

const { Default, Open } = composeStories(stories)

describe('Popover stories smoke tests', () => {
  it('Default renders the trigger', () => {
    render(<Default />)
    expect(
      screen.getByRole('button', { name: 'Open popover' }),
    ).toBeInTheDocument()
  })

  it('Open renders the panel', () => {
    render(<Open />)
    expect(screen.getByRole('dialog', { name: 'Example' })).toHaveTextContent(
      'A small panel next to its trigger.',
    )
  })
})
