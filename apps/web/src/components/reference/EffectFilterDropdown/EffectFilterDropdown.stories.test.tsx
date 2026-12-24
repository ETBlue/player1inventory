import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectFilterDropdown.stories'

const { Default, NoGoodDirection, WithPick, TwoPicks } = composeStories(stories)

describe('EffectFilterDropdown stories', () => {
  it('user sees each effect with its direction in words', async () => {
    // Given the menu with no pick
    const user = userEvent.setup()
    render(<Default />)
    // When the user opens it
    await user.click(screen.getByRole('button', { name: /effects/i }))
    // Then each choice names the effect, the direction and its item count
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Inflammatory markers, lowers, 5 items',
      }),
    ).toHaveAttribute('aria-checked', 'false')
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Inflammatory markers, raises, 1 item',
      }),
    ).toHaveTextContent('(1)')
    // A choice with no item says 0
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Sleep, lowers, 0 items' }),
    ).toHaveTextContent('(0)')
    // And "every level" is the evidence default
    expect(
      screen.getByRole('menuitemradio', { name: 'Every level' }),
    ).toHaveAttribute('aria-checked', 'true')
  })

  it('user sees the picked choice and the chosen evidence level', async () => {
    const user = userEvent.setup()
    render(<WithPick />)
    await user.click(screen.getByRole('button', { name: /effects/i }))
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Inflammatory markers, lowers',
      }),
    ).toHaveAttribute('aria-checked', 'true')
    expect(
      screen.getByRole('menuitemradio', { name: 'Authorised only' }),
    ).toHaveAttribute('aria-checked', 'true')
  })

  it('user can pick a choice and a stricter level', async () => {
    const user = userEvent.setup()
    const { onToggle, onEvidenceChange } = TwoPicks.args
    render(<TwoPicks />)
    await user.click(screen.getByRole('button', { name: /effects/i }))
    await user.click(
      screen.getByRole('menuitemcheckbox', { name: 'Alertness, raises' }),
    )
    expect(onToggle).toHaveBeenCalledWith({
      effectRef: 'b:alertness',
      direction: 'raises',
    })
    await user.click(
      screen.getByRole('menuitemradio', {
        name: 'Systematic review or better',
      }),
    )
    expect(onEvidenceChange).toHaveBeenCalledWith('review')
  })

  it('shows how many choices are picked on the trigger', () => {
    render(<TwoPicks />)
    expect(screen.getByRole('button', { name: /effects/i })).toHaveTextContent(
      '2',
    )
  })

  it('user sees the choices grouped by tone, in the badge colours', async () => {
    const user = userEvent.setup()
    render(<Default />)
    await user.click(screen.getByRole('button', { name: /effects/i }))
    const items = screen.getAllByRole('menuitemcheckbox')
    expect(items.map((item) => item.getAttribute('data-effect-tone'))).toEqual([
      'healthy',
      'healthy',
      'unhealthy',
      'neutral',
      'neutral',
    ])
    expect(screen.getByText('Healthy direction')).toBeInTheDocument()
    expect(screen.getByText('Unhealthy direction')).toBeInTheDocument()
    expect(screen.getByText('Other')).toBeInTheDocument()
    // The healthy choice has the same badge colour as the card badge
    expect(
      items[0]?.querySelector('[class*="bg-status-ok-background-inverse"]'),
    ).not.toBeNull()
  })

  it('shows no group heading while every choice is "other"', async () => {
    const user = userEvent.setup()
    render(<NoGoodDirection />)
    await user.click(screen.getByRole('button', { name: /effects/i }))
    expect(screen.getAllByRole('menuitemcheckbox')).toHaveLength(2)
    expect(screen.queryByText('Other')).not.toBeInTheDocument()
  })
})
