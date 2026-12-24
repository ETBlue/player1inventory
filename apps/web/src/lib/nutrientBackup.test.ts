import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import {
  createEffect,
  createNutrient,
  setItemNutrients,
  setNutrientEffect,
  setReferenceOverride,
} from '@/db/referenceOperations'
import type { NutrientsQuery } from '@/generated/graphql'
import { defined } from '@/test/narrow'
import { BUILT_IN_REFERENCE, TextTooLongError } from '@/types'
import { type ExportPayload, fetchLocalPayload } from './exportData'
import { importCloudData, importLocalData } from './importData'
import {
  cloudNutrientBackup,
  countUnknownReferenceKeys,
  itemNutrientsInput,
  nutrientRowsInput,
} from './nutrientBackup'
import { ReferenceWriteError } from './referenceWrites'

// Nutrients and effects in a backup file (catalog templates plan PR N2,
// task N2.4; design 10.14). Five keys; built-in rows are never written; a
// built-in key this app does not know is skipped and counted.

const OMEGA3 = defined(
  BUILT_IN_REFERENCE.nutrients.find((n) => n.key === 'omega-3'),
  'the built-in omega-3',
)

function emptyPayload(overrides: Partial<ExportPayload> = {}): ExportPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    cartItems: [],
    shelves: [],
    itemStocks: [],
    locations: [],
    ...overrides,
  }
}

async function clearAll() {
  await Promise.all(db.tables.map((table) => table.clear()))
}

/** A household with one of each row, and two items. */
async function seedHousehold() {
  const salmon = await createItem({ name: 'Salmon', tagIds: [] })
  const kale = await createItem({ name: 'Kale', tagIds: [] })
  await setReferenceOverride('nutrient', 'omega-3', {
    names: { en: 'Fish fats' },
  })
  await setReferenceOverride('nutrientEffect', 'epa-dha>inflammation', {
    hidden: true,
  })
  const parent = await createNutrient({ names: { en: 'Parent' } })
  const child = await createNutrient({
    names: { tw: '孩子' },
    description: 'Own text',
    parentRef: parent,
    links: [{ url: 'https://example.org/child' }],
  })
  const effect = await createEffect({ names: { en: 'Calm' } })
  const link = await setNutrientEffect({
    nutrientRef: child,
    effectRef: effect,
    direction: 'raises',
  })
  await setItemNutrients(salmon.id, [
    {
      nutrientRef: 'b:epa-dha',
      level: 'high',
      amount: 1.5,
      unit: 'g',
      basis: '100g',
    },
    { nutrientRef: child },
  ])
  await setItemNutrients(kale.id, [
    { nutrientRef: 'b:vitamins', level: 'declined' },
  ])
  return { salmon, kale, parent, child, effect, link }
}

beforeEach(clearAll)

describe('the local export', () => {
  it('user exporting a backup gets the five keys, with no built-in row', async () => {
    const s = await seedHousehold()

    const payload = await fetchLocalPayload()

    // Only the household's own rows: 2 versions, 2 own nutrients, 1 effect, 1 link
    expect(payload.referenceOverrides).toHaveLength(2)
    expect(payload.nutrients).toHaveLength(2)
    expect(payload.effects).toHaveLength(1)
    expect(payload.nutrientEffects).toHaveLength(1)
    expect(payload.itemNutrients).toHaveLength(3)
    expect(payload.referenceOverrides).toContainEqual(
      expect.objectContaining({
        kind: 'nutrient',
        key: 'omega-3',
        names: { en: 'Fish fats' },
      }),
    )
    expect(payload.nutrients).toContainEqual({
      id: s.child.slice(2),
      names: { tw: '孩子' },
      description: 'Own text',
      parentRef: s.parent,
      links: [{ url: 'https://example.org/child' }],
    })
    expect(payload.itemNutrients).toContainEqual({
      itemId: s.salmon.id,
      nutrientRef: 'b:epa-dha',
      level: 'high',
      amount: 1.5,
      unit: 'g',
      basis: '100g',
      links: [],
    })
  })
})

describe('the local import', () => {
  it('user restoring a backup with "clear" gets every row back', async () => {
    // Given a backup of a household
    const s = await seedHousehold()
    const payload = JSON.parse(
      JSON.stringify(await fetchLocalPayload()),
    ) as ExportPayload
    await clearAll()

    // When it is restored into an empty database
    await importLocalData(payload, 'clear')

    // Then every row is back, the parent link and the hidden link included
    expect((await db.nutrients.get(s.child.slice(2)))?.parentId).toBe(
      s.parent.slice(2),
    )
    expect(await db.effects.count()).toBe(1)
    expect((await db.nutrientEffects.toArray()).map((l) => l.id)).toEqual([
      s.link.slice(2),
    ])
    const hidden = await db.referenceOverrides.get({
      kind: 'nutrientEffect',
      key: 'epa-dha>inflammation',
    })
    expect(hidden?.hidden).toBe(true)
    expect(
      (await db.itemNutrients.where('itemId').equals(s.salmon.id).toArray())
        .map((r) => r.nutrientRef)
        .sort(),
    ).toEqual(['b:epa-dha', s.child].sort())
  })

  it('"skip" keeps a stored row and "replace" replaces it', async () => {
    // Given a stored household version and a file with another text for it
    const salmon = await createItem({ name: 'Salmon', tagIds: [] })
    await setReferenceOverride('effect', 'inflammation', {
      description: 'Stored',
    })
    await setItemNutrients(salmon.id, [
      { nutrientRef: 'b:epa-dha', level: 'contains' },
    ])
    const file = emptyPayload({
      items: [],
      referenceOverrides: [
        {
          id: 'file-o',
          kind: 'effect',
          key: 'inflammation',
          description: 'From the file',
          hidden: false,
          baseRev: 1,
        },
      ],
      itemNutrients: [
        {
          itemId: salmon.id,
          nutrientRef: 'b:epa-dha',
          level: 'high',
          amount: null,
          unit: null,
          basis: null,
          links: [],
        },
      ],
    })

    await importLocalData(file, 'skip')
    expect((await db.referenceOverrides.toArray())[0]?.data.description).toBe(
      'Stored',
    )
    expect((await db.itemNutrients.toArray())[0]?.level).toBe('contains')

    await importLocalData(file, 'replace')
    const versions = await db.referenceOverrides.toArray()
    expect(versions).toHaveLength(1)
    expect(versions[0]?.data.description).toBe('From the file')
    expect((await db.itemNutrients.toArray()).map((r) => r.level)).toEqual([
      'high',
    ])
  })

  it('skips a built-in key this app does not know, drops a broken link, and counts the unknown rows', async () => {
    const salmon = await createItem({ name: 'Salmon', tagIds: [] })
    const file = emptyPayload({
      referenceOverrides: [
        {
          id: 'o1',
          kind: 'nutrient',
          key: 'from-a-newer-app',
          description: 'X',
          hidden: false,
          baseRev: 1,
        },
      ],
      effects: [
        {
          id: 'e1',
          names: { en: 'Calm' },
          description: null,
          links: [
            { url: 'http://not-https.example' },
            { url: 'https://ok.example' },
          ],
        },
      ],
      nutrientEffects: [
        {
          id: 'l1',
          nutrientRef: 'b:from-a-newer-app',
          effectRef: 'h:e1',
          direction: 'raises',
          description: null,
          links: [],
        },
        {
          id: 'l2',
          nutrientRef: 'b:omega-3',
          effectRef: 'h:e1',
          direction: 'raises',
          description: null,
          links: [],
        },
      ],
      itemNutrients: [
        {
          itemId: salmon.id,
          nutrientRef: 'b:from-a-newer-app',
          level: 'contains',
          amount: null,
          unit: null,
          basis: null,
          links: [],
        },
        {
          itemId: 'no-such-item',
          nutrientRef: 'b:omega-3',
          level: 'contains',
          amount: null,
          unit: null,
          basis: null,
          links: [],
        },
      ],
    })

    expect(countUnknownReferenceKeys(file)).toBe(3)
    await importLocalData(file, 'skip')

    expect(await db.referenceOverrides.count()).toBe(0)
    expect((await db.effects.get('e1'))?.links).toEqual([
      { url: 'https://ok.example' },
    ])
    expect((await db.nutrientEffects.toArray()).map((l) => l.id)).toEqual([
      'l2',
    ])
    // The unknown key and the missing item are both skipped
    expect(await db.itemNutrients.count()).toBe(0)
  })

  it('refuses a file with an own row that has no name, or a text over 1000 characters, before writing anything', async () => {
    const noName = emptyPayload({
      items: [{ id: 'i1', name: 'Milk', tagIds: [] }],
      nutrients: [
        { id: 'n1', names: {}, description: null, parentRef: null, links: [] },
      ],
    })
    await expect(importLocalData(noName, 'skip')).rejects.toBeInstanceOf(
      ReferenceWriteError,
    )
    const tooLong = emptyPayload({
      items: [{ id: 'i1', name: 'Milk', tagIds: [] }],
      effects: [
        {
          id: 'e1',
          names: { en: 'X' },
          description: 'x'.repeat(1001),
          links: [],
        },
      ],
    })
    await expect(importLocalData(tooLong, 'skip')).rejects.toBeInstanceOf(
      TextTooLongError,
    )
    expect(await db.items.count()).toBe(0)
  })

  it('an old file without the keys keeps the stored rows', async () => {
    const s = await seedHousehold()
    await importLocalData(emptyPayload(), 'replace')
    expect(await db.nutrients.get(s.child.slice(2))).toBeDefined()
    expect(await db.referenceOverrides.count()).toBe(2)
  })
})

// The owner rule of 2026-12-13: the backup holds everything the household
// made, whether or not an item uses it, and no built-in row it never edited.
// (The rule of 2026-12-12, "only what the items use", was reversed.)
describe('everything the household made is in the backup', () => {
  it('user exporting a backup gets every own row and household version, also those no item uses', async () => {
    // Given an item that links one own nutrient, an own nutrient no item
    // uses, two own effects and two own links
    const fish = await createItem({ name: 'Salmon', tagIds: [] })
    const used = await createNutrient({ names: { en: 'Smoke' } })
    const unused = await createNutrient({ names: { en: 'Unused' } })
    const reached = await createEffect({ names: { en: 'Calm' } })
    const notReached = await createEffect({ names: { en: 'Sleepy' } })
    await setNutrientEffect({
      nutrientRef: used,
      effectRef: reached,
      direction: 'raises',
    })
    await setNutrientEffect({
      nutrientRef: unused,
      effectRef: notReached,
      direction: 'raises',
    })
    await setItemNutrients(fish.id, [{ nutrientRef: used }])
    // And household versions of a nutrient, an effect and a link that no
    // item uses
    await setReferenceOverride('nutrient', 'vitamin-c', { description: 'Ours' })
    await setReferenceOverride('effect', 'alertness', { description: 'Ours' })
    await setReferenceOverride('nutrientEffect', 'caffeine>alertness', {
      hidden: true,
    })

    // When the household is exported
    const payload = await fetchLocalPayload()

    // Then every row the household made is in the file
    const ids = (rows: unknown[] | undefined) =>
      (rows as Array<{ id: string }>).map((r) => `h:${r.id}`).sort()
    expect(ids(payload.nutrients)).toEqual([used, unused].sort())
    expect(ids(payload.effects)).toEqual([reached, notReached].sort())
    expect(payload.nutrientEffects).toHaveLength(2)
    expect(
      (payload.referenceOverrides as Array<{ kind: string; key: string }>)
        .map((o) => `${o.kind}:${o.key}`)
        .sort(),
    ).toEqual(
      [
        'effect:alertness',
        'nutrient:vitamin-c',
        'nutrientEffect:caffeine>alertness',
      ].sort(),
    )
    expect(payload.itemNutrients).toHaveLength(1)
  })

  it('a household with nothing of its own exports no nutrient row, and no built-in row', async () => {
    // Given only an item that links a built-in nutrient
    const fish = await createItem({ name: 'Salmon', tagIds: [] })
    await setItemNutrients(fish.id, [{ nutrientRef: 'b:epa-dha' }])

    const payload = await fetchLocalPayload()

    // Then only the item's row: no built-in nutrient, effect or link
    expect(payload.nutrients).toEqual([])
    expect(payload.effects).toEqual([])
    expect(payload.nutrientEffects).toEqual([])
    expect(payload.referenceOverrides).toEqual([])
    expect(payload.itemNutrients).toHaveLength(1)
  })

  it('user restoring the file gets the unused own nutrient and the unused version back', async () => {
    const unused = await createNutrient({ names: { en: 'Unused' } })
    await setReferenceOverride('nutrient', 'vitamin-c', { description: 'Ours' })
    const payload = JSON.parse(
      JSON.stringify(await fetchLocalPayload()),
    ) as ExportPayload
    await clearAll()

    await importLocalData(payload, 'clear')

    expect((await db.nutrients.toArray()).map((n) => `h:${n.id}`)).toEqual([
      unused,
    ])
    expect((await db.referenceOverrides.toArray()).map((o) => o.key)).toEqual([
      'vitamin-c',
    ])
  })
})

// ── The cloud side ──

type WireNutrient = NutrientsQuery['nutrients'][number]
const pairs = (names: { en?: string; tw?: string }) =>
  Object.entries(names).map(([lang, value]) => ({ lang, value }))
const builtInLinks = OMEGA3.links.map((l) => ({
  url: l.url,
  kind: l.kind ?? null,
  title: l.title ?? null,
}))

function wireNutrient(overrides: Partial<WireNutrient>): WireNutrient {
  return {
    ref: 'b:omega-3',
    origin: 'builtIn',
    names: pairs(OMEGA3.names),
    description: [
      { lang: 'en', value: OMEGA3.description.en },
      { lang: 'tw', value: OMEGA3.description.tw },
    ],
    parentRef: 'b:fatty-acids',
    standardIds: { infoods: [], fdc: [] },
    limits: { contains: null, high: null },
    links: builtInLinks,
    retired: null,
    builtIn: null,
    builtInChangedSince: false,
    effects: [],
    ...overrides,
  } as WireNutrient
}

describe('the cloud export (cloudNutrientBackup)', () => {
  it('user exporting a cloud backup gets the household versions with only what they replace, and no built-in row', () => {
    const builtIn = {
      rev: 3,
      names: pairs(OMEGA3.names),
      description: [],
      limits: { contains: null, high: null },
      links: builtInLinks,
    }
    const backup = cloudNutrientBackup(
      [
        // A built-in row with no version: not in the file
        wireNutrient({ ref: 'b:ala' }),
        // A version that replaced only the names; the built-in value changed since
        wireNutrient({
          origin: 'household',
          names: pairs({ en: 'Fish fats' }),
          builtIn,
          builtInChangedSince: true,
          effects: [
            {
              ref: 'h:link1',
              origin: 'own',
              nutrientRef: 'b:omega-3',
              effectRef: 'h:calm',
              direction: 'raises',
              evidence: 'household',
              hidden: false,
              retired: false,
              links: [],
              description: [{ lang: null, value: 'Ours' }],
              builtIn: null,
              builtInChangedSince: false,
            },
          ],
        } as Partial<WireNutrient>),
        wireNutrient({
          ref: 'h:own1',
          origin: 'own',
          names: pairs({ tw: '低 FODMAP' }),
          description: [],
          parentRef: 'b:carbohydrates',
          links: [],
        }),
        // An own nutrient no item uses: in the file too (owner rule, 2026-12-13)
        wireNutrient({
          ref: 'h:unused',
          origin: 'own',
          names: pairs({ en: 'Unused' }),
          description: [],
          parentRef: null,
          links: [],
        }),
      ],
      [],
      [
        {
          id: 'item-2',
          nutrients: [
            {
              nutrientRef: 'b:omega-3',
              level: 'contains',
              amount: null,
              unit: null,
              basis: null,
              links: [],
            },
          ],
        },
        {
          id: 'item-1',
          nutrients: [
            {
              nutrientRef: 'h:own1',
              level: 'contains',
              amount: null,
              unit: null,
              basis: null,
              links: [],
            },
          ],
        },
      ],
    )

    expect(backup.referenceOverrides).toHaveLength(1)
    const version = backup.referenceOverrides[0]
    expect(version).toMatchObject({
      kind: 'nutrient',
      key: 'omega-3',
      names: { en: 'Fish fats' },
      baseRev: 2,
    })
    // Not replaced, so not in the file
    expect(version && 'links' in version).toBe(false)
    expect(version && 'description' in version).toBe(false)
    expect(backup.nutrients).toEqual([
      {
        id: 'own1',
        names: { tw: '低 FODMAP' },
        description: null,
        parentRef: 'b:carbohydrates',
        links: [],
      },
      {
        id: 'unused',
        names: { en: 'Unused' },
        description: null,
        parentRef: null,
        links: [],
      },
    ])
    expect(backup.nutrientEffects).toEqual([
      {
        id: 'link1',
        nutrientRef: 'b:omega-3',
        effectRef: 'h:calm',
        direction: 'raises',
        description: 'Ours',
        links: [],
      },
    ])
    expect(backup.itemNutrients).toEqual([
      {
        itemId: 'item-2',
        nutrientRef: 'b:omega-3',
        level: 'contains',
        amount: null,
        unit: null,
        basis: null,
        links: [],
      },
      {
        itemId: 'item-1',
        nutrientRef: 'h:own1',
        level: 'contains',
        amount: null,
        unit: null,
        basis: null,
        links: [],
      },
    ])
  })
})

describe('the good direction of an effect (server PR #708)', () => {
  it('user restoring a local backup gets the good direction of an own effect and of a household version back', async () => {
    // Given an own effect whose good direction is "raises", and a household
    // version that turns the built-in "lowers" of inflammatory markers around
    const own = await createEffect({
      names: { en: 'Calm' },
      goodDirection: 'raises',
    })
    await setReferenceOverride('effect', 'inflammation', {
      goodDirection: 'raises',
    })
    const payload = JSON.parse(
      JSON.stringify(await fetchLocalPayload()),
    ) as ExportPayload
    await clearAll()

    // When the backup is restored
    await importLocalData(payload, 'clear')

    // Then both good directions are back
    expect((await db.effects.get(own.slice(2)))?.goodDirection).toBe('raises')
    expect(
      (await db.referenceOverrides.get({ kind: 'effect', key: 'inflammation' }))
        ?.data.goodDirection,
    ).toBe('raises')
  })

  it('a household version that keeps the built-in good direction stores none', async () => {
    await setReferenceOverride('effect', 'inflammation', {
      names: { en: 'Swelling markers' },
      goodDirection: 'lowers',
    })
    const stored = await db.referenceOverrides.get({
      kind: 'effect',
      key: 'inflammation',
    })
    expect(stored?.data.goodDirection).toBeUndefined()
  })

  it('user exporting a cloud backup gets the good direction of an own effect and a changed one of a version', () => {
    const builtIn = {
      rev: 1,
      names: pairs({ en: 'Inflammatory markers' }),
      description: [],
      goodDirection: 'lowers' as const,
      links: [],
    }
    const effect = (overrides: Record<string, unknown>) => ({
      ref: 'b:inflammation',
      origin: 'builtIn' as const,
      names: pairs({ en: 'Inflammatory markers' }),
      description: [],
      goodDirection: 'lowers' as const,
      links: [],
      retired: null,
      builtIn: null,
      builtInChangedSince: false,
      ...overrides,
    })
    const backup = cloudNutrientBackup(
      [],
      [
        effect({ origin: 'household', goodDirection: 'raises', builtIn }),
        effect({
          ref: 'h:calm',
          origin: 'own',
          names: pairs({ en: 'Calm' }),
          goodDirection: null,
        }),
      ] as never,
      [],
    )
    expect(backup.referenceOverrides).toEqual([
      expect.objectContaining({
        kind: 'effect',
        key: 'inflammation',
        goodDirection: 'raises',
      }),
    ])
    expect(backup.effects).toEqual([
      expect.objectContaining({ id: 'calm', goodDirection: null }),
    ])
  })
})

describe('the cloud import', () => {
  const EMPTY_EXISTING = {
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    allCartItems: [],
    shelves: [],
    locations: [{ id: 'cloud_home', name: 'Home', order: 0 }],
    importCheck: {
      anotherHousehold: false,
      blockedLocationIds: [],
      renameBlockedLocationIds: [],
      missingLocationIds: [],
      missingItemIds: [],
      blockedRows: {
        inventoryLogs: [],
        itemStocks: [],
        carts: [],
        cartItems: [],
      },
    },
  }

  function makeClient() {
    return {
      mutate: vi.fn().mockResolvedValue({ data: {} }),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({ data: EMPTY_EXISTING }),
    }
  }

  function opName(doc: unknown): string {
    return (
      (doc as { definitions: Array<{ name?: { value: string } }> })
        .definitions[0]?.name?.value ?? ''
    )
  }

  const FILE = () =>
    emptyPayload({
      locations: [{ id: 'cloud_home', name: 'Home', order: 0 }],
      referenceOverrides: [
        {
          id: 'o1',
          kind: 'nutrient',
          key: 'omega-3',
          names: { en: 'Fish fats' },
          hidden: false,
          baseRev: 1,
        },
      ],
      nutrients: [
        {
          id: 'n1',
          names: { en: 'Own' },
          description: null,
          parentRef: null,
          links: [],
        },
      ],
      itemNutrients: Array.from({ length: 51 }, (_, i) => ({
        itemId: `item-${i}`,
        nutrientRef: 'b:epa-dha',
        level: 'contains',
        amount: null,
        unit: null,
        basis: null,
        links: [],
      })),
    })

  it('user importing with "skip" sends the nutrient rows to bulkCreateNutrientData, item nutrients in batches', async () => {
    const client = makeClient()
    await importCloudData(FILE(), 'skip', client as never)

    const calls = client.mutate.mock.calls.filter((c) =>
      opName(c[0].mutation).includes('NutrientData'),
    )
    expect(calls.map((c) => opName(c[0].mutation))).toEqual([
      'BulkCreateNutrientData',
      'BulkCreateNutrientData',
      'BulkCreateNutrientData',
    ])
    expect(calls[0]?.[0].variables.input).toEqual({
      referenceOverrides: [
        {
          id: 'o1',
          kind: 'nutrient',
          key: 'omega-3',
          names: [{ lang: 'en', value: 'Fish fats' }],
          baseRev: 1,
        },
      ],
      nutrients: [
        {
          id: 'n1',
          names: [{ lang: 'en', value: 'Own' }],
          description: null,
          parentRef: null,
          links: [],
        },
      ],
    })
    // 51 item nutrients: one batch of 50, one of 1
    expect(calls[1]?.[0].variables.input.itemNutrients).toHaveLength(50)
    expect(calls[2]?.[0].variables.input.itemNutrients).toHaveLength(1)
  })

  it('user importing with "replace" sends them to bulkUpsertNutrientData', async () => {
    const client = makeClient()
    await importCloudData(FILE(), 'replace', client as never)
    const names = client.mutate.mock.calls
      .map((c) => opName(c[0].mutation))
      .filter((n) => n.includes('NutrientData'))
    expect(names).toEqual([
      'BulkUpsertNutrientData',
      'BulkUpsertNutrientData',
      'BulkUpsertNutrientData',
    ])
  })

  it('refuses a file with an own row that has no name before the first request', async () => {
    const client = makeClient()
    const file = emptyPayload({
      nutrients: [
        {
          id: 'n1',
          names: { en: ' ' },
          description: null,
          parentRef: null,
          links: [],
        },
      ],
    })
    await expect(
      importCloudData(file, 'skip', client as never),
    ).rejects.toBeInstanceOf(ReferenceWriteError)
    expect(client.mutate).not.toHaveBeenCalled()
    expect(client.query).not.toHaveBeenCalled()
  })

  it('the input helpers drop a broken link and keep the rest', () => {
    const file = emptyPayload({
      effects: [
        {
          id: 'e1',
          names: { en: 'X' },
          description: null,
          links: [{ url: 'http://x.example' }],
        },
      ],
      itemNutrients: [
        {
          itemId: 'i1',
          nutrientRef: 'b:protein',
          level: 'odd',
          amount: 'x',
          unit: 'g',
          basis: null,
          links: [],
        },
      ],
    })
    expect(nutrientRowsInput(file).effects?.[0]?.links).toEqual([])
    expect(itemNutrientsInput(file)).toEqual([
      {
        itemId: 'i1',
        nutrientRef: 'b:protein',
        amount: null,
        unit: 'g',
        basis: null,
        links: [],
      },
    ])
  })
})
