import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { rejectNameProposalsLocal } from '@/db/nameProposalRejections'
import { createItem, createVendor } from '@/db/operations'
import { type ExportPayload, fetchLocalPayload } from './exportData'
import { importCloudData, importLocalData } from './importData'
import { cloudRejectionBackup } from './nameProposalRejectionBackup'

// Rejected template name proposals in a backup file (catalog templates plan
// PR M2b, task M2b.3). One key, `nameProposalRejections`; the local import
// with skip, replace and clear; the cloud export and the cloud restore
// through `rejectNameProposals`.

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

async function storedRows() {
  return (await db.nameProposalRejections.toArray())
    .map((r) => `${r.kind}:${r.targetId}:${r.field}:${r.lang}:${r.text}`)
    .sort()
}

beforeEach(clearAll)

describe('the local export and import', () => {
  it('user restoring a backup with "clear" gets every rejection back', async () => {
    // Given a household with two rejections
    const milk = await createItem({ names: { en: 'Milk' }, tagIds: [] })
    const costco = await createVendor('Costco')
    await rejectNameProposalsLocal(
      [
        {
          kind: 'item',
          targetId: milk.id,
          field: 'packageUnitNames',
          lang: 'tw',
          text: '瓶',
        },
        {
          kind: 'vendor',
          targetId: costco.id,
          field: 'names',
          lang: 'tw',
          text: '好市多',
        },
      ],
      new Date('2026-12-11T10:00:00.000Z'),
    )
    const before = await storedRows()

    // When the user exports, everything is deleted, and the file is restored
    const payload = await fetchLocalPayload()
    expect(payload.nameProposalRejections).toHaveLength(2)
    expect(payload.nameProposalRejections?.[0]).toEqual(
      expect.objectContaining({ rejectedAt: '2026-12-11T10:00:00.000Z' }),
    )
    expect(payload.nameProposalRejections?.[0]).not.toHaveProperty('id')
    await importLocalData(payload, 'clear')

    // Then the same rows are back, with their time
    expect(await storedRows()).toEqual(before)
    const [row] = await db.nameProposalRejections.toArray()
    expect(row?.rejectedAt.toISOString()).toBe('2026-12-11T10:00:00.000Z')
  })

  it('"skip" keeps a stored row and "replace" writes the file time', async () => {
    const costco = await createVendor('Costco')
    const rejection = {
      kind: 'vendor' as const,
      targetId: costco.id,
      field: 'names' as const,
      lang: 'tw',
      text: '好市多',
    }
    await rejectNameProposalsLocal(
      [rejection],
      new Date('2026-12-01T00:00:00.000Z'),
    )
    const payload = emptyPayload({
      vendors: (await db.vendors.toArray()) as unknown[],
      nameProposalRejections: [
        { ...rejection, rejectedAt: '2026-12-12T00:00:00.000Z' },
      ],
    })

    await importLocalData(payload, 'skip')
    expect(
      (await db.nameProposalRejections.toArray()).map((r) =>
        r.rejectedAt.toISOString(),
      ),
    ).toEqual(['2026-12-01T00:00:00.000Z'])

    await importLocalData(payload, 'replace')
    expect(
      (await db.nameProposalRejections.toArray()).map((r) =>
        r.rejectedAt.toISOString(),
      ),
    ).toEqual(['2026-12-12T00:00:00.000Z'])
  })

  it('skips a row the server would refuse, and a row whose catalog row is missing', async () => {
    const costco = await createVendor('Costco')
    const ok = {
      kind: 'vendor',
      targetId: costco.id,
      field: 'names',
      lang: 'tw',
      text: ' 好市多 ',
      rejectedAt: '2026-12-12T00:00:00.000Z',
    }
    const payload = emptyPayload({
      vendors: (await db.vendors.toArray()) as unknown[],
      nameProposalRejections: [
        ok,
        { ...ok, kind: 'nutrient' },
        { ...ok, field: 'packageUnitNames' },
        { ...ok, lang: 'fr' },
        { ...ok, text: '  ' },
        { ...ok, text: 'two\nlines' },
        { ...ok, text: 'x'.repeat(101) },
        { ...ok, targetId: 'gone' },
        'not a row',
      ],
    })

    await importLocalData(payload, 'skip')

    // Only the good row, trimmed
    expect(await storedRows()).toEqual([`vendor:${costco.id}:names:tw:好市多`])
  })

  it('an old file without the key keeps the stored rows', async () => {
    const costco = await createVendor('Costco')
    await rejectNameProposalsLocal([
      {
        kind: 'vendor',
        targetId: costco.id,
        field: 'names',
        lang: 'tw',
        text: '好市多',
      },
    ])
    const payload = emptyPayload({
      vendors: (await db.vendors.toArray()) as unknown[],
    })
    await importLocalData(payload, 'replace')
    expect(await storedRows()).toHaveLength(1)
  })
})

describe('the cloud export (cloudRejectionBackup)', () => {
  it('user exporting a cloud backup gets the rows with no id and no person, and no nutrient row', () => {
    const rows = cloudRejectionBackup([
      {
        __typename: 'NameProposalRejection',
        id: 'npr-1',
        kind: 'vendor' as never,
        targetId: 'v1',
        field: 'names' as never,
        lang: 'tw',
        text: '好市多',
        rejectedBy: null,
        rejectedAt: '2026-12-11T10:00:00.000Z',
      },
      {
        __typename: 'NameProposalRejection',
        id: 'npr-2',
        kind: 'nutrient' as never,
        targetId: 'n1',
        field: 'names' as never,
        lang: 'tw',
        text: '鈣',
        rejectedBy: null,
        rejectedAt: '2026-12-11T10:00:00.000Z',
      },
    ])
    expect(rows).toEqual([
      {
        kind: 'vendor',
        targetId: 'v1',
        field: 'names',
        lang: 'tw',
        text: '好市多',
        rejectedAt: '2026-12-11T10:00:00.000Z',
      },
    ])
  })
})

describe('the cloud restore', () => {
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

  const row = (targetId: string, text: string) => ({
    kind: 'item',
    targetId,
    field: 'names',
    lang: 'tw',
    text,
    rejectedAt: '2026-12-11T10:00:00.000Z',
  })

  const FILE = () =>
    emptyPayload({
      locations: [{ id: 'cloud_home', name: 'Home', order: 0 }],
      items: [
        { id: 'item-1', name: 'Milk', names: { en: 'Milk' }, tagIds: [] },
      ],
      nameProposalRejections: [
        row('item-1', '牛奶'),
        // Its row is not in the file: it may be another household's row
        row('item-elsewhere', '豆漿'),
        // A copy of the first one
        row('item-1', ' 牛奶 '),
      ],
    })

  it.each([
    'skip',
    'replace',
    'clear',
  ] as const)('user restoring with "%s" sends the rejections to rejectNameProposals, after the catalog rows', async (strategy) => {
    const client = makeClient()
    await importCloudData(FILE(), strategy, client as never)

    const names = client.mutate.mock.calls.map((c) => opName(c[0].mutation))
    const at = names.indexOf('RejectNameProposals')
    expect(at).toBeGreaterThan(-1)
    expect(names.lastIndexOf('RejectNameProposals')).toBe(at)
    // After the item rows were written
    expect(names.indexOf('BulkCreateItems')).toBeLessThan(at)
    // Only the row whose item is in the file, once, trimmed, with no time
    expect(client.mutate.mock.calls[at]?.[0].variables).toEqual({
      proposals: [
        {
          kind: 'item',
          targetId: 'item-1',
          field: 'names',
          lang: 'tw',
          text: '牛奶',
        },
      ],
    })
  })

  it('sends at most 500 per call', async () => {
    const items = Array.from({ length: 501 }, (_, i) => ({
      id: `i${i}`,
      name: `Item ${i}`,
      names: { en: `Item ${i}` },
      tagIds: [],
    }))
    const client = makeClient()
    await importCloudData(
      emptyPayload({
        locations: [{ id: 'cloud_home', name: 'Home', order: 0 }],
        items,
        nameProposalRejections: items.map((item) => row(item.id, '牛奶')),
      }),
      'skip',
      client as never,
    )
    const sizes = client.mutate.mock.calls
      .filter((c) => opName(c[0].mutation) === 'RejectNameProposals')
      .map((c) => c[0].variables.proposals.length)
    expect(sizes).toEqual([500, 1])
  })

  it('a file without rejections sends no rejectNameProposals', async () => {
    const client = makeClient()
    const file = FILE()
    delete file.nameProposalRejections
    await importCloudData(file, 'skip', client as never)
    expect(
      client.mutate.mock.calls.map((c) => opName(c[0].mutation)),
    ).not.toContain('RejectNameProposals')
  })
})
