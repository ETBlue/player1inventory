import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './EntitySwitcher.stories'

const {
  Shelves,
  TagsGroupedByType,
  VendorsKeepTheirCasing,
  LongNameTruncates,
} = composeStories(stories)

describe('EntitySwitcher stories smoke tests', () => {
  it('Shelves renders the current shelf as the heading, and a pick changes it', async () => {
    const user = userEvent.setup()
    render(<Shelves />)
    expect(
      screen.getByRole('heading', { name: 'Pantry top' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pantry top' }))
    await user.click(screen.getByRole('option', { name: 'Snacks' }))
    expect(screen.getByRole('heading', { name: 'Snacks' })).toBeInTheDocument()
  })

  it('TagsGroupedByType shows the tag type headings and colored pills', async () => {
    const user = userEvent.setup()
    render(<TagsGroupedByType />)
    await user.click(screen.getByRole('button', { name: 'Cheese' }))
    expect(screen.getByRole('group', { name: 'Storage' })).toBeInTheDocument()
    const cheese = screen.getByRole('option', { name: /Cheese/ })
    expect(within(cheese).getByTestId('entity-switcher-pill')).toHaveClass(
      'bg-tag-teal-background',
    )
    expect(within(cheese).getByTestId('entity-switcher-check')).toBeTruthy()
  })

  it('VendorsKeepTheirCasing renders the vendor name as stored', () => {
    render(<VendorsKeepTheirCasing />)
    expect(screen.getByText('iHerb')).toHaveClass('normal-case')
  })

  it('LongNameTruncates renders the long name', () => {
    render(<LongNameTruncates />)
    expect(
      screen.getByRole('button', {
        name: 'The very long shelf name beside the fridge',
      }),
    ).toBeInTheDocument()
  })
})
