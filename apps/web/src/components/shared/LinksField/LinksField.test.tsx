import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { linksHaveError } from '@/lib/linkField'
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
      screen.getByRole('link', { name: 'Open FoodData Central' }),
    ).toHaveAttribute('href', FDC)
    expect(screen.getByRole('link', { name: 'Open Wikidata' })).toHaveAttribute(
      'target',
      '_blank',
    )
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
      within(other).getByRole('link', { name: 'example.com' }),
    ).toHaveAttribute('href', FUTURE.url)

    // When the person edits the other link
    await user.type(screen.getByRole('textbox', { name: 'Link 1' }), 'x')

    // Then the unknown kind goes back as it was, in its place
    expect(lastCall(onChange)).toEqual([{ url: `${FDC}x` }, FUTURE])
  })
})

describe('LinksField (vendor)', () => {
  const COSTCO = [
    { url: 'https://www.costco.com.tw/', kind: 'website' },
    { url: 'https://www.costco.com.tw/shop', kind: 'online-shop' },
  ]

  it('user sees the kind of each link as a pressed button', () => {
    render(<Harness entity="vendor" initial={COSTCO} />)
    const first = screen.getByRole('group', { name: 'Kind of link 1' })
    expect(
      within(first).getByRole('button', { name: 'Website' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(first).getByRole('button', { name: 'Store list' }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('user can change the kind of a link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={COSTCO} onChange={onChange} />)
    const second = screen.getByRole('group', { name: 'Kind of link 2' })
    await user.click(within(second).getByRole('button', { name: 'Store list' }))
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
    expect(screen.getByRole('button', { name: 'Online shop' })).toBeDisabled()
  })
})
