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
  LocationTree,
  LocationTreeDeepCurrent,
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

describe('EntitySwitcher location tree (sub-locations PR W1a)', () => {
  it('user sees sub-locations folded, and can open a branch', async () => {
    const user = userEvent.setup()
    render(<LocationTree />)
    await user.click(screen.getByRole('button', { name: 'Car' }))

    // Only the top locations show; House says its sub-locations are hidden
    expect(screen.getByRole('option', { name: /^House/ })).toHaveTextContent(
      'sub-locations hidden',
    )
    expect(screen.queryByRole('option', { name: /Go bag/ })).toBeNull()

    // When the user presses House's arrow, Go bag and Kitchen show
    const house = screen.getByRole('option', { name: /^House/ })
    await user.click(within(house).getByTestId('entity-switcher-fold'))
    expect(screen.getByRole('option', { name: /Go bag/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Kitchen/ })).toBeInTheDocument()
    // The arrow is not a pick: the heading is still Car
    expect(screen.getByRole('heading', { name: 'Car' })).toBeInTheDocument()
  })

  it('user sees the branch of the current location open', async () => {
    const user = userEvent.setup()
    render(<LocationTreeDeepCurrent />)
    await user.click(screen.getByRole('button', { name: 'Power' }))
    expect(screen.getByRole('option', { name: /Power/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Trunk box/ })).toBeNull()
  })

  it('user can search a folded sub-location, shown with its path', async () => {
    const user = userEvent.setup()
    render(<LocationTree />)
    await user.click(screen.getByRole('button', { name: 'Car' }))
    await user.type(screen.getByRole('combobox'), 'pow')

    const power = screen.getByRole('option', { name: /Power/ })
    expect(power).toHaveTextContent('House › Go bag')
  })

  it('user can open a branch with ArrowRight and fold it with ArrowLeft', async () => {
    const user = userEvent.setup()
    render(<LocationTree />)
    await user.click(screen.getByRole('button', { name: 'Car' }))
    // The highlight starts on Car; Car has Trunk box inside
    await user.keyboard('{ArrowRight}')
    expect(
      screen.getByRole('option', { name: /Trunk box/ }),
    ).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}')
    expect(screen.queryByRole('option', { name: /Trunk box/ })).toBeNull()
  })
})
