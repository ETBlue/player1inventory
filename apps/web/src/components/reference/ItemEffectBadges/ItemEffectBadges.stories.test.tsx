import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './ItemEffectBadges.stories'

const { Main, BothWays } = composeStories(stories)

describe('ItemEffectBadges stories', () => {
  it('user sees the effect, the direction and the strongest level on the badge', async () => {
    render(<Main />)
    expect(
      await screen.findByRole('button', {
        name: 'Inflammatory markers, lowers, evidence: systematic review',
      }),
    ).toBeInTheDocument()
    // The level is an icon, not text
    expect(
      screen.queryByText('systematic review', { exact: false }),
    ).not.toBeInTheDocument()
    // A main card has no "both ways" bubble
    expect(
      screen.queryByRole('button', {
        name: 'Which nutrients lower it and which raise it',
      }),
    ).not.toBeInTheDocument()
  })

  it('user sees both sides of a "both ways" card, in words', async () => {
    const user = userEvent.setup()
    render(<BothWays />)
    // When the user opens the card's info bubble
    await user.click(
      await screen.findByRole('button', {
        name: 'Which nutrients lower it and which raise it',
      }),
    )
    // Then the line names each nutrient with its level, strongest first
    expect(
      await screen.findByText(
        'Lowers: Carotenoids (systematic review) and Vitamin C (mixed or weak evidence). Raises: Histamine (added by the household, Own).',
      ),
    ).toBeInTheDocument()
    // And both badges show, each with its direction as a word
    expect(
      screen.getByRole('button', {
        name: 'Inflammatory markers, lowers, evidence: systematic review',
      }),
    ).toBeInTheDocument()
    const against = screen.getByRole('button', {
      name: 'Inflammatory markers, raises, evidence: added by the household',
    })
    // And the badge against the pick has the warning colour
    expect(against.querySelector('[data-effect-tone="against"]')).toHaveClass(
      'bg-status-warning-background-inverse',
    )
  })

  it('user can open a badge to see the nutrients and their sources', async () => {
    const user = userEvent.setup()
    render(<Main />)
    await user.click(
      await screen.findByRole('button', {
        name: 'Inflammatory markers, lowers, evidence: systematic review',
      }),
    )
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('EPA and DHA')).toBeInTheDocument()
    expect(within(dialog).getByText('systematic review')).toBeInTheDocument()
    // The link of EPA and DHA to inflammatory markers cites three reviews
    expect(
      within(dialog).getByRole('button', { name: /3 sources/ }),
    ).toBeInTheDocument()
  })
})
