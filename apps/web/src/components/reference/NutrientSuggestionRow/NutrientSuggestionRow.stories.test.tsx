import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './NutrientSuggestionRow.stories'

const {
  Contains,
  HighIn,
  UnderTheLimits,
  DeclinedInTheTemplateStep,
  ReadOnly,
} = composeStories(stories)

describe('NutrientSuggestionRow stories', () => {
  it('user sees the raw amount, both limits and the suggested level, and can accept it', async () => {
    // Given the fibre suggestion of brown rice
    const onAccept = vi.fn()
    render(<Contains onAccept={onAccept} />)

    // Then the amount, the two limits and the suggestion show
    expect(screen.getByText('3.6 g per 100 g')).toBeInTheDocument()
    expect(screen.getByText('"Contains" limit:')).toBeInTheDocument()
    expect(screen.getByText('"High in" limit:')).toBeInTheDocument()
    expect(screen.getByText('Suggested: contains')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 source' })).toBeInTheDocument()

    // When the user accepts it
    await userEvent.click(
      screen.getByRole('button', { name: /accept dietary fibre/i }),
    )
    expect(onAccept).toHaveBeenCalledTimes(1)
    // Plain buttons, not toggles, on the item tab
    expect(
      screen.getByRole('button', { name: /decline dietary fibre/i }),
    ).not.toHaveAttribute('aria-pressed')
  })

  it('user sees "high in" and "under both limits" suggestions', () => {
    const { unmount } = render(<HighIn />)
    expect(screen.getByText('Suggested: high in')).toBeInTheDocument()
    unmount()
    render(<UnderTheLimits />)
    expect(screen.getByText('Under both limits: your call')).toBeInTheDocument()
    expect(screen.getByText('7.54 g per 100 g')).toBeInTheDocument()
  })

  it('user sees the chosen decision pressed in the template step', () => {
    render(<DeclinedInTheTemplateStep />)
    expect(
      screen.getByRole('button', { name: /decline dietary fibre/i }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: /accept dietary fibre/i }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('a person who cannot edit sees no buttons', () => {
    render(<ReadOnly />)
    expect(screen.getByText('Suggested: contains')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /accept/i })).toBeNull()
  })
})
