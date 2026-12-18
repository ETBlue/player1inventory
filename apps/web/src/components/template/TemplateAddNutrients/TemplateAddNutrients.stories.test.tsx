import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateAddNutrients.stories'

const { TwoItems, Adding, NoItems } = composeStories(stories)

describe('TemplateAddNutrients stories', () => {
  it('user sees the items that can get nutrients and one Add nutrients button', async () => {
    const onAdd = TwoItems.args.onAdd
    render(<TwoItems />)
    expect(screen.getByText('Brown Rice')).toBeInTheDocument()
    expect(screen.getByText('Rolled Oats')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add nutrients' }))
    expect(onAdd).toHaveBeenCalledTimes(1)
  })

  it('turns the button off while the write runs', () => {
    render(<Adding />)
    expect(screen.getByRole('button', { name: 'Add nutrients' })).toBeDisabled()
  })

  it('shows nothing when no item is listed', () => {
    render(<NoItems />)
    expect(screen.queryByRole('button', { name: 'Add nutrients' })).toBeNull()
  })
})
