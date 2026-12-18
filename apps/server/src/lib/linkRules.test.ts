import { describe, expect, it } from 'vitest'
import {
  checkLinks,
  firstWikidataUrl,
  isMapUrl,
  LINK_KIND_INVALID,
  LINK_KINDS,
  LINK_TITLE_MAX_LENGTH,
  LINK_TITLE_TOO_LONG,
  LINK_URL_INVALID,
  LINKS_TOO_MANY,
  linkKindOf,
  linkLabel,
  linkUrlKey,
} from '@p1i/types'

// The pure link rules in `packages/types/src/links.ts` (catalog templates
// design 2026-12-10, 5.1 and 5.2). They live in `@p1i/types` so the web uses
// the same rules; the test lives here, like `cleanText.test.ts`, because the
// package has no test runner of its own.

describe('linkKindOf: the host table', () => {
  it.each([
    ['https://www.wikidata.org/wiki/Q8495', 'wikidata'],
    ['https://fdc.nal.usda.gov/food-details/171287/nutrients', 'fooddata-central'],
    ['https://consumer.fda.gov.tw/Food/TFDA', 'tfda'],
    ['https://www.fda.gov.tw/TC/site.aspx', 'tfda'],
    ['https://world.openfoodfacts.org/product/123', 'open-food-facts'],
    ['https://tw.openfoodfacts.org/product/123', 'open-food-facts'],
    ['https://foodb.ca/foods/FOOD00001', 'foodb'],
    ['https://phenol-explorer.eu/contents/food/1', 'phenol-explorer'],
    ['https://pubmed.ncbi.nlm.nih.gov/12345/', 'pubmed'],
    ['https://pmc.ncbi.nlm.nih.gov/articles/PMC1/', 'pubmed'],
    ['https://www.ncbi.nlm.nih.gov/pmc/articles/PMC1/', 'pubmed'],
    ['https://doi.org/10.1000/xyz', 'doi'],
    ['https://eur-lex.europa.eu/eli/reg/2011/1169', 'eu'],
    ['https://food.ec.europa.eu/safety', 'eu'],
    ['https://ec.europa.eu/food/x', 'eu'],
    ['https://www.efsa.europa.eu/en/topics', 'efsa'],
    ['https://efsa.onlinelibrary.wiley.com/doi/1', 'efsa'],
    ['https://example.com/milk', 'other'],
    ['not a url', 'other'],
  ])('%s is %s', (url, kind) => {
    expect(linkKindOf(url)).toBe(kind)
  })

  it('a host is matched in any case', () => {
    expect(linkKindOf('https://WWW.Wikidata.ORG/wiki/Q1')).toBe('wikidata')
  })
})

describe('checkLinks', () => {
  it('keeps an https link and trims it', () => {
    const { links, problems } = checkLinks([{ url: '  https://www.wikidata.org/wiki/Q1  ' }], { entity: 'item' })
    expect(links).toEqual([{ url: 'https://www.wikidata.org/wiki/Q1' }])
    expect(problems).toEqual([])
  })

  it('refuses http:// with LINK_URL_INVALID', () => {
    const { links, problems } = checkLinks([{ url: 'http://www.wikidata.org/wiki/Q1' }], { entity: 'item' })
    expect(links).toEqual([])
    expect(problems).toEqual([{ index: 0, url: 'http://www.wikidata.org/wiki/Q1', reason: LINK_URL_INVALID }])
  })

  it('refuses a text that is not a URL', () => {
    const { problems } = checkLinks([{ url: 'https://' }, { url: 'ftp://x.org' }], { entity: 'item' })
    expect(problems.map((p) => p.reason)).toEqual([LINK_URL_INVALID, LINK_URL_INVALID])
  })

  it('takes 2000 characters and refuses 2001', () => {
    const base = 'https://example.com/'
    const ok = base + 'a'.repeat(2000 - base.length)
    const long = ok + 'a'
    expect(ok).toHaveLength(2000)
    expect(checkLinks([{ url: ok }], { entity: 'item' }).problems).toEqual([])
    expect(checkLinks([{ url: long }], { entity: 'item' }).problems.map((p) => p.reason)).toEqual([LINK_URL_INVALID])
  })

  it('takes 10 links and refuses the 11th with LINKS_TOO_MANY', () => {
    const urls = Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/${i}` }))
    const { links, problems } = checkLinks(urls, { entity: 'item' })
    expect(links).toHaveLength(10)
    expect(problems).toEqual([{ index: 10, url: 'https://example.com/10', reason: LINKS_TOO_MANY }])
  })

  it('drops an empty URL and a repeated URL, keeps the first and the order', () => {
    const { links, problems } = checkLinks(
      [
        { url: 'https://b.example.com/' },
        { url: '   ' },
        { url: null },
        { url: 'https://a.example.com/' },
        { url: ' https://b.example.com/ ', kind: 'pubmed' },
      ],
      { entity: 'item' },
    )
    expect(links).toEqual([{ url: 'https://b.example.com/' }, { url: 'https://a.example.com/' }])
    expect(problems).toEqual([])
  })

  it('does not count a dropped repeat toward the 10', () => {
    const urls = Array.from({ length: 10 }, (_, i) => ({ url: `https://example.com/${i}` }))
    const { links, problems } = checkLinks([...urls, { url: 'https://example.com/0' }], { entity: 'item' })
    expect(links).toHaveLength(10)
    expect(problems).toEqual([])
  })

  it('an item link takes a source kind, or none', () => {
    const { links, problems } = checkLinks(
      [{ url: 'https://example.com/a', kind: 'pubmed' }, { url: 'https://example.com/b', kind: '  ' }],
      { entity: 'item' },
    )
    expect(links).toEqual([{ url: 'https://example.com/a', kind: 'pubmed' }, { url: 'https://example.com/b' }])
    expect(problems).toEqual([])
  })

  it('refuses a vendor link without a kind (LINK_KIND_INVALID)', () => {
    const { links, problems } = checkLinks([{ url: 'https://shop.example.com/' }], { entity: 'vendor' })
    expect(links).toEqual([])
    expect(problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  it('refuses a vendor link without a kind even with keepUnknownKinds', () => {
    const { problems } = checkLinks([{ url: 'https://shop.example.com/' }], { entity: 'vendor', keepUnknownKinds: true })
    expect(problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  it('takes every vendor kind', () => {
    const input = LINK_KINDS.vendor.map((kind, i) => ({ url: `https://shop.example.com/${i}`, kind }))
    expect(checkLinks(input, { entity: 'vendor' })).toEqual({ links: input, problems: [] })
  })

  it('refuses a source kind on a vendor', () => {
    const { problems } = checkLinks([{ url: 'https://shop.example.com/', kind: 'wikidata' }], { entity: 'vendor' })
    expect(problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  // A shop cart (location x vendor) uses the vendor kinds, and a kind is required.
  it('refuses a cart link without a kind (LINK_KIND_INVALID)', () => {
    const { links, problems } = checkLinks([{ url: 'https://shop.example.com/' }], { entity: 'cart' })
    expect(links).toEqual([])
    expect(problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  it('refuses an item source kind (wikidata) on a cart', () => {
    const { problems } = checkLinks([{ url: 'https://www.wikidata.org/wiki/Q1', kind: 'wikidata' }], {
      entity: 'cart',
    })
    expect(problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  it('takes every vendor kind on a cart', () => {
    const input = LINK_KINDS.cart.map((kind, i) => ({ url: `https://shop.example.com/${i}`, kind }))
    expect(checkLinks(input, { entity: 'cart' })).toEqual({ links: input, problems: [] })
  })

  // The map kind (vendor links design 2026-12-17, section 3): vendors and carts
  // take it, items do not. The server takes it one release before the web
  // form offers it.
  it('takes a map link on a vendor and on a cart, and refuses it on an item', () => {
    const input = [{ url: 'https://maps.app.goo.gl/abc', kind: 'map' }]
    expect(checkLinks(input, { entity: 'vendor' })).toEqual({ links: input, problems: [] })
    expect(checkLinks(input, { entity: 'cart' })).toEqual({ links: input, problems: [] })
    expect(checkLinks(input, { entity: 'item' }).problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  it('refuses "future-kind" by default (the server rule)', () => {
    const { links, problems } = checkLinks([{ url: 'https://shop.example.com/', kind: 'future-kind' }], {
      entity: 'vendor',
    })
    expect(links).toEqual([])
    expect(problems.map((p) => p.reason)).toEqual([LINK_KIND_INVALID])
  })

  it('keeps "future-kind" as text with keepUnknownKinds (an old client)', () => {
    const { links, problems } = checkLinks([{ url: 'https://shop.example.com/', kind: 'future-kind' }], {
      entity: 'vendor',
      keepUnknownKinds: true,
    })
    expect(links).toEqual([{ url: 'https://shop.example.com/', kind: 'future-kind' }])
    expect(problems).toEqual([])
  })

  // The link title (catalog templates plan PR L1b): optional text a person
  // writes about the link, shown above the kind.
  it('keeps a title, cleaned by the text rule', () => {
    const { links, problems } = checkLinks(
      [
        { url: 'https://a.example.com/', title: '  Store hours\r\nand map  ' },
        { url: 'https://b.example.com/', kind: 'pubmed', title: 'The 2021 review' },
      ],
      { entity: 'item' },
    )
    expect(links).toEqual([
      { url: 'https://a.example.com/', title: 'Store hours\nand map' },
      { url: 'https://b.example.com/', kind: 'pubmed', title: 'The 2021 review' },
    ])
    expect(problems).toEqual([])
  })

  it('a blank or null title means no title', () => {
    const { links } = checkLinks(
      [
        { url: 'https://a.example.com/', title: '   ' },
        { url: 'https://b.example.com/', title: null },
      ],
      { entity: 'item' },
    )
    expect(links).toEqual([{ url: 'https://a.example.com/' }, { url: 'https://b.example.com/' }])
    expect(Object.keys(links[0] ?? {})).not.toContain('title')
  })

  it('takes a title of 100 code points and keeps the link without a title of 101 (LINK_TITLE_TOO_LONG)', () => {
    expect(LINK_TITLE_MAX_LENGTH).toBe(100)
    // An emoji is one code point but two UTF-16 units: the limit counts code points.
    const ok = '🍞'.repeat(100)
    const long = `${'a'.repeat(100)}b`
    const { links, problems } = checkLinks(
      [
        { url: 'https://a.example.com/', title: ok },
        { url: 'https://b.example.com/', kind: 'pubmed', title: long },
      ],
      { entity: 'item' },
    )
    expect(links).toEqual([
      { url: 'https://a.example.com/', title: ok },
      { url: 'https://b.example.com/', kind: 'pubmed' },
    ])
    expect(problems).toEqual([{ index: 1, url: 'https://b.example.com/', reason: LINK_TITLE_TOO_LONG }])
  })

  it('a title does not save a broken link', () => {
    const { links, problems } = checkLinks([{ url: 'http://a.example.com/', title: 'x'.repeat(200) }], {
      entity: 'item',
    })
    expect(links).toEqual([])
    expect(problems.map((p) => p.reason)).toEqual([LINK_URL_INVALID])
  })

  it('takes null and undefined as no links', () => {
    expect(checkLinks(null, { entity: 'item' })).toEqual({ links: [], problems: [] })
    expect(checkLinks(undefined, { entity: 'vendor' })).toEqual({ links: [], problems: [] })
  })
})

describe('linkLabel', () => {
  it('shows a source kind by its name', () => {
    expect(linkLabel({ url: 'https://www.wikidata.org/wiki/Q1' })).toBe('Wikidata')
    expect(linkLabel({ url: 'https://example.com/x', kind: 'pubmed' })).toBe('PubMed')
  })

  it('shows kind other by the host name', () => {
    expect(linkLabel({ url: 'https://shop.example.com/milk' })).toBe('shop.example.com')
  })

  it('shows an unknown kind by the host name, and does not throw', () => {
    expect(linkLabel({ url: 'https://shop.example.com/milk', kind: 'future-kind' })).toBe('shop.example.com')
  })

  it('shows a text that is not a URL as it is', () => {
    expect(linkLabel({ url: 'not a url', kind: 'future-kind' })).toBe('not a url')
  })
})

describe('firstWikidataUrl', () => {
  it('is the first link whose kind, given or read, is wikidata', () => {
    expect(
      firstWikidataUrl([
        { url: 'https://fdc.nal.usda.gov/food-details/1' },
        { url: 'https://example.com/q', kind: 'wikidata' },
        { url: 'https://www.wikidata.org/wiki/Q2' },
      ]),
    ).toBe('https://example.com/q')
  })

  it('is null when no link is a Wikidata link', () => {
    expect(firstWikidataUrl([{ url: 'https://fdc.nal.usda.gov/food-details/1' }])).toBeNull()
    expect(firstWikidataUrl([])).toBeNull()
  })
})

// Vendor links design 2026-12-17, 4.2 (plan PR V1b, task V1b.1): the compare
// key of a link suggestion.
describe('linkUrlKey', () => {
  it('lower-cases the scheme and the host, and trims', () => {
    expect(linkUrlKey('  HTTPS://Shop.Example.COM/Path  ')).toBe('https://shop.example.com/Path')
  })

  it('drops a default port and keeps another port', () => {
    expect(linkUrlKey('https://shop.example.com:443/a')).toBe('https://shop.example.com/a')
    expect(linkUrlKey('https://shop.example.com:8443/a')).toBe('https://shop.example.com:8443/a')
  })

  it('keeps the path, the query and a trailing slash as they are', () => {
    expect(linkUrlKey('https://shop.example.com/a/')).toBe('https://shop.example.com/a/')
    expect(linkUrlKey('https://shop.example.com/a')).toBe('https://shop.example.com/a')
    expect(linkUrlKey('https://shop.example.com/A?q=B')).toBe('https://shop.example.com/A?q=B')
  })

  it('gives a host with no path a slash, so both forms are one key', () => {
    expect(linkUrlKey('https://shop.example.com')).toBe(linkUrlKey('https://shop.example.com/'))
  })

  it('is the trimmed text when it is not a URL', () => {
    expect(linkUrlKey(' not a url ')).toBe('not a url')
  })
})

// Vendor links design 2026-12-17, 3.2 (plan PR V1b, task V1b.1): the hosts the
// web form reads as a map (used from plan PR V2a).
describe('isMapUrl', () => {
  it.each([
    ['https://maps.app.goo.gl/AbC123', 'Google Maps short link'],
    ['https://goo.gl/maps/AbC123', 'Google Maps old short link'],
    ['https://maps.google.com/?q=1', 'maps.google.com'],
    ['https://maps.google.com.tw/maps?q=1', 'maps.google.com.tw'],
    ['https://maps.google.co.jp/', 'maps.google.co.jp'],
    ['https://maps.google.de/', 'maps.google.de'],
    ['https://www.google.com/maps/place/x', 'www.google.com/maps'],
    ['https://google.com/maps', 'google.com/maps'],
    ['https://www.google.com.tw/maps/@25,121,15z', 'www.google.com.tw/maps'],
    ['https://www.openstreetmap.org/node/1', 'OpenStreetMap'],
    ['https://openstreetmap.org/#map=1/2/3', 'openstreetmap.org'],
    ['https://osm.org/go/abc', 'OpenStreetMap short link'],
    ['https://maps.apple.com/?q=x', 'Apple Maps'],
    ['https://MAPS.APP.GOO.GL/x', 'any case of the host'],
  ])('is true for %s (%s)', (url) => {
    expect(isMapUrl(url)).toBe(true)
  })

  it.each([
    ['https://www.google.com/search?q=maps', 'Google search'],
    ['https://google.com/mapsearch', 'a path that only starts with the letters'],
    ['https://goo.gl/abc', 'an old short link that is not a map'],
    ['https://maps.example.com/x', 'another maps host'],
    ['https://maps.google.example.com/', 'a look-alike Google host'],
    ['https://google.evil.com/maps', 'google as a sub-domain of another site'],
    ['https://www.google.example/maps', 'not a Google country domain'],
    ['https://notopenstreetmap.org/', 'a look-alike OpenStreetMap host'],
    ['https://apple.com/maps', 'Apple, not Apple Maps'],
    ['not a url', 'not a URL'],
  ])('is false for %s (%s)', (url) => {
    expect(isMapUrl(url)).toBe(false)
  })
})
