import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EntitySwitcher, type EntitySwitcherGroup } from './EntitySwitcher'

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
    ).toHaveStyle({ paddingLeft: '1rem' })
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
})
