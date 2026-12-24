import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './EvidenceIcon.stories'

const { EveryLevel, Legend } = composeStories(stories)

describe('EvidenceIcon stories', () => {
  it('user hears each level by name, with a different icon per level', () => {
    const { container } = render(<EveryLevel />)
    expect(screen.getByText('evidence: systematic review')).toHaveClass(
      'sr-only',
    )
    expect(
      screen.getByText('evidence: added by the household'),
    ).toBeInTheDocument()
    const icons = [...container.querySelectorAll('[data-evidence-icon]')]
    const classes = new Set(icons.map((icon) => icon.getAttribute('class')))
    expect(icons).toHaveLength(4)
    // lucide adds the icon name as a class: four levels, four icons
    expect(classes.size).toBe(4)
  })

  it('user sees what each icon means in the legend', () => {
    render(<Legend />)
    expect(screen.getByText('What the icons mean')).toBeInTheDocument()
    expect(screen.getByText('authorised claim')).toBeInTheDocument()
    expect(screen.getByText('mixed or weak evidence')).toBeInTheDocument()
  })
})
