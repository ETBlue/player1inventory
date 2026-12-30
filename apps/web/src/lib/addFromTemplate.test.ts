import { beforeEach, describe, expect, it } from 'vitest'
import * as template from '@/data/template'
import type {
  TemplateItem,
  TemplateTag,
  TemplateTagType,
  TemplateVendor,
} from '@/data/template/types'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  createTag,
  createTagType,
  createVendor,
  getAllItems,
  getAllTags,
  getAllTagTypes,
  getLocations,
  getVendors,
} from '@/db/operations'
import { defined } from '@/test/narrow'
import { DEFAULT_LOCATION_ID, TagColor } from '@/types'
import {
  type HouseholdCatalog,
  NEW_LOCATION_ID,
  planTemplateAdd,
  runTemplatePlanLocal,
  SHOPPING_STORE_KINDS,
  type TemplateRows,
} from './addFromTemplate'
import { type PackSettings, packLocationTarget } from './emergencyPack'

const must = <T>(value: T | undefined): T => defined(value, 'a row')

// A small template, so each rule has one row that shows it
const tagTypes: TemplateTagType[] = [
  {
    key: 'category',
    names: { en: 'Category', tw: '類別' },
    color: TagColor.pink,
  },
  {
    key: 'preservation',
    names: { en: 'Preservation', tw: '保存方式' },
    color: TagColor.cyan,
  },
]
const tags: TemplateTag[] = [
  {
    key: 'room-temperature',
    names: { en: 'Room Temperature', tw: '常溫' },
    typeKey: 'preservation',
  },
  {
    key: 'food-and-dining',
    names: { en: 'Food & Dining', tw: '飲食' },
    typeKey: 'category',
  },
  {
    key: 'grains',
    names: { en: 'Grains', tw: '穀物' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'snacks',
    names: { en: 'Snacks', tw: '零食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
]
const vendors: TemplateVendor[] = [
  {
    key: 'px-mart',
    names: { en: 'PX Mart', tw: '全聯福利中心' },
    kind: 'supermarket',
    links: [{ url: 'https://www.pxmart.com.tw', kind: 'website' }],
  },
  {
    key: 'poya',
    names: { en: 'POYA', tw: '寶雅' },
    kind: 'drugstore',
    links: [{ url: 'https://www.poya.com.tw', kind: 'website' }],
  },
  {
    key: 'costco',
    names: { en: 'Costco', tw: '好市多' },
    kind: 'warehouse',
    links: [{ url: 'https://www.costco.com.tw', kind: 'website' }],
  },
]
const items: TemplateItem[] = [
  {
    key: 'rice',
    names: { en: 'Rice', tw: '米' },
    tagKeys: ['room-temperature', 'grains'],
    shopping: 'food',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'crackers',
    names: { en: 'Crackers', tw: '餅乾' },
    tagKeys: ['snacks'],
    shopping: 'food',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'toothpaste',
    names: { en: 'Toothpaste', tw: '牙膏' },
    tagKeys: [],
    shopping: 'personal-care',
    fixedVendorKeys: ['costco'],
    targetUnit: 'package',
    consumeAmount: 1,
  },
]
const small: TemplateRows = {
  templateItems: items,
  templateTags: tags,
  templateTagTypes: tagTypes,
  templateVendors: vendors,
}
const empty: HouseholdCatalog = {
  items: [],
  tags: [],
  tagTypes: [],
  vendors: [],
}

function counter() {
  let n = 0
  return () => `id-${++n}`
}

describe('planTemplateAdd', () => {
  it('matches a household tag whose name starts with an emoji, and creates no copy', () => {
    // Given a household tag "‼️Grains" under its own type "Usage"
    const household: HouseholdCatalog = {
      ...empty,
      tagTypes: [{ id: 'usage', names: { en: 'Usage' } }],
      tags: [{ id: 'my-grains', names: { en: '‼️Grains' }, typeId: 'usage' }],
    }

    // When rice is planned
    const plan = planTemplateAdd(
      small,
      household,
      { itemKeys: ['rice'], vendorKeys: [], language: 'en' },
      counter(),
    )

    // Then rice uses the household tag, and no Grains tag is made
    expect(plan.matchedTags.map((m) => m.id)).toEqual(['my-grains'])
    expect(plan.tags.map((t) => t.names.en)).toEqual(['Room Temperature'])
    expect(must(plan.items[0]).tagIds).toContain('my-grains')
  })

  it('puts a new category tag under the household type that holds the matched category tags', () => {
    // Given the household keeps Grains under "Usage", and has no "Category"
    const household: HouseholdCatalog = {
      ...empty,
      tagTypes: [{ id: 'usage', names: { en: 'Usage' } }],
      tags: [{ id: 'my-grains', names: { en: 'grains' }, typeId: 'usage' }],
    }

    // When crackers (tag Snacks, under Food & Dining) is planned
    const plan = planTemplateAdd(
      small,
      household,
      { itemKeys: ['crackers'], vendorKeys: [], language: 'en' },
      counter(),
    )

    // Then Food & Dining and Snacks are made under "Usage", parent first,
    // and no Category type is made
    expect(plan.tagTypes).toEqual([])
    expect(plan.tags.map((t) => [t.names.en, t.typeId])).toEqual([
      ['Food & Dining', 'usage'],
      ['Snacks', 'usage'],
    ])
    expect(must(plan.tags[1]).parentId).toBe(must(plan.tags[0]).id)
  })

  it('makes a new tag type when no household type or tag matches', () => {
    const plan = planTemplateAdd(
      small,
      empty,
      { itemKeys: ['rice'], vendorKeys: [], language: 'tw' },
      counter(),
    )
    expect(plan.tagTypes.map((t) => t.name).sort()).toEqual([
      '保存方式',
      '類別',
    ])
    // The mirror is the language asked for; both names are kept
    expect(must(plan.items[0]).name).toBe('米')
    expect(must(plan.items[0]).names).toEqual({ en: 'Rice', tw: '米' })
  })

  it('skips a picked item the household has already', () => {
    const household: HouseholdCatalog = {
      ...empty,
      items: [{ id: 'mine', names: { tw: '米' } }],
    }
    const plan = planTemplateAdd(
      small,
      household,
      { itemKeys: ['rice', 'crackers'], vendorKeys: [], language: 'en' },
      counter(),
    )
    expect(plan.skippedItemKeys).toEqual(['rice'])
    expect(plan.items.map((i) => i.key)).toEqual(['crackers'])
  })

  it('gives template links to a matched store with no links, and keeps the links of one that has them', () => {
    // Given "px mart" with no links and "Costco" with the household's own link
    const household: HouseholdCatalog = {
      ...empty,
      vendors: [
        { id: 'v-px', names: { en: 'px mart' }, links: [] },
        {
          id: 'v-costco',
          names: { en: 'Costco' },
          links: [{ url: 'https://example.com/costco', kind: 'website' }],
        },
      ],
    }
    const plan = planTemplateAdd(
      small,
      household,
      { itemKeys: [], vendorKeys: ['px-mart', 'costco'], language: 'en' },
      counter(),
    )
    expect(plan.vendors).toEqual([])
    expect(plan.vendorLinks).toEqual([
      {
        id: 'v-px',
        names: { en: 'px mart' },
        links: [{ url: 'https://www.pxmart.com.tw', kind: 'website' }],
      },
    ])
    expect(plan.matchedVendors.map((m) => m.id)).toEqual(['v-px', 'v-costco'])
  })

  it('links an item to the picked stores of its kind, and to its picked fixed stores', () => {
    // A food item with a drugstore as its fixed store: food never links a
    // drugstore by kind, so POYA can only come from the fixed store
    const crackersAtPoya: TemplateItem = {
      key: 'crackers-at-poya',
      names: { en: 'Rice Crackers', tw: '米果' },
      tagKeys: [],
      shopping: 'food',
      fixedVendorKeys: ['poya'],
      targetUnit: 'package',
      consumeAmount: 1,
    }
    const plan = planTemplateAdd(
      { ...small, templateItems: [...items, crackersAtPoya] },
      empty,
      {
        itemKeys: ['rice', 'toothpaste', 'crackers-at-poya'],
        vendorKeys: ['px-mart', 'poya', 'costco'],
        language: 'en',
      },
      counter(),
    )
    const idOf = (en: string) =>
      must(plan.vendors.find((v) => v.names.en === en)).id
    const byKey = (key: string) => must(plan.items.find((i) => i.key === key))
    // Food: supermarket and warehouse, not the drugstore
    expect(byKey('rice').vendorIds).toEqual([idOf('PX Mart'), idOf('Costco')])
    // Food with a fixed drugstore: the kind's stores and POYA
    expect([...byKey('crackers-at-poya').vendorIds].sort()).toEqual(
      [idOf('PX Mart'), idOf('POYA'), idOf('Costco')].sort(),
    )
    // Personal care: the drugstore, the supermarket and the warehouse store
    // (owner review of #698, 2026-12-21)
    expect([...byKey('toothpaste').vendorIds].sort()).toEqual(
      [idOf('PX Mart'), idOf('POYA'), idOf('Costco')].sort(),
    )
  })

  // Owner review of #697 (2026-12-19): drugstores (POYA, COSMED) and
  // warehouse stores (Costco) sell household goods too
  it('links a household item to the picked supermarket, drugstore and warehouse store', () => {
    const dishSoap: TemplateItem = {
      key: 'dish-soap',
      names: { en: 'Dish Soap', tw: '洗碗精' },
      tagKeys: [],
      shopping: 'household',
      targetUnit: 'package',
      consumeAmount: 1,
    }
    const plan = planTemplateAdd(
      { ...small, templateItems: [...items, dishSoap] },
      empty,
      {
        itemKeys: ['dish-soap'],
        vendorKeys: ['px-mart', 'poya', 'costco'],
        language: 'en',
      },
      counter(),
    )
    const idOf = (en: string) =>
      must(plan.vendors.find((v) => v.names.en === en)).id
    const soap = must(plan.items.find((i) => i.key === 'dish-soap'))
    expect(soap.vendorIds).toEqual([
      idOf('PX Mart'),
      idOf('POYA'),
      idOf('Costco'),
    ])
  })

  // The whole kind-to-store table, so a change to one kind cannot move
  // another kind's stores without this test failing
  it('keeps the store kinds of every item kind', () => {
    expect(SHOPPING_STORE_KINDS).toEqual({
      food: ['supermarket', 'hypermarket', 'warehouse'],
      'personal-care': [
        'drugstore',
        'pharmacy',
        'supermarket',
        'hypermarket',
        'warehouse',
      ],
      household: [
        'supermarket',
        'hypermarket',
        'home-goods',
        'drugstore',
        'pharmacy',
        'warehouse',
      ],
      'ready-meal': ['convenience'],
      bread: ['bakery', 'supermarket'],
      outdoor: ['sports-outdoor', 'home-goods', 'hypermarket'],
      worship: ['supermarket', 'hypermarket'],
      pet: ['pet', 'supermarket', 'hypermarket', 'warehouse'],
      baby: [
        'baby',
        'drugstore',
        'pharmacy',
        'supermarket',
        'hypermarket',
        'warehouse',
      ],
      medicine: ['pharmacy'],
      'otc-medicine': [
        'pharmacy',
        'drugstore',
        'supermarket',
        'hypermarket',
        'convenience',
      ],
      'special-food': ['pharmacy', 'drugstore'],
      'no-store': [],
      stationery: [
        'bookstore',
        'supermarket',
        'hypermarket',
        'home-goods',
        'drugstore',
        'warehouse',
      ],
      hardware: ['hardware', 'home-goods', 'hypermarket'],
      electrical: [
        'supermarket',
        'hypermarket',
        'home-goods',
        'drugstore',
        'pharmacy',
        'warehouse',
        'hardware',
      ],
    })
  })

  it('uses the oldest of several matching stores, and says so', () => {
    const household: HouseholdCatalog = {
      ...empty,
      vendors: [
        {
          id: 'new',
          names: { en: 'PX Mart' },
          createdAt: new Date(2026, 5, 1),
        },
        {
          id: 'old',
          names: { tw: '全聯福利中心' },
          createdAt: new Date(2025, 0, 1),
        },
      ],
    }
    const plan = planTemplateAdd(
      small,
      household,
      { itemKeys: [], vendorKeys: ['px-mart'], language: 'en' },
      counter(),
    )
    expect(plan.matchedVendors.map((m) => m.id)).toEqual(['old'])
    expect(plan.severalMatches).toEqual([{ en: 'PX Mart', tw: '全聯福利中心' }])
  })

  it('plans no stock without a location, and zero stock at the location given', () => {
    const input = {
      itemKeys: ['rice'],
      vendorKeys: [],
      language: 'en' as const,
    }
    expect(planTemplateAdd(small, empty, input, counter()).stocks).toEqual([])

    const plan = planTemplateAdd(
      small,
      empty,
      { ...input, stockAt: 'garage' },
      counter(),
    )
    expect(plan.stocks).toHaveLength(1)
    expect(must(plan.stocks[0])).toMatchObject({
      itemId: must(plan.items[0]).id,
      locationId: 'garage',
      packedQuantity: 0,
      unpackedQuantity: 0,
      targetQuantity: 1,
      refillThreshold: 0,
      isActive: true,
    })
  })
})

// The real template and real Dexie: what the local path writes
async function householdNow(): Promise<HouseholdCatalog> {
  return {
    items: await getAllItems(),
    tags: await getAllTags(),
    tagTypes: await getAllTagTypes(),
    vendors: await getVendors(),
  }
}

async function addLocal(input: {
  itemKeys: string[]
  vendorKeys: string[]
  stockAt?: string
}) {
  const plan = planTemplateAdd(template, await householdNow(), {
    ...input,
    language: 'en',
  })
  await runTemplatePlanLocal(plan, input.stockAt ?? DEFAULT_LOCATION_ID)
  return plan
}

describe('runTemplatePlanLocal', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tagTypes.clear()
    await db.tags.clear()
    await db.vendors.clear()
    await db.shoppingCarts.clear()
  })

  it('user can add from the template twice and gets no second row', async () => {
    // Given the user added rice, milk and two stores once
    const input = {
      itemKeys: ['rice', 'milk'],
      vendorKeys: ['px-mart', 'costco'],
    }
    await addLocal(input)
    const first = await householdNow()

    // When the same add runs again
    const second = await addLocal(input)

    // Then nothing new is written
    expect(second.items).toEqual([])
    expect(second.tags).toEqual([])
    expect(second.vendors).toEqual([])
    const after = await householdNow()
    expect(after.items).toHaveLength(first.items.length)
    expect(after.tags).toHaveLength(first.tags.length)
    expect(after.tagTypes).toHaveLength(first.tagTypes.length)
    expect(after.vendors).toHaveLength(2)
  })

  it('user gets the template description of a general entry, in the app language', async () => {
    // Given canned food, a general entry with a description, and rice
    await addLocal({ itemKeys: ['canned-food', 'rice'], vendorKeys: [] })

    // Then canned food has the EN description, and rice has none
    const rows = await getAllItems()
    const canned = must(rows.find((item) => item.name === 'Canned Food'))
    expect(canned.description).toMatch(/^Replace this with the canned food/)
    const rice = must(rows.find((item) => item.name === 'Rice'))
    expect(rice.description).toBeUndefined()

    // And a TW plan carries the TW text
    const plan = planTemplateAdd(template, empty, {
      itemKeys: ['canned-food'],
      vendorKeys: [],
      language: 'tw',
    })
    expect(must(plan.items[0]).description).toMatch(/^換成你常買的罐頭/)
  })

  it('user can add items to the catalog only, with no stock row', async () => {
    await addLocal({ itemKeys: ['rice'], vendorKeys: [] })
    expect(await getAllItems()).toHaveLength(1)
    expect(await db.itemStocks.count()).toBe(0)
  })

  it('user can stock the new items at the chosen location, with quantity 0', async () => {
    // Given a second location, so a row at the default one would show
    const garage = await createLocation('Garage')

    // When the user adds rice with the box on for the Garage
    await addLocal({ itemKeys: ['rice'], vendorKeys: [], stockAt: garage.id })

    // Then one row, at the Garage, with nothing on hand
    const rows = await db.itemStocks.toArray()
    expect(rows).toHaveLength(1)
    expect(must(rows[0])).toMatchObject({
      locationId: garage.id,
      packedQuantity: 0,
      unpackedQuantity: 0,
      targetQuantity: 3000, // one bag of 3000 g (D25)
      refillThreshold: 0,
      isActive: true,
    })
  })

  it('user sees template links on an existing store that had none, and the same links on a store that had some', async () => {
    // Given the household's "PX Mart" with no links, and its "Costco" with one
    const px = await createVendor({ names: { en: 'PX Mart' } })
    const costco = await createVendor({ names: { en: 'Costco' } }, 'local', {
      links: [{ url: 'https://example.com/my-costco', kind: 'website' }],
    })

    // When the user adds from the template with both stores picked
    await addLocal({ itemKeys: ['rice'], vendorKeys: ['px-mart', 'costco'] })

    // Then PX Mart has the template links, Costco keeps its own
    const after = await getVendors()
    expect(after).toHaveLength(2)
    const pxAfter = must(after.find((v) => v.id === px.id))
    const pxTemplate = must(
      template.templateVendors.find((v) => v.key === 'px-mart'),
    )
    expect(pxAfter.links?.map((l) => l.url)).toEqual(
      pxTemplate.links.map((l) => l.url),
    )
    expect(
      must(after.find((v) => v.id === costco.id)).links?.map((l) => l.url),
    ).toEqual(['https://example.com/my-costco'])
    // And rice is linked to both (food: supermarket and warehouse)
    const [rice] = await getAllItems()
    expect(must(rice).vendorIds?.sort()).toEqual([px.id, costco.id].sort())
  })

  it('user gets new tags under the household tag type of a matched parent', async () => {
    // Given the household's own "Food & Dining" tag, under its type "Usage"
    const usage = await createTagType({ names: { en: 'Usage' } })
    const food = await createTag({
      names: { en: 'food & dining' },
      typeId: usage.id,
    })

    // When the user adds rice (tags Room Temperature and Grains)
    await addLocal({ itemKeys: ['rice'], vendorKeys: [] })

    // Then Grains is made under the household's Food & Dining, in "Usage"
    const grains = must(
      (await getAllTags()).find((tag) => tag.names?.en === 'Grains'),
    )
    expect(grains.parentId).toBe(food.id)
    expect(grains.typeId).toBe(usage.id)
  })
})

// Emergency packs (plan PR T4, task T4.2): the location is made first, and
// every picked item is stocked there, the household's own ones too
describe('runTemplatePlanLocal with an emergency pack', () => {
  const goBag: PackSettings = {
    pack: 'go-bag',
    people: 1,
    days: 7,
    care: [],
    bottleLitres: 2,
  }

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tagTypes.clear()
    await db.tags.clear()
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
  })

  async function runPack(
    packAt: string | undefined,
    name?: string,
    parentId?: string,
  ) {
    const plan = planTemplateAdd(template, await householdNow(), {
      itemKeys: [],
      packItemKeys: ['drinking-water-small', 'flashlight'],
      vendorKeys: [],
      packAt,
      ...(name !== undefined ? { newLocationName: name } : {}),
      ...(parentId !== undefined
        ? { newLocationParentId: parentId, newLocationParentName: 'Home' }
        : {}),
      pack: goBag,
      language: 'en',
    })
    const created: string[] = []
    await runTemplatePlanLocal(plan, DEFAULT_LOCATION_ID, {
      onLocationCreated: (id) => created.push(id),
    })
    return { plan, created }
  }

  it('user can add a go bag: a new location, every stock row at it, none at the active location', async () => {
    // Given the household has a flashlight, stocked at My Home only
    const flashlight = await createItem(
      {
        names: { en: 'Flashlight' },
        tagIds: [],
        targetQuantity: 2,
        refillThreshold: 1,
      },
      DEFAULT_LOCATION_ID,
    )
    const homeRowsBefore = await db.itemStocks
      .where('locationId')
      .equals(DEFAULT_LOCATION_ID)
      .toArray()

    // When the user runs the go bag pack into a new location, "Go bag"
    const { created } = await runPack(undefined, 'Go bag')

    // Then "Go bag" exists, and the callback named it
    const bag = must((await getLocations()).find((l) => l.name === 'Go bag'))
    expect(created).toEqual([bag.id])
    // Every new stock row is at the go bag: water (new) and the household's
    // own flashlight
    const bagRows = await db.itemStocks
      .where('locationId')
      .equals(bag.id)
      .toArray()
    expect(bagRows).toHaveLength(2)
    expect(bagRows.map((row) => row.itemId)).toContain(flashlight.id)
    // My Home is not touched
    expect(
      await db.itemStocks
        .where('locationId')
        .equals(DEFAULT_LOCATION_ID)
        .toArray(),
    ).toEqual(homeRowsBefore)
    // The pack targets: water 2 × 600 mL, refill the same; one flashlight
    const water = must(
      (await getAllItems()).find(
        (item) => item.name === 'Bottled Water (Small)',
      ),
    )
    expect(must(bagRows.find((row) => row.itemId === water.id))).toMatchObject({
      targetQuantity: 1200,
      refillThreshold: 1200,
      packedQuantity: 0,
      unpackedQuantity: 0,
      isActive: true,
    })
    expect(
      must(bagRows.find((row) => row.itemId === flashlight.id)),
    ).toMatchObject({ targetQuantity: 1, refillThreshold: 1 })
  })

  it('user can run the go bag pack again with the same name, and gets no second location or row', async () => {
    // Given a first run into "Go bag"
    await runPack(undefined, 'Go bag')
    const locationsBefore = await getLocations()
    const rowsBefore = await db.itemStocks.count()

    // When the page finds the location by name and runs again
    const target = packLocationTarget(
      'go bag',
      locationsBefore.map((l) => ({ id: l.id, name: l.name, canStock: true })),
    )
    expect(target.kind).toBe('existing')
    const { created } = await runPack(
      target.kind === 'existing' ? target.id : undefined,
    )

    // Then no location and no stock row was added
    expect(created).toEqual([])
    expect(await getLocations()).toHaveLength(locationsBefore.length)
    expect(await db.itemStocks.count()).toBe(rowsBefore)
  })

  it('user gets the three warning switches on a location the pack makes, with 180 days', async () => {
    // When the user runs the go bag pack into a new location
    await runPack(undefined, 'Go bag')

    // Then the new location has all three switches on (decision N9)
    const bag = must((await getLocations()).find((l) => l.name === 'Go bag'))
    expect(bag).toMatchObject({
      warnExpiring: true,
      warnNotChecked: true,
      notCheckedDays: 180,
      warnLowStock: true,
    })
    // And My Home, which the pack did not make, keeps its switches off
    const home = must(
      (await getLocations()).find((l) => l.id === DEFAULT_LOCATION_ID),
    )
    expect(home.warnExpiring ?? false).toBe(false)
  })

  it('user can add a go bag as a new sub-location inside a location', async () => {
    // Given a location "Car"
    const car = await createLocation('Car')

    // When the user runs the go bag pack into a new sub-location of Car
    const { created } = await runPack(undefined, 'Go bag', car.id)

    // Then "Go bag" is inside Car, with the switches on, and the stock is there
    const bag = must((await getLocations()).find((l) => l.name === 'Go bag'))
    expect(created).toEqual([bag.id])
    expect(bag.parentId).toBe(car.id)
    expect(bag.warnLowStock).toBe(true)
    expect(await db.itemStocks.where('locationId').equals(bag.id).count()).toBe(
      2,
    )
    expect(await db.itemStocks.where('locationId').equals(car.id).count()).toBe(
      0,
    )
  })

  it('a location the pack only reuses keeps its own switches', async () => {
    // Given a location "Go bag" the household made, switches off
    const bag = await createLocation('Go bag')

    // When the pack stocks there
    await runPack(bag.id)

    // Then its switches stay off
    const after = must((await getLocations()).find((l) => l.id === bag.id))
    expect(after.warnExpiring ?? false).toBe(false)
    expect(after.warnNotChecked ?? false).toBe(false)
  })
})

describe('planTemplateAdd with an emergency pack', () => {
  const homePack: PackSettings = {
    pack: 'home-stockpile',
    people: 2,
    days: 7,
    care: [],
    bottleLitres: 1.5,
  }

  it('gives the new home water row the bottle size of the pack settings', () => {
    const plan = planTemplateAdd(
      template,
      empty,
      {
        itemKeys: [],
        packItemKeys: ['drinking-water-large'],
        vendorKeys: [],
        packAt: 'pantry',
        pack: homePack,
        language: 'en',
      },
      counter(),
    )
    expect(must(plan.items[0]).amountPerPackage).toBe(1.5)
    // 3 L × 7 days × 2 people = 42 L = 28 bottles of 1.5 L
    expect(must(plan.stocks[0]).targetQuantity).toBe(42)
  })

  it('does not stock a household item again where it is stocked already', () => {
    const household: HouseholdCatalog = {
      ...empty,
      items: [
        { id: 'my-flashlight', names: { en: 'Flashlight' } },
        { id: 'my-whistle', names: { en: 'Whistle' } },
      ],
    }
    const plan = planTemplateAdd(
      template,
      household,
      {
        itemKeys: [],
        packItemKeys: ['flashlight', 'whistle'],
        vendorKeys: [],
        packAt: 'pantry',
        pack: homePack,
        alreadyStocked: new Set(['my-flashlight']),
        language: 'en',
      },
      counter(),
    )
    expect(plan.items).toEqual([])
    expect(plan.stocks.map((stock) => stock.itemId)).toEqual(['my-whistle'])
    expect(must(plan.stocks[0]).existingItem).toBe(true)
  })
})

// Owner review round 3 (2026-12-25): a pack's rows are picked like items,
// and the normal picks are not replaced by a pack
describe('planTemplateAdd with pack picks and normal picks', () => {
  const goBag: PackSettings = {
    pack: 'go-bag',
    people: 2,
    days: 7,
    care: [],
    bottleLitres: 2,
  }

  it('does not stock a pack row the user unticked', () => {
    const plan = planTemplateAdd(
      template,
      empty,
      {
        itemKeys: [],
        // The whistle is a go bag row, but it is not ticked
        packItemKeys: ['drinking-water-small', 'flashlight'],
        vendorKeys: [],
        newLocationName: 'Go bag',
        pack: goBag,
        language: 'en',
      },
      counter(),
    )
    expect(plan.items.map((item) => item.key).sort()).toEqual([
      'drinking-water-small',
      'flashlight',
    ])
    expect(plan.stocks.map((stock) => stock.key).sort()).toEqual([
      'drinking-water-small',
      'flashlight',
    ])
    expect(
      plan.stocks.every((stock) => stock.locationId === NEW_LOCATION_ID),
    ).toBe(true)
  })

  it('stocks a normal pick at the active location and a pack row at the pack location', () => {
    const plan = planTemplateAdd(
      template,
      empty,
      {
        itemKeys: ['rice'],
        packItemKeys: ['drinking-water-small'],
        vendorKeys: [],
        stockAt: 'pantry',
        newLocationName: 'Go bag',
        pack: goBag,
        language: 'en',
      },
      counter(),
    )
    const where = Object.fromEntries(
      plan.stocks.map((stock) => [stock.key, stock.locationId]),
    )
    expect(where).toEqual({
      rice: 'pantry',
      'drinking-water-small': NEW_LOCATION_ID,
    })
    // The normal pick has one package, no pack target
    const rice = must(plan.stocks.find((stock) => stock.key === 'rice'))
    expect(rice.inPack).toBe(false)
    expect(rice.packTarget).toBeUndefined()
  })

  it('writes one row when a normal pick and a pack row are the same item at the same place', () => {
    const plan = planTemplateAdd(
      template,
      empty,
      {
        itemKeys: ['flashlight'],
        packItemKeys: ['flashlight'],
        vendorKeys: [],
        stockAt: 'pantry',
        packAt: 'pantry',
        pack: { ...goBag, pack: 'home-stockpile' },
        language: 'en',
      },
      counter(),
    )
    expect(plan.items).toHaveLength(1)
    expect(plan.stocks).toHaveLength(1)
    expect(must(plan.stocks[0]).inPack).toBe(true)
  })
})

describe('runTemplatePlanLocal with pack picks and normal picks', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
  })

  it('user can add a normal pick and a go bag: each is stocked at its own place', async () => {
    // Given the user picked rice in Items (stock box on, at My Home), and
    // the go bag with only its water ticked
    const plan = planTemplateAdd(template, await householdNow(), {
      itemKeys: ['rice'],
      packItemKeys: ['drinking-water-small'],
      vendorKeys: [],
      stockAt: DEFAULT_LOCATION_ID,
      newLocationName: 'Go bag',
      pack: {
        pack: 'go-bag',
        people: 1,
        days: 7,
        care: [],
        bottleLitres: 2,
      },
      language: 'en',
    })

    // When the plan runs
    await runTemplatePlanLocal(plan, DEFAULT_LOCATION_ID)

    // Then rice is stocked at My Home only, and the water at the go bag only
    const bag = must((await getLocations()).find((l) => l.name === 'Go bag'))
    const items = await getAllItems()
    const rice = must(items.find((item) => item.name === 'Rice'))
    const water = must(
      items.find((item) => item.name === 'Bottled Water (Small)'),
    )
    const placesOf = async (itemId: string) =>
      (await db.itemStocks.where('itemId').equals(itemId).toArray()).map(
        (row) => row.locationId,
      )
    expect(await placesOf(rice.id)).toEqual([DEFAULT_LOCATION_ID])
    expect(await placesOf(water.id)).toEqual([bag.id])
  })
})
