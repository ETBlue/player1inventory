import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteHeading.stories'

const { Location, Vendor, Recipe, NoVendor, Unsorted, NotInRecipe } =
  composeStories(stories)

describe('NoteHeading stories smoke tests', () => {
  it('Location', () => {
    render(<Location />)
    expect(screen.getByText('Location note')).toBeInTheDocument()
  })

  it('Vendor keeps the vendor casing', () => {
    const { container } = render(<Vendor />)
    expect(container).toHaveTextContent('Note for iHerb here')
    expect(screen.getByText('iHerb')).not.toHaveClass('capitalize')
  })

  it('Recipe capitalizes the recipe name only', () => {
    const { container } = render(<Recipe />)
    expect(container).toHaveTextContent('Note for curry here')
    expect(screen.getByText('curry')).toHaveClass('capitalize')
  })

  it('the three none groups', () => {
    render(
      <>
        <p>
          <NoVendor />
        </p>
        <p>
          <Unsorted />
        </p>
        <p>
          <NotInRecipe />
        </p>
      </>,
    )
    expect(
      screen.getByText('Note for items with no vendor here'),
    ).toBeInTheDocument()
    expect(screen.getByText('Note for unsorted items here')).toBeInTheDocument()
    expect(
      screen.getByText('Note for items not in a recipe here'),
    ).toBeInTheDocument()
  })
})
