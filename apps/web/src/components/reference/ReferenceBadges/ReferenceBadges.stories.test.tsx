import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ReferenceBadges.stories'

const { BuiltIn, HouseholdVersionChanged, Own, LinkMarks } =
  composeStories(stories)

describe('ReferenceBadges stories smoke tests', () => {
  it('BuiltIn shows "Built in" and no changed mark', () => {
    render(<BuiltIn />)
    expect(screen.getByText('Built in')).toBeInTheDocument()
    expect(
      screen.queryByText('The built-in value changed'),
    ).not.toBeInTheDocument()
  })

  it('HouseholdVersionChanged shows both marks as words', () => {
    render(<HouseholdVersionChanged />)
    expect(screen.getByText('Household version')).toBeInTheDocument()
    expect(screen.getByText('The built-in value changed')).toBeInTheDocument()
  })

  it('Own shows "Own"', () => {
    render(<Own />)
    expect(screen.getByText('Own')).toBeInTheDocument()
  })

  it('LinkMarks shows each direction and level as a word, not only an arrow', () => {
    render(<LinkMarks />)
    expect(screen.getByText('lowers')).toBeInTheDocument()
    expect(screen.getByText('raises')).toBeInTheDocument()
    expect(screen.getByText('mixed or weak evidence')).toBeInTheDocument()
    expect(screen.getByText('authorised claim')).toBeInTheDocument()
  })
})
