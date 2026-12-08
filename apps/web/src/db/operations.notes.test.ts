import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cartIdFor,
  DEFAULT_LOCATION_ID,
  NoteChangedError,
  noteTargetKey,
  TagColor,
  TextTooLongError,
} from '@/types'
import { db } from './index'
import {
  addToCart,
  checkout,
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
  deleteLocation,
  deleteRecipe,
  deleteShelf,
  deleteVendor,
  getItem,
  getLocationNotes,
  setLocationNote,
  updateItem,
  updateLocation,
  updateRecipe,
  updateShelf,
  updateTag,
  updateTagType,
  updateVendor,
} from './operations'

// Descriptions and notes in local mode (notes plan task 5.2, design
// docs/global/notes/2026-12-07-notes-design.md, sections 5.3, 7.1).
//
// Fixture rule T17: every note test has a note at ANOTHER location with the
// same target, and another target at the SAME location, so "reads or deletes
// the wrong place" fails.

const HOME = DEFAULT_LOCATION_ID
const OFFICE = 'office'

async function clearAll() {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.locations.bulkPut([
    {
      id: HOME,
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    },
    {
      id: OFFICE,
      name: 'Office',
      order: 1,
      isDefault: false,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    },
  ])
}

function defined<T>(value: T | null | undefined, what: string): T {
  if (value === undefined || value === null) {
    throw new Error(`expected ${what} to be defined`)
  }
  return value
}

async function notesAt(locationId: string): Promise<Record<string, string>> {
  const notes = await getLocationNotes(locationId)
  return Object.fromEntries(notes.map((n) => [n.targetKey, n.text]))
}

describe('descriptions on the local update operations', () => {
  beforeEach(clearAll)

  it('user can save a cleaned description on each kind of row', async () => {
    // Given one row of each kind
    const tagType = await createTagType({
      name: 'Storage',
      color: TagColor.blue,
    })
    const tag = await createTag({ name: 'Fridge', typeId: tagType.id })
    const vendor = await createVendor('Costco')
    const recipe = await createRecipe({ name: 'Toast' })
    const shelf = await createShelf({
      name: 'Snacks',
      type: 'selection',
      order: 0,
    })
    const raw = '  Line one\r\nLine two \n'
    const clean = 'Line one\nLine two'

    // When each gets a description with Windows line ends and spaces
    await updateTagType(tagType.id, { description: raw })
    await updateTag(tag.id, { description: raw })
    await updateVendor(vendor.id, { description: raw })
    await updateRecipe(recipe.id, { description: raw })
    await updateShelf(shelf.id, { description: raw })
    await updateLocation(HOME, { description: raw })

    // Then each stores the cleaned text
    expect((await db.tagTypes.get(tagType.id))?.description).toBe(clean)
    expect((await db.tags.get(tag.id))?.description).toBe(clean)
    expect((await db.vendors.get(vendor.id))?.description).toBe(clean)
    expect((await db.recipes.get(recipe.id))?.description).toBe(clean)
    expect((await db.shelves.get(shelf.id))?.description).toBe(clean)
    expect((await db.locations.get(HOME))?.description).toBe(clean)
  })

  it('user can clear a description with a blank text', async () => {
    const vendor = await createVendor('Costco')
    await updateVendor(vendor.id, { description: 'Bulk store' })

    await updateVendor(vendor.id, { description: '   ' })

    const row = defined(await db.vendors.get(vendor.id), 'vendor')
    expect(Object.keys(row)).not.toContain('description')
  })

  it('an update without a description keeps the stored one', async () => {
    const vendor = await createVendor('Costco')
    await updateVendor(vendor.id, { description: 'Bulk store' })

    await updateVendor(vendor.id, { name: 'Costco Wholesale' })

    expect((await db.vendors.get(vendor.id))?.description).toBe('Bulk store')
  })

  it('a description over 1000 characters is refused', async () => {
    const vendor = await createVendor('Costco')
    await expect(
      updateVendor(vendor.id, { description: 'x'.repeat(1001) }),
    ).rejects.toBeInstanceOf(TextTooLongError)
    expect((await db.vendors.get(vendor.id))?.description).toBeUndefined()
  })

  it('user can save an item description, and an old long one is kept (D5)', async () => {
    // Given an item whose stored description is 1500 characters (an old note)
    const item = await createItem({ name: 'Milk', tagIds: [] })
    const long = 'y'.repeat(1500)
    await db.items.update(item.id, { description: long })

    // When a save sends the same long text back with another change
    await updateItem(item.id, { description: long, consumeAmount: 2 })

    // Then it is kept
    expect((await db.items.get(item.id))?.description).toBe(long)

    // And a changed text over the limit is refused
    await expect(
      updateItem(item.id, { description: 'z'.repeat(1001) }),
    ).rejects.toBeInstanceOf(TextTooLongError)

    // And a short new text saves
    await updateItem(item.id, { description: ' Whole milk ' })
    expect((await db.items.get(item.id))?.description).toBe('Whole milk')
  })

  it('a new item stores its cleaned description and no note', async () => {
    const item = await createItem({
      name: 'Milk',
      tagIds: [],
      description: ' Whole milk\r\n',
    })
    const row = defined(await db.items.get(item.id), 'item')
    expect(row.description).toBe('Whole milk')
    expect(Object.keys(row)).not.toContain('note')
  })
})

describe('location notes', () => {
  beforeEach(clearAll)

  it('user can write a note and read it back, by place', async () => {
    // Given notes at both locations (T17)
    await setLocationNote(OFFICE, { kind: 'location' }, 'Office note', null)
    await setLocationNote(HOME, { kind: 'vendor', id: 'v1' }, 'Cart note', null)

    // When the location note at Home is written
    const note = await setLocationNote(
      HOME,
      { kind: 'location' },
      '  Buy milk\r\n',
      null,
    )

    // Then it is cleaned and only Home's notes are read at Home
    expect(note?.text).toBe('Buy milk')
    expect(await notesAt(HOME)).toEqual({
      location: 'Buy milk',
      'vendor:v1': 'Cart note',
    })
    expect(await notesAt(OFFICE)).toEqual({ location: 'Office note' })
  })

  it('a stale base time is refused with NoteChangedError and writes nothing', async () => {
    // Given a note at Home, and the same target at Office
    const first = defined(
      await setLocationNote(HOME, { kind: 'location' }, 'v1', null),
      'note',
    )
    await setLocationNote(OFFICE, { kind: 'location' }, 'office', null)

    // When a write says there was no note
    await expect(
      setLocationNote(HOME, { kind: 'location' }, 'v2', null),
    ).rejects.toBeInstanceOf(NoteChangedError)
    // Or names another time
    await expect(
      setLocationNote(
        HOME,
        { kind: 'location' },
        'v2',
        new Date(first.updatedAt.getTime() - 1000),
      ),
    ).rejects.toBeInstanceOf(NoteChangedError)

    // Then the stored note is the first one
    expect(await notesAt(HOME)).toEqual({ location: 'v1' })

    // And a write with the right base time saves
    await setLocationNote(HOME, { kind: 'location' }, 'v2', first.updatedAt)
    expect(await notesAt(HOME)).toEqual({ location: 'v2' })
    expect(await notesAt(OFFICE)).toEqual({ location: 'office' })
  })

  it('a first write with a base time is refused', async () => {
    await expect(
      setLocationNote(HOME, { kind: 'location' }, 'x', new Date()),
    ).rejects.toBeInstanceOf(NoteChangedError)
  })

  it('the same text writes nothing and keeps the time', async () => {
    // Only Date is faked, so Dexie's own timers still run. The clock moves
    // between the two writes: a second write would get a later time, so the
    // test cannot pass just because both writes fell in one millisecond.
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-09T10:00:00.000Z'))
      const first = defined(
        await setLocationNote(HOME, { kind: 'location' }, 'same', null),
        'note',
      )
      vi.setSystemTime(new Date('2026-12-09T11:00:00.000Z'))
      const again = await setLocationNote(
        HOME,
        { kind: 'location' },
        ' same ',
        first.updatedAt,
      )
      expect(again?.updatedAt.toISOString()).toBe('2026-12-09T10:00:00.000Z')
      const stored = await getLocationNotes(HOME)
      expect(stored[0]?.updatedAt.toISOString()).toBe(
        '2026-12-09T10:00:00.000Z',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('user can clear a note with an empty text', async () => {
    const first = defined(
      await setLocationNote(HOME, { kind: 'location' }, 'gone soon', null),
      'note',
    )
    await setLocationNote(OFFICE, { kind: 'location' }, 'stays', null)

    const cleared = await setLocationNote(
      HOME,
      { kind: 'location' },
      '',
      first.updatedAt,
    )

    expect(cleared).toBeNull()
    expect(await notesAt(HOME)).toEqual({})
    expect(await notesAt(OFFICE)).toEqual({ location: 'stays' })
  })

  it('a note over 1000 characters is refused', async () => {
    await expect(
      setLocationNote(HOME, { kind: 'location' }, 'n'.repeat(1001), null),
    ).rejects.toBeInstanceOf(TextTooLongError)
  })

  it('the "none" groups have their own notes', async () => {
    await setLocationNote(HOME, { kind: 'vendor', id: null }, 'No vendor', null)
    await setLocationNote(HOME, { kind: 'shelf', id: null }, 'Unsorted', null)
    expect(await notesAt(HOME)).toEqual({
      'vendor:none': 'No vendor',
      'shelf:none': 'Unsorted',
    })
  })
})

describe('the local note cascades (T9)', () => {
  beforeEach(clearAll)

  async function seedNotes(ids: {
    vendor: string
    otherVendor: string
    shelf: string
    recipe: string
  }) {
    for (const loc of [HOME, OFFICE]) {
      await setLocationNote(loc, { kind: 'location' }, `${loc} loc`, null)
      for (const [kind, id] of [
        ['vendor', ids.vendor],
        ['vendor', ids.otherVendor],
        ['shelf', ids.shelf],
        ['recipe', ids.recipe],
      ] as const) {
        await setLocationNote(loc, { kind, id }, `${loc} ${kind} ${id}`, null)
      }
    }
  }

  async function keysAt(locationId: string): Promise<string[]> {
    return Object.keys(await notesAt(locationId)).sort()
  }

  async function seed() {
    const vendor = await createVendor('Costco')
    const otherVendor = await createVendor('IKEA')
    const shelf = await createShelf({
      name: 'Snacks',
      type: 'selection',
      order: 0,
    })
    const recipe = await createRecipe({ name: 'Toast' })
    const ids = {
      vendor: vendor.id,
      otherVendor: otherVendor.id,
      shelf: shelf.id,
      recipe: recipe.id,
    }
    await seedNotes(ids)
    return ids
  }

  it('deleting a vendor deletes only its notes, at every location', async () => {
    const ids = await seed()
    await deleteVendor(ids.vendor)
    const expected = [
      'location',
      noteTargetKey({ kind: 'vendor', id: ids.otherVendor }),
      noteTargetKey({ kind: 'shelf', id: ids.shelf }),
      noteTargetKey({ kind: 'recipe', id: ids.recipe }),
    ].sort()
    expect(await keysAt(HOME)).toEqual(expected)
    expect(await keysAt(OFFICE)).toEqual(expected)
  })

  it('deleting a shelf deletes only its notes', async () => {
    const ids = await seed()
    await deleteShelf(ids.shelf)
    const expected = [
      'location',
      noteTargetKey({ kind: 'vendor', id: ids.vendor }),
      noteTargetKey({ kind: 'vendor', id: ids.otherVendor }),
      noteTargetKey({ kind: 'recipe', id: ids.recipe }),
    ].sort()
    expect(await keysAt(HOME)).toEqual(expected)
    expect(await keysAt(OFFICE)).toEqual(expected)
  })

  it('deleting a recipe deletes only its notes', async () => {
    const ids = await seed()
    await deleteRecipe(ids.recipe)
    const expected = [
      'location',
      noteTargetKey({ kind: 'vendor', id: ids.vendor }),
      noteTargetKey({ kind: 'vendor', id: ids.otherVendor }),
      noteTargetKey({ kind: 'shelf', id: ids.shelf }),
    ].sort()
    expect(await keysAt(HOME)).toEqual(expected)
    expect(await keysAt(OFFICE)).toEqual(expected)
  })

  // T9: the notes and the row go in ONE transaction. A row delete that fails
  // must leave the notes in place.
  it('a vendor delete that fails keeps the vendor notes', async () => {
    const ids = await seed()
    const before = await keysAt(HOME)
    const spy = vi
      .spyOn(db.vendors, 'delete')
      .mockImplementation(() => Dexie.Promise.reject(new Error('disk full')))
    try {
      await expect(deleteVendor(ids.vendor)).rejects.toThrow('disk full')
    } finally {
      spy.mockRestore()
    }
    expect(await keysAt(HOME)).toEqual(before)
  })

  it('a shelf delete that fails keeps the shelf notes', async () => {
    const ids = await seed()
    const before = await keysAt(OFFICE)
    const spy = vi
      .spyOn(db.shelves, 'delete')
      .mockImplementation(() => Dexie.Promise.reject(new Error('disk full')))
    try {
      await expect(deleteShelf(ids.shelf)).rejects.toThrow('disk full')
    } finally {
      spy.mockRestore()
    }
    expect(await keysAt(OFFICE)).toEqual(before)
  })

  it('deleting a location deletes only its notes', async () => {
    const ids = await seed()
    const extra = await createLocation('Garage')
    await setLocationNote(extra.id, { kind: 'location' }, 'garage', null)

    await deleteLocation(extra.id)

    expect(await keysAt(extra.id)).toEqual([])
    expect((await keysAt(HOME)).length).toBe(5)
    expect((await keysAt(OFFICE)).length).toBe(5)
    void ids
  })
})

describe('checkout can clear the cart note (L11)', () => {
  beforeEach(clearAll)

  async function seedCart() {
    const vendor = await createVendor('Costco')
    const item = await createItem({ name: 'Milk', tagIds: [] })
    const cartId = cartIdFor(HOME, vendor.id)
    await addToCart(cartId, item.id, 1)
    const target = { kind: 'vendor' as const, id: vendor.id }
    const note = defined(
      await setLocationNote(HOME, target, 'Use the coupon', null),
      'note',
    )
    // T17: the same vendor's note at Office, and the location note at Home
    await setLocationNote(OFFICE, target, 'Office cart', null)
    await setLocationNote(HOME, { kind: 'location' }, 'Home', null)
    return { cartId, note, key: noteTargetKey(target) }
  }

  it('user can clear the cart note at checkout', async () => {
    const { cartId, note, key } = await seedCart()

    await checkout(cartId, undefined, { clearNoteUpdatedAt: note.updatedAt })

    expect(await notesAt(HOME)).toEqual({ location: 'Home' })
    expect(await notesAt(OFFICE)).toEqual({ [key]: 'Office cart' })
  })

  it('a note changed after the dialog opened is kept', async () => {
    const { cartId, note, key } = await seedCart()

    await checkout(cartId, undefined, {
      clearNoteUpdatedAt: new Date(note.updatedAt.getTime() - 1000),
    })

    expect((await notesAt(HOME))[key]).toBe('Use the coupon')
  })

  it('a checkout without the option keeps the note', async () => {
    const { cartId, key } = await seedCart()

    await checkout(cartId)

    expect((await notesAt(HOME))[key]).toBe('Use the coupon')
  })
})

describe('reads fill an item description from an old note (T8)', () => {
  beforeEach(clearAll)

  it('user sees an old seeded note as the item description', async () => {
    // Given an item row written with only `note` (an E2E seed, an old backup)
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await db.table('items').update(item.id, { note: 'old note' })

    // When the item is read
    const read = defined(await getItem(item.id), 'item')

    // Then the note reads as the description
    expect(read.description).toBe('old note')
    expect(Object.keys(read)).not.toContain('note')
  })
})
