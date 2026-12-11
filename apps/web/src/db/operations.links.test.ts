import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCATION_ID, LinksInvalidError } from '@/types'
import { db } from './index'
import {
  createItem,
  createVendor,
  getItem,
  getVendors,
  updateItem,
  updateVendor,
} from './operations'

// Links in local mode (catalog templates plan task L2.2, design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md, 5.1.2
// and 5.3 step S2). The local writers follow the server's rules
// (`apps/server/src/lib/links.ts`), with ONE difference on purpose: a kind
// this bundle does not know is KEPT (design 5.1.2, rule 4). The forms only
// offer known kinds, so only a link the person did not touch can carry one.
//
// What lets each test fail:
// - The item list puts a FoodData Central link BEFORE the Wikidata link, so
//   "mirror the first link" differs from "mirror the first Wikidata link".
// - The `future-kind` link is in the middle of the list, so dropping it or
//   moving it fails.

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const WIKI_2 = 'https://www.wikidata.org/wiki/Q11002'
const FDC = 'https://fdc.nal.usda.gov/food-details/1/nutrients'
const FUTURE = { url: 'https://example.com/future', kind: 'future-kind' }

async function clearAll() {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.locations.put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  })
}

async function storedItem(id: string): Promise<Record<string, unknown>> {
  const row = (await db.items.get(id)) as Record<string, unknown> | undefined
  if (!row) throw new Error(`no item ${id}`)
  return row
}

async function newItem(extra: Record<string, unknown> = {}) {
  return createItem({ name: 'Milk', tagIds: [], ...extra })
}

describe('item links (local)', () => {
  beforeEach(clearAll)

  it('user can save item links; the mirror is the first Wikidata link', async () => {
    // Given a new item with a FoodData Central link first, a Wikidata link second
    const item = await newItem({ links: [{ url: FDC }, { url: WIKI }] })

    // Then the list is stored in order, and the mirror is the Wikidata link
    const row = await storedItem(item.id)
    expect(row.links).toEqual([{ url: FDC }, { url: WIKI }])
    expect(row.wikidataUrl).toBe(WIKI)
  })

  it('a new item with no links gets an empty list and no mirror', async () => {
    const item = await newItem()
    const row = await storedItem(item.id)
    expect(row.links).toEqual([])
    expect(Object.keys(row)).not.toContain('wikidataUrl')
  })

  it('an http:// link is refused and nothing is written', async () => {
    // Given an item with one link
    const item = await newItem({ links: [{ url: WIKI }] })

    // When a save sends an http:// link
    const save = updateItem(item.id, {
      links: [{ url: 'http://www.wikidata.org/wiki/Q1' }],
    })

    // Then it is refused with the server's reason, and the list stays
    await expect(save).rejects.toBeInstanceOf(LinksInvalidError)
    await expect(save).rejects.toMatchObject({ reason: 'LINK_URL_INVALID' })
    expect((await storedItem(item.id)).links).toEqual([{ url: WIKI }])
  })

  it('a save keeps a link kind this app does not know (future-kind)', async () => {
    // Given an item whose list holds a kind a newer app added
    const item = await newItem()
    await db.items.update(item.id, {
      links: [{ url: FDC }, FUTURE, { url: WIKI }],
    })

    // When a save sends the list back as it was, with the Wikidata link changed
    await updateItem(item.id, {
      links: [{ url: FDC }, FUTURE, { url: WIKI_2 }],
    })

    // Then the unknown kind is kept, in its place
    const row = await storedItem(item.id)
    expect(row.links).toEqual([{ url: FDC }, FUTURE, { url: WIKI_2 }])
    expect(row.wikidataUrl).toBe(WIKI_2)
  })

  it('an empty list clears the links and the mirror', async () => {
    const item = await newItem({ links: [{ url: WIKI }] })
    await updateItem(item.id, { links: [] })
    const row = await storedItem(item.id)
    expect(row.links).toEqual([])
    expect(Object.keys(row)).not.toContain('wikidataUrl')
  })

  it('a save without links keeps the list', async () => {
    const item = await newItem({ links: [{ url: FDC }, { url: WIKI }] })
    await updateItem(item.id, { name: 'Oat milk' })
    expect((await storedItem(item.id)).links).toEqual([
      { url: FDC },
      { url: WIKI },
    ])
  })

  it('a save of only wikidataUrl replaces the Wikidata link and keeps the others', async () => {
    // Given an item with a FoodData Central link and a Wikidata link
    const item = await newItem({ links: [{ url: FDC }, { url: WIKI }] })

    // When an old caller saves only a Wikidata URL
    await updateItem(item.id, { wikidataUrl: WIKI_2 })

    // Then the Wikidata link is replaced in its place
    const row = await storedItem(item.id)
    expect(row.links).toEqual([{ url: FDC }, { url: WIKI_2 }])
    expect(row.wikidataUrl).toBe(WIKI_2)
  })

  it('an item read gives the list, and an old row with only wikidataUrl reads as one link', async () => {
    // Given a row written by an E2E seed or before v25: no list
    const item = await newItem()
    await db.items
      .where('id')
      .equals(item.id)
      .modify((row) => {
        delete row.links
        row.wikidataUrl = WIKI
      })

    // Then a read gives a one-link list
    expect((await getItem(item.id))?.links).toEqual([{ url: WIKI }])
  })

  // Plan PR L2c: the Info tab now writes titles. Dexie keeps them on a
  // write and a read; a blank one is no title.
  it('user can save a link title; it is stored trimmed and read back', async () => {
    const item = await newItem({ links: [{ url: FDC }] })
    await updateItem(item.id, {
      links: [
        { url: FDC, title: '  Whole milk, per 100 g ' },
        { url: WIKI, title: ' ' },
      ],
    })
    expect((await storedItem(item.id)).links).toEqual([
      { url: FDC, title: 'Whole milk, per 100 g' },
      { url: WIKI },
    ])
    expect((await getItem(item.id))?.links).toEqual([
      { url: FDC, title: 'Whole milk, per 100 g' },
      { url: WIKI },
    ])
  })

  it('a save of only wikidataUrl keeps the titles of the other links', async () => {
    const item = await newItem({
      links: [{ url: FDC, title: 'Raw values' }, { url: WIKI }],
    })
    await updateItem(item.id, { wikidataUrl: WIKI_2 })
    expect((await storedItem(item.id)).links).toEqual([
      { url: FDC, title: 'Raw values' },
      { url: WIKI_2 },
    ])
  })
})

describe('vendor links (local)', () => {
  beforeEach(clearAll)

  it('user can save vendor links with kinds', async () => {
    // Given a vendor
    const vendor = await createVendor('Costco')
    expect((await getVendors())[0]?.links).toEqual([])

    // When the person saves three links, one per kind
    const links = [
      { url: 'https://www.costco.com.tw/', kind: 'website' },
      { url: 'https://www.costco.com.tw/shop', kind: 'online-shop' },
      { url: 'https://www.costco.com.tw/stores', kind: 'store-list' },
    ]
    await updateVendor(vendor.id, { links })

    // Then all three are stored in order
    expect((await getVendors())[0]?.links).toEqual(links)
  })

  it('a vendor link with no kind is refused', async () => {
    const vendor = await createVendor('Costco')
    const save = updateVendor(vendor.id, {
      links: [{ url: 'https://www.costco.com.tw/' }],
    })
    await expect(save).rejects.toMatchObject({ reason: 'LINK_KIND_INVALID' })
  })

  it('a vendor save keeps a link kind this app does not know', async () => {
    const vendor = await createVendor('Costco')
    await db.vendors.update(vendor.id, { links: [FUTURE] })
    await updateVendor(vendor.id, {
      links: [FUTURE, { url: 'https://www.costco.com.tw/', kind: 'website' }],
    })
    expect((await getVendors())[0]?.links).toEqual([
      FUTURE,
      { url: 'https://www.costco.com.tw/', kind: 'website' },
    ])
  })

  it('a rename keeps the links', async () => {
    const vendor = await createVendor('Costco', DEFAULT_LOCATION_ID, {
      links: [{ url: 'https://www.costco.com.tw/', kind: 'website' }],
    })
    await updateVendor(vendor.id, { name: 'Costco TW' })
    expect((await getVendors())[0]?.links).toEqual([
      { url: 'https://www.costco.com.tw/', kind: 'website' },
    ])
  })

  it('a vendor link keeps its title on a save and on a rename (plan PR L2c)', async () => {
    const vendor = await createVendor('Costco', DEFAULT_LOCATION_ID, {
      links: [{ url: 'https://www.costco.com.tw/', kind: 'website' }],
    })
    await updateVendor(vendor.id, {
      links: [
        {
          url: 'https://www.costco.com.tw/',
          kind: 'website',
          title: 'Taiwan site',
        },
      ],
    })
    await updateVendor(vendor.id, { name: 'Costco TW' })
    expect((await getVendors())[0]?.links).toEqual([
      {
        url: 'https://www.costco.com.tw/',
        kind: 'website',
        title: 'Taiwan site',
      },
    ])
  })
})
