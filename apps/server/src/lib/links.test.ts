import { GraphQLError } from 'graphql'
import { describe, expect, it } from 'vitest'
import { itemLinksForWrite, linksForWrite, mirrorWikidataUrl, storedLinksOf } from './links.js'

// `linksForWrite` and the item mirror `itemLinksForWrite` (catalog templates
// design 2026-12-10, 5.2 and 5.3; plan PR L1, tasks L1.3 and L1.5).

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const WIKI_2 = 'https://www.wikidata.org/wiki/Q37562'
const FDC = 'https://fdc.nal.usda.gov/food-details/171287/nutrients'
const OFF = 'https://world.openfoodfacts.org/product/123'

function reasonOf(run: () => unknown): string | undefined {
  try {
    run()
  } catch (error) {
    if (error instanceof GraphQLError) return error.extensions.reason as string
    throw error
  }
  return undefined
}

describe('linksForWrite', () => {
  it('writes nothing when links is absent or null', () => {
    expect(linksForWrite({}, { entity: 'item' })).toEqual({})
    expect(linksForWrite({ links: null }, { entity: 'vendor' })).toEqual({})
  })

  it('writes an empty list for []', () => {
    expect(linksForWrite({ links: [] }, { entity: 'vendor' })).toEqual({ links: [] })
  })

  it('writes the checked list, trimmed, without repeats', () => {
    expect(linksForWrite({ links: [{ url: ` ${WIKI} ` }, { url: WIKI }, { url: '' }] }, { entity: 'item' })).toEqual({
      links: [{ url: WIKI }],
    })
  })

  it('refuses http:// with BAD_USER_INPUT, reason LINK_URL_INVALID', () => {
    let caught: unknown
    try {
      linksForWrite({ links: [{ url: 'http://example.com/' }] }, { entity: 'item' })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(GraphQLError)
    expect((caught as GraphQLError).extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'LINK_URL_INVALID',
      field: 'links',
      index: 0,
    })
    // The URL a person typed is not in the message.
    expect((caught as GraphQLError).message).not.toContain('example.com')
  })

  it('refuses 11 links with LINKS_TOO_MANY', () => {
    const links = Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/${i}` }))
    expect(reasonOf(() => linksForWrite({ links }, { entity: 'item' }))).toBe('LINKS_TOO_MANY')
  })

  it('refuses a vendor link without a kind, and an unknown kind', () => {
    expect(reasonOf(() => linksForWrite({ links: [{ url: 'https://a.example.com/' }] }, { entity: 'vendor' }))).toBe(
      'LINK_KIND_INVALID',
    )
    expect(
      reasonOf(() =>
        linksForWrite({ links: [{ url: 'https://a.example.com/', kind: 'future-kind' }] }, { entity: 'vendor' }),
      ),
    ).toBe('LINK_KIND_INVALID')
  })

  it('forImport drops a broken link and keeps the others', () => {
    const links = [
      { url: 'http://old.example.com/' },
      { url: 'https://shop.example.com/', kind: 'online-shop' },
      { url: 'https://x.example.com/' },
      { url: 'https://y.example.com/', kind: 'future-kind' },
    ]
    expect(linksForWrite({ links }, { entity: 'vendor', forImport: true })).toEqual({
      links: [{ url: 'https://shop.example.com/', kind: 'online-shop' }],
    })
  })

  it('keeps a link title', () => {
    expect(linksForWrite({ links: [{ url: OFF, title: ' Label photo ' }] }, { entity: 'item' })).toEqual({
      links: [{ url: OFF, title: 'Label photo' }],
    })
  })

  it('refuses a title over 100 code points with LINK_TITLE_TOO_LONG; forImport keeps the link without it', () => {
    const links = [{ url: 'https://shop.example.com/', kind: 'online-shop', title: 'a'.repeat(101) }]
    let caught: unknown
    try {
      linksForWrite({ links }, { entity: 'vendor' })
    } catch (error) {
      caught = error
    }
    expect((caught as GraphQLError).extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'LINK_TITLE_TOO_LONG',
      field: 'links',
      index: 0,
    })
    // The title a person typed is not in the message.
    expect((caught as GraphQLError).message).not.toContain('aaaa')
    expect(linksForWrite({ links }, { entity: 'vendor', forImport: true })).toEqual({
      links: [{ url: 'https://shop.example.com/', kind: 'online-shop' }],
    })
  })

  it('forImport keeps the first 10 of 11 links', () => {
    const links = Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/${i}` }))
    expect(linksForWrite({ links }, { entity: 'item', forImport: true }).links).toHaveLength(10)
  })
})

describe('storedLinksOf', () => {
  it('reads a stored list and skips what is not a link', () => {
    expect(
      storedLinksOf([
        { url: WIKI },
        { url: FDC, kind: 'fooddata-central', title: 'Raw milk' },
        { url: OFF, title: '' },
        { url: WIKI_2, title: 5 },
        'x',
        null,
        { kind: 'a' },
      ]),
    ).toEqual([{ url: WIKI }, { url: FDC, kind: 'fooddata-central', title: 'Raw milk' }, { url: OFF }, { url: WIKI_2 }])
    expect(storedLinksOf(null)).toEqual([])
    expect(storedLinksOf({})).toEqual([])
  })
})

describe('mirrorWikidataUrl', () => {
  it('is the first Wikidata link, not the first link', () => {
    expect(mirrorWikidataUrl([{ url: FDC }, { url: WIKI }, { url: WIKI_2 }])).toBe(WIKI)
  })
})

describe('itemLinksForWrite', () => {
  it('a write with links mirrors the first Wikidata link', () => {
    expect(itemLinksForWrite({ links: [{ url: FDC }, { url: WIKI }] })).toEqual({
      links: [{ url: FDC }, { url: WIKI }],
      wikidataUrl: WIKI,
    })
  })

  it('a write with links and no Wikidata link writes a null mirror', () => {
    expect(itemLinksForWrite({ links: [{ url: FDC }], wikidataUrl: WIKI })).toEqual({
      links: [{ url: FDC }],
      wikidataUrl: null,
    })
  })

  it('a given kind counts for the mirror', () => {
    expect(itemLinksForWrite({ links: [{ url: 'https://example.com/q', kind: 'wikidata' }] }).wikidataUrl).toBe(
      'https://example.com/q',
    )
  })

  it('writes nothing when neither field is sent', () => {
    expect(itemLinksForWrite({ stored: [{ url: WIKI }] })).toEqual({})
  })

  it('an old-bundle wikidataUrl replaces the Wikidata entries in place and keeps the others', () => {
    const stored = [{ url: FDC }, { url: WIKI }, { url: OFF }, { url: 'https://www.wikidata.org/wiki/Q9' }]
    expect(itemLinksForWrite({ wikidataUrl: WIKI_2, stored })).toEqual({
      links: [{ url: FDC }, { url: WIKI_2 }, { url: OFF }],
      wikidataUrl: WIKI_2,
    })
  })

  it('an old-bundle wikidataUrl keeps the titles of the stored links, and of the same Wikidata link', () => {
    // An old bundle sends the item's wikidataUrl back unchanged on every save.
    const stored = [
      { url: FDC, title: 'Raw milk' },
      { url: WIKI, title: 'Milk (Q8495)' },
    ]
    expect(itemLinksForWrite({ wikidataUrl: WIKI, stored })).toEqual({
      links: [
        { url: FDC, title: 'Raw milk' },
        { url: WIKI, title: 'Milk (Q8495)' },
      ],
      wikidataUrl: WIKI,
    })
    // A NEW Wikidata URL does not take the old link's title: it was about the old URL.
    expect(itemLinksForWrite({ wikidataUrl: WIKI_2, stored }).links).toEqual([
      { url: FDC, title: 'Raw milk' },
      { url: WIKI_2 },
    ])
  })

  it('an old-bundle wikidataUrl is added at the end when there was none', () => {
    expect(itemLinksForWrite({ wikidataUrl: WIKI, stored: [{ url: FDC }] })).toEqual({
      links: [{ url: FDC }, { url: WIKI }],
      wikidataUrl: WIKI,
    })
  })

  it('an old-bundle wikidataUrl on a create (nothing stored) is the one link', () => {
    expect(itemLinksForWrite({ wikidataUrl: WIKI })).toEqual({ links: [{ url: WIKI }], wikidataUrl: WIKI })
  })

  it('an old-bundle null or blank wikidataUrl removes the Wikidata entries only', () => {
    const stored = [{ url: WIKI }, { url: FDC }]
    expect(itemLinksForWrite({ wikidataUrl: null, stored })).toEqual({ links: [{ url: FDC }], wikidataUrl: null })
    expect(itemLinksForWrite({ wikidataUrl: '', stored })).toEqual({ links: [{ url: FDC }], wikidataUrl: '' })
  })

  it('an old-bundle http:// wikidataUrl is not refused: the column takes it, the list does not', () => {
    const stored = [{ url: WIKI }, { url: FDC }]
    expect(itemLinksForWrite({ wikidataUrl: 'http://www.wikidata.org/wiki/Q1', stored })).toEqual({
      links: [{ url: FDC }],
      wikidataUrl: 'http://www.wikidata.org/wiki/Q1',
    })
  })

  it('an old-bundle wikidataUrl does not repeat a URL stored under another kind', () => {
    const stored = [{ url: WIKI, kind: 'other' }, { url: FDC }]
    expect(itemLinksForWrite({ wikidataUrl: WIKI, stored }).links).toEqual([{ url: FDC }, { url: WIKI }])
  })

  it('a list full of other links gets no room for the old-bundle URL', () => {
    const stored = Array.from({ length: 10 }, (_, i) => ({ url: `https://example.com/${i}` }))
    expect(itemLinksForWrite({ wikidataUrl: WIKI, stored })).toEqual({ links: stored, wikidataUrl: WIKI })
  })

  it('a direct write with a broken link is refused; forImport drops it', () => {
    expect(reasonOf(() => itemLinksForWrite({ links: [{ url: 'http://x.example.com/' }] }))).toBe('LINK_URL_INVALID')
    expect(itemLinksForWrite({ links: [{ url: 'http://x.example.com/' }, { url: WIKI }] }, { forImport: true })).toEqual({
      links: [{ url: WIKI }],
      wikidataUrl: WIKI,
    })
  })
})
