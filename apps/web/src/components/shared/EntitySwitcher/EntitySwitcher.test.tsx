import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TagColor } from '@/types'
import {
  EntitySwitcher,
  type EntitySwitcherGroup,
  entryMatches,
} from './EntitySwitcher'

// The order is NOT by name on purpose: a switcher that sorts by name fails.
const GROUPS: EntitySwitcherGroup[] = [
  {
    id: 'all',
    entries: [
      { id: 'z', label: 'Zucchini box', names: { en: 'Zucchini box' } },
      {
        id: 'm',
        label: 'Milk shelf',
        names: { en: 'Milk shelf', tw: '牛奶架' },
      },
      { id: 'a', label: 'Apple crate', names: { en: 'Apple crate' } },
      { id: 'unsorted', label: 'Unsorted', nameClassName: 'normal-case' },
    ],
  },
]

function renderSwitcher(onSelect = vi.fn()) {
  render(
    <h1>
      <EntitySwitcher
        kind="shelf"
        currentId="m"
        currentLabel="Milk shelf"
        groups={GROUPS}
        onSelect={onSelect}
        nameClassName="capitalize"
      />
    </h1>,
  )
  return onSelect
}

const TAG_GROUPS: EntitySwitcherGroup[] = [
  {
    id: 'category',
    heading: 'Category',
    entries: [
      { id: 'dairy', label: 'Dairy', color: TagColor.teal },
      { id: 'cheese', label: 'Cheese', depth: 1, color: TagColor.teal },
      { id: 'brie', label: 'Brie', depth: 2, color: TagColor.teal },
    ],
  },
  {
    id: 'storage',
    heading: 'Storage',
    entries: [{ id: 'fridge', label: 'Fridge', color: TagColor.blue }],
  },
]

function renderTagSwitcher() {
  render(
    <h1>
      <EntitySwitcher
        kind="tag"
        currentId="dairy"
        currentLabel="Dairy"
        groups={TAG_GROUPS}
        onSelect={vi.fn()}
        nameClassName="capitalize"
      />
    </h1>,
  )
}

function optionNames() {
  return screen
    .getAllByRole('option')
    .map((option) => option.textContent?.replace('(current)', '').trim())
}

describe('EntitySwitcher', () => {
  it('the heading and the button are both named by the entity name only', () => {
    renderSwitcher()
    // The hint is the button's description, not part of either name
    expect(
      screen.getByRole('heading', { level: 1, name: 'Milk shelf' }),
    ).toBeInTheDocument()
    // The heading's TEXT is the name only too (E2E `toHaveText` reads it)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /^Milk shelf$/,
    )
    const trigger = screen.getByRole('button', { name: 'Milk shelf' })
    expect(trigger).toHaveAccessibleDescription('Switch to another shelf')
  })

  it('user sees the entries in the order they were given, the current one marked', async () => {
    const user = userEvent.setup()
    renderSwitcher()

    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))

    expect(screen.getByRole('dialog', { name: 'Shelves' })).toBeInTheDocument()
    expect(optionNames()).toEqual([
      'Zucchini box',
      'Milk shelf',
      'Apple crate',
      'Unsorted',
    ])
    const current = screen.getByRole('option', { name: /Milk shelf/ })
    expect(current.querySelector('[data-current="true"]')).not.toBeNull()
    expect(current).toHaveTextContent('(current)')
    expect(
      screen
        .getByRole('option', { name: 'Apple crate' })
        .querySelector('[data-current]'),
    ).toBeNull()
  })

  it('user sees a search box at the top that matches every name language and keeps the order', async () => {
    const user = userEvent.setup()
    renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))

    const search = screen.getByRole('combobox', { name: 'Search shelves' })
    // The TW name finds the row in an EN app
    await user.type(search, '牛奶')
    expect(optionNames()).toEqual(['Milk shelf'])

    await user.clear(search)
    await user.type(search, 'e')
    // "Zucchini box" has no "e"; the rest keep their order
    expect(optionNames()).toEqual(['Milk shelf', 'Apple crate', 'Unsorted'])

    await user.clear(search)
    await user.type(search, 'qqq')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No match')).toBeInTheDocument()
  })

  it('a pick calls onSelect with the id and closes the list', async () => {
    const user = userEvent.setup()
    const onSelect = renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))

    await user.click(screen.getByRole('option', { name: 'Apple crate' }))

    expect(onSelect).toHaveBeenCalledWith('a')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('the keyboard picks with the arrow keys and Enter', async () => {
    const user = userEvent.setup()
    const onSelect = renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))

    // The list starts on the current entry; one step down is "Apple crate"
    await user.keyboard('{ArrowDown}{Enter}')

    expect(onSelect).toHaveBeenCalledWith('a')
  })

  it('picking the current entry only closes the list', async () => {
    const user = userEvent.setup()
    const onSelect = renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))

    await user.click(screen.getByRole('option', { name: /Milk shelf/ }))

    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('names use the given name class, and an entry can override it', async () => {
    const user = userEvent.setup()
    renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))

    const apple = screen.getByRole('option', { name: 'Apple crate' })
    expect(within(apple).getByText('Apple crate')).toHaveClass('capitalize')
    const unsorted = screen.getByRole('option', { name: 'Unsorted' })
    expect(within(unsorted).getByText('Unsorted')).toHaveClass('normal-case')
    expect(within(unsorted).getByText('Unsorted')).not.toHaveClass('capitalize')
  })

  it('groups show their heading', async () => {
    const user = userEvent.setup()
    render(
      <EntitySwitcher
        kind="tag"
        currentId="t1"
        currentLabel="Dairy"
        groups={[
          {
            id: 'type-b',
            heading: 'Storage',
            entries: [{ id: 't2', label: 'Fridge' }],
          },
          {
            id: 'type-a',
            heading: 'Category',
            entries: [
              { id: 't1', label: 'Dairy' },
              { id: 't3', label: 'Cheese', depth: 1 },
            ],
          },
        ]}
        onSelect={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Dairy' }))

    const storage = screen.getByRole('group', { name: 'Storage' })
    expect(within(storage).getByRole('option', { name: 'Fridge' })).toBeTruthy()
    const category = screen.getByRole('group', { name: 'Category' })
    expect(
      within(category)
        .getByRole('option', { name: 'Cheese' })
        .querySelector('span'),
    ).toHaveStyle({ marginLeft: '16px' })
  })

  it('a tag row is a pill in its tag type color: filled when current, inverse otherwise', async () => {
    const user = userEvent.setup()
    renderTagSwitcher()
    await user.click(screen.getByRole('button', { name: 'Dairy' }))

    const dairy = screen.getByRole('option', { name: /Dairy/ })
    expect(within(dairy).getByTestId('entity-switcher-pill')).toHaveClass(
      'bg-tag-teal-background',
    )
    const cheese = screen.getByRole('option', { name: 'Cheese' })
    expect(within(cheese).getByTestId('entity-switcher-pill')).toHaveClass(
      'bg-tag-teal-background-inverse',
    )
    const fridge = screen.getByRole('option', { name: 'Fridge' })
    expect(within(fridge).getByTestId('entity-switcher-pill')).toHaveClass(
      'bg-tag-blue-background-inverse',
    )
    // The pill keeps the name class (the Name Display Convention)
    expect(within(fridge).getByTestId('entity-switcher-pill')).toHaveClass(
      'capitalize',
    )
  })

  it('a row with no color shows the plain name, not a pill', async () => {
    const user = userEvent.setup()
    renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))
    expect(screen.queryByTestId('entity-switcher-pill')).toBeNull()
  })

  it('the check mark of the current row is on the right, after the name', async () => {
    const user = userEvent.setup()
    renderTagSwitcher()
    await user.click(screen.getByRole('button', { name: 'Dairy' }))

    const dairy = screen.getByRole('option', { name: /Dairy/ })
    const row = dairy.querySelector('[data-current="true"]')
    const check = within(dairy).getByTestId('entity-switcher-check')
    // The last child of the row, pushed to the right edge
    expect(row?.lastElementChild).toBe(check)
    expect(check).toHaveClass('ml-auto')
    const pill = within(dairy).getByTestId('entity-switcher-pill')
    expect(
      pill.compareDocumentPosition(check) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // Only the current row has one
    expect(screen.getAllByTestId('entity-switcher-check')).toHaveLength(1)
  })

  it('a child tag has tree lines, one per level, and none while searching', async () => {
    const user = userEvent.setup()
    renderTagSwitcher()
    await user.click(screen.getByRole('button', { name: 'Dairy' }))

    const dairy = screen.getByRole('option', { name: /Dairy/ })
    expect(within(dairy).queryAllByTestId('tag-tree-line')).toHaveLength(0)
    const cheese = screen.getByRole('option', { name: 'Cheese' })
    expect(within(cheese).getAllByTestId('tag-tree-line')).toHaveLength(1)
    expect(within(cheese).getByTestId('tag-tree-stub')).toBeInTheDocument()
    const brie = screen.getByRole('option', { name: 'Brie' })
    expect(within(brie).getAllByTestId('tag-tree-line')).toHaveLength(2)

    // A search may hide the parent: the indent stays, the lines go
    await user.type(screen.getByRole('combobox', { name: 'Search tags' }), 'b')
    const brieFound = screen.getByRole('option', { name: 'Brie' })
    expect(within(brieFound).queryAllByTestId('tag-tree-line')).toHaveLength(0)
    expect(brieFound.querySelector('span')).toHaveStyle({ marginLeft: '32px' })
  })
  it('Escape closes the list and puts the focus back on the name', async () => {
    const user = userEvent.setup()
    renderSwitcher()
    const trigger = screen.getByRole('button', { name: 'Milk shelf' })
    await user.click(trigger)
    // The search box has the focus when the list opens
    expect(
      screen.getByRole('combobox', { name: 'Search shelves' }),
    ).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('an Enter that ends an IME composition does not pick a row', async () => {
    const user = userEvent.setup()
    const onSelect = renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))
    const search = screen.getByRole('combobox', { name: 'Search shelves' })
    await user.keyboard('{ArrowDown}')

    // keyCode 229: the key belongs to the IME (Zhuyin, Pinyin)
    fireEvent.keyDown(search, { key: 'Enter', keyCode: 229 })

    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user can clear the search with Escape first, and close the list with a second Escape', async () => {
    // Given the list open with a search typed
    const user = userEvent.setup()
    renderSwitcher()
    const trigger = screen.getByRole('button', { name: 'Milk shelf' })
    await user.click(trigger)
    const search = screen.getByRole('combobox', { name: 'Search shelves' })
    await user.type(search, 'app')

    // When the person presses Escape
    await user.keyboard('{Escape}')

    // Then the text is cleared and the list stays open, with every row
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(search).toHaveValue('')
    expect(optionNames().length).toBeGreaterThan(1)

    // When the person presses Escape again
    await user.keyboard('{Escape}')

    // Then the list closes and the focus goes back to the name
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  for (const [name, init] of [
    ['isComposing', { key: 'Escape', isComposing: true }],
    ['keyCode 229', { key: 'Escape', keyCode: 229 }],
  ] as const) {
    it(`an Escape that ends an IME composition neither clears the search nor closes the list (${name})`, async () => {
      const user = userEvent.setup()
      renderSwitcher()
      await user.click(screen.getByRole('button', { name: 'Milk shelf' }))
      const search = screen.getByRole('combobox', { name: 'Search shelves' })
      await user.type(search, 'app')

      fireEvent.keyDown(search, init)

      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(search).toHaveValue('app')
    })
  }

  it('an IME Escape on an empty search does not close the list', () => {
    // The Popover wrapper's own guard (`ignoreEscapeWhileComposing`)
    renderSwitcher()
    fireEvent.click(screen.getByRole('button', { name: 'Milk shelf' }))
    const search = screen.getByRole('combobox', { name: 'Search shelves' })

    fireEvent.keyDown(search, { key: 'Escape', isComposing: true })

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user can clear the search with the × button', async () => {
    const user = userEvent.setup()
    renderSwitcher()
    await user.click(screen.getByRole('button', { name: 'Milk shelf' }))
    const search = screen.getByRole('combobox', { name: 'Search shelves' })
    await user.type(search, 'app')

    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(search).toHaveValue('')
    expect(search).toHaveFocus()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('a row with no names matches its label in full width too', () => {
    expect(entryMatches({ id: 'u', label: 'Unsorted' }, 'ＵＮＳ')).toBe(true)
    expect(entryMatches({ id: 'u', label: 'Unsorted' }, ' uns ')).toBe(true)
  })
})
