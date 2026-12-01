import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './ApplyTemplateDialog.stories'

const { NewItem, ItemWithOtherValues, AlreadySet, Vendor } =
  composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('ApplyTemplateDialog stories smoke tests', () => {
  it('NewItem checks the empty rows and lists the tags', () => {
    render(<NewItem />)
    expect(
      screen.getByRole('dialog', { name: 'Use template: Milk · 牛奶' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Units' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Refrigerated' })).toBeChecked()
    expect(
      screen.getByText('Drinks (not in this household yet)'),
    ).toBeInTheDocument()
  })

  it('ItemWithOtherValues starts with the different rows unchecked', () => {
    render(<ItemWithOtherValues />)
    expect(
      screen.getByRole('checkbox', { name: 'Name (English)' }),
    ).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Units' })).not.toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Amount per Consume' }),
    ).not.toBeChecked()
  })

  it('AlreadySet says so and has only the missing name to check', () => {
    render(<AlreadySet />)
    expect(screen.getByText('Units (already set)')).toBeInTheDocument()
    expect(
      screen.getByText('Amount per Consume (already set)'),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
  })

  it('Vendor offers the names, and Cancel reports it', async () => {
    render(<Vendor />)
    expect(screen.queryByRole('checkbox', { name: 'Units' })).toBeNull()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Result: cancelled')).toBeInTheDocument()
  })
})
