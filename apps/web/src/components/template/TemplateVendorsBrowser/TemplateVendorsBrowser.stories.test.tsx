import { composeStories } from '@storybook/react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LANGUAGE_STORAGE_KEY } from '@/lib/language'
import { expectTopBarIconButton } from '@/test/topBarButton'
import * as stories from './TemplateVendorsBrowser.stories'

const { AllVendors, WithSelections, Interactive } = composeStories(stories)

describe('TemplateVendorsBrowser stories smoke tests', () => {
  afterEach(async () => {
    // changeLanguage first: the language detector caches the language, so
    // removing the key before it would write 'en' back.
    await i18n.changeLanguage('en')
    localStorage.removeItem(LANGUAGE_STORAGE_KEY)
  })

  describe('Checked only and Select all', () => {
    it('user sees picked rows stay in the list order, never moved to the top', () => {
      const names = () =>
        screen
          .getAllByRole('checkbox', { name: /^(Add|Remove) / })
          .map((box) =>
            (box.getAttribute('aria-label') ?? '').replace(
              /^(Add|Remove) /,
              '',
            ),
          )
      // Given the order with nothing picked
      const { unmount } = render(<AllVendors />)
      const order = names()
      unmount()

      // When some rows are picked, the order is the same
      render(<WithSelections />)
      expect(names()).toEqual(order)
    })

    it('user sees Select all only while the list is filtered', async () => {
      render(<Interactive />)
      expect(
        screen.queryByRole('checkbox', { name: 'Select all shown' }),
      ).toBeNull()
      expect(screen.queryByRole('button', { name: /select all/i })).toBeNull()
      await userEvent.type(screen.getByRole('textbox'), 'costco')
      const all = screen.getByRole('checkbox', { name: 'Select all shown' })
      expect(screen.queryByRole('button', { name: /select all/i })).toBeNull()

      // When the user ticks it, the shown row is picked; again, it is unpicked
      await userEvent.click(all)
      expect(all).toBeChecked()
      expect(screen.getByRole('checkbox', { name: /^Remove / })).toBeChecked()
      await userEvent.click(all)
      expect(all).not.toBeChecked()
      expect(screen.getByRole('checkbox', { name: /^Add / })).not.toBeChecked()
    })

    it('user can show only the picked vendors, and they never move', async () => {
      // Given some vendors picked
      render(<WithSelections />)
      const rowNames = () =>
        screen
          .getAllByRole('checkbox', { name: /^(Add|Remove) / })
          .map((box) => box.getAttribute('aria-label'))
      const before = rowNames()
      const picked = screen
        .getAllByRole('checkbox', { name: /^(Add|Remove) / })
        .filter(
          (box) =>
            (box as HTMLInputElement).checked ||
            box.getAttribute('aria-checked') === 'true',
        ).length
      expect(picked).toBeGreaterThan(1)

      // When the user turns on "Checked only"
      const toggle = screen.getByRole('button', {
        name: 'Show checked items only',
      })
      await userEvent.click(toggle)

      // Then only the picked rows show, in the same order, and Select all shown
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      const shown = rowNames()
      expect(shown).toHaveLength(picked)
      expect(before.filter((name) => shown.includes(name))).toEqual(shown)
      expect(
        screen.getByRole('checkbox', { name: 'Select all shown' }),
      ).toBeChecked()
    })

    it('user sees Checked only before the search field, counted in Showing, and cleared by Clear filter', async () => {
      // Given some vendors picked
      render(<WithSelections />)
      const toggle = screen.getByRole('button', {
        name: 'Show checked items only',
      })
      // Checked only comes before the search field: search is last
      expect(
        toggle.compareDocumentPosition(screen.getByRole('textbox')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()

      // When the user turns it on, the Showing row counts it
      await userEvent.click(toggle)
      const picked = screen.getAllByRole('checkbox', {
        name: /^(Add|Remove) /,
      }).length
      expect(
        screen.getByText(new RegExp(`^Showing ${picked} of \\d+ vendors$`)),
      ).toBeInTheDocument()

      // When the user presses Clear filter, Checked only goes off
      await userEvent.click(
        screen.getByRole('button', { name: /clear filter/i }),
      )
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByText(/^Showing \d+ of \d+ vendors$/)).toBeNull()
    })

    it('user sees a line when nothing is picked', async () => {
      render(<AllVendors />)
      await userEvent.click(
        screen.getByRole('button', { name: 'Show checked items only' }),
      )
      expect(
        screen.getByText('No sample vendor is checked yet.'),
      ).toBeInTheDocument()
    })
  })

  describe('AllVendors', () => {
    it('user sees the template vendor names in English', () => {
      render(<AllVendors />)
      expect(screen.getByText('Costco')).toBeInTheDocument()
      expect(screen.getByText('PX Mart')).toBeInTheDocument()
    })

    it('user sees the vendor names in TW after the language changes', async () => {
      // Given the browser is shown in English
      render(<AllVendors />)
      expect(screen.getByText('Costco')).toBeInTheDocument()

      // When the app language changes to TW after the first render
      await act(async () => {
        await i18n.changeLanguage('tw')
      })

      // Then the vendor names follow the language
      expect(screen.getByText('好市多')).toBeInTheDocument()
      expect(screen.queryByText('Costco')).not.toBeInTheDocument()
    })

    it('user can type "costco" in a TW onboarding and see 好市多', async () => {
      // Given the app language is TW
      await i18n.changeLanguage('tw')
      render(<AllVendors />)
      expect(await screen.findByText('全聯福利中心')).toBeInTheDocument()

      // When the user searches for the English name
      await userEvent.type(screen.getByRole('textbox'), 'costco')

      // Then the TW row is listed, and other rows are not
      expect(screen.getByText('好市多')).toBeInTheDocument()
      expect(screen.queryByText('全聯福利中心')).not.toBeInTheDocument()
    })

    it('user sees the list leave the language and its saved choice alone', async () => {
      // Given the app language is TW, and no language choice is saved
      // (changeLanguage saves one through the detector, so it is removed after)
      await i18n.changeLanguage('tw')
      localStorage.removeItem(LANGUAGE_STORAGE_KEY)

      // When the browser is rendered and its effects have run
      render(<AllVendors />)
      await act(async () => {})

      // Then nothing was written: no saved choice, and the language is still TW
      expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull()
      expect(i18n.language).toBe('tw')
    })

    it('renders the back button', () => {
      render(<AllVendors />)
      // Named by `aria-label`: below `lg` its text is hidden (2026-12-09)
      expect(screen.getByRole('button', { name: 'Back' })).toHaveAttribute(
        'aria-label',
        'Back',
      )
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

    it('Clear is an icon with its name on a phone (the top bar rule)', () => {
      render(<WithSelections />)
      expectTopBarIconButton(
        screen.getByRole('button', { name: 'Clear' }),
        'Clear',
      )
    })

    it('user sees Clear in the red ghost style of a top bar Cancel', () => {
      // Given picks in the list
      render(<WithSelections />)

      // When the user looks at the top bar
      const clear = screen.getByRole('button', { name: 'Clear' })

      // Then Clear is destructive-ghost, like every top bar Cancel
      // (design guide › Button › Top bar Cancel), not neutral-outline
      expect(clear).toHaveClass(
        'border-transparent',
        'text-importance-destructive-foreground',
      )
      expect(clear).not.toHaveClass('border-importance-neutral-background')
    })
  })

  // Toolbar line gaps follow-up: here the search field is IN row 2, so the
  // "Showing" status is the only subrow. It starts with ONE subrow line, and
  // the header's own line follows it. No two lines touch.
  it('user sees one line above the status row and the header line under it', async () => {
    const user = userEvent.setup()
    render(<AllVendors />)
    await user.type(screen.getByPlaceholderText('Search vendors...'), 'a')

    const status = screen.getByText(/^Showing \d+ of \d+ vendors$/)
      .parentElement as HTMLElement
    expect(status.previousElementSibling).toHaveAttribute('data-subrow-line')
    // Then the Select all shown row, with one subrow line above it, and the
    // header's own line under it
    const selectAllRow = screen
      .getByRole('checkbox', { name: 'Select all shown' })
      .closest('div') as HTMLElement
    expect(status.nextElementSibling).toHaveAttribute('data-subrow-line')
    expect(status.nextElementSibling?.nextElementSibling).toBe(selectAllRow)
    expect(selectAllRow.nextElementSibling).toHaveClass('h-px')
    expect(selectAllRow.nextElementSibling).not.toHaveAttribute(
      'data-subrow-line',
    )
    const children = Array.from(status.parentElement?.children ?? [])
    const isLine = (el: Element | undefined) =>
      el?.classList.contains('h-px') ?? false
    children.forEach((el, i) => {
      if (isLine(el)) expect(isLine(children[i + 1])).toBe(false)
    })
  })

  it('user can clear the search with the Clear filter button of the status row', async () => {
    // Given a search that filters the list
    const user = userEvent.setup()
    render(<AllVendors />)
    const search = screen.getByPlaceholderText('Search vendors...')
    await user.type(search, 'a')

    // When the user looks at the status row
    const clear = screen.getByRole('button', { name: 'Clear filter' })

    // Then Clear filter is the same button as the shared FilterStatus row
    // (a neutral ghost Button, size xs), not a plain <button>
    expect(clear).toHaveClass('h-6', 'text-xs', 'border-transparent')

    // And pressing it clears the search
    await user.click(clear)
    expect(search).toHaveValue('')
  })
})
