import { describe, expect, it } from 'vitest'
import {
  backupLinksOf,
  countDroppedBackupLinks,
  linkImportField,
  withBackupLinks,
} from './linkBackup'

// Links in a backup file (catalog templates plan task L2.5; design 5.2 and
// 5.3 step S2). An invalid link is DROPPED from its row and counted; the
// file is never refused for it (owner answer Q7).

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const FDC = 'https://fdc.nal.usda.gov/food-details/1/nutrients'

describe('backupLinksOf', () => {
  it("reads an old file's item wikidataUrl as a one-link list", () => {
    expect(backupLinksOf({ wikidataUrl: WIKI }, 'item')).toEqual({
      links: [{ url: WIKI }],
      dropped: 0,
    })
  })

  it("drops an old file's http:// wikidataUrl and counts it", () => {
    expect(
      backupLinksOf({ wikidataUrl: 'http://www.wikidata.org/wiki/Q1' }, 'item'),
    ).toEqual({ links: [], dropped: 1 })
  })

  it('a null or blank wikidataUrl gives no list (the stored one stays)', () => {
    expect(backupLinksOf({ wikidataUrl: null }, 'item')).toEqual({ dropped: 0 })
    expect(backupLinksOf({ wikidataUrl: '' }, 'item')).toEqual({ dropped: 0 })
  })

  it('a new file: links win over wikidataUrl, broken ones are dropped and counted', () => {
    expect(
      backupLinksOf(
        {
          wikidataUrl: WIKI,
          links: [
            { url: FDC },
            { url: 'http://example.com/' },
            { url: WIKI, kind: 'future-kind' },
          ],
        },
        'item',
      ),
    ).toEqual({
      links: [{ url: FDC }, { url: WIKI, kind: 'future-kind' }],
      dropped: 1,
    })
  })

  it('a vendor link with no kind is dropped and counted', () => {
    expect(
      backupLinksOf(
        {
          links: [
            { url: 'https://www.costco.com.tw/' },
            { url: 'https://www.costco.com.tw/shop', kind: 'online-shop' },
          ],
        },
        'vendor',
      ),
    ).toEqual({
      links: [{ url: 'https://www.costco.com.tw/shop', kind: 'online-shop' }],
      dropped: 1,
    })
  })

  it('a vendor ignores a wikidataUrl, and a row with neither gives no list', () => {
    expect(backupLinksOf({ wikidataUrl: WIKI }, 'vendor')).toEqual({
      dropped: 0,
    })
    expect(backupLinksOf({}, 'item')).toEqual({ dropped: 0 })
  })
})

describe('link titles in a backup file (plan PR L1b)', () => {
  it('keeps a title, and keeps the link without a title over 100 characters', () => {
    // Given a file whose links carry titles, one of them too long
    const row = {
      links: [
        { url: 'https://a.example.com/', title: ' Store page ' },
        { url: 'https://b.example.com/', title: 'x'.repeat(101) },
      ],
    }

    // When the web reads the row
    const result = backupLinksOf(row, 'item')

    // Then the first title is kept, cleaned; the second link stays without its title
    expect(result.links).toEqual([
      { url: 'https://a.example.com/', title: 'Store page' },
      { url: 'https://b.example.com/' },
    ])
    // And no link counts as dropped: the import card says "{n} links were
    // not imported", and both links were imported
    expect(result.dropped).toBe(0)
  })
})

describe('linkImportField', () => {
  it('is the checked list, or no key', () => {
    expect(linkImportField({ wikidataUrl: WIKI }, 'item')).toEqual({
      links: [{ url: WIKI }],
    })
    expect(Object.keys(linkImportField({}, 'item'))).not.toContain('links')
  })
})

describe('withBackupLinks (a Dexie row)', () => {
  it('an item gets the list and its mirror', () => {
    expect(
      withBackupLinks(
        { id: 'a', links: [{ url: FDC }, { url: WIKI }] },
        'item',
      ),
    ).toEqual({
      id: 'a',
      links: [{ url: FDC }, { url: WIKI }],
      wikidataUrl: WIKI,
    })
  })

  it('an item whose links hold no Wikidata link has no mirror', () => {
    const row = withBackupLinks(
      { id: 'a', wikidataUrl: WIKI, links: [{ url: FDC }] },
      'item',
    )
    expect(Object.keys(row)).not.toContain('wikidataUrl')
  })

  it('a row with no list is left as it is', () => {
    expect(withBackupLinks({ id: 'a', name: 'x' }, 'vendor')).toEqual({
      id: 'a',
      name: 'x',
    })
  })
})

describe('countDroppedBackupLinks', () => {
  it('counts the dropped links of items and vendors', () => {
    expect(
      countDroppedBackupLinks({
        items: [
          { wikidataUrl: 'http://www.wikidata.org/wiki/Q1' },
          { links: [{ url: WIKI }, { url: 'ftp://x' }] },
        ],
        vendors: [{ links: [{ url: 'https://x.example.com/' }] }],
      }),
    ).toBe(3)
  })

  it('counts the dropped links of carts, not those of the No vendor cart', () => {
    expect(
      countDroppedBackupLinks({
        shoppingCarts: [
          {
            id: 'local:vendor-1',
            links: [
              // Dropped: not https://, and no kind
              { url: 'http://x.example.com/', kind: 'website' },
              { url: 'https://y.example.com/' },
              { url: 'https://z.example.com/', kind: 'website' },
            ],
          },
          // A No vendor cart never has links: they are ignored, not dropped
          { id: 'local:no-vendor', links: [{ url: 'ftp://x' }] },
          { id: 'no-vendor', links: [{ url: 'ftp://x' }] },
          { id: 'local:vendor-2' },
        ],
      }),
    ).toBe(2)
  })
})
