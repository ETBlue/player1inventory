import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TagColor } from '@/types'
import { db } from './index'
import {
  getNameProposalRejections,
  type NameProposalInputLocal,
  rejectNameProposalsLocal,
  restoreNameProposalsLocal,
} from './nameProposalRejections'
import {
  createItem,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
  deleteItem,
  deleteRecipe,
  deleteShelf,
  deleteTag,
  deleteTagType,
  deleteVendor,
} from './operations'

// Rejected template name proposals in local mode (Dexie v27; catalog
// templates plan PR M2b, design 9.6). The local twins of the cloud
// `rejectNameProposals` / `restoreNameProposals`, and the cascades of the
// catalog row deletes (the cloud ON DELETE CASCADE).
//
// Fixture rule: every cascade test keeps a rejection of ANOTHER row of the
// same kind, so "deletes every rejection" fails.

async function clearAll() {
  // The Dexie v27 tests close the database
  if (!db.isOpen()) await db.open()
  await Promise.all(db.tables.map((table) => table.clear()))
}

function proposal(
  over: Partial<NameProposalInputLocal> &
    Pick<NameProposalInputLocal, 'targetId'>,
): NameProposalInputLocal {
  return { kind: 'item', field: 'names', lang: 'tw', text: '牛奶', ...over }
}

describe('Dexie v27', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })
  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('a fresh database opens with the store empty', async () => {
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(27)
    expect(await db.nameProposalRejections.count()).toBe(0)
  })

  it('a version-26 database keeps its rows and gets the store', async () => {
    // Given a database at version 26 with one item
    const old = new Dexie('Player1Inventory')
    old.version(26).stores({
      items: 'id, name, createdAt, updatedAt',
      locations: 'id, order, name',
    })
    await old.open()
    await old.table('items').add({ id: 'milk', name: 'Milk', tagIds: [] })
    old.close()

    // When the app opens it
    await db.open()

    // Then the item stays and the new store is there, empty
    expect(db.verno).toBeGreaterThanOrEqual(27)
    expect(await db.items.get('milk')).toBeDefined()
    expect(await db.nameProposalRejections.count()).toBe(0)
  })

  it('the same row, field, language and text is stored once', async () => {
    await db.open()
    const row = {
      kind: 'item' as const,
      targetId: 'milk',
      field: 'names' as const,
      lang: 'tw',
      text: '牛奶',
      rejectedAt: new Date(),
    }
    await db.nameProposalRejections.add({ id: 'a', ...row })
    await expect(
      db.nameProposalRejections.add({ id: 'b', ...row }),
    ).rejects.toThrow()
  })
})

describe('rejectNameProposalsLocal', () => {
  beforeEach(clearAll)

  it('user can reject a template proposal and it is stored trimmed', async () => {
    // Given an item with an EN name only
    const milk = await createItem({ names: { en: 'Milk' }, tagIds: [] })

    // When the proposal " 牛奶 " is rejected twice
    const first = await rejectNameProposalsLocal([
      proposal({ targetId: milk.id, text: ' 牛奶 ' }),
    ])
    const second = await rejectNameProposalsLocal([
      proposal({ targetId: milk.id, text: '牛奶' }),
    ])

    // Then one row is stored, with the trimmed text
    expect(first).toBe(1)
    expect(second).toBe(0)
    const rows = await getNameProposalRejections()
    expect(
      rows.map((r) => [r.kind, r.targetId, r.field, r.lang, r.text]),
    ).toEqual([['item', milk.id, 'names', 'tw', '牛奶']])
  })

  it('another text for the same slot is its own row', async () => {
    const milk = await createItem({ names: { en: 'Milk' }, tagIds: [] })
    await rejectNameProposalsLocal([
      proposal({ targetId: milk.id, text: '牛奶' }),
      proposal({ targetId: milk.id, text: '鮮奶' }),
    ])
    expect(
      (await getNameProposalRejections()).map((r) => r.text).sort(),
    ).toEqual(['牛奶', '鮮奶'].sort())
  })

  it('skips a row that is gone, a unit field on a non-item, a blank text and an unknown language', async () => {
    const tagType = await createTagType({
      name: 'Storage',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Fridge', typeId: tagType.id })
    const added = await rejectNameProposalsLocal([
      proposal({ targetId: 'gone' }),
      proposal({ kind: 'tag', targetId: tag.id, field: 'packageUnitNames' }),
      proposal({ kind: 'tag', targetId: tag.id, text: '   ' }),
      proposal({ kind: 'tag', targetId: tag.id, lang: 'fr' }),
    ])
    expect(added).toBe(0)
    expect(await db.nameProposalRejections.count()).toBe(0)
  })
})

describe('restoreNameProposalsLocal', () => {
  beforeEach(clearAll)

  it('user can restore a rejected proposal; the other one stays', async () => {
    const milk = await createItem({ names: { en: 'Milk' }, tagIds: [] })
    await rejectNameProposalsLocal([
      proposal({ targetId: milk.id, text: '牛奶' }),
      proposal({ targetId: milk.id, text: '鮮奶' }),
    ])
    const [first] = await getNameProposalRejections()
    if (!first) throw new Error('no row')

    const restored = await restoreNameProposalsLocal([first.id, 'gone'])

    expect(restored).toBe(1)
    const left = await getNameProposalRejections()
    expect(left.map((r) => r.id)).not.toContain(first.id)
    expect(left).toHaveLength(1)
  })
})

describe('the cascades of a catalog row delete', () => {
  beforeEach(clearAll)

  async function textsLeft() {
    return (await getNameProposalRejections())
      .map((r) => `${r.kind}:${r.text}`)
      .sort()
  }

  it('deleteItem deletes the item rejections, names and units', async () => {
    const milk = await createItem({ names: { en: 'Milk' }, tagIds: [] })
    const eggs = await createItem({ names: { en: 'Eggs' }, tagIds: [] })
    await rejectNameProposalsLocal([
      proposal({ targetId: milk.id, text: '牛奶' }),
      proposal({ targetId: milk.id, field: 'packageUnitNames', text: '瓶' }),
      proposal({ targetId: eggs.id, text: '雞蛋' }),
    ])
    await deleteItem(milk.id)
    expect(await textsLeft()).toEqual(['item:雞蛋'])
  })

  it('deleteTag and deleteTagType delete their rejections', async () => {
    const storage = await createTagType({
      name: 'Storage',
      color: TagColor.blue,
    })
    const kept = await createTagType({ name: 'Diet', color: TagColor.blue })
    const fridge = await createTag({ name: 'Fridge', typeId: storage.id })
    const vegan = await createTag({ name: 'Vegan', typeId: kept.id })
    await rejectNameProposalsLocal([
      proposal({ kind: 'tagType', targetId: storage.id, text: '存放' }),
      proposal({ kind: 'tagType', targetId: kept.id, text: '飲食' }),
      proposal({ kind: 'tag', targetId: fridge.id, text: '冰箱' }),
      proposal({ kind: 'tag', targetId: vegan.id, text: '純素' }),
    ])
    // Deleting the type deletes its tags too
    await deleteTagType(storage.id)
    expect(await textsLeft()).toEqual(['tag:純素', 'tagType:飲食'])
    await deleteTag(vegan.id)
    expect(await textsLeft()).toEqual(['tagType:飲食'])
  })

  it('deleteVendor, deleteRecipe and deleteShelf delete their rejections', async () => {
    const costco = await createVendor('Costco')
    const ikea = await createVendor('IKEA')
    const toast = await createRecipe({ name: 'Toast' })
    const soup = await createRecipe({ name: 'Soup' })
    const snacks = await createShelf({
      name: 'Snacks',
      type: 'selection',
      order: 0,
    })
    const drinks = await createShelf({
      name: 'Drinks',
      type: 'selection',
      order: 1,
    })
    await rejectNameProposalsLocal([
      proposal({ kind: 'vendor', targetId: costco.id, text: '好市多' }),
      proposal({ kind: 'vendor', targetId: ikea.id, text: '宜家' }),
      proposal({ kind: 'recipe', targetId: toast.id, text: '吐司' }),
      proposal({ kind: 'recipe', targetId: soup.id, text: '湯' }),
      proposal({ kind: 'shelf', targetId: snacks.id, text: '零食' }),
      proposal({ kind: 'shelf', targetId: drinks.id, text: '飲料' }),
    ])
    await deleteVendor(costco.id)
    await deleteRecipe(toast.id)
    await deleteShelf(snacks.id)
    expect(await textsLeft()).toEqual([
      'recipe:湯',
      'shelf:飲料',
      'vendor:宜家',
    ])
  })
})
