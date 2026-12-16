import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './ItemNutrientRow.stories'

const { Accepted, AddedByHand, Declined, ReadOnly } = composeStories(stories)

describe('ItemNutrientRow stories', () => {
  it('user sees the level, the amount and the source, and can change the level', async () => {
    const onLevelChange = vi.fn()
    render(<Accepted onLevelChange={onLevelChange} />)
    const level = screen.getByRole('group', { name: /level of dietary fibre/i })
    expect(
      within(level).getByRole('button', { name: 'Contains' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('3.6 g per 100 g')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 source' })).toBeInTheDocument()

    await userEvent.click(
      within(level).getByRole('button', { name: 'High in' }),
    )
    expect(onLevelChange).toHaveBeenCalledWith('high')
  })

  it('user sees "No source" on a nutrient added by hand, and can remove it', async () => {
    const onRemove = vi.fn()
    render(<AddedByHand onRemove={onRemove} />)
    expect(screen.getByText('No source')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: /remove protein/i }),
    )
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('user can restore a declined suggestion', async () => {
    const onRestore = vi.fn()
    render(<Declined onRestore={onRestore} />)
    expect(screen.queryByRole('group')).toBeNull()
    await userEvent.click(
      screen.getByRole('button', { name: /restore dietary fibre/i }),
    )
    expect(onRestore).toHaveBeenCalledTimes(1)
  })

  it('a person who cannot edit sees the level as text, and no buttons but the sources', () => {
    render(<ReadOnly />)
    expect(screen.getByText('Contains')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})
