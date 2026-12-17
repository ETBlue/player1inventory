import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LinkAddress, LinkList } from './LinkList'

describe('LinkList', () => {
  it('user sees the kind as a link that opens in a new tab, and not the address', () => {
    // Given a vendor link with a real address
    render(
      <LinkList
        name="Costco"
        links={[{ url: 'https://www.costco.com.tw/', kind: 'online-shop' }]}
      />,
    )

    // Then the kind is the link text, and the link opens in a new tab, safely
    const link = screen.getByRole('link', {
      name: 'Online shop (opens in a new tab)',
    })
    expect(link).toHaveAttribute('href', 'https://www.costco.com.tw/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // And the address is not shown as text: a person cannot edit it here
    expect(screen.queryByText(/https:\/\//)).toBeNull()
  })

  it('an address that is not https is plain text, not a link', () => {
    render(<LinkAddress url="http://corner.example/" />)
    expect(screen.getByText('http://corner.example/')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('a custom link shows its title, with a line break as a space', () => {
    render(
      <LinkList
        name="Costco"
        links={[
          {
            url: 'https://www.costco.com.tw/flyer',
            kind: 'website',
            title: 'Weekly\nflyer',
          },
        ]}
      />,
    )
    expect(screen.getByText('Weekly flyer')).toBeInTheDocument()
    expect(screen.queryByText('Website')).toBeNull()
  })

  it('user sees a map link with no title as "Map"', () => {
    render(
      <LinkList
        name="Costco"
        links={[{ url: 'https://maps.app.goo.gl/abc', kind: 'map' }]}
      />,
    )
    expect(
      screen.getByRole('link', { name: 'Map (opens in a new tab)' }),
    ).toHaveAttribute('href', 'https://maps.app.goo.gl/abc')
  })

  it('an unknown vendor kind shows "Other site"', () => {
    render(
      <LinkList
        name="Costco"
        links={[{ url: 'https://shop.example/', kind: 'delivery' }]}
      />,
    )
    expect(screen.getByText('Other site')).toBeInTheDocument()
  })

  it('an item link shows its source', () => {
    render(
      <LinkList
        entity="item"
        name="Milk"
        links={[{ url: 'https://www.wikidata.org/wiki/Q8495' }]}
      />,
    )
    expect(screen.getByText('Wikidata')).toBeInTheDocument()
  })

  it('names the list after its place, in TW too', async () => {
    render(
      <LinkList
        name="Costco"
        links={[{ url: 'https://www.costco.com.tw/', kind: 'website' }]}
      />,
    )
    const list = screen.getByRole('list', { name: 'Links of Costco' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    await i18n.changeLanguage('tw')
    try {
      expect(
        await screen.findByRole('list', { name: 'Costco的連結' }),
      ).toBeInTheDocument()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('user sees what a built-in source is about as the link, then its page title', async () => {
    // Given a built-in source link, stored with its address only
    const url = 'https://pubmed.ncbi.nlm.nih.gov/24505395/'
    render(
      <LinkList
        name="EPA and DHA"
        entity="item"
        builtInTitles
        links={[{ url }]}
      />,
    )

    // Then the link text says what the link is about
    const row = screen.getByRole('listitem')
    expect(
      within(row).getByRole('link', {
        name: 'Meta-analysis: fish oil and inflammation markers (opens in a new tab)',
      }),
    ).toHaveAttribute('href', url)
    // And the page's own title shows in small text under it
    expect(row.querySelector('[data-link-source]')).toHaveTextContent(
      /^Effect of marine-derived n-3 polyunsaturated fatty acids/,
    )

    // When the app language is TW
    await i18n.changeLanguage('tw')
    try {
      // Then the title is the TW one
      expect(
        await within(row).findByText('統合分析：魚油與發炎指標'),
      ).toBeInTheDocument()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it("user sees a person's own title, not the built-in one", () => {
    // Given a link a person added, with their own title, to a built-in source
    render(
      <LinkList
        name="Fish oil"
        entity="item"
        builtInTitles
        links={[
          { url: 'https://fdc.nal.usda.gov/', title: 'Where we checked' },
        ]}
      />,
    )
    const row = screen.getByRole('listitem')
    expect(within(row).getByText('Where we checked')).toBeInTheDocument()
    expect(within(row).queryByText('Composition data (US)')).toBeNull()
    // And the source line still names the source
    expect(row.querySelector('[data-link-source]')).toHaveTextContent(
      'USDA FoodData Central',
    )
  })

  it('user sees the host under the address of a vendor link', () => {
    // Given a vendor link, titled by its kind
    render(
      <LinkList
        name="Costco"
        links={[{ url: 'https://www.costco.com.tw/', kind: 'online-shop' }]}
      />,
    )
    // Then the host shows under the address
    const row = screen.getByRole('listitem')
    expect(row.querySelector('[data-link-source]')).toHaveTextContent(
      'www.costco.com.tw',
    )
  })

  it('the source line is left out when it repeats the title', () => {
    // Given an item link with no title: its title row is already "PubMed"
    render(
      <LinkList
        name="Milk"
        entity="item"
        links={[{ url: 'https://pubmed.ncbi.nlm.nih.gov/1/' }]}
      />,
    )
    const row = screen.getByRole('listitem')
    expect(within(row).getByText('PubMed')).toBeInTheDocument()
    expect(row.querySelector('[data-link-source]')).toBeNull()
  })

  it('renders nothing for no links', () => {
    const { container } = render(<LinkList name="Costco" links={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
