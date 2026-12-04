// One dropdown menu per tag type, for Add Item (design B14). The selection
// rules stay in `NewItemDialog`; this component only draws them.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useTagsWithDepth } from '@/hooks/useTags'
import { TagColor } from '@/types'
import {
  StoredTagTypeMenu,
  TagTypeMenu,
  type TagTypeMenuProps,
} from './TagTypeMenu'

vi.mock('@/hooks/useTags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useTags')>()),
  useTagsWithDepth: vi.fn(),
}))

const CATEGORY = { names: { en: 'Category' }, color: TagColor.blue }

// Snacks, then a new parent with a new child: tree order, not the order of
// the chosen ids
const ROWS: TagTypeMenuProps['rows'] = [
  { id: 'snacks', names: { en: 'Snacks' }, depth: 0 },
  {
    id: 'template:food',
    names: { en: 'Food & Dining' },
    depth: 0,
    isNew: true,
  },
  { id: 'template:drinks', names: { en: 'Drinks' }, depth: 1, isNew: true },
]

function renderMenu(overrides: Partial<TagTypeMenuProps> = {}) {
  const props: TagTypeMenuProps = {
    heading: CATEGORY,
    rows: ROWS,
    shownIds: [],
    onToggle: vi.fn(),
    ...overrides,
  }
  const result = render(<TagTypeMenu {...props} />)
  return { ...result, props, user: userEvent.setup() }
}

const trigger = () => screen.getByRole('button', { name: /^Category/ })

describe('TagTypeMenu', () => {
  it('the button names the type and shows None when no tag is chosen', () => {
    renderMenu()
    expect(trigger()).toHaveAccessibleName('Category: None')
    expect(trigger()).toHaveTextContent('None')
    // The type name shows beside the button
    expect(screen.getByText('Category')).toBeInTheDocument()
  })

  it('a locked tag shows checked and cannot be turned off', async () => {
    // Given Snacks is chosen and locked by the page
    const { props, user } = renderMenu({
      shownIds: ['snacks'],
      lockedIds: ['snacks'],
    })

    // When the user opens the menu and presses Snacks
    await user.click(trigger())
    const snacks = screen.getByRole('menuitemcheckbox', { name: 'Snacks' })
    expect(snacks).toHaveAttribute('aria-checked', 'true')
    expect(snacks).toHaveAttribute('aria-disabled', 'true')
    await user.click(snacks)

    // Then nothing is toggled
    expect(props.onToggle).not.toHaveBeenCalled()
    // And an unlocked row still toggles
    await user.click(
      screen.getByRole('menuitemcheckbox', { name: /Food & Dining/ }),
    )
    expect(props.onToggle).toHaveBeenCalledWith('template:food')
  })

  it('the button shows the chosen tags in menu order, a new one marked', () => {
    // Chosen in the other order: the button still lists them in tree order
    renderMenu({ shownIds: ['template:drinks', 'snacks'] })
    expect(trigger()).toHaveTextContent('Snacks, Drinks (new)')
    expect(trigger()).toHaveAccessibleName('Category: Snacks, Drinks (new)')
  })

  it('a long list is cut on screen only; the name keeps every tag', () => {
    renderMenu({ shownIds: ['snacks', 'template:food', 'template:drinks'] })
    // The text sits in one span that is cut with an ellipsis
    const text = trigger().querySelector('.truncate')
    expect(text).toHaveTextContent('Snacks, Food & Dining (new), Drinks (new)')
    expect(trigger()).toHaveAccessibleName(
      'Category: Snacks, Food & Dining (new), Drinks (new)',
    )
  })

  it('a new tag type shows the new mark after its name', () => {
    renderMenu({ heading: { ...CATEGORY, isNew: true } })
    expect(screen.getByText('new', { selector: 'span' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Category (new): None' }),
    ).toBeInTheDocument()
  })

  it('the menu lists the tags in tree order, indented, with their state', async () => {
    const { user } = renderMenu({ shownIds: ['template:drinks'] })
    await user.click(trigger())
    const items = await screen.findAllByRole('menuitemcheckbox')
    expect(items.map((item) => item.textContent)).toEqual([
      'Snacks',
      'Food & Dining new',
      'Drinks new',
    ])
    expect(items[0]).toHaveAttribute('aria-checked', 'false')
    expect(items[1]).toHaveAttribute('aria-checked', 'false')
    expect(items[2]).toHaveAttribute('aria-checked', 'true')
    // A child is one step further in than its parent
    expect(items[1]).toHaveStyle({ paddingLeft: '8px' })
    expect(items[2]).toHaveStyle({ paddingLeft: '24px' })
  })

  it('a new tag in the menu says new and names the note', async () => {
    const { user } = renderMenu({ describedBy: 'tags-note' })
    await user.click(trigger())
    const drinks = await screen.findByRole('menuitemcheckbox', {
      name: 'Drinks new',
    })
    expect(drinks).toHaveAttribute('aria-describedby', 'tags-note')
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Snacks' }),
    ).not.toHaveAttribute('aria-describedby')
  })

  it('a press toggles the tag and keeps the menu open', async () => {
    const { user, props } = renderMenu()
    await user.click(trigger())
    await user.click(
      await screen.findByRole('menuitemcheckbox', { name: 'Snacks' }),
    )
    expect(props.onToggle).toHaveBeenCalledWith('snacks')
    // Still open, so a second tag can be chosen
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.click(
      screen.getByRole('menuitemcheckbox', { name: 'Drinks new' }),
    )
    expect(props.onToggle).toHaveBeenLastCalledWith('template:drinks')
  })

  it('works with the keyboard; Escape gives the focus back to the button', async () => {
    const { user, props } = renderMenu()
    trigger().focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('menu')).toBeInTheDocument()
    await user.keyboard('{ArrowDown}')
    await user.keyboard(' ')
    expect(props.onToggle).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger()).toHaveFocus()
  })

  it('a type with no tags says so in the menu', async () => {
    const { user } = renderMenu({ rows: [] })
    await user.click(trigger())
    expect(
      await screen.findByText('This tag type has no tags yet.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull()
  })
})

describe('StoredTagTypeMenu', () => {
  beforeEach(() => {
    vi.mocked(useTagsWithDepth).mockReturnValue({
      data: [
        {
          id: 'plant',
          name: 'Plant',
          names: { en: 'Plant' },
          typeId: 't',
          depth: 0,
        },
        {
          id: 'meat',
          name: 'Meat',
          names: { en: 'Meat' },
          typeId: 't',
          depth: 0,
        },
      ],
    } as unknown as ReturnType<typeof useTagsWithDepth>)
  })

  it('reads the stored tags and adds the planned rows after their parent', async () => {
    const user = userEvent.setup()
    render(
      <StoredTagTypeMenu
        tagType={{ id: 't', names: { en: 'Diet' } }}
        plannedRows={[
          { id: 'template:vegan', names: { en: 'Vegan' }, parentId: 'plant' },
        ]}
        shownIds={['template:vegan']}
        onToggle={vi.fn()}
      />,
    )
    expect(useTagsWithDepth).toHaveBeenCalledWith('t')
    const button = screen.getByRole('button', { name: /^Diet/ })
    expect(button).toHaveAccessibleName('Diet: Vegan (new)')
    await user.click(button)
    const items = await screen.findAllByRole('menuitemcheckbox')
    expect(items.map((item) => item.textContent)).toEqual([
      'Plant',
      'Vegan new',
      'Meat',
    ])
  })
})
