import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LinksField.stories'

const {
  ItemEmpty,
  ItemTwoLinks,
  ItemCustomTitle,
  VendorCustomBlank,
  TitleNearLimit,
  ItemWithErrors,
  VendorThreeKinds,
  VendorWithMap,
  VendorOtherLinks,
  ReadOnly,
  ItemReadOnly,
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

  it('ItemCustomTitle shows Custom and the title on link 1, Wikidata on link 2', () => {
    render(<ItemCustomTitle />)
    expect(
      screen.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('Custom')
    expect(
      screen.getByRole('textbox', { name: 'Custom title of link 1' }),
    ).toHaveValue('Whole milk, per 100 g')
    expect(
      screen.getByRole('combobox', { name: 'Title of link 2' }),
    ).toHaveTextContent('Wikidata')
  })

  it('VendorCustomBlank shows the missing title error', () => {
    render(<VendorCustomBlank />)
    expect(
      screen.getByText('Type a title, or pick another kind.'),
    ).toBeInTheDocument()
  })

  it('TitleNearLimit shows the counter and no error', () => {
    render(<TitleNearLimit />)
    expect(screen.getByText(/^\d+ \/ 100$/)).toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: 'Custom title of link 1' }),
    ).not.toHaveAttribute('aria-invalid')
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
      screen.getAllByRole('combobox', { name: /title of link/i }),
    ).toHaveLength(3)
  })

  it('VendorWithMap shows Map as the kind of the map link', () => {
    render(<VendorWithMap />)
    expect(
      screen.getByRole('combobox', { name: 'Title of link 2' }),
    ).toHaveTextContent('Map')
  })

  it('VendorOtherLinks lists the unknown kind under Other links', () => {
    render(<VendorOtherLinks />)
    expect(
      screen.getByRole('list', { name: 'Other links' }),
    ).toBeInTheDocument()
  })

  it('ReadOnly has no Add link, and shows the title as text', () => {
    render(<ReadOnly />)
    expect(screen.queryByRole('button', { name: 'Add link' })).toBeNull()
    expect(screen.getByText('Taiwan site')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).toBeNull()
    // Each address is a real link, not a text box
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })

  it('ItemReadOnly shows the source under each address, and no repeat under Wikidata', () => {
    const { container } = render(<ItemReadOnly />)
    expect(screen.getByText('Nutrients of plain yogurt')).toBeInTheDocument()
    const sources = [...container.querySelectorAll('[data-link-source]')]
    // A titled link: the source name. A built-in source: its page title.
    // Wikidata: row 1 already says "Wikidata", so no line
    expect(sources.map((node) => node.textContent)).toEqual([
      'FoodData Central',
      'Effects of Prebiotic and Probiotic Supplementation on Lactase Deficiency and Lactose Intolerance: A Systematic Review of Controlled Trials.',
    ])
  })
})
