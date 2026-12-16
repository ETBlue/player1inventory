import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NutrientFacts.stories'

const { Calcium, Group, TextRule, Proposal } = composeStories(stories)

describe('NutrientFacts stories smoke tests', () => {
  it('Calcium shows both limits with numbers per 100 g and the parent', () => {
    render(<Calcium />)
    expect(screen.getByText('Minerals')).toBeInTheDocument()
    expect(screen.getAllByText(/mg per 100 g/).length).toBeGreaterThanOrEqual(2)
    // And each limit's source says what it is about, above its address
    expect(
      screen.getAllByText('Taiwan nutrition claim rules').length,
    ).toBeGreaterThan(0)
  })

  it('Group shows "None" for both limits', () => {
    render(<Group />)
    expect(screen.getAllByText('None')).toHaveLength(2)
  })

  it('TextRule shows the rule text, not a number', () => {
    render(<TextRule />)
    expect(screen.getByText(/minimum count in Codex/)).toBeInTheDocument()
  })

  it('Proposal marks a level no law sets', () => {
    render(<Proposal />)
    expect(screen.getAllByText(/a proposal/).length).toBeGreaterThan(0)
  })
})
