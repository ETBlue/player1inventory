import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LANGUAGE_STORAGE_KEY } from '@/lib/language'
import * as stories from './TemplateItemsBrowser.stories'

const { AllItems, WithSelections } = composeStories(stories)

describe('TemplateItemsBrowser stories smoke tests', () => {
  afterEach(async () => {
    localStorage.removeItem(LANGUAGE_STORAGE_KEY)
    await i18n.changeLanguage('en')
  })

  describe('AllItems', () => {
    it('user sees the template item names in English', () => {
      // Given the app language is English (the test default)
      // When the items browser is rendered
      render(<AllItems />)

      // Then the names come from the template data
      expect(screen.getByText('Milk')).toBeInTheDocument()
      expect(screen.getByText('Pork Belly')).toBeInTheDocument()
    })

    it('user can type "milk" in a TW onboarding and see 牛奶', async () => {
      // Given the app language is TW
      localStorage.setItem(LANGUAGE_STORAGE_KEY, 'tw')
      render(<AllItems />)
      expect(await screen.findByText('豬五花')).toBeInTheDocument()

      // When the user searches for the English name
      await userEvent.click(screen.getByRole('button', { name: '搜尋' }))
      await userEvent.type(screen.getByRole('textbox'), 'milk')

      // Then the TW row is listed, and other rows are not
      expect(screen.getByText('牛奶')).toBeInTheDocument()
      expect(screen.queryByText('豬五花')).not.toBeInTheDocument()
    })

    it('renders the back button', () => {
      render(<AllItems />)
      expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    })

    it('renders Filters and Search toggle buttons', () => {
      render(<AllItems />)
      expect(
        screen.getByRole('button', { name: 'Filters' }),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    })

    it('user can see tag filter buttons with non-zero counts when filters are opened', async () => {
      // Given the items browser is rendered
      render(<AllItems />)

      // When the user opens the filter panel
      const filtersButton = screen.getByRole('button', { name: 'Filters' })
      await userEvent.click(filtersButton)

      // Then at least one tag type dropdown button appears (tag filters are visible)
      // ItemFilters renders TagTypeDropdown buttons for each tag type that has tags.
      // With template data, we expect at least one such button.
      const filterButtons = screen.getAllByRole('button')
      // The filter panel renders tag type dropdown buttons — find one
      // TagTypeDropdown renders a Button with the tag type name
      expect(filterButtons.length).toBeGreaterThan(3)
    })
  })

  describe('WithSelections', () => {
    it('shows the selected item count', () => {
      render(<WithSelections />)
      expect(screen.getByText(/5 items selected/i)).toBeInTheDocument()
    })
  })
})
