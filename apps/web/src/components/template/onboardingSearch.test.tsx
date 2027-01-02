import { composeStories } from '@storybook/react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as itemStories from './TemplateItemsBrowser/TemplateItemsBrowser.stories'
import * as vendorStories from './TemplateVendorsBrowser/TemplateVendorsBrowser.stories'

// The onboarding pickers follow the search rules (design guide, *Patterns ›
// Search*): an IME Escape does not clear the search, a plain one does, and a
// full-width query finds the half-width name. Until 2026-12-10 both cleared
// on any Escape, also the one that only cancels a composition.

const { AllVendors } = composeStories(vendorStories)
const { AllItems } = composeStories(itemStories)

const vendorSearch = () =>
  screen.getByRole('textbox', { name: 'Search vendors...' })

describe('onboarding vendors picker search', () => {
  for (const [name, init] of [
    ['isComposing', { key: 'Escape', isComposing: true }],
    ['keyCode 229', { key: 'Escape', keyCode: 229 }],
  ] as const) {
    it(`user can cancel an IME composition with Escape and keep the search (${name})`, async () => {
      // Given a search for Costco
      const user = userEvent.setup()
      render(<AllVendors />)
      await user.type(vendorSearch(), 'costco')
      expect(screen.queryByText('PX Mart')).not.toBeInTheDocument()

      // When Escape ends an IME composition
      fireEvent.keyDown(vendorSearch(), init)

      // Then the search stays
      expect(vendorSearch()).toHaveValue('costco')
      expect(screen.queryByText('PX Mart')).not.toBeInTheDocument()
    })
  }

  it('user can clear the search with Escape', async () => {
    const user = userEvent.setup()
    render(<AllVendors />)
    await user.type(vendorSearch(), 'costco')

    fireEvent.keyDown(vendorSearch(), { key: 'Escape' })

    expect(vendorSearch()).toHaveValue('')
    expect(screen.getByText('PX Mart')).toBeInTheDocument()
  })

  it('user can find a vendor with a full-width query', async () => {
    const user = userEvent.setup()
    render(<AllVendors />)

    await user.type(vendorSearch(), 'ｃｏｓｔｃｏ')

    expect(screen.getByText('Costco')).toBeInTheDocument()
    expect(screen.queryByText('PX Mart')).not.toBeInTheDocument()
  })
})

// The items picker renders every template row (788). Alone this test takes
// under 1 s, but it went past the 5 s default in two gate runs of PR T4 on a
// loaded machine (load 27 to 131), as the TemplateItemsBrowser story tests did.
describe('onboarding items picker search', { timeout: 15_000 }, () => {
  it('an IME Escape does not clear the item search, a plain one does', async () => {
    // Given the search row open with a query
    const user = userEvent.setup()
    render(<AllItems />)
    await user.click(screen.getByRole('button', { name: /search/i }))
    const search = screen.getByRole('textbox', { name: 'Search items...' })
    await user.type(search, 'milk')

    // When Escape ends an IME composition, then a plain Escape
    fireEvent.keyDown(search, { key: 'Escape', isComposing: true })
    expect(search).toHaveValue('milk')
    fireEvent.keyDown(search, { key: 'Escape' })

    // Then only the plain one clears it
    expect(search).toHaveValue('')
  })
})
