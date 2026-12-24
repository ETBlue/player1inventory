import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectFilterSummary.stories'

const { Default, OneLevel, NoBothWays, Loading } = composeStories(stories)

describe('EffectFilterSummary stories', () => {
  it('user sees the count per strongest level and the caution line', async () => {
    render(<Default />)
    expect(
      await screen.findByText('Inflammatory markers ↓: 12 items.'),
    ).toBeInTheDocument()
    // Each level is an icon and a number, named in words
    const review = screen.getByRole('button', {
      name: 'Strongest evidence systematic review: 4 items',
    })
    expect(review).toHaveAttribute('aria-pressed', 'false')
    expect(review).toHaveTextContent('4')
    expect(review.querySelector('[data-evidence-icon="review"]')).not.toBeNull()
    expect(
      screen.getByRole('button', {
        name: 'Strongest evidence added by the household: 1 item',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(/This is not medical advice/)).toBeInTheDocument()
  })

  it('user can open the bubble that explains the numbers and the icons', async () => {
    const user = userEvent.setup()
    render(<Default />)
    expect(screen.queryByText('What the icons mean')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'About these counts' }))
    expect(await screen.findByText(/by their strongest evidence/)).toBeVisible()
    expect(screen.getByText('What the icons mean')).toBeVisible()
  })

  it('user can narrow the main list to one level, and let it go again', async () => {
    const user = userEvent.setup()
    const { onStrongestChange } = OneLevel.args
    render(<OneLevel />)
    const review = screen.getByRole('button', {
      name: 'Strongest evidence systematic review: 4 items',
    })
    expect(review).toHaveAttribute('aria-pressed', 'true')
    await user.click(review)
    expect(onStrongestChange).toHaveBeenCalledWith(undefined)
    await user.click(
      screen.getByRole('button', {
        name: 'Strongest evidence mixed or weak evidence: 7 items',
      }),
    )
    expect(onStrongestChange).toHaveBeenCalledWith('mixed')
  })

  it('user can move the focus to the "Both ways" section heading', async () => {
    // Given a section heading in the page
    const user = userEvent.setup()
    render(
      <>
        <Default />
        <h2 id="effect-both-ways-heading" tabIndex={-1}>
          Both ways
        </h2>
      </>,
    )
    // When the user presses "Both ways: 3 items (see below)"
    await user.click(
      screen.getByRole('button', { name: 'Both ways: 3 items (see below)' }),
    )
    // Then the heading has the focus
    expect(screen.getByRole('heading', { name: 'Both ways' })).toHaveFocus()
  })

  it('shows no "Both ways" link when no item goes both ways', () => {
    render(<NoBothWays />)
    expect(
      screen.queryByRole('button', { name: /Both ways/ }),
    ).not.toBeInTheDocument()
  })

  it('says the items are being sorted while the answer loads', () => {
    render(<Loading />)
    expect(screen.getByText('Sorting the items by effect…')).toBeInTheDocument()
  })
})
