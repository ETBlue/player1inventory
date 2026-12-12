import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { linksHaveError } from '@/lib/linkField'
import { defined } from '@/test/narrow'
import type { Link } from '@/types'
import { LinksField } from '.'

// The Links field (catalog templates plan task L2.4). A wrapper keeps the
// value, like a form does, and reports every change.

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const FDC = 'https://fdc.nal.usda.gov/food-details/1/nutrients'
const FUTURE = { url: 'https://example.com/future', kind: 'future-kind' }

function Harness({
  initial,
  entity,
  readOnly,
  onChange,
}: {
  initial: Link[]
  entity: 'item' | 'vendor'
  readOnly?: boolean
  onChange?: (links: Link[]) => void
}) {
  const [value, setValue] = useState<Link[]>(initial)
  return (
    <LinksField
      id="links"
      entity={entity}
      value={value}
      readOnly={readOnly}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
    />
  )
}

function lastCall(spy: ReturnType<typeof vi.fn>): Link[] {
  const calls = spy.mock.calls
  const last = calls[calls.length - 1]
  if (!last) throw new Error('onChange was not called')
  return last[0] as Link[]
}

describe('LinksField (item)', () => {
  it('user sees each link with the source name read from its address', () => {
    render(<Harness entity="item" initial={[{ url: FDC }, { url: WIKI }]} />)
    expect(screen.getByRole('textbox', { name: 'Link 1' })).toHaveValue(FDC)
    expect(screen.getByRole('textbox', { name: 'Link 2' })).toHaveValue(WIKI)
    expect(
      screen.getByRole('link', { name: 'Open FoodData Central in a new tab' }),
    ).toHaveAttribute('href', FDC)
    const wiki = screen.getByRole('link', {
      name: 'Open Wikidata in a new tab',
    })
    expect(wiki).toHaveAttribute('target', '_blank')
    expect(wiki).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('user sees each link in two rows: the kind and Delete, then the address and Open', () => {
    // Given an item with a FoodData Central link
    const { container } = render(
      <Harness entity="item" initial={[{ url: FDC }]} />,
    )
    const row = defined(
      container.querySelector('[data-link-row]') ?? undefined,
      'the link row',
    )
    const [first, second] = Array.from(row.children) as HTMLElement[]

    // Row 1: the source name, then Delete (the trash icon)
    const one = within(defined(first, 'row 1'))
    expect(one.getByText('FoodData Central')).toBeInTheDocument()
    const remove = one.getByRole('button', { name: 'Remove link 1' })
    expect(remove.querySelector('svg.lucide-trash-2')).not.toBeNull()

    // Row 2: the address, then the Open icon link
    const two = within(defined(second, 'row 2'))
    expect(two.getByRole('textbox', { name: 'Link 1' })).toHaveValue(FDC)
    expect(
      two.getByRole('link', { name: 'Open FoodData Central in a new tab' }),
    ).toBeInTheDocument()
  })

  it('a row with no full address says New link and has no Open', () => {
    render(<Harness entity="item" initial={[{ url: 'https://' }]} />)
    expect(screen.getByText('New link')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('user can add a link, and the new field takes the focus', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="item" initial={[]} onChange={onChange} />)
    expect(screen.getByText('No links yet.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add link' }))
    const input = screen.getByRole('textbox', { name: 'Link 1' })
    await vi.waitFor(() => expect(input).toHaveFocus())
    await user.type(input, WIKI)
    expect(lastCall(onChange)).toEqual([{ url: WIKI }])
  })

  it('user sees an error for an http:// address, and the list has an error', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness entity="item" initial={[{ url: '' }]} onChange={onChange} />,
    )
    await user.type(
      screen.getByRole('textbox', { name: 'Link 1' }),
      'http://example.com',
    )
    expect(
      screen.getByText('Enter a full address that starts with https://'),
    ).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Link 1' })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(linksHaveError(lastCall(onChange))).toBe(true)
  })

  it('user sees an error for the same address twice', () => {
    render(<Harness entity="item" initial={[{ url: WIKI }, { url: WIKI }]} />)
    expect(
      screen.getByText('This address is already in the list.'),
    ).toBeInTheDocument()
  })

  it('user can remove a link, and the focus goes to Add link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="item"
        initial={[{ url: FDC }, { url: WIKI }]}
        onChange={onChange}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Remove link 1' }))
    expect(lastCall(onChange)).toEqual([{ url: WIKI }])
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add link' })).toHaveFocus(),
    )
  })

  it('Add link is off at 10 links', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({
      url: `https://example.com/${i}`,
    }))
    render(<Harness entity="item" initial={ten} />)
    expect(screen.getByRole('button', { name: 'Add link' })).toBeDisabled()
    expect(screen.getByText('At most 10 links.')).toBeInTheDocument()
  })

  it('a link kind this app does not know is under Other links and kept on a change', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="item"
        initial={[{ url: FDC }, FUTURE]}
        onChange={onChange}
      />,
    )
    // It is not an editable row
    expect(screen.queryByRole('textbox', { name: 'Link 2' })).toBeNull()
    const other = screen.getByRole('list', { name: 'Other links' })
    expect(
      within(other).getByRole('link', {
        name: 'Open example.com in a new tab',
      }),
    ).toHaveAttribute('href', FUTURE.url)
    // Its kind is shown as stored, and its Delete has the trash icon
    expect(within(other).getByText('future-kind')).toBeInTheDocument()
    expect(
      within(other)
        .getByRole('button', { name: 'Remove the link to example.com' })
        .querySelector('svg.lucide-trash-2'),
    ).not.toBeNull()

    // When the person edits the other link
    await user.type(screen.getByRole('textbox', { name: 'Link 1' }), 'x')

    // Then the unknown kind goes back as it was, in its place
    expect(lastCall(onChange)).toEqual([{ url: `${FDC}x` }, FUTURE])
  })
})

describe('LinksField (link title)', () => {
  // Plan PR L1b added an optional `title`; plan PR L2c shows it above the kind
  // and lets the person add, edit and clear it.
  it('a link title is kept when the person edits the address or removes another link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="item"
        initial={[{ url: FDC, title: 'Raw values' }, { url: WIKI }]}
        onChange={onChange}
      />,
    )
    await user.type(screen.getByRole('textbox', { name: 'Link 1' }), 'x')
    expect(lastCall(onChange)[0]).toEqual({
      url: `${FDC}x`,
      title: 'Raw values',
    })
    await user.click(screen.getByRole('button', { name: 'Remove link 2' }))
    expect(lastCall(onChange)).toEqual([
      { url: `${FDC}x`, title: 'Raw values' },
    ])
  })

  it('user sees a titled link with its title ABOVE the kind, and an untitled link with Add title', () => {
    // Given a titled FDC link and an untitled Wikidata link
    const { container } = render(
      <Harness
        entity="item"
        initial={[{ url: FDC, title: 'Whole milk, per 100 g' }, { url: WIKI }]}
      />,
    )
    const [first, second] = Array.from(
      container.querySelectorAll('[data-link-row]'),
    ) as HTMLElement[]

    // Then link 1's first child is the title field, before the kind
    const one = defined(first, 'link 1')
    const title = screen.getByRole('textbox', { name: 'Title of link 1' })
    expect(title).toHaveValue('Whole milk, per 100 g')
    const titleBlock = defined(
      one.querySelector('[data-link-title]') ?? undefined,
      'the title block',
    )
    expect(one.firstElementChild).toBe(titleBlock)
    const kind = defined(
      one.querySelector('[data-link-kind]') ?? undefined,
      'the kind',
    )
    expect(
      titleBlock.compareDocumentPosition(kind) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And it has no Add title
    expect(
      screen.queryByRole('button', { name: 'Add title to link 1' }),
    ).toBeNull()

    // And link 2 has no title field, only the Add title button in row 1
    const two = defined(second, 'link 2')
    expect(two.querySelector('[data-link-title]')).toBeNull()
    expect(
      screen.queryByRole('textbox', { name: 'Title of link 2' }),
    ).toBeNull()
    expect(
      within(two).getByRole('button', { name: 'Add title to link 2' }),
    ).toHaveTextContent('Add title')
  })

  it('user can add a title: Add title opens the field, focuses it, and the typed text is the title', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness entity="item" initial={[{ url: WIKI }]} onChange={onChange} />,
    )

    // When the person presses Add title
    await user.click(
      screen.getByRole('button', { name: 'Add title to link 1' }),
    )

    // Then the title field is there, focused, and the button is gone
    const title = screen.getByRole('textbox', { name: 'Title of link 1' })
    await vi.waitFor(() => expect(title).toHaveFocus())
    expect(
      screen.queryByRole('button', { name: 'Add title to link 1' }),
    ).toBeNull()

    // And what they type is the link's title
    await user.type(title, 'Milk')
    expect(lastCall(onChange)).toEqual([{ url: WIKI, title: 'Milk' }])
  })

  it('user can clear a title: an empty field closes when the focus leaves it', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="item"
        initial={[{ url: WIKI, title: 'Milk' }]}
        onChange={onChange}
      />,
    )

    // When the person clears the title and leaves the field
    await user.clear(screen.getByRole('textbox', { name: 'Title of link 1' }))
    await user.tab()

    // Then the link has no title, and Add title is back
    expect(lastCall(onChange)).toEqual([{ url: WIKI }])
    expect(
      screen.queryByRole('textbox', { name: 'Title of link 1' }),
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Add title to link 1' }),
    ).toBeInTheDocument()
  })

  it('a title that is not empty stays open when the focus leaves it', async () => {
    const user = userEvent.setup()
    render(<Harness entity="item" initial={[{ url: WIKI, title: 'Milk' }]} />)
    await user.click(screen.getByRole('textbox', { name: 'Title of link 1' }))
    await user.tab()
    expect(
      screen.getByRole('textbox', { name: 'Title of link 1' }),
    ).toHaveValue('Milk')
  })

  it('user sees the count only near the limit of 100, and an error over it', () => {
    // 79 characters: no count
    const { rerender } = render(
      <Harness
        key="79"
        entity="item"
        initial={[{ url: WIKI, title: 'a'.repeat(79) }]}
      />,
    )
    expect(screen.queryByText(/\/ 100$/)).toBeNull()

    // 80 characters: the count, read politely, and no error
    rerender(
      <Harness
        key="80"
        entity="item"
        initial={[{ url: WIKI, title: 'a'.repeat(80) }]}
      />,
    )
    const count = screen.getByText('80 / 100')
    expect(count).toHaveAttribute('aria-live', 'polite')
    const field = screen.getByRole('textbox', { name: 'Title of link 1' })
    expect(field).not.toHaveAttribute('aria-invalid')
    expect(field.getAttribute('aria-describedby')).toBe(count.id)

    // 101 characters: the error, named by the field
    rerender(
      <Harness
        key="101"
        entity="item"
        initial={[{ url: WIKI, title: 'a'.repeat(101) }]}
      />,
    )
    const error = screen.getByText(
      'At most 100 characters. Please shorten it to save.',
    )
    const tooLong = screen.getByRole('textbox', { name: 'Title of link 1' })
    expect(tooLong).toHaveAttribute('aria-invalid', 'true')
    expect(tooLong.getAttribute('aria-describedby')).toContain(error.id)
    expect(screen.getByText('101 / 100')).toBeInTheDocument()
  })

  it('a vendor link keeps its title when its kind changes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const link = {
      url: 'https://www.costco.com.tw/',
      kind: 'website',
      title: 'Taiwan site',
    }
    render(<Harness entity="vendor" initial={[link]} onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: 'Kind of link 1' }))
    await user.click(await screen.findByRole('option', { name: 'Store list' }))
    expect(lastCall(onChange)).toEqual([{ ...link, kind: 'store-list' }])
  })

  it('an Other link shows its title as text above its kind', () => {
    render(
      <Harness
        entity="item"
        initial={[{ ...FUTURE, title: 'Coupons for May' }]}
      />,
    )
    const other = screen.getByRole('list', { name: 'Other links' })
    const title = within(other).getByText('Coupons for May')
    expect(
      title.compareDocumentPosition(within(other).getByText('future-kind')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

describe('LinksField (vendor)', () => {
  const COSTCO = [
    { url: 'https://www.costco.com.tw/', kind: 'website' },
    { url: 'https://www.costco.com.tw/shop', kind: 'online-shop' },
  ]

  it('user sees the kind of each link in a dropdown, not in a group of buttons', () => {
    render(<Harness entity="vendor" initial={COSTCO} />)
    expect(
      screen.getByRole('combobox', { name: 'Kind of link 1' }),
    ).toHaveTextContent('Website')
    expect(
      screen.getByRole('combobox', { name: 'Kind of link 2' }),
    ).toHaveTextContent('Online shop')
    // One tap can no longer change a kind: there is no kind button
    expect(screen.queryByRole('button', { name: 'Store list' })).toBeNull()
  })

  it('user can change the kind of a link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={COSTCO} onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: 'Kind of link 2' }))
    await user.click(await screen.findByRole('option', { name: 'Store list' }))
    expect(lastCall(onChange)).toEqual([
      COSTCO[0],
      { url: 'https://www.costco.com.tw/shop', kind: 'store-list' },
    ])
  })

  it('a new vendor link starts as a website', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    expect(lastCall(onChange)).toEqual([{ url: '', kind: 'website' }])
  })

  it('an unknown vendor kind is under Other links and can be removed', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="vendor"
        initial={[COSTCO[0] as Link, FUTURE]}
        onChange={onChange}
      />,
    )
    await user.click(
      screen.getByRole('button', { name: 'Remove the link to example.com' }),
    )
    expect(lastCall(onChange)).toEqual([COSTCO[0]])
  })
})

describe('LinksField (read only)', () => {
  it('a household member sees the links, but cannot add, remove or change one', () => {
    render(
      <Harness
        entity="vendor"
        readOnly
        initial={[{ url: 'https://www.costco.com.tw/', kind: 'website' }]}
      />,
    )
    expect(screen.getByRole('textbox', { name: 'Link 1' })).toHaveAttribute(
      'readonly',
    )
    expect(screen.queryByRole('button', { name: 'Add link' })).toBeNull()
    expect(screen.queryByRole('button', { name: /remove/i })).toBeNull()
    // The kind is text, not a control
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText('Website')).toBeInTheDocument()
    // The link still opens
    expect(
      screen.getByRole('link', { name: 'Open www.costco.com.tw in a new tab' }),
    ).toHaveAttribute('href', 'https://www.costco.com.tw/')
  })

  it('a household member sees a title as text above the kind, with no title field and no Add title', () => {
    // Given a titled link (with a stored line break) and an untitled one
    const { container } = render(
      <Harness
        entity="vendor"
        readOnly
        initial={[
          {
            url: 'https://www.costco.com.tw/',
            kind: 'website',
            title: 'Taiwan site\nOpen 10 to 21',
          },
          { url: 'https://www.costco.com.tw/stores', kind: 'store-list' },
        ]}
      />,
    )
    // Then the title is text, with its line break kept
    const title = defined(
      container.querySelector('[data-link-title]') ?? undefined,
      'the title',
    )
    expect(title.tagName).toBe('P')
    expect(title.textContent).toBe('Taiwan site\nOpen 10 to 21')
    expect(title).toHaveClass('whitespace-pre-wrap')
    expect(
      title.compareDocumentPosition(screen.getByText('Website')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And nothing to edit it with
    expect(screen.queryByRole('textbox', { name: /title/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /add title/i })).toBeNull()
    // And only one title is shown
    expect(container.querySelectorAll('[data-link-title]')).toHaveLength(1)
  })
})
