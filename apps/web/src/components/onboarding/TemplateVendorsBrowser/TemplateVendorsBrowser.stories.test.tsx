import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LANGUAGE_STORAGE_KEY } from '@/lib/language'
import * as stories from './TemplateVendorsBrowser.stories'

const { AllVendors, WithSelections } = composeStories(stories)

describe('TemplateVendorsBrowser stories smoke tests', () => {
  afterEach(async () => {
    localStorage.removeItem(LANGUAGE_STORAGE_KEY)
    await i18n.changeLanguage('en')
  })

  describe('AllVendors', () => {
    it('user sees the template vendor names in English', () => {
      render(<AllVendors />)
      expect(screen.getByText('Costco')).toBeInTheDocument()
      expect(screen.getByText('PX Mart')).toBeInTheDocument()
    })

    it('user can type "costco" in a TW onboarding and see 好市多', async () => {
      // Given the app language is TW
      localStorage.setItem(LANGUAGE_STORAGE_KEY, 'tw')
      render(<AllVendors />)
      expect(await screen.findByText('全聯福利中心')).toBeInTheDocument()

      // When the user searches for the English name
      await userEvent.type(screen.getByRole('textbox'), 'costco')

      // Then the TW row is listed, and other rows are not
      expect(screen.getByText('好市多')).toBeInTheDocument()
      expect(screen.queryByText('全聯福利中心')).not.toBeInTheDocument()
    })

    it('renders the back button', () => {
      render(<AllVendors />)
      expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    })

    it('renders the search input', () => {
      render(<AllVendors />)
      expect(screen.getByRole('textbox')).toBeInTheDocument()
    })
  })

  describe('WithSelections', () => {
    it('shows the selected vendor count', () => {
      render(<WithSelections />)
      expect(screen.getByText(/4 vendors selected/i)).toBeInTheDocument()
    })
  })
})
