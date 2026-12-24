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
    // A main card has no "both ways" line
    expect(screen.queryByText(/^Lowers:/)).not.toBeInTheDocument()
  })

  it('user sees both sides of a "both ways" card, in words', async () => {
    render(<BothWays />)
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
    expect(
      screen.getByRole('button', {
        name: 'Inflammatory markers, raises, evidence: added by the household',
      }),
    ).toBeInTheDocument()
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
