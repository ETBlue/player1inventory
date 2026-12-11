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
  // Plan PR L1b added an optional `title`. The field has no title UI yet
  // (plan PR L2c), so it must pass the stored link object through, never
  // rebuild it as `{ url, kind }`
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
})
