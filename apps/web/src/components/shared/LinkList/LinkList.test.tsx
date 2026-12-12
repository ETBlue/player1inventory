import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { LinkAddress, LinkList } from './LinkList'

describe('LinkList', () => {
  it('an https address is a link that opens in a new tab, with no opener', () => {
    // Given a vendor link with a real address
    render(
      <LinkList
        name="Costco"
        links={[{ url: 'https://www.costco.com.tw/', kind: 'online-shop' }]}
      />,
    )

    // Then the address is a link to it, opened in a new tab, safely
    const link = screen.getByRole('link', {
      name: 'https://www.costco.com.tw/ (opens in a new tab)',
    })
    expect(link).toHaveAttribute('href', 'https://www.costco.com.tw/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // And the kind describes it
    expect(link).toHaveAccessibleDescription('Online shop')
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

  it('renders nothing for no links', () => {
    const { container } = render(<LinkList name="Costco" links={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
