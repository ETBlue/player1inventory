import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LinksField.stories'

const {
  ItemEmpty,
  ItemTwoLinks,
  ItemWithErrors,
  VendorThreeKinds,
  VendorOtherLinks,
  ReadOnly,
} = composeStories(stories)

describe('LinksField stories smoke tests', () => {
  it('ItemEmpty says there is no link and offers Add link', () => {
    render(<ItemEmpty />)
    expect(screen.getByText('No links yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add link' })).toBeEnabled()
  })

  it('ItemTwoLinks shows both source names', () => {
    render(<ItemTwoLinks />)
    expect(
      screen.getByRole('link', { name: 'Open FoodData Central in a new tab' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open Wikidata in a new tab' }),
    ).toBeInTheDocument()
  })

  it('ItemWithErrors shows both errors', () => {
    render(<ItemWithErrors />)
    expect(
      screen.getByText('Enter a full address that starts with https://'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('This address is already in the list.'),
    ).toBeInTheDocument()
  })

  it('VendorThreeKinds has one kind dropdown per link', () => {
    render(<VendorThreeKinds />)
    expect(
      screen.getAllByRole('combobox', { name: /kind of link/i }),
    ).toHaveLength(3)
  })

  it('VendorOtherLinks lists the unknown kind under Other links', () => {
    render(<VendorOtherLinks />)
    expect(
      screen.getByRole('list', { name: 'Other links' }),
    ).toBeInTheDocument()
  })

  it('ReadOnly has no Add link', () => {
    render(<ReadOnly />)
    expect(screen.queryByRole('button', { name: 'Add link' })).toBeNull()
  })
})
