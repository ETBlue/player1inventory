import { composeStories } from '@storybook/react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './HouseholdPageTitle.stories'

const { LocalMode, CloudOwner } = composeStories(stories)

const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((o) => o.textContent?.replace('(current)', '').trim())

// `src/test/setup.ts` mocks `matchMedia` as always false, so these render the
// phone layout: the title is a switcher. `.run()` runs the story's
// `beforeEach`, which sets the data mode.
describe('HouseholdPageTitle stories smoke tests', () => {
  it('LocalMode lists the six local pages, with Locations marked', async () => {
    const user = userEvent.setup()
    await LocalMode.run()
    // The title is the page h1, and the switcher button inside it
    expect(
      screen.getByRole('heading', { level: 1, name: 'Locations' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Locations' }))
    expect(optionNames()).toEqual([
      'General',
      'Locations',
      'Shelves',
      'Vendors',
      'Recipes',
      'Tags',
      'Nutrients',
      'Effects',
      'Missing names',
    ])
    expect(screen.getByRole('option', { name: /Locations/ })).toHaveTextContent(
      '(current)',
    )
  })

  it('CloudOwner lists Members second', async () => {
    const user = userEvent.setup()
    await CloudOwner.run()
    await user.click(screen.getByRole('button', { name: 'Members' }))
    expect(optionNames().slice(0, 2)).toEqual(['General', 'Members'])
  })
})
