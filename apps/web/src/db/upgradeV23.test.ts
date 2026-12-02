import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from './index'

// Exercises the real v22 → v23 upgrade (catalog names in two languages, plan
// task W.2): a database is created at version 22, seeded with rows that have
// only the old `name` / unit fields, closed, then reopened through the app's
// `db` (version 23 or later) so Dexie runs the upgrade.
//
// What lets each test fail:
// - "Milk" as a TAG and as a RECIPE and SHELF name. "Milk" is a template
//   ITEM name, so a fill with the wrong list (or any fill on recipes and
//   shelves) would give these rows a TW name.
// - A row that ALREADY has `names: { en: 'X' }` and `name: 'Y'`. Without the
//   "only when missing" check it would become `{ en: 'Y' }`.
// - Units `bottle` (EN to TW fills), `顆` (TW to EN fills "piece") and
//   `piece` (14 TW rows share it, so no TW name). With `unitsEnToTw` alone,
//   `顆` gets no EN name.

const V22_STORES = {
  items: 'id, name, createdAt, updatedAt',
  itemStocks: 'id, itemId, locationId, [itemId+locationId], updatedAt',
  tags: 'id, typeId, parentId, createdAt',
  tagTypes: 'id, name',
  inventoryLogs: 'id, itemId, locationId, occurredAt, createdAt',
  shoppingCarts: 'id',
  cartItems: 'id, cartId, itemId, &[cartId+itemId]',
  vendors: 'id, name',
  recipes: 'id, name, lastCookedAt',
  shelves: 'id, name, type, order',
  locations: 'id, order, name',
}

const NOW = new Date('2026-11-01T00:00:00.000Z')

function itemRow(id: string, extra: Record<string, unknown>) {
  return {
    id,
    name: id,
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    consumable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  }
}

async function seedV22Database(): Promise<void> {
  const v22 = new Dexie('Player1Inventory')
  v22.version(22).stores(V22_STORES)
  await v22.open()
  await v22.table('items').bulkPut([
    itemRow('milk', { name: 'Milk' }),
    itemRow('niunai', { name: '牛奶' }),
    // U+3000 (the full-width space) at the end, and other case
    itemRow('niunai-space', { name: '牛奶　' }),
    itemRow('milk-upper', { name: 'MILK' }),
    itemRow('organic', { name: 'Organic Milk' }),
    itemRow('blank', { name: '  ' }),
    itemRow('has-names', {
      name: 'Y',
      names: { en: 'X' },
      packageUnit: 'bottle',
      packageUnitNames: { tw: '包' },
    }),
    itemRow('unit-bottle', { packageUnit: 'bottle', measurementUnit: '顆' }),
    itemRow('unit-piece', { packageUnit: 'piece', measurementUnit: '' }),
    itemRow('unit-none', {}),
  ])
  await v22.table('tags').bulkPut([
    { id: 'tag-frozen', name: 'Frozen', typeId: 'type-cat' },
    { id: 'tag-milk', name: 'Milk', typeId: 'type-cat' },
  ])
  await v22
    .table('tagTypes')
    .bulkPut([{ id: 'type-cat', name: '類別', color: 'blue' }])
  await v22.table('vendors').bulkPut([
    { id: 'vendor-ikea', name: 'IKEA', createdAt: NOW },
    { id: 'vendor-milk', name: 'Milk', createdAt: NOW },
  ])
  await v22.table('recipes').bulkPut([
    { id: 'recipe-toast', name: 'Toast', items: [], createdAt: NOW },
    { id: 'recipe-milk', name: 'Milk', items: [], createdAt: NOW },
  ])
  await v22
    .table('shelves')
    .bulkPut([
      { id: 'shelf-niunai', name: '牛奶', type: 'selection', order: 0 },
    ])
  v22.close()
}

async function stored(
  table: string,
  id: string,
): Promise<Record<string, unknown> | undefined> {
  return (await db.table(table).get(id)) as Record<string, unknown> | undefined
}

describe('v22 → v23 upgrade (catalog names)', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
    await seedV22Database()
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('user’s template item names get the other language', async () => {
    // When the app opens the version-22 database
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(23)

    // Then a whole template name gets its second language
    expect((await stored('items', 'milk'))?.names).toEqual({
      en: 'Milk',
      tw: '牛奶',
    })
    expect((await stored('items', 'niunai'))?.names).toEqual({
      tw: '牛奶',
      en: 'Milk',
    })
    // Trimmed (U+3000 too) and case-insensitive, like the cloud migration
    expect((await stored('items', 'niunai-space'))?.names).toEqual({
      tw: '牛奶',
      en: 'Milk',
    })
    expect((await stored('items', 'milk-upper'))?.names).toEqual({
      en: 'MILK',
      tw: '牛奶',
    })
  })

  it('user’s own names keep one language', async () => {
    await db.open()

    // Not a whole template name
    expect((await stored('items', 'organic'))?.names).toEqual({
      en: 'Organic Milk',
    })
    // A blank name gives an empty map
    expect((await stored('items', 'blank'))?.names).toEqual({})
  })

  it('each table is filled from its own template list', async () => {
    await db.open()

    expect((await stored('tags', 'tag-frozen'))?.names).toEqual({
      en: 'Frozen',
      tw: '冷凍',
    })
    // "Milk" is a template item, not a template tag or vendor
    expect((await stored('tags', 'tag-milk'))?.names).toEqual({ en: 'Milk' })
    expect((await stored('vendors', 'vendor-milk'))?.names).toEqual({
      en: 'Milk',
    })
    expect((await stored('tagTypes', 'type-cat'))?.names).toEqual({
      tw: '類別',
      en: 'Category',
    })
    // The same in both languages is still a fill (D9)
    expect((await stored('vendors', 'vendor-ikea'))?.names).toEqual({
      en: 'IKEA',
      tw: 'IKEA',
    })
  })

  it('recipes and shelves get their name sorted but no template fill', async () => {
    await db.open()

    expect((await stored('recipes', 'recipe-toast'))?.names).toEqual({
      en: 'Toast',
    })
    expect((await stored('recipes', 'recipe-milk'))?.names).toEqual({
      en: 'Milk',
    })
    expect((await stored('shelves', 'shelf-niunai'))?.names).toEqual({
      tw: '牛奶',
    })
  })

  it('a row that already has a names map keeps it', async () => {
    await db.open()

    const row = await stored('items', 'has-names')
    expect(row?.names).toEqual({ en: 'X' })
    expect(row?.packageUnitNames).toEqual({ tw: '包' })
    // The other unit map was missing, so it is filled (no unit: empty map)
    expect(row?.measurementUnitNames).toEqual({})
  })

  it('user’s units get the other language only when one template unit matches', async () => {
    await db.open()

    const bottle = await stored('items', 'unit-bottle')
    expect(bottle?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(bottle?.measurementUnitNames).toEqual({ tw: '顆', en: 'piece' })

    // "piece" is the EN name of 14 TW units, so no TW name is chosen
    const piece = await stored('items', 'unit-piece')
    expect(piece?.packageUnitNames).toEqual({ en: 'piece' })
    expect(piece?.measurementUnitNames).toEqual({})

    const none = await stored('items', 'unit-none')
    expect(none?.packageUnitNames).toEqual({})
    expect(none?.measurementUnitNames).toEqual({})
  })

  it('the upgrade changes no other field', async () => {
    await db.open()

    const row = await stored('items', 'unit-bottle')
    expect(row).toMatchObject({
      name: 'unit-bottle',
      packageUnit: 'bottle',
      measurementUnit: '顆',
      targetUnit: 'package',
      consumeAmount: 1,
    })
    expect((await stored('items', 'niunai-space'))?.name).toBe('牛奶　')
    expect((await stored('items', 'unit-none'))?.packageUnit).toBeUndefined()
  })
})

describe('a fresh database at version 23', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('opens with no catalog rows to fill', async () => {
    // A fresh database never runs the upgrade. It needs nothing from it: it
    // has no catalog rows at populate time.
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(23)
    expect(await db.items.count()).toBe(0)
    expect(await db.locations.count()).toBe(1)
  })
})
