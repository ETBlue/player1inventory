import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './dropdown-menu.stories'

const {
  Default,
  WithCheckboxItems,
  WithRadioItems,
  WithSwitchItem,
  WithSubMenu,
  WithSeparatorsAndLabels,
} = composeStories(stories)

describe('DropdownMenu stories smoke tests', () => {
  it('Default renders without error', () => {
    render(<Default />)
    expect(
      screen.getByRole('button', { name: 'Open Menu' }),
    ).toBeInTheDocument()
  })

  it('WithCheckboxItems renders without error', () => {
    render(<WithCheckboxItems />)
    expect(
      screen.getByRole('button', { name: 'View Options' }),
    ).toBeInTheDocument()
  })

  it('WithRadioItems renders without error', () => {
    render(<WithRadioItems />)
    expect(
      screen.getByRole('button', { name: 'Panel Position' }),
    ).toBeInTheDocument()
  })

  it('user can turn a switch item off, and the menu stays open', async () => {
    render(<WithSwitchItem />)
    await userEvent.click(screen.getByRole('button', { name: 'List Options' }))
    const item = screen.getByRole('menuitemcheckbox', {
      name: 'Include sub-locations',
    })
    expect(item).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(item)
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Include sub-locations' }),
    ).toHaveAttribute('aria-checked', 'false')
  })

  it('WithSubMenu renders without error', () => {
    render(<WithSubMenu />)
    expect(
      screen.getAllByRole('button', { name: 'Open Menu' })[0],
    ).toBeInTheDocument()
  })

  it('WithSeparatorsAndLabels renders without error', () => {
    render(<WithSeparatorsAndLabels />)
    expect(
      screen.getByRole('button', { name: 'Open Menu' }),
    ).toBeInTheDocument()
  })
})
