import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectFilterDropdown.stories'

const { Default, WithPick, TwoPicks } = composeStories(stories)

describe('EffectFilterDropdown stories', () => {
  it('user sees each effect with its direction in words', async () => {
    // Given the menu with no pick
    const user = userEvent.setup()
    render(<Default />)
    // When the user opens it
    await user.click(screen.getByRole('button', { name: /effects/i }))
    // Then each choice names the effect and the direction
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Inflammatory markers, lowers',
      }),
    ).toHaveAttribute('aria-checked', 'false')
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Inflammatory markers, raises',
      }),
    ).toBeInTheDocument()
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
})
