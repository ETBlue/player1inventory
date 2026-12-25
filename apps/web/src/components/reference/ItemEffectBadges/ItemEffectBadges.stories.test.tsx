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
    // And no explaining text or info bubble on the card
    expect(
      screen.queryByRole('button', { name: /Which nutrients/ }),
    ).not.toBeInTheDocument()
  })

  it('user sees both badges of an item with links in both directions, each in its menu colour', async () => {
    render(<BothWays />)
    const lowers = await screen.findByRole('button', {
      name: 'Inflammatory markers, lowers, evidence: systematic review',
    })
    const raises = screen.getByRole('button', {
      name: 'Inflammatory markers, raises, evidence: added by the household',
    })
    // Lowering inflammatory markers is good for health: the green badge.
    // Raising them is bad for health: the red badge, also against the pick
    expect(lowers.querySelector('[data-effect-tone="healthy"]')).toHaveClass(
      'bg-status-ok-background-inverse',
    )
    expect(raises.querySelector('[data-effect-tone="unhealthy"]')).toHaveClass(
      'bg-status-error-background-inverse',
    )
    // And no "Lowers: … Raises: …" line
    expect(screen.queryByText(/^Lowers:/)).not.toBeInTheDocument()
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
