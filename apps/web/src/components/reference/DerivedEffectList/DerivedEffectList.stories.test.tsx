import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { defined } from '@/test/narrow'
import * as stories from './DerivedEffectList.stories'

const { BrownRice, Empty } = composeStories(stories)

describe('DerivedEffectList stories', () => {
  it('user sees one line per effect with its direction, evidence and the nutrients behind it', () => {
    render(<BrownRice />)
    const lines = screen.getAllByRole('listitem')
    expect(lines.length).toBe(4)
    const first = defined(lines[0], 'the first line')
    expect(within(first).getByText('lowers')).toBeInTheDocument()
    expect(within(first).getByText('authorised claim')).toBeInTheDocument()
    expect(within(first).getByText(/dietary fibre/i)).toBeInTheDocument()
  })

  it('user sees a line when no effect is linked', () => {
    render(<Empty />)
    expect(
      screen.getByText('No effect is linked to these nutrients.'),
    ).toBeInTheDocument()
  })
})
