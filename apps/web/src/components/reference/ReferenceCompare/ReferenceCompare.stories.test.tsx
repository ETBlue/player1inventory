import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ReferenceCompare.stories'

const { HouseholdVersion, NewSources, BuiltInOnly } = composeStories(stories)

describe('ReferenceCompare stories smoke tests', () => {
  it('HouseholdVersion shows both values side by side', () => {
    render(<HouseholdVersion />)
    const builtIn = screen.getByRole('region', { name: 'Built-in now' })
    const ours = screen.getByRole('region', { name: 'Your household version' })
    expect(
      within(ours).getByText('We follow the 2025 advice of our dietitian.'),
    ).toBeInTheDocument()
    expect(
      within(builtIn).queryByText(/our dietitian/i),
    ).not.toBeInTheDocument()
    // Names and description differ; the sources do not
    expect(within(ours).getAllByText(/differs/)).toHaveLength(2)
  })

  it('NewSources marks only the sources as different', () => {
    render(<NewSources />)
    const ours = screen.getByRole('region', { name: 'Your household version' })
    expect(within(ours).getAllByText(/differs/)).toHaveLength(1)
  })

  it('BuiltInOnly renders nothing', () => {
    const { container } = render(<BuiltInOnly />)
    expect(container.querySelector('[data-reference-compare]')).toBeNull()
  })
})
