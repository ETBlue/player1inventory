import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, createTag, createTagType } from '@/db/operations'
import {
  createNutrient,
  setItemNutrients,
  setNutrientEffect,
} from '@/db/referenceOperations'
import { ReferenceWriteError } from '@/lib/referenceWrites'
import { BUILT_IN_REFERENCE, TagColor } from '@/types'
import {
  useAllItemNutrients,
  useConvertTags,
  useEffects,
  useItemNutrients,
  useItemsByEffect,
  useNutrients,
  useOwnReferenceWrites,
  useReferenceOverride,
  useReplaceItemNutrients,
  useSetItemNutrients,
} from './useNutrients'

// The nutrient and effect hooks in local mode (catalog templates plan PR
// N2, task N2.3). Every read is checked again after a write through the
// same hook tree, so a missing invalidation shows as an old answer.

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(async () => {
  localStorage.removeItem('data-mode')
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('useNutrients and useEffects (local)', () => {
  it('user sees every built-in row, then the own rows', async () => {
    const own = await createNutrient({ names: { en: 'Low FODMAP' } })
    const { result } = renderHook(
      () => ({ nutrients: useNutrients(), effects: useEffects() }),
      { wrapper: makeWrapper() },
    )

    await waitFor(() => expect(result.current.nutrients.data).toBeDefined())
    const nutrients = result.current.nutrients.data ?? []
    expect(nutrients).toHaveLength(BUILT_IN_REFERENCE.nutrients.length + 1)
    expect(nutrients[nutrients.length - 1]?.ref).toBe(own)
    expect(nutrients[nutrients.length - 1]?.origin).toBe('own')
    // A nutrient carries the links whose nutrient it is
    const epa = nutrients.find((n) => n.ref === 'b:epa-dha')
    expect(epa?.effects.map((l) => l.effectRef)).toContain('b:inflammation')
    expect(epa?.effects.every((l) => l.nutrientRef === 'b:epa-dha')).toBe(true)
    await waitFor(() => expect(result.current.effects.data).toBeDefined())
    expect(result.current.effects.data).toHaveLength(
      BUILT_IN_REFERENCE.effects.length,
    )
  })

  it('user sees a household version at once after making it, and the built-in value beside it', async () => {
    const { result } = renderHook(
      () => ({ nutrients: useNutrients(), override: useReferenceOverride() }),
      { wrapper: makeWrapper() },
    )
    await waitFor(() => expect(result.current.nutrients.data).toBeDefined())

    await act(async () => {
      await result.current.override.setOverride('nutrient', 'omega-3', {
        names: { en: 'Fish fats' },
      })
    })

    await waitFor(() =>
      expect(
        result.current.nutrients.data?.find((n) => n.ref === 'b:omega-3')
          ?.origin,
      ).toBe('household'),
    )
    const row = result.current.nutrients.data?.find(
      (n) => n.ref === 'b:omega-3',
    )
    expect(row?.names).toEqual({ en: 'Fish fats' })
    expect(row?.builtIn?.names.en).toBe('Omega-3 fatty acids')

    // And "Use the built-in value" takes it away again
    await act(async () => {
      expect(await result.current.override.restore('nutrient', 'omega-3')).toBe(
        true,
      )
    })
    await waitFor(() =>
      expect(
        result.current.nutrients.data?.find((n) => n.ref === 'b:omega-3')
          ?.origin,
      ).toBe('builtIn'),
    )
  })

  it('a refused write rejects with ReferenceWriteError', async () => {
    const { result } = renderHook(() => useOwnReferenceWrites(), {
      wrapper: makeWrapper(),
    })
    let error: unknown
    await act(async () => {
      try {
        await result.current.createNutrient({ names: { en: ' ' } })
      } catch (err) {
        error = err
      }
    })
    expect(error).toBeInstanceOf(ReferenceWriteError)
  })
})

describe('useItemNutrients (local)', () => {
  it('user sees the nutrients of one item, and the new list after a save', async () => {
    const item = await createItem({ name: 'Salmon', tagIds: [] })
    const other = await createItem({ name: 'Kale', tagIds: [] })
    await setItemNutrients(other.id, [{ nutrientRef: 'b:vitamins' }])
    await setItemNutrients(item.id, [{ nutrientRef: 'b:protein' }])
    const { result } = renderHook(
      () => ({ list: useItemNutrients(item.id), save: useSetItemNutrients() }),
      { wrapper: makeWrapper() },
    )
    await waitFor(() => expect(result.current.list.data).toBeDefined())
    expect(result.current.list.data?.map((n) => n.nutrientRef)).toEqual([
      'b:protein',
    ])

    await act(async () => {
      await result.current.save.setItemNutrients(item.id, [
        {
          nutrientRef: 'b:epa-dha',
          level: 'high',
          amount: 2,
          unit: 'g',
          basis: '100g',
        },
      ])
    })

    await waitFor(() =>
      expect(result.current.list.data?.map((n) => n.nutrientRef)).toEqual([
        'b:epa-dha',
      ]),
    )
    expect(result.current.list.data?.[0]).toEqual({
      nutrientRef: 'b:epa-dha',
      level: 'high',
      amount: 2,
      unit: 'g',
      basis: '100g',
      links: [],
    })
  })

  it('reads nothing while there is no item id', () => {
    const { result } = renderHook(() => useItemNutrients(undefined), {
      wrapper: makeWrapper(),
    })
    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(false)
  })
})

describe('useAllItemNutrients and useReplaceItemNutrients (local)', () => {
  it("user sees every item's nutrients, and the new lists after one write for two items", async () => {
    const rice = await createItem({ name: 'Brown Rice', tagIds: [] })
    const oats = await createItem({ name: 'Oats', tagIds: [] })
    await setItemNutrients(rice.id, [{ nutrientRef: 'b:protein' }])
    const { result } = renderHook(
      () => ({ all: useAllItemNutrients(), write: useReplaceItemNutrients() }),
      { wrapper: makeWrapper() },
    )
    await waitFor(() => expect(result.current.all.data).toBeDefined())
    expect(
      result.current.all.data?.get(rice.id)?.map((n) => n.nutrientRef),
    ).toEqual(['b:protein'])
    expect(result.current.all.data?.has(oats.id)).toBe(false)

    await act(async () => {
      await result.current.write.replaceItemNutrients([
        {
          itemId: rice.id,
          rows: [{ nutrientRef: 'b:dietary-fibre', level: 'contains' }],
          dropsRows: true,
        },
        {
          itemId: oats.id,
          rows: [{ nutrientRef: 'b:dietary-fibre', level: 'high' }],
          dropsRows: false,
        },
      ])
    })

    await waitFor(() =>
      expect(
        result.current.all.data?.get(oats.id)?.map((n) => n.level),
      ).toEqual(['high']),
    )
    expect(
      result.current.all.data?.get(rice.id)?.map((n) => n.nutrientRef),
    ).toEqual(['b:dietary-fibre'])
  })
})

describe('useItemsByEffect (local)', () => {
  it('user sees the items that lower inflammation, and an item that goes both ways apart', async () => {
    // Given an item with EPA and DHA (lowers inflammation), an item with
    // EPA and DHA AND an own nutrient that raises it, a declined row, and
    // an item with nothing
    const fish = await createItem({ name: 'Salmon', tagIds: [] })
    const mixed = await createItem({ name: 'Sausage', tagIds: [] })
    const declined = await createItem({ name: 'Bread', tagIds: [] })
    await createItem({ name: 'Water', tagIds: [] })
    const own = await createNutrient({ names: { en: 'Smoke' } })
    await setNutrientEffect({
      nutrientRef: own,
      effectRef: 'b:inflammation',
      direction: 'raises',
    })
    await setItemNutrients(fish.id, [{ nutrientRef: 'b:epa-dha' }])
    await setItemNutrients(mixed.id, [
      { nutrientRef: 'b:epa-dha' },
      { nutrientRef: own },
    ])
    await setItemNutrients(declined.id, [
      { nutrientRef: 'b:epa-dha', level: 'declined' },
    ])

    const { result } = renderHook(
      () =>
        useItemsByEffect([
          { effectRef: 'b:inflammation', direction: 'lowers' },
        ]),
      { wrapper: makeWrapper() },
    )

    await waitFor(() => expect(result.current.data).toBeDefined())
    const groups = result.current.data
    expect(groups?.main.map((e) => e.itemId)).toEqual([fish.id])
    expect(groups?.bothWays.map((e) => e.itemId)).toEqual([mixed.id])
    expect(groups?.hiddenCount).toBe(2)
    // Both sides are named on the "both ways" item
    const match = groups?.bothWays[0]?.matches[0]
    expect(match?.lowers.map((l) => l.nutrientRef)).toEqual(['b:epa-dha'])
    expect(match?.raises.map((l) => l.nutrientRef)).toEqual([own])
    expect(
      groups?.mainCounts[groups.main[0]?.strongestEvidence ?? 'household'],
    ).toBe(1)
  })

  it('reads nothing with no picks', () => {
    const { result } = renderHook(() => useItemsByEffect([]), {
      wrapper: makeWrapper(),
    })
    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(false)
  })
})

describe('useConvertTags (local)', () => {
  it('user can convert a tag in one call; the nutrient lists show it', async () => {
    const type = await createTagType({
      name: 'Composition',
      color: TagColor.blue,
    })
    const tag = await createTag({
      name: 'Tocopherols (Vitamin E)',
      typeId: type.id,
    })
    const item = await createItem({ name: 'Almond', tagIds: [tag.id] })
    const { result } = renderHook(
      () => ({ convert: useConvertTags(), list: useItemNutrients(item.id) }),
      { wrapper: makeWrapper() },
    )
    await waitFor(() => expect(result.current.list.data).toEqual([]))

    let answer:
      | Awaited<ReturnType<typeof result.current.convert.convert>>
      | undefined
    await act(async () => {
      answer = await result.current.convert.convert([
        { tagId: tag.id, action: 'convert', nutrientRef: 'b:vitamin-e' },
      ])
    })

    expect(answer).toEqual({
      converted: 1,
      created: 0,
      deleted: 1,
      skipped: [],
    })
    await waitFor(() =>
      expect(result.current.list.data?.map((n) => n.nutrientRef)).toEqual([
        'b:vitamin-e',
      ]),
    )
  })
})
