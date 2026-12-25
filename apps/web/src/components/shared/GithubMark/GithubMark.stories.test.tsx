import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './GithubMark.stories'

const { Default, MutedText, Large, InLabelledLink } = composeStories(stories)

describe('GithubMark stories', () => {
  it('Default draws the GitHub mark, filled with the text colour', () => {
    const { container } = render(<Default />)
    const svg = container.querySelector('svg[data-icon="github-mark"]')
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('fill', 'currentColor')
    expect(svg).toHaveClass('h-5', 'w-5')
    expect(svg?.querySelector('path')?.getAttribute('d')).toMatch(/^M12 \.297/)
  })

  it('Default is hidden from screen readers, like a lucide icon', () => {
    const { container } = render(<Default />)
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  })

  it('MutedText takes the colour of its parent', () => {
    const { container } = render(<MutedText />)
    expect(
      container.querySelector('span.text-foreground-muted svg'),
    ).not.toBeNull()
  })

  it('Large uses the size prop for width and height', () => {
    const { container } = render(<Large />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('width', '48')
    expect(svg).toHaveAttribute('height', '48')
  })

  it('InLabelledLink: the link carries the name, the mark adds none', () => {
    render(<InLabelledLink />)
    const link = screen.getByRole('link', { name: 'GitHub' })
    expect(link.querySelector('svg[data-icon="github-mark"]')).not.toBeNull()
  })
})
