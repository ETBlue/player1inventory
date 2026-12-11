import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './index.stories'

const {
  Default,
  WithInfoFields,
  WithGlobalStockSettings,
  StockedInThreeLocations,
} = composeStories(stories)

describe('Item detail info tab stories smoke tests', () => {
  it('Default renders the Name info field after setup', async () => {
    render(<Default />)
    // Info tab renders the name input; stock fields are no longer here.
    expect(await screen.findByLabelText(/^name$/i)).toBeInTheDocument()
    // Save is in the top bar, outside the form (owner decision 2026-11-25)
    const save = screen.getByRole('button', { name: /^save$/i })
    expect(save.closest('form')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 1 }).parentElement,
    ).toContainElement(save)
  })

  it('WithInfoFields renders both links after setup', async () => {
    render(<WithInfoFields />)
    expect(
      await screen.findByDisplayValue('https://www.wikidata.org/wiki/Q8495'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open FoodData Central in a new tab' }),
    ).toBeInTheDocument()
  })

  it('WithGlobalStockSettings renders the global measurement settings', async () => {
    render(<WithGlobalStockSettings />)
    expect(await screen.findByLabelText(/^measurement unit$/i)).toHaveValue(
      'ml',
    )
    expect(screen.getByLabelText(/amount per package/i)).toHaveValue(750)
  })

  it('StockedInThreeLocations renders the measurement tracking switch', async () => {
    render(<StockedInThreeLocations />)
    expect(
      await screen.findByRole('switch', { name: /track in measurement/i }),
    ).toBeChecked()
  })

  it('Default shows no manage link in the top bar', async () => {
    render(<Default />)
    // Present first: the page has rendered its Save
    expect(
      await screen.findByRole('button', { name: /^save$/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /^manage /i }),
    ).not.toBeInTheDocument()
  })
})
