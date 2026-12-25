import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectFilterAbout.stories'

const { Default, Narrow } = composeStories(stories)

describe('EffectFilterAbout stories smoke tests', () => {
  it('user sees the icon legend and the two short lines without opening anything', () => {
    // Given the notes as Settings › Effects shows them
    const { container } = render(<Default />)

    // Then they are open: no folded block, the heading, the legend and both lines
    expect(container.querySelector('details')).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'About the effect filter' }),
    ).toBeInTheDocument()
    expect(screen.getByText('What the icons mean')).toBeInTheDocument()
    expect(screen.getByText('systematic review')).toBeInTheDocument()
    expect(screen.getByText('added by the household')).toBeInTheDocument()
    expect(
      screen.getByText(/Good for health, Bad for health/),
    ).toBeInTheDocument()
    expect(screen.getByText(/badges in both directions/)).toBeInTheDocument()
  })

  it('user sees the same notes on a narrow screen', () => {
    render(<Narrow />)
    expect(screen.getByText('mixed or weak evidence')).toBeInTheDocument()
  })
})
