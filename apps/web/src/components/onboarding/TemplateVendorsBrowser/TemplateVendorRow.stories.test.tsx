import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateVendorRow.stories'

const { Unchecked, Checked, InHouseholdWithLinks } = composeStories(stories)

describe('TemplateVendorRow stories smoke tests', () => {
  describe('Unchecked', () => {
    it('renders the vendor name', () => {
      render(<Unchecked />)
      expect(screen.getByText('Costco')).toBeInTheDocument()
    })
  })

  describe('Checked', () => {
    it('renders the checkbox as checked', () => {
      render(<Checked />)
      expect(
        screen.getByRole('checkbox', { name: /remove costco/i }),
      ).toBeChecked()
    })
  })

  describe('InHouseholdWithLinks', () => {
    it('renders "In the household" and the link count', () => {
      render(<InHouseholdWithLinks />)
      expect(screen.getByText('In the household')).toBeInTheDocument()
      expect(screen.getByText('2 links')).toBeInTheDocument()
    })
  })
})
