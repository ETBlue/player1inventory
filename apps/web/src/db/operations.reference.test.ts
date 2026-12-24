import { beforeEach, describe, expect, it } from 'vitest'
import { ReferenceWriteError } from '@/lib/referenceWrites'
import {
  BUILT_IN_REFERENCE,
  LinksInvalidError,
  TagColor,
  TextTooLongError,
} from '@/types'
import { db } from './index'
import { createItem, createTag, createTagType, deleteItem } from './operations'
import {
  convertTagsToNutrients,
  createEffect,
  createNutrient,
  deleteEffect,
  deleteNutrient,
  getItemNutrients,
  getLocalReference,
  keepReferenceOverride,
  removeNutrientEffect,
  replaceItemNutrients,
  restoreReference,
  setItemNutrients,
  setNutrientEffect,
  setReferenceOverride,
  updateEffect,
  updateNutrient,
} from './referenceOperations'

// Nutrients and effects in local mode (catalog templates plan PR N2, tasks
// N2.1 and N2.2). The test names follow the server tests of plan PR N1c
// (reference-override.resolver.test.ts, nutrient-own.resolver.test.ts,
// merge-nutrients.resolver.test.ts) where the rule is the same. Local mode
// has one person, so the role cases (FORBIDDEN) have no twin here.

const builtInRev = (
  kind: 'nutrient' | 'effect' | 'nutrientEffect',
  key: string,
) => {
  const rows =
    kind === 'nutrient'
      ? BUILT_IN_REFERENCE.nutrients
      : kind === 'effect'
        ? BUILT_IN_REFERENCE.effects
        : BUILT_IN_REFERENCE.nutrientEffects
  const row = rows.find((r) => r.key === key)
  if (!row) throw new Error(`no built-in ${kind} ${key}`)
  return row
}

async function clearAll() {
  await Promise.all(db.tables.map((table) => table.clear()))
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (err) {
    return err
  }
  throw new Error('expected a rejection')
}

beforeEach(clearAll)

describe('setReferenceOverride (local)', () => {
  it('user can make a household version: only the replaced field is stored, against the built-in rev', async () => {
    // Given the built-in nutrient omega-3
    const shipped = BUILT_IN_REFERENCE.nutrients.find(
      (n) => n.key === 'omega-3',
    )
    if (!shipped) throw new Error('no built-in omega-3')

    // When the person replaces only the description, and sends the built-in
    // links back unchanged
    await setReferenceOverride('nutrient', 'omega-3', {
      description: '  Our own text  ',
      links: shipped.links,
    })

    // Then one row holds only the description, at the built-in rev
    const rows = await db.referenceOverrides.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.data).toStrictEqual({ description: 'Our own text' })
    expect(rows[0]?.baseRev).toBe(shipped.rev)
    // And the merge shows the household version in force
    const reference = await getLocalReference()
    const row = reference.nutrients.find((n) => n.ref === 'b:omega-3')
    expect(row?.origin).toBe('household')
    expect(row?.description).toBe('Our own text')
    expect(row?.names).toEqual(shipped.names)
  })

  it('user can edit a household version: the same row, and its baseRev stays', async () => {
    // Given a version made against an older rev
    await setReferenceOverride('nutrient', 'omega-3', { description: 'One' })
    const first = await db.referenceOverrides.toArray()
    await db.referenceOverrides.update(first[0]?.id ?? '', { baseRev: 0 })

    // When it is edited
    await setReferenceOverride('nutrient', 'omega-3', {
      names: { en: 'Fish fats' },
    })

    // Then it is the same row, the old baseRev, and the whole new version
    const rows = await db.referenceOverrides.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.id).toBe(first[0]?.id)
    expect(rows[0]?.baseRev).toBe(0)
    expect(rows[0]?.data).toStrictEqual({ names: { en: 'Fish fats' } })
    const reference = await getLocalReference()
    expect(
      reference.nutrients.find((n) => n.ref === 'b:omega-3')
        ?.builtInChangedSince,
    ).toBe(true)
  })

  it('user can hide a built-in link for the household', async () => {
    const key = 'epa-dha>inflammation'
    await setReferenceOverride('nutrientEffect', key, { hidden: true })

    const reference = await getLocalReference()
    const link = reference.nutrientEffects.find((l) => l.ref === `b:${key}`)
    expect(link?.hidden).toBe(true)
    expect(link?.evidence).toBe('household')
  })

  it('refuses an unknown key, and a field the kind cannot replace', async () => {
    const unknown = await rejection(
      setReferenceOverride('nutrient', 'no-such-key', { description: 'x' }),
    )
    expect(unknown).toBeInstanceOf(ReferenceWriteError)
    expect((unknown as ReferenceWriteError).reason).toBe(
      'REFERENCE_KEY_UNKNOWN',
    )

    const field = await rejection(
      setReferenceOverride('nutrient', 'omega-3', { direction: 'raises' }),
    )
    expect((field as ReferenceWriteError).reason).toBe(
      'REFERENCE_FIELD_INVALID',
    )

    const tooLong = await rejection(
      setReferenceOverride('nutrient', 'omega-3', {
        description: 'x'.repeat(1001),
      }),
    )
    expect(tooLong).toBeInstanceOf(TextTooLongError)

    const badLink = await rejection(
      setReferenceOverride('nutrient', 'omega-3', {
        links: [{ url: 'http://x.test' }],
      }),
    )
    expect(badLink).toBeInstanceOf(LinksInvalidError)
    expect(await db.referenceOverrides.count()).toBe(0)
  })
})

describe('the good direction of an effect (local)', () => {
  it('user can set, change and remove the good direction of an own effect', async () => {
    // Given an own effect made with a good direction
    const ref = await createEffect({
      names: { en: 'Calm' },
      goodDirection: 'raises',
    })
    const goodOf = async () =>
      (await getLocalReference()).effects.find((e) => e.ref === ref)
        ?.goodDirection
    expect(await goodOf()).toBe('raises')

    // When a save leaves it out, it stays; when it sends null, it goes
    await updateEffect(ref.slice(2), { names: { en: 'Calmer' } })
    expect(await goodOf()).toBe('raises')
    await updateEffect(ref.slice(2), { goodDirection: 'lowers' })
    expect(await goodOf()).toBe('lowers')
    await updateEffect(ref.slice(2), { goodDirection: null })
    expect(await goodOf()).toBeNull()
  })

  it('user can turn the good direction of a built-in effect around for the household', async () => {
    // Given the built-in "lowers" of inflammatory markers
    const goodOf = async () =>
      (await getLocalReference()).effects.find(
        (e) => e.ref === 'b:inflammation',
      )?.goodDirection
    expect(await goodOf()).toBe('lowers')

    // When the household version says "raises"
    await setReferenceOverride('effect', 'inflammation', {
      goodDirection: 'raises',
    })

    // Then the read gives the household value
    expect(await goodOf()).toBe('raises')
  })

  it('refuses a good direction on a nutrient version', async () => {
    await expect(
      setReferenceOverride('nutrient', 'omega-3', { goodDirection: 'raises' }),
    ).rejects.toBeInstanceOf(ReferenceWriteError)
  })
})

describe('keepReferenceOverride (local)', () => {
  it('user can keep the household version: baseRev becomes the built-in rev', async () => {
    await setReferenceOverride('effect', 'inflammation', {
      description: 'Ours',
    })
    const row = (await db.referenceOverrides.toArray())[0]
    await db.referenceOverrides.update(row?.id ?? '', { baseRev: 0 })

    expect(await keepReferenceOverride('effect', 'inflammation')).toBe(true)

    expect((await db.referenceOverrides.get(row?.id ?? ''))?.baseRev).toBe(
      builtInRev('effect', 'inflammation').rev,
    )
  })

  it('answers false when the household has no version', async () => {
    expect(await keepReferenceOverride('effect', 'inflammation')).toBe(false)
  })
})

describe('restoreReference (local)', () => {
  it('user can restore the built-in value: the version is deleted', async () => {
    await setReferenceOverride('effect', 'inflammation', {
      description: 'Ours',
    })
    await setReferenceOverride('effect', 'bones', { description: 'Also ours' })

    expect(await restoreReference('effect', 'inflammation')).toBe(true)

    const rows = await db.referenceOverrides.toArray()
    expect(rows.map((r) => r.key)).toEqual(['bones'])
    const reference = await getLocalReference()
    expect(
      reference.effects.find((e) => e.ref === 'b:inflammation')?.origin,
    ).toBe('builtIn')
  })

  it('answers false when there is no version', async () => {
    expect(await restoreReference('effect', 'inflammation')).toBe(false)
  })
})

describe('own nutrients (local)', () => {
  it('user can create an own nutrient under a built-in one', async () => {
    const ref = await createNutrient({
      names: { en: ' Low FODMAP ' },
      parentRef: 'b:carbohydrates',
      links: [{ url: 'https://example.org/fodmap' }],
    })

    expect(ref).toMatch(/^h:/)
    const reference = await getLocalReference()
    const row = reference.nutrients.find((n) => n.ref === ref)
    expect(row?.origin).toBe('own')
    expect(row?.names).toEqual({ en: 'Low FODMAP' })
    expect(row?.parentRef).toBe('b:carbohydrates')
    expect(row?.links).toEqual([{ url: 'https://example.org/fodmap' }])
  })

  it('refuses no name, an unknown built-in parent and a bad ref', async () => {
    const noName = await rejection(createNutrient({ names: { en: '  ' } }))
    expect((noName as ReferenceWriteError).reason).toBe('NAME_REQUIRED')
    const unknown = await rejection(
      createNutrient({ names: { en: 'X' }, parentRef: 'b:no-such-key' }),
    )
    expect((unknown as ReferenceWriteError).reason).toBe(
      'REFERENCE_KEY_UNKNOWN',
    )
    const badRef = await rejection(
      createNutrient({ names: { en: 'X' }, parentRef: 'x:1' }),
    )
    expect((badRef as ReferenceWriteError).reason).toBe('REFERENCE_REF_INVALID')
    const missingOwn = await rejection(
      createNutrient({ names: { en: 'X' }, parentRef: 'h:missing' }),
    )
    expect((missingOwn as ReferenceWriteError).reason).toBe(
      'REFERENCE_REF_INVALID',
    )
    expect(await db.nutrients.count()).toBe(0)
  })

  it('user can rename and move an own nutrient; a cycle is refused', async () => {
    const parent = await createNutrient({ names: { en: 'Parent' } })
    const child = await createNutrient({
      names: { en: 'Child' },
      parentRef: parent,
    })

    await updateNutrient(child.slice(2), {
      names: { tw: '孩子' },
      parentRef: null,
    })
    let row = await db.nutrients.get(child.slice(2))
    expect(row?.names).toEqual({ tw: '孩子' })
    expect(row?.parentId).toBeUndefined()

    await updateNutrient(child.slice(2), { parentRef: parent })
    const cycle = await rejection(
      updateNutrient(parent.slice(2), { parentRef: child }),
    )
    expect((cycle as ReferenceWriteError).reason).toBe('PARENT_CYCLE')
    row = await db.nutrients.get(parent.slice(2))
    expect(row?.parentId).toBeUndefined()
  })

  it('user can delete an own nutrient: its children move up, its links and item links go', async () => {
    // Given a parent with a child, an own link and an item link on the
    // parent, and an item link on the child
    const item = await createItem({ name: 'Bread', tagIds: [] })
    const parent = await createNutrient({ names: { en: 'Parent' } })
    const child = await createNutrient({
      names: { en: 'Child' },
      parentRef: parent,
    })
    await setNutrientEffect({
      nutrientRef: parent,
      effectRef: 'b:inflammation',
      direction: 'lowers',
    })
    await setItemNutrients(item.id, [
      { nutrientRef: parent },
      { nutrientRef: child },
    ])

    // When the parent is deleted without its children
    expect(await deleteNutrient(parent.slice(2))).toBe(true)

    // Then the child stays, top-level, with its item link
    expect((await db.nutrients.get(child.slice(2)))?.parentId).toBeUndefined()
    expect((await getItemNutrients(item.id)).map((n) => n.nutrientRef)).toEqual(
      [child],
    )
    expect(await db.nutrientEffects.count()).toBe(0)
  })

  it('user can delete an own nutrient with its children', async () => {
    const item = await createItem({ name: 'Bread', tagIds: [] })
    const parent = await createNutrient({ names: { en: 'Parent' } })
    const child = await createNutrient({
      names: { en: 'Child' },
      parentRef: parent,
    })
    const other = await createNutrient({ names: { en: 'Other' } })
    await setItemNutrients(item.id, [
      { nutrientRef: child },
      { nutrientRef: other },
    ])

    await deleteNutrient(parent.slice(2), true)

    expect((await db.nutrients.toArray()).map((n) => `h:${n.id}`)).toEqual([
      other,
    ])
    expect((await getItemNutrients(item.id)).map((n) => n.nutrientRef)).toEqual(
      [other],
    )
  })

  it('answers false for an unknown id', async () => {
    expect(await deleteNutrient('missing')).toBe(false)
  })
})

describe('own effects (local)', () => {
  it('user can create and delete an own effect; its links go with it', async () => {
    const effect = await createEffect({
      names: { en: 'Calm' },
      description: 'Feels calm',
    })
    const keep = await createEffect({ names: { en: 'Keep' } })
    await setNutrientEffect({
      nutrientRef: 'b:omega-3',
      effectRef: effect,
      direction: 'raises',
    })
    await setNutrientEffect({
      nutrientRef: 'b:omega-3',
      effectRef: keep,
      direction: 'raises',
    })

    expect(await deleteEffect(effect.slice(2))).toBe(true)

    expect((await db.effects.toArray()).map((e) => e.id)).toEqual([
      keep.slice(2),
    ])
    expect(
      (await db.nutrientEffects.toArray()).map((l) => l.effectRef),
    ).toEqual([keep])
    expect(await deleteEffect(effect.slice(2))).toBe(false)
  })
})

describe('own nutrient -> effect links (local)', () => {
  it('user can add an own link, and a second call for the same ends replaces it', async () => {
    const effect = await createEffect({ names: { en: 'Calm' } })
    const first = await setNutrientEffect({
      nutrientRef: 'b:omega-3',
      effectRef: effect,
      direction: 'raises',
      description: 'Ours',
    })
    const second = await setNutrientEffect({
      nutrientRef: 'b:omega-3',
      effectRef: effect,
      direction: 'lowers',
    })

    expect(second).toBe(first)
    const rows = await db.nutrientEffects.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.direction).toBe('lowers')
    // A field the second call left out keeps the stored value
    expect(rows[0]?.description).toBe('Ours')
    const reference = await getLocalReference()
    const link = reference.nutrientEffects.find((l) => l.ref === first)
    expect(link?.evidence).toBe('household')
    expect(link?.nutrientRef).toBe('b:omega-3')
  })

  it('refuses a built-in pair the app already links, and an own id that does not exist', async () => {
    const pair = await rejection(
      setNutrientEffect({
        nutrientRef: 'b:epa-dha',
        effectRef: 'b:inflammation',
        direction: 'raises',
      }),
    )
    expect((pair as ReferenceWriteError).reason).toBe('BUILT_IN_LINK_EXISTS')
    const missing = await rejection(
      setNutrientEffect({
        nutrientRef: 'h:missing',
        effectRef: 'b:inflammation',
        direction: 'raises',
      }),
    )
    expect((missing as ReferenceWriteError).reason).toBe(
      'REFERENCE_REF_INVALID',
    )
    expect(await db.nutrientEffects.count()).toBe(0)
  })

  it('user can remove an own link', async () => {
    const ref = await setNutrientEffect({
      nutrientRef: 'b:omega-3',
      effectRef: 'b:bowel-regularity',
      direction: 'raises',
    })
    expect(await removeNutrientEffect(ref.slice(2))).toBe(true)
    expect(await removeNutrientEffect(ref.slice(2))).toBe(false)
  })
})

describe('setItemNutrients (local)', () => {
  it('user can set the nutrients of an item: the list is replaced, declined rows included', async () => {
    const item = await createItem({ name: 'Salmon', tagIds: [] })
    const other = await createItem({ name: 'Kale', tagIds: [] })
    await setItemNutrients(other.id, [{ nutrientRef: 'b:vitamins' }])
    await setItemNutrients(item.id, [{ nutrientRef: 'b:protein' }])

    await setItemNutrients(item.id, [
      {
        nutrientRef: 'b:epa-dha',
        level: 'high',
        amount: 1.2,
        unit: 'g',
        basis: '100g',
      },
      { nutrientRef: 'b:omega-6', level: 'declined' },
    ])

    const rows = await getItemNutrients(item.id)
    expect(rows.map((r) => [r.nutrientRef, r.level, r.amount ?? null])).toEqual(
      [
        ['b:epa-dha', 'high', 1.2],
        ['b:omega-6', 'declined', null],
      ],
    )
    // Another item's list is not touched
    expect(
      (await getItemNutrients(other.id)).map((r) => r.nutrientRef),
    ).toEqual(['b:vitamins'])
  })

  it('an empty list removes every nutrient of the item', async () => {
    const item = await createItem({ name: 'Salmon', tagIds: [] })
    await setItemNutrients(item.id, [{ nutrientRef: 'b:protein' }])
    await setItemNutrients(item.id, [])
    expect(await getItemNutrients(item.id)).toEqual([])
  })

  it('refuses a missing item or nutrient, a repeat and a bad unit, and writes nothing', async () => {
    const item = await createItem({ name: 'Salmon', tagIds: [] })
    await setItemNutrients(item.id, [{ nutrientRef: 'b:protein' }])

    const repeat = await rejection(
      setItemNutrients(item.id, [
        { nutrientRef: 'b:protein' },
        { nutrientRef: 'b:protein' },
      ]),
    )
    expect((repeat as ReferenceWriteError).reason).toBe('DUPLICATE_NUTRIENT')
    const unit = await rejection(
      setItemNutrients(item.id, [{ nutrientRef: 'b:protein', unit: 'kg' }]),
    )
    expect((unit as ReferenceWriteError).reason).toBe('NUTRIENT_AMOUNT_INVALID')
    const amount = await rejection(
      setItemNutrients(item.id, [{ nutrientRef: 'b:protein', amount: -1 }]),
    )
    expect((amount as ReferenceWriteError).reason).toBe(
      'NUTRIENT_AMOUNT_INVALID',
    )
    const unknown = await rejection(
      setItemNutrients(item.id, [{ nutrientRef: 'b:no-such-key' }]),
    )
    expect((unknown as ReferenceWriteError).reason).toBe(
      'REFERENCE_KEY_UNKNOWN',
    )
    await expect(setItemNutrients('missing', [])).rejects.toThrow(
      'Item not found',
    )

    expect((await getItemNutrients(item.id)).map((r) => r.nutrientRef)).toEqual(
      ['b:protein'],
    )
  })
})

describe('replaceItemNutrients (local)', () => {
  it('user can replace the whole nutrient list of several items at once', async () => {
    // Given rice with protein and an old fibre row, and oats with nothing
    const rice = await createItem({ name: 'Brown Rice', tagIds: [] })
    const oats = await createItem({ name: 'Oats', tagIds: [] })
    await setItemNutrients(rice.id, [
      { nutrientRef: 'b:protein' },
      { nutrientRef: 'b:dietary-fibre', amount: 2, unit: 'g', basis: '100g' },
    ])

    // When both lists are replaced in one call
    await replaceItemNutrients([
      {
        itemId: rice.id,
        rows: [
          {
            nutrientRef: 'b:dietary-fibre',
            level: 'contains',
            amount: 3.6,
            unit: 'g',
            basis: '100g',
          },
        ],
      },
      {
        itemId: oats.id,
        rows: [{ nutrientRef: 'b:dietary-fibre', level: 'high', amount: 10 }],
      },
    ])

    // Then each item holds exactly its new rows: rice lost protein
    const rows = async (itemId: string) =>
      (await db.itemNutrients.where('itemId').equals(itemId).toArray()).map(
        (r) => [r.nutrientRef, r.level, r.amount],
      )
    expect(await rows(rice.id)).toEqual([['b:dietary-fibre', 'contains', 3.6]])
    expect(await rows(oats.id)).toEqual([['b:dietary-fibre', 'high', 10]])
  })

  it('writes nothing when one row is refused', async () => {
    const rice = await createItem({ name: 'Brown Rice', tagIds: [] })
    await setItemNutrients(rice.id, [{ nutrientRef: 'b:protein' }])
    await expect(
      replaceItemNutrients([
        {
          itemId: rice.id,
          rows: [
            { nutrientRef: 'b:dietary-fibre' },
            { nutrientRef: 'b:no-such-key' },
          ],
        },
      ]),
    ).rejects.toBeTruthy()
    expect(
      (await db.itemNutrients.toArray()).map((r) => r.nutrientRef),
    ).toEqual(['b:protein'])
  })
})

describe('the item cascade (task N2.1)', () => {
  it('deleting an item deletes its item nutrients, and only its own', async () => {
    // Given two items with nutrients
    const item = await createItem({ name: 'Salmon', tagIds: [] })
    const other = await createItem({ name: 'Kale', tagIds: [] })
    await setItemNutrients(item.id, [{ nutrientRef: 'b:epa-dha' }])
    await setItemNutrients(other.id, [{ nutrientRef: 'b:vitamins' }])

    // When one item is deleted
    await deleteItem(item.id)

    // Then its rows go and the other item's stay
    expect(await db.itemNutrients.where('itemId').equals(item.id).count()).toBe(
      0,
    )
    expect(
      (await getItemNutrients(other.id)).map((r) => r.nutrientRef),
    ).toEqual(['b:vitamins'])
  })
})

describe('convertTagsToNutrients (local)', () => {
  async function seed() {
    const type = await createTagType({
      name: 'Composition',
      color: TagColor.blue,
    })
    const vitE = await createTag({
      name: 'Tocopherols (Vitamin E)',
      typeId: type.id,
    })
    const poly = await createTag({
      name: 'polyphenols & Flavonoids',
      typeId: type.id,
    })
    const lowFod = await createTag({ name: 'Low FODMAP', typeId: type.id })
    const child = await createTag({
      name: 'Child tag',
      typeId: type.id,
      parentId: poly.id,
    })
    const empty = await createTag({ name: 'TEST', typeId: type.id })
    const keep = await createTag({ name: 'Refined Carbs', typeId: type.id })
    const almond = await createItem({
      name: 'Almond',
      tagIds: [vitE.id, keep.id],
    })
    const tea = await createItem({ name: 'Tea', tagIds: [poly.id, lowFod.id] })
    return { vitE, poly, lowFod, child, empty, keep, almond, tea }
  }

  it('user can convert tags: items get the nutrient, the tag goes, "Keep my name" writes a household version', async () => {
    const s = await seed()
    // Tea already has polyphenols: its row is kept, not doubled
    await setItemNutrients(s.tea.id, [
      { nutrientRef: 'b:polyphenols', level: 'high' },
    ])

    const result = await convertTagsToNutrients([
      { tagId: s.vitE.id, action: 'convert', nutrientRef: 'b:vitamin-e' },
      {
        tagId: s.poly.id,
        action: 'convert',
        nutrientRef: 'b:polyphenols',
        names: { en: 'polyphenols & Flavonoids' },
      },
      { tagId: s.lowFod.id, action: 'own', names: { en: 'Low FODMAP' } },
      { tagId: s.empty.id, action: 'delete' },
      { tagId: s.keep.id, action: 'keep' },
    ])

    expect(result).toEqual({
      converted: 3,
      created: 1,
      deleted: 4,
      skipped: [],
    })
    // The kept tag stays; the four others are gone; the child is top-level
    const tags = await db.tags.toArray()
    expect(tags.map((t) => t.id).sort()).toEqual([s.child.id, s.keep.id].sort())
    expect((await db.tags.get(s.child.id))?.parentId).toBeUndefined()
    // The items lost the converted tags and kept the others
    expect((await db.items.get(s.almond.id))?.tagIds).toEqual([s.keep.id])
    expect((await db.items.get(s.tea.id))?.tagIds).toEqual([])
    // Item links, with no source link; the stored high row is kept
    const own = (await db.nutrients.toArray())[0]
    expect(
      (await getItemNutrients(s.almond.id)).map((r) => r.nutrientRef),
    ).toEqual(['b:vitamin-e'])
    const tea = await getItemNutrients(s.tea.id)
    expect(tea.map((r) => [r.nutrientRef, r.level]).sort()).toEqual(
      [
        ['b:polyphenols', 'high'],
        [`h:${own?.id}`, 'contains'],
      ].sort(),
    )
    expect(tea.every((r) => r.links.length === 0)).toBe(true)
    // "Keep my name": a household version with only the names
    const versions = await db.referenceOverrides.toArray()
    expect(versions).toHaveLength(1)
    expect(versions[0]?.key).toBe('polyphenols')
    expect(versions[0]?.data).toStrictEqual({
      names: { en: 'polyphenols & Flavonoids' },
    })
  })

  it('a second run finds only the work that is left', async () => {
    const s = await seed()
    const rows = [
      {
        tagId: s.vitE.id,
        action: 'convert' as const,
        nutrientRef: 'b:vitamin-e',
      },
      { tagId: s.empty.id, action: 'delete' as const },
    ]
    await convertTagsToNutrients(rows)

    const again = await convertTagsToNutrients(rows)

    expect(again).toEqual({
      converted: 0,
      created: 0,
      deleted: 0,
      skipped: [s.vitE.id, s.empty.id],
    })
    expect(await db.itemNutrients.count()).toBe(1)
  })

  it('skips a delete of a tag that has items', async () => {
    const s = await seed()
    const result = await convertTagsToNutrients([
      { tagId: s.vitE.id, action: 'delete' },
    ])
    expect(result.skipped).toEqual([s.vitE.id])
    expect(await db.tags.get(s.vitE.id)).toBeDefined()
  })

  it('refuses a bad row before any write', async () => {
    const s = await seed()
    const keepOwn = await rejection(
      convertTagsToNutrients([
        { tagId: s.vitE.id, action: 'convert', nutrientRef: 'b:vitamin-e' },
        {
          tagId: s.poly.id,
          action: 'convert',
          nutrientRef: 'h:abc',
          names: { en: 'X' },
        },
      ]),
    )
    expect((keepOwn as ReferenceWriteError).reason).toBe(
      'CONVERSION_ROW_INVALID',
    )
    const twice = await rejection(
      convertTagsToNutrients([
        { tagId: s.vitE.id, action: 'keep' },
        { tagId: s.vitE.id, action: 'keep' },
      ]),
    )
    expect((twice as ReferenceWriteError).reason).toBe('DUPLICATE_TAG')
    const missingOwn = await rejection(
      convertTagsToNutrients([
        { tagId: s.vitE.id, action: 'convert', nutrientRef: 'b:vitamin-e' },
        { tagId: s.poly.id, action: 'convert', nutrientRef: 'h:missing' },
      ]),
    )
    expect((missingOwn as ReferenceWriteError).reason).toBe(
      'REFERENCE_REF_INVALID',
    )
    // Nothing was written by any of them
    expect(await db.itemNutrients.count()).toBe(0)
    expect(await db.tags.get(s.vitE.id)).toBeDefined()
  })
})
