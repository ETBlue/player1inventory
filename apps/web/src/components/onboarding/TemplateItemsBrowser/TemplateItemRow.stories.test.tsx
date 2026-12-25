import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateItemRow.stories'

const { Unchecked, Checked, AlreadyAdded, InHousehold } =
  composeStories(stories)

describe('TemplateItemRow stories smoke tests', () => {
  describe('Unchecked', () => {
    it('renders the item name', () => {
      render(<Unchecked />)
      expect(screen.getByText('Rice')).toBeInTheDocument()
    })
  })

  describe('Checked', () => {
    it('renders the checkbox as checked', () => {
      render(<Checked />)
      expect(
        screen.getByRole('checkbox', { name: /remove rice/i }),
      ).toBeChecked()
    })
  })

  describe('AlreadyAdded', () => {
    it('renders "Already added" and a checkbox that cannot be picked', () => {
      render(<AlreadyAdded />)
      expect(screen.getByText('Already added')).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /rice/i })).toBeDisabled()
    })
  })
})

describe('TemplateItemRow InHousehold', () => {
  it('user sees "In the household" on a row that can still be picked', () => {
    render(<InHousehold />)
    expect(screen.getByText('In the household')).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).toBeEnabled()
    expect(screen.getByRole('checkbox')).toBeChecked()
  })
})
