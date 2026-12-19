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
    expect(itemLinksForWrite({ links: [{ url: FDC }] })).toEqual({
      links: [{ url: FDC }],
      wikidataUrl: null,
    })
  })

  it('a given kind counts for the mirror', () => {
    expect(itemLinksForWrite({ links: [{ url: 'https://example.com/q', kind: 'wikidata' }] }).wikidataUrl).toBe(
      'https://example.com/q',
    )
  })

  it('writes nothing when no links are sent', () => {
    // No input has a `wikidataUrl` since plan PR L3, so there is no
    // old-bundle path: no `links` means neither column is written.
    expect(itemLinksForWrite({})).toEqual({})
    expect(itemLinksForWrite({ links: null })).toEqual({})
  })

  it('a direct write with a broken link is refused; forImport drops it', () => {
    expect(reasonOf(() => itemLinksForWrite({ links: [{ url: 'http://x.example.com/' }] }))).toBe('LINK_URL_INVALID')
    expect(itemLinksForWrite({ links: [{ url: 'http://x.example.com/' }, { url: WIKI }] }, { forImport: true })).toEqual({
      links: [{ url: WIKI }],
      wikidataUrl: WIKI,
    })
  })
})
