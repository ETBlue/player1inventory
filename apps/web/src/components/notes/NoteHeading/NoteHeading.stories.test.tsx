import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteHeading.stories'

const {
  Location,
  Vendor,
  Recipe,
  NoVendor,
  Unsorted,
  NotInRecipe,
  LocationNotKnownYet,
} = composeStories(stories)

describe('NoteHeading stories smoke tests', () => {
  it('Location names the location, as stored', () => {
    const { container } = render(<Location />)
    expect(container).toHaveTextContent('Note for my Garage')
    expect(screen.getByText('my Garage')).not.toHaveClass('capitalize')
  })

  it('Vendor keeps the vendor casing and names the location', () => {
    const { container } = render(<Vendor />)
    expect(container).toHaveTextContent('Note for iHerb at my Garage')
    expect(screen.getByText('iHerb')).not.toHaveClass('capitalize')
    expect(screen.getByText('my Garage')).not.toHaveClass('capitalize')
  })

  it('Recipe capitalizes the recipe name only', () => {
    const { container } = render(<Recipe />)
    expect(container).toHaveTextContent('Note for curry at my Garage')
    expect(screen.getByText('curry')).toHaveClass('capitalize')
    expect(screen.getByText('my Garage')).not.toHaveClass('capitalize')
  })

  it('the three none groups name the location', () => {
    const { container } = render(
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
    expect(container).toHaveTextContent(
      'Note for items with no vendor at my Garage',
    )
    expect(container).toHaveTextContent('Note for unsorted items at my Garage')
    expect(container).toHaveTextContent(
      'Note for items not in a recipe at my Garage',
    )
  })

  it('never says "here"', () => {
    // One heading at a time: joined into one text, "…here" + "Note…" would
    // read "hereNote", and the word check would miss it
    for (const Story of [
      Location,
      Vendor,
      Recipe,
      NoVendor,
      Unsorted,
      NotInRecipe,
      LocationNotKnownYet,
    ]) {
      const { container, unmount } = render(<Story />)
      expect(container.textContent).not.toMatch(/\bhere\b/i)
      unmount()
    }
  })

  it('LocationNotKnownYet leaves the location out', () => {
    const { container } = render(<LocationNotKnownYet />)
    expect(container).toHaveTextContent(/^Note for Costco$/)
  })
})
