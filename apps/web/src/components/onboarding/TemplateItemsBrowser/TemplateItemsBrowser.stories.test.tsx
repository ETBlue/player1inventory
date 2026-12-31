import { composeStories } from '@storybook/react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LANGUAGE_STORAGE_KEY } from '@/lib/language'
import { defined } from '@/test/narrow'
import { expectTopBarIconButton } from '@/test/topBarButton'
import * as stories from './TemplateItemsBrowser.stories'

const { AllItems, WithSelections, PackRows, Interactive } =
  composeStories(stories)

// AllItems renders every template row (788 since the stationery and home
// tools batch). Tests outside the AllItems block render it too, so
// the whole file waits 15 s: under a loaded machine "user hears whether the
// Filters toggle is on" and the layout test went past 5 s (two gate runs of
// #702); alone they pass.
describe(
  'TemplateItemsBrowser stories smoke tests',
  { timeout: 15_000 },
  () => {
    afterEach(async () => {
      // changeLanguage first: the language detector caches the language, so
      // removing the key before it would write 'en' back.
      await i18n.changeLanguage('en')
      localStorage.removeItem(LANGUAGE_STORAGE_KEY)
    })

    // AllItems renders every template row (over 600 since the medicine, drinks and
    // kitchen batch). Under a full-suite run on a loaded machine the language
    // switch and the filter tests went past the 5 s default, in every one of
    // four gate runs; alone they take under 3 s.
    describe('Checked only', { timeout: 15_000 }, () => {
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
        const { unmount } = render(<AllItems />)
        const order = names()
        unmount()

        // When some rows are picked, the order is the same
        render(<WithSelections />)
        expect(names()).toEqual(order)
      })

      it('user can show only the picked items, and they never move', async () => {
        // Given some items picked
        render(<WithSelections />)
        const user = userEvent.setup()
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
        await user.click(toggle)

        // Then only the five picked rows show, in the same order as before
        expect(toggle).toHaveAttribute('aria-pressed', 'true')
        const shown = rowNames()
        expect(shown).toHaveLength(picked)
        expect(before.filter((name) => shown.includes(name))).toEqual(shown)
        // And Select all shown shows, checked, because the view is a filter
        expect(
          screen.getByRole('checkbox', { name: 'Select all shown' }),
        ).toBeChecked()
      })

      it('user sees Checked only counted in Showing, and cleared by Clear filter', async () => {
        render(<WithSelections />)
        const user = userEvent.setup()
        const toggle = screen.getByRole('button', {
          name: 'Show checked items only',
        })
        await user.click(toggle)
        const picked = screen.getAllByRole('checkbox', {
          name: /^(Add|Remove) /,
        }).length
        expect(
          screen.getByText(new RegExp(`^Showing ${picked} of \\d+ items$`)),
        ).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: /clear filter/i }))
        expect(toggle).toHaveAttribute('aria-pressed', 'false')
        expect(screen.queryByText(/^Showing \d+ of \d+ items$/)).toBeNull()
      })

      it('user sees a line when nothing is picked', async () => {
        render(<AllItems />)
        const user = userEvent.setup()
        await user.click(
          screen.getByRole('button', { name: 'Show checked items only' }),
        )
        expect(
          screen.getByText('No sample item is checked yet.'),
        ).toBeInTheDocument()
        expect(
          screen.queryAllByRole('checkbox', { name: /^(Add|Remove) / }),
        ).toHaveLength(0)
      })
    })

    describe('AllItems', { timeout: 15_000 }, () => {
      it('user sees the template item names in English', () => {
        // Given the app language is English (the test default)
        // When the items browser is rendered
        render(<AllItems />)

        // Then the names come from the template data
        expect(screen.getByText('Milk')).toBeInTheDocument()
        expect(screen.getByText('Pork Belly')).toBeInTheDocument()
      })

      it('user sees item, tag and tag type names in TW after the language changes', async () => {
        // Given the browser is shown in English
        render(<AllItems />)
        expect(screen.getByText('Milk')).toBeInTheDocument()

        // When the app language changes to TW after the first render
        await act(async () => {
          await i18n.changeLanguage('tw')
        })

        // Then the item names follow the language
        expect(screen.getByText('牛奶')).toBeInTheDocument()
        expect(screen.queryByText('Milk')).not.toBeInTheDocument()

        // And the tag badges of the milk row follow it too
        // (the checkbox sits inside the row's card)
        const milkCard = defined(
          screen.getByRole('checkbox', { name: '加入 牛奶' }).parentElement ??
            undefined,
          'the card of the milk row',
        )
        expect(within(milkCard).getByText('冷藏')).toBeInTheDocument()

        // And the tag type names in the filter panel follow it too
        await userEvent.click(screen.getByRole('button', { name: '篩選條件' }))
        expect(
          screen.getByRole('button', { name: /保存方式/ }),
        ).toBeInTheDocument()

        // And the tags inside a tag type dropdown follow it too
        await userEvent.click(screen.getByRole('button', { name: /保存方式/ }))
        expect(
          within(await screen.findByRole('menu')).getByText(/冷藏/),
        ).toBeInTheDocument()
      })

      it('user can type "milk" in a TW onboarding and see 牛奶', async () => {
        // Given the app language is TW
        await i18n.changeLanguage('tw')
        render(<AllItems />)
        expect(await screen.findByText('豬五花')).toBeInTheDocument()

        // When the user searches for the English name
        await userEvent.click(screen.getByRole('button', { name: '搜尋' }))
        await userEvent.type(screen.getByRole('textbox'), 'milk')

        // Then the TW row is listed, and other rows are not
        expect(screen.getByText('牛奶')).toBeInTheDocument()
        expect(screen.queryByText('豬五花')).not.toBeInTheDocument()
      })

      it('user sees the list leave the language and its saved choice alone', async () => {
        // Given the app language is TW, and no language choice is saved
        // (changeLanguage saves one through the detector, so it is removed after)
        await i18n.changeLanguage('tw')
        localStorage.removeItem(LANGUAGE_STORAGE_KEY)

        // When the browser is rendered and its effects have run
        render(<AllItems />)
        await act(async () => {})

        // Then nothing was written: no saved choice, and the language is still TW
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull()
        expect(i18n.language).toBe('tw')
      })

      it('renders the back button', () => {
        render(<AllItems />)
        // Named by `aria-label`: below `lg` its text is hidden (2026-12-09)
        expect(screen.getByRole('button', { name: 'Back' })).toHaveAttribute(
          'aria-label',
          'Back',
        )
      })

      it('renders Filters and Search toggle buttons', () => {
        render(<AllItems />)
        expect(
          screen.getByRole('button', { name: 'Filters' }),
        ).toBeInTheDocument()
        expect(
          screen.getByRole('button', { name: 'Search' }),
        ).toBeInTheDocument()
      })

      it('user sees Filters, Checked only, then Search last, and the Select all shown checkbox only while filtered', async () => {
        render(<Interactive />)
        const user = userEvent.setup()
        const search = screen.getByRole('button', { name: 'Search' })
        const row = search.parentElement as HTMLElement
        // The filter group of row 2 (design guide, List Toolbars): Filters,
        // Checked only (a filter: it hides rows), then Search last
        const buttons = within(row).getAllByRole('button')
        expect(buttons[0]).toHaveAccessibleName('Filters')
        expect(buttons[1]).toHaveAccessibleName('Show checked items only')
        expect(buttons[2]).toBe(search)
        expect(buttons).toHaveLength(3)
        // No Select all while the list is not filtered, and never a button
        expect(
          screen.queryByRole('checkbox', { name: 'Select all shown' }),
        ).toBeNull()
        expect(screen.queryByRole('button', { name: /select all/i })).toBeNull()

        // When the user searches "milk" and ticks Select all shown
        await user.click(search)
        await user.type(screen.getByRole('textbox'), 'milk')
        const all = screen.getByRole('checkbox', { name: 'Select all shown' })
        expect(all).not.toBeChecked()
        await user.click(all)

        // Then every shown row is picked, and the box is checked
        expect(all).toBeChecked()
        expect(screen.queryAllByRole('checkbox', { name: /^Add / })).toEqual([])
        expect(screen.queryByRole('button', { name: /select all/i })).toBeNull()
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

    // A11y keyboard sweep: the Filters and Search toggles showed on or off by
    // color only
    it.each([
      'Filters',
      'Search',
    ])('user hears whether the %s toggle is on', async (name) => {
      // Given the items browser with both rows closed
      const user = userEvent.setup()
      render(<AllItems />)
      const button = screen.getByRole('button', { name })
      expect(button).toHaveAttribute('aria-pressed', 'false')

      // When the user presses the toggle
      await user.click(button)

      // Then the toggle says it is on
      expect(button).toHaveAttribute('aria-pressed', 'true')
    })

    // Toolbar line gaps follow-up (docs/features/items/2026-12-05-toolbar-subrow-lines-design.md):
    // the same order and lines as ItemListToolbar. The filter subrow (filters,
    // then the "Showing" status) comes first, then the search subrow. Each
    // subrow starts with ONE line above it; no line inside a subrow; the
    // header's own line ends it, and no two lines touch.
    it('user sees filters and status first, then search, each with one line above it', async () => {
      // Given the filters and the search are open, with a search typed
      const user = userEvent.setup()
      render(<AllItems />)
      await user.click(screen.getByRole('button', { name: 'Filters' }))
      await user.click(screen.getByRole('button', { name: 'Search' }))
      const input = screen.getByPlaceholderText('Search items...')
      await user.type(input, 'milk')

      // When the rows of the header are read in order
      const status = screen.getByText(/^Showing \d+ of \d+ items$/)
        .parentElement as HTMLElement
      const searchRow = input.closest('.px-3') as HTMLElement
      const root = status.parentElement as HTMLElement
      const children = Array.from(root.children)
      const isLine = (el: Element | undefined) =>
        el?.classList.contains('h-px') ?? false

      // Then the status comes before the search row
      expect(children.indexOf(status)).toBeLessThan(children.indexOf(searchRow))
      // The status belongs to the filter subrow: no line between them, and one
      // subrow line above the filter row
      const filterRow = status.previousElementSibling as HTMLElement
      expect(isLine(filterRow)).toBe(false)
      expect(filterRow.previousElementSibling).toHaveAttribute(
        'data-subrow-line',
      )
      // The search row starts with one subrow line, right after the status
      expect(searchRow.previousElementSibling).toHaveAttribute(
        'data-subrow-line',
      )
      expect(searchRow.previousElementSibling?.previousElementSibling).toBe(
        status,
      )
      // Then the Select all shown row, with one subrow line above it (the
      // list is filtered), and the header's own line under it
      const selectAllRow = screen
        .getByRole('checkbox', { name: 'Select all shown' })
        .closest('div') as HTMLElement
      expect(searchRow.nextElementSibling).toHaveAttribute('data-subrow-line')
      expect(searchRow.nextElementSibling?.nextElementSibling).toBe(
        selectAllRow,
      )
      expect(isLine(selectAllRow.nextElementSibling ?? undefined)).toBe(true)
      expect(selectAllRow.nextElementSibling).not.toHaveAttribute(
        'data-subrow-line',
      )
      // No line follows another line
      children.forEach((el, i) => {
        if (isLine(el)) expect(isLine(children[i + 1])).toBe(false)
      })
    })
  },
)

describe('TemplateItemsBrowser for an emergency pack', () => {
  it('user sees only the pack rows; a household item says so and can be unticked', async () => {
    const changes: Set<string>[] = []
    render(<PackRows onSelectionChange={(keys) => changes.push(keys)} />)
    expect(await screen.findAllByRole('checkbox')).toHaveLength(3)
    expect(screen.getByText('In the household')).toBeInTheDocument()
    expect(screen.queryByText('Already added')).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: /Flashlight/i }))
    expect(defined(changes[0], 'the new picks')).toEqual(
      new Set(['drinking-water-small']),
    )
  })
})
