import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TagConversionForm.stories'

const { Defaults, OneKeepsItsName, OnlyKeptTagsLeft } = composeStories(stories)

describe('TagConversionForm stories', () => {
  it('user sees each tag with what it becomes, its nutrient and its names', () => {
    render(<Defaults />)
    expect(
      screen.getByRole('combobox', {
        name: 'What Tocopherols (Vitamin E) becomes',
      }),
    ).toHaveTextContent('Convert to a nutrient')
    expect(
      screen.getByRole('combobox', {
        name: 'Nutrient for Tocopherols (Vitamin E)',
      }),
    ).toHaveTextContent('Vitamin E')
    expect(
      screen.getByRole('combobox', {
        name: 'Names for Tocopherols (Vitamin E)',
      }),
    ).toHaveTextContent('Use the built-in names')
    expect(
      screen.getByRole('combobox', {
        name: 'What Whole-Food Plant Carbohydrates becomes',
      }),
    ).toHaveTextContent('Keep as a tag')
    expect(
      screen.getByRole('switch', { name: 'Use the built-in names for all' }),
    ).toBeChecked()
  })

  it('user turns the switch off, and every row keeps its own name', async () => {
    render(<Defaults />)
    await userEvent.click(
      screen.getByRole('switch', { name: 'Use the built-in names for all' }),
    )
    for (const name of ['Tocopherols (Vitamin E)', 'Omega-3']) {
      expect(
        screen.getByRole('combobox', { name: `Names for ${name}` }),
      ).toHaveTextContent('Keep my name')
    }
  })

  it('shows the switch off while one row keeps its own name', () => {
    render(<OneKeepsItsName />)
    expect(
      screen.getByRole('switch', { name: 'Use the built-in names for all' }),
    ).not.toBeChecked()
  })

  it('offers Delete only for a tag with no items', async () => {
    render(<Defaults />)
    await userEvent.click(
      screen.getByRole('combobox', { name: 'What TEST becomes' }),
    )
    expect(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'Delete the tag',
      }),
    ).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(
      screen.getByRole('combobox', { name: 'What Omega-3 becomes' }),
    )
    expect(
      within(screen.getByRole('listbox')).queryByRole('option', {
        name: 'Delete the tag',
      }),
    ).toBeNull()
  })

  it('user presses Preview', async () => {
    render(<Defaults />)
    await userEvent.click(screen.getByRole('button', { name: /Preview/ }))
    expect(Defaults.args.onPreview).toHaveBeenCalledTimes(1)
  })

  it('turns Preview off when every tag is kept', () => {
    render(<OnlyKeptTagsLeft />)
    expect(screen.getByRole('button', { name: /Preview/ })).toBeDisabled()
    expect(screen.getByText(/There is nothing to change/)).toBeInTheDocument()
  })
})
