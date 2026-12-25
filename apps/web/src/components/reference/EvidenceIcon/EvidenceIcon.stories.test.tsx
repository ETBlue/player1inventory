import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './EvidenceIcon.stories'

const { EveryLevel, Legend } = composeStories(stories)

describe('EvidenceIcon stories', () => {
  it('user hears each level by name; the owner picked the icons', () => {
    const { container } = render(<EveryLevel />)
    expect(screen.getByText('evidence: systematic review')).toHaveClass(
      'sr-only',
    )
    expect(
      screen.getByText('evidence: added by the household'),
    ).toBeInTheDocument()
    const iconOf = (level: string) =>
      container.querySelector(`[data-evidence-icon="${level}"]`)
    // lucide adds the icon name as a class (owner review of PR #707, round 3).
    // Each level has its own icon.
    expect(iconOf('authorised')).toHaveClass('lucide-badge-check')
    expect(iconOf('review')).toHaveClass('lucide-message-circle-check')
    expect(iconOf('mixed')).toHaveClass('lucide-message-circle-dashed-check')
    expect(iconOf('household')).toHaveClass('lucide-text-pen')
    expect(screen.getByText('evidence: mixed or weak evidence')).toHaveClass(
      'sr-only',
    )
  })

  it('user sees what each icon means in the legend', () => {
    render(<Legend />)
    expect(screen.getByText('What the icons mean')).toBeInTheDocument()
    expect(screen.getByText('authorised claim')).toBeInTheDocument()
    expect(screen.getByText('mixed or weak evidence')).toBeInTheDocument()
  })
})
