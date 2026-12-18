import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { linksHaveError } from '@/lib/linkField'
import { defined } from '@/test/narrow'
import type { Link } from '@/types'
import { LinksField } from '.'

// The Links field (catalog templates plan task L2.4). A wrapper keeps the
// value, like a form does, and reports every change.

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const FDC = 'https://fdc.nal.usda.gov/food-details/1/nutrients'
const FUTURE = { url: 'https://example.com/future', kind: 'future-kind' }
const MAP_URL = 'https://maps.app.goo.gl/AbC123xyz'

function Harness({
  initial,
  entity,
  readOnly,
  onChange,
}: {
  initial: Link[]
  entity: 'item' | 'vendor' | 'cart'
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
    expect(screen.getByRole('textbox', { name: 'URL of link 1' })).toHaveValue(
      FDC,
    )
    expect(screen.getByRole('textbox', { name: 'URL of link 2' })).toHaveValue(
      WIKI,
    )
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
    expect(two.getByRole('textbox', { name: 'URL of link 1' })).toHaveValue(FDC)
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
    const input = screen.getByRole('textbox', { name: 'URL of link 1' })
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
      screen.getByRole('textbox', { name: 'URL of link 1' }),
      'http://example.com',
    )
    expect(
      screen.getByText('Enter a full address that starts with https://'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: 'URL of link 1' }),
    ).toHaveAttribute('aria-invalid', 'true')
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
    expect(screen.queryByRole('textbox', { name: 'URL of link 2' })).toBeNull()
    const other = screen.getByRole('list', { name: 'Other links' })
    // It is a real link that opens in a new tab (plan PR L2d), named by its
    // kind as stored; the address is not shown (owner review of #664)
    const address = within(other).getByRole('link', {
      name: 'future-kind (opens in a new tab)',
    })
    expect(address).toHaveAttribute('href', FUTURE.url)
    expect(address).toHaveAttribute('target', '_blank')
    expect(address).toHaveAttribute('rel', 'noopener noreferrer')
    // Its host shows under it, and its Delete has the trash icon
    expect(within(other).getByText('example.com')).toBeInTheDocument()
    expect(
      within(other)
        .getByRole('button', { name: 'Remove the link to example.com' })
        .querySelector('svg.lucide-trash-2'),
    ).not.toBeNull()

    // When the person edits the other link
    await user.type(screen.getByRole('textbox', { name: 'URL of link 1' }), 'x')

    // Then the unknown kind goes back as it was, in its place
    expect(lastCall(onChange)).toEqual([{ url: `${FDC}x` }, FUTURE])
  })
})

describe('LinksField (kind dropdown and Custom)', () => {
  // Plan PR L1b added an optional `title`. Plan PR L2d (owner request
  // 2026-12-12): every link is two rows; row 1 is a kind dropdown with the
  // entity's kinds plus Custom, and Custom shows the title input in row 1.
  async function pick(
    user: ReturnType<typeof userEvent.setup>,
    n: number,
    option: string,
  ) {
    await user.click(
      screen.getByRole('combobox', { name: `Title of link ${n}` }),
    )
    await user.click(await screen.findByRole('option', { name: option }))
  }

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
    await user.type(screen.getByRole('textbox', { name: 'URL of link 1' }), 'x')
    expect(lastCall(onChange)[0]).toEqual({
      url: `${FDC}x`,
      title: 'Raw values',
    })
    await user.click(screen.getByRole('button', { name: 'Remove link 2' }))
    expect(lastCall(onChange)).toEqual([
      { url: `${FDC}x`, title: 'Raw values' },
    ])
  })

  it('user sees a Custom link in exactly two rows: Custom and its title in row 1, the address in row 2', () => {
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

    // Then link 1 has two rows, and row 1 holds the dropdown, the title and Delete
    const one = defined(first, 'link 1')
    expect(one.children).toHaveLength(2)
    const row1 = within(defined(one.children[0] as HTMLElement, 'row 1'))
    expect(
      row1.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('Custom')
    expect(
      row1.getByRole('textbox', { name: 'Custom title of link 1' }),
    ).toHaveValue('Whole milk, per 100 g')
    expect(
      row1.getByRole('button', { name: 'Remove link 1' }),
    ).toBeInTheDocument()
    // And its Open icon is named by the title, not by the source
    expect(
      screen.getByRole('link', {
        name: 'Open Whole milk, per 100 g in a new tab',
      }),
    ).toHaveAttribute('href', FDC)

    // And link 2 has two rows too, with the kind read from the address and no title
    const two = defined(second, 'link 2')
    expect(two.children).toHaveLength(2)
    expect(
      screen.getByRole('combobox', { name: 'Title of link 2' }),
    ).toHaveTextContent('Wikidata')
    expect(
      screen.queryByRole('textbox', { name: 'Custom title of link 2' }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /add title/i })).toBeNull()
  })

  it('the item dropdown lists the source kinds, then Custom', async () => {
    const user = userEvent.setup()
    render(<Harness entity="item" initial={[{ url: WIKI }]} />)
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    const names = (await screen.findAllByRole('option')).map(
      (o) => o.textContent,
    )
    expect(names).toEqual([
      'Wikidata',
      'FoodData Central',
      'TFDA',
      'Open Food Facts',
      'FooDB',
      'Phenol-Explorer',
      'PubMed',
      'DOI',
      'EU',
      'EFSA',
      'Other site',
      'Custom',
    ])
  })

  it('the vendor dropdown lists the four vendor kinds, then Custom', async () => {
    const user = userEvent.setup()
    render(
      <Harness
        entity="vendor"
        initial={[{ url: 'https://www.costco.com.tw/', kind: 'website' }]}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    const names = (await screen.findAllByRole('option')).map(
      (o) => o.textContent,
    )
    expect(names).toEqual([
      'Website',
      'Online shop',
      'Store list',
      'Map',
      'Custom',
    ])
  })

  it('user can pick Custom: the title field opens in row 1, takes the focus, and the vendor kind stays', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const link = {
      url: 'https://www.costco.com.tw/c/hot-buys',
      kind: 'online-shop',
    }
    render(<Harness entity="vendor" initial={[link]} onChange={onChange} />)

    // When the person picks Custom
    await pick(user, 1, 'Custom')

    // Then the stored kind is kept and the title field is open and focused
    expect(lastCall(onChange)).toEqual([{ ...link, title: '' }])
    const title = screen.getByRole('textbox', {
      name: 'Custom title of link 1',
    })
    await vi.waitFor(() => expect(title).toHaveFocus())

    // And a blank title is an error, so Save is off
    expect(
      screen.getByText('Type a title, or pick another kind.'),
    ).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(linksHaveError(lastCall(onChange))).toBe(true)

    // When they type a title
    await user.type(title, 'Coupons')

    // Then it is the link's title, and the error is gone
    expect(lastCall(onChange)).toEqual([{ ...link, title: 'Coupons' }])
    expect(linksHaveError(lastCall(onChange))).toBe(false)
    expect(screen.queryByText('Type a title, or pick another kind.')).toBeNull()
  })

  it('a vendor link leaves Custom: the title is removed and the picked kind is stored', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const link = {
      url: 'https://www.costco.com.tw/',
      kind: 'website',
      title: 'Taiwan site',
    }
    render(<Harness entity="vendor" initial={[link]} onChange={onChange} />)
    await pick(user, 1, 'Store list')
    expect(lastCall(onChange)).toEqual([
      { url: 'https://www.costco.com.tw/', kind: 'store-list' },
    ])
    expect(
      screen.queryByRole('textbox', { name: 'Custom title of link 1' }),
    ).toBeNull()
  })

  it('an item link leaves Custom: the kind the address gives is not stored, another kind is', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="item"
        initial={[{ url: WIKI, title: 'Milk' }]}
        onChange={onChange}
      />,
    )
    // Wikidata is what the address gives: no kind is stored
    await pick(user, 1, 'Wikidata')
    expect(lastCall(onChange)).toEqual([{ url: WIKI }])

    // PubMed is not: it is stored
    await pick(user, 1, 'PubMed')
    expect(lastCall(onChange)).toEqual([{ url: WIKI, kind: 'pubmed' }])
    expect(
      screen.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('PubMed')
  })

  it('a known kind with a stored title shows as Custom, and keeps its kind and title on a change to another link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const titled = {
      url: 'https://www.costco.com.tw/stores',
      kind: 'store-list',
      title: 'Taipei stores',
    }
    render(
      <Harness
        entity="vendor"
        initial={[
          titled,
          { url: 'https://www.costco.com.tw/', kind: 'website' },
        ]}
        onChange={onChange}
      />,
    )
    expect(
      screen.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('Custom')
    await user.type(screen.getByRole('textbox', { name: 'URL of link 2' }), 'x')
    expect(lastCall(onChange)).toEqual([
      titled,
      { url: 'https://www.costco.com.tw/x', kind: 'website' },
    ])
  })

  it('an item link with no kind shows the kind read from the address and stays without a kind', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="item"
        initial={[{ url: FDC }, { url: WIKI }]}
        onChange={onChange}
      />,
    )
    expect(
      screen.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('FoodData Central')
    await user.type(screen.getByRole('textbox', { name: 'URL of link 2' }), 'x')
    expect(lastCall(onChange)).toEqual([{ url: FDC }, { url: `${WIKI}x` }])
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
    const field = screen.getByRole('textbox', {
      name: 'Custom title of link 1',
    })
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
    const tooLong = screen.getByRole('textbox', {
      name: 'Custom title of link 1',
    })
    expect(tooLong).toHaveAttribute('aria-invalid', 'true')
    expect(tooLong.getAttribute('aria-describedby')).toContain(error.id)
    expect(screen.getByText('101 / 100')).toBeInTheDocument()
  })

  it('an Other link shows its title in row 1, in place of its kind', () => {
    render(
      <Harness
        entity="item"
        initial={[{ ...FUTURE, title: 'Coupons for May' }]}
      />,
    )
    const other = screen.getByRole('list', { name: 'Other links' })
    expect(within(other).getByText('Coupons for May')).toBeInTheDocument()
    expect(within(other).queryByText('future-kind')).toBeNull()
    // And the title is the link
    expect(
      within(other).getByRole('link', {
        name: 'Coupons for May (opens in a new tab)',
      }),
    ).toHaveAttribute('href', FUTURE.url)
  })
})

describe('LinksField (row labels and separators)', () => {
  // Owner review of #620 (2026-12-12): each row of a link has a visible
  // label, "Title" and "URL", and a thin line separates two links.
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees a "Title" label on row 1 and a "URL" label on row 2, tied to their controls', () => {
    const { container } = render(
      <Harness entity="item" initial={[{ url: FDC }, { url: WIKI }]} />,
    )
    const [first] = Array.from(
      container.querySelectorAll('[data-link-row]'),
    ) as HTMLElement[]
    const one = defined(first, 'link 1')
    const titleRow = defined(
      one.querySelector<HTMLElement>('[data-link-line="title"]') ?? undefined,
      'row 1',
    )
    const urlRow = defined(
      one.querySelector<HTMLElement>('[data-link-line="url"]') ?? undefined,
      'row 2',
    )

    // Row 1: a real <label> whose visible word is "Title", for the dropdown
    const titleLabel = defined(
      titleRow.querySelector('label') ?? undefined,
      'the Title label',
    )
    expect(titleLabel.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      /^Title$/,
    )
    const kind = screen.getByRole('combobox', { name: 'Title of link 1' })
    expect(titleLabel).toHaveAttribute('for', kind.id)
    expect(titleRow).toContainElement(kind)

    // Row 2: a real <label> whose visible word is "URL", for the address
    const urlLabel = defined(
      urlRow.querySelector('label') ?? undefined,
      'the URL label',
    )
    expect(urlLabel.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      /^URL$/,
    )
    const address = screen.getByRole('textbox', { name: 'URL of link 1' })
    expect(urlLabel).toHaveAttribute('for', address.id)
    expect(urlRow).toContainElement(address)

    // Link 2's controls have their own names
    expect(
      screen.getByRole('combobox', { name: 'Title of link 2' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: 'URL of link 2' }),
    ).toBeInTheDocument()
  })

  it('the Custom title box is in the "Title" row, named "Custom title of link {n}"', () => {
    const { container } = render(
      <Harness entity="item" initial={[{ url: FDC, title: 'Raw values' }]} />,
    )
    const titleRow = defined(
      container.querySelector<HTMLElement>('[data-link-line="title"]') ??
        undefined,
      'row 1',
    )
    expect(titleRow).toContainElement(
      screen.getByRole('textbox', { name: 'Custom title of link 1' }),
    )
  })

  it('user sees one line between two links, and none for one link', () => {
    const { container, unmount } = render(
      <Harness
        entity="item"
        initial={[{ url: FDC }, { url: WIKI }, { url: 'https://doi.org/1' }]}
      />,
    )
    const lines = container.querySelectorAll('[data-link-separator]')
    expect(lines).toHaveLength(2)
    // A design token colour, never a custom one
    for (const line of Array.from(lines)) {
      expect(line).toHaveClass('bg-accessory-default')
      expect(line).toHaveAttribute('aria-hidden', 'true')
    }
    unmount()

    const one = render(<Harness entity="item" initial={[{ url: FDC }]} />)
    expect(
      one.container.querySelectorAll('[data-link-separator]'),
    ).toHaveLength(0)
  })

  it('a household member sees one line between two links too', () => {
    const { container } = render(
      <Harness
        entity="vendor"
        readOnly
        initial={[
          { url: 'https://www.costco.com.tw/', kind: 'website' },
          { url: 'https://www.costco.com.tw/stores', kind: 'store-list' },
        ]}
      />,
    )
    expect(container.querySelectorAll('[data-link-separator]')).toHaveLength(1)
    // And no row labels: the title and the address explain themselves
    expect(container.querySelector('label')).toBeNull()
  })

  it('a household member sees the kind, then the address, then its host in small text', () => {
    // Given read-only vendor links: one by kind, one with its own title
    const { container } = render(
      <Harness
        entity="vendor"
        readOnly
        initial={[
          { url: 'https://www.costco.com.tw/', kind: 'website' },
          { url: 'https://www.costco.com.tw/flyer', title: 'Weekly flyer' },
        ]}
      />,
    )
    // Then each row ends with the host, under the address
    const sources = [...container.querySelectorAll('[data-link-source]')]
    expect(sources.map((node) => node.textContent)).toEqual([
      'www.costco.com.tw',
      'www.costco.com.tw',
    ])
    expect(screen.getByText('Weekly flyer')).toBeInTheDocument()
  })

  it('user sees the row labels and names in Traditional Chinese', async () => {
    await i18n.changeLanguage('tw')
    render(<Harness entity="item" initial={[{ url: FDC, title: '原始值' }]} />)
    expect(
      screen.getByRole('combobox', { name: '連結 1 的標題' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: '連結 1 的自訂標題' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: '連結 1 的網址' }),
    ).toBeInTheDocument()
    expect(screen.getByText('標題')).toBeInTheDocument()
    expect(screen.getByText('網址')).toBeInTheDocument()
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
      screen.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('Website')
    expect(
      screen.getByRole('combobox', { name: 'Title of link 2' }),
    ).toHaveTextContent('Online shop')
    // One tap can no longer change a kind: there is no kind button
    expect(screen.queryByRole('button', { name: 'Store list' })).toBeNull()
  })

  it('user can change the kind of a link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={COSTCO} onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: 'Title of link 2' }))
    await user.click(await screen.findByRole('option', { name: 'Store list' }))
    expect(lastCall(onChange)).toEqual([
      COSTCO[0],
      { url: 'https://www.costco.com.tw/shop', kind: 'store-list' },
    ])
  })

  // The map kind (vendor links plan V2a): the form offers it on vendors and carts
  it('user can pick Map as the kind of a vendor link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={COSTCO} onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    await user.click(await screen.findByRole('option', { name: 'Map' }))
    expect(lastCall(onChange)[0]).toEqual({
      url: 'https://www.costco.com.tw/',
      kind: 'map',
    })
  })

  it('user can pick Map as the kind of a cart link', async () => {
    const user = userEvent.setup()
    render(<Harness entity="cart" initial={[COSTCO[0] as Link]} />)
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    expect(
      await screen.findByRole('option', { name: 'Map' }),
    ).toBeInTheDocument()
  })

  // The host pick (vendor links design 3.2): a map address picks Map for the
  // person, who can still change it
  it('user sees Map picked when they paste a Google Maps short link', async () => {
    // Given a new vendor link (it starts as Website)
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    // When the person pastes a Google Maps short link
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste(MAP_URL)
    // Then the kind is Map
    expect(lastCall(onChange)).toEqual([{ url: MAP_URL, kind: 'map' }])
    expect(
      screen.getByRole('combobox', { name: 'Title of link 1' }),
    ).toHaveTextContent('Map')
  })

  it('user sees an Apple Maps address pick Map on a cart link', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="cart" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste('https://maps.apple.com/?q=Costco')
    expect(lastCall(onChange)[0]?.kind).toBe('map')
  })

  it('a pasted address that is not on a map keeps Website', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste('https://www.google.com/search?q=costco')
    expect(lastCall(onChange)[0]?.kind).toBe('website')
  })

  it('a kind the person picked is not changed by a map address', async () => {
    // Given a new link whose kind the person set to Online shop
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    await user.click(await screen.findByRole('option', { name: 'Online shop' }))
    // When they paste a map address
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste(MAP_URL)
    // Then the kind stays Online shop
    expect(lastCall(onChange)).toEqual([{ url: MAP_URL, kind: 'online-shop' }])
  })

  it('a stored kind other than Website is not changed by a map address', async () => {
    // Given a stored Store list link
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Harness
        entity="vendor"
        initial={[{ url: '', kind: 'store-list' }]}
        onChange={onChange}
      />,
    )
    // When the person pastes a map address into it
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste(MAP_URL)
    // Then it stays a Store list link
    expect(lastCall(onChange)).toEqual([{ url: MAP_URL, kind: 'store-list' }])
  })

  it('a Custom link keeps its kind when its address becomes a map address', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const FLYER = { url: '', kind: 'website', title: 'Weekly flyer' }
    render(<Harness entity="vendor" initial={[FLYER]} onChange={onChange} />)
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste(MAP_URL)
    expect(lastCall(onChange)).toEqual([{ ...FLYER, url: MAP_URL }])
  })

  it('a Website the person picked is not changed by a map address', async () => {
    // Given a new link, and the person picks Website (the default kind) on purpose
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    await user.click(await screen.findByRole('option', { name: 'Website' }))
    // When they paste a map address
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste(MAP_URL)
    // Then the kind stays Website
    expect(lastCall(onChange)).toEqual([{ url: MAP_URL, kind: 'website' }])
  })

  it('user can change a picked Map back to Website, and it stays', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    const url = screen.getByRole('textbox', { name: 'URL of link 1' })
    await user.click(url)
    await user.paste(MAP_URL)
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    await user.click(await screen.findByRole('option', { name: 'Website' }))
    // A later edit of the address keeps the person's pick
    await user.type(url, 'z')
    expect(lastCall(onChange)).toEqual([
      { url: `${MAP_URL}z`, kind: 'website' },
    ])
  })

  it('after a row is removed, the next row still keeps the kind the person picked', async () => {
    // Given two new links; the person picked Website on the second one
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness entity="vendor" initial={[]} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('combobox', { name: 'Title of link 2' }))
    await user.click(await screen.findByRole('option', { name: 'Website' }))
    // When the first row is removed, and a map address goes into the other
    await user.click(screen.getByRole('button', { name: 'Remove link 1' }))
    await user.click(screen.getByRole('textbox', { name: 'URL of link 1' }))
    await user.paste(MAP_URL)
    // Then that row keeps Website
    expect(lastCall(onChange)).toEqual([{ url: MAP_URL, kind: 'website' }])
  })

  it('a stored map link (sent by another client) shows Map and keeps its kind on a change', async () => {
    // Given a vendor with a map link stored by a newer client or the API
    const user = userEvent.setup()
    const onChange = vi.fn()
    const MAP = { url: 'https://maps.app.goo.gl/abc', kind: 'map' }
    render(
      <Harness
        entity="vendor"
        initial={[COSTCO[0] as Link, MAP]}
        onChange={onChange}
      />,
    )
    // Then its dropdown shows Map
    const second = screen.getByRole('combobox', { name: 'Title of link 2' })
    expect(second).toHaveTextContent('Map')
    await user.click(second)
    expect(
      await screen.findByRole('option', { name: 'Map' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    // And a change to another link keeps the map link as it is
    await user.type(screen.getByRole('textbox', { name: 'URL of link 1' }), 'x')
    expect(lastCall(onChange)[1]).toEqual(MAP)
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
    // The address is not a text box (plan PR L2d)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add link' })).toBeNull()
    expect(screen.queryByRole('button', { name: /remove/i })).toBeNull()
    // The kind is not a control: it is the text of ONE real link that opens
    // in a new tab; the address is not shown (owner review of #664, round 2)
    expect(screen.queryByRole('combobox')).toBeNull()
    const address = screen.getByRole('link', {
      name: 'Website (opens in a new tab)',
    })
    expect(address).toHaveAttribute('href', 'https://www.costco.com.tw/')
    expect(address).toHaveAttribute('target', '_blank')
    expect(address).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.queryByText('https://www.costco.com.tw/')).toBeNull()
    // And the host shows under it
    expect(screen.getByText('www.costco.com.tw')).toBeInTheDocument()
  })

  it('a household member sees the title of a Custom link as the link, in place of the kind', () => {
    // Given a titled link (with a stored line break) and an untitled one
    render(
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

    // Then the title is the link text, the line break as a space
    expect(
      screen.getByRole('link', {
        name: 'Taiwan site Open 10 to 21 (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://www.costco.com.tw/')
    // And its kind is not shown; the untitled link is named by its kind
    expect(screen.queryByText('Website')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Store list (opens in a new tab)' }),
    ).toBeInTheDocument()
    // And nothing to edit it with
    expect(screen.queryByRole('textbox', { name: /title/i })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})
