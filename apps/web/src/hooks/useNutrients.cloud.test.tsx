import { MockedProvider } from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  BulkUpsertNutrientDataDocument,
  ItemsByEffectDocument,
  type ItemsByEffectQuery,
  NutrientsDocument,
  type NutrientsQuery,
  SetItemNutrientsDocument,
  SetNutrientEffectDocument,
  SetReferenceOverrideDocument,
} from '@/generated/graphql'
import { ReferenceWriteError } from '@/lib/referenceWrites'
import {
  useItemsByEffect,
  useNutrients,
  useOwnReferenceWrites,
  useReferenceOverride,
  useReplaceItemNutrients,
} from './useNutrients'

// The nutrient and effect hooks in cloud mode (catalog templates plan PR
// N2, task N2.3). Real Apollo through `MockedProvider`; `src/test/setup.ts`
// stubs the generated hooks and `useApolloClient`, so this file puts the
// real modules back.

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

type WireNutrient = NutrientsQuery['nutrients'][number]

const LIMIT = {
  __typename: 'NutrientLimit' as const,
  type: 'amount',
  unit: 'g',
  measure: null,
  per100g: 0.3,
  per100mL: null,
  per100kcal: 40,
  kcalRule: 'and',
  text: [],
  source: 'https://example.org/rule',
  proposal: false,
}

const LINK = {
  __typename: 'Link' as const,
  url: 'https://example.org/source',
  kind: null,
  title: null,
}

function nutrient(overrides: Partial<WireNutrient>): WireNutrient {
  return {
    __typename: 'Nutrient',
    ref: 'b:omega-3',
    origin: 'builtIn',
    names: [
      { __typename: 'LocalizedName', lang: 'en', value: 'Omega-3 fatty acids' },
      { __typename: 'LocalizedName', lang: 'tw', value: 'Omega-3 脂肪酸' },
    ],
    description: [
      { __typename: 'ReferenceText', lang: 'en', value: 'Built-in text' },
      { __typename: 'ReferenceText', lang: 'tw', value: '內建文字' },
    ],
    parentRef: 'b:fatty-acids',
    standardIds: {
      __typename: 'NutrientIds',
      infoods: ['F18D3N3'],
      fdc: [1404],
    },
    limits: { __typename: 'NutrientLimits', contains: LIMIT, high: null },
    links: [LINK],
    retired: null,
    builtIn: null,
    builtInChangedSince: false,
    effects: [],
    ...overrides,
  }
}

const NUTRIENTS: WireNutrient[] = [
  nutrient({
    origin: 'household',
    // A household's own text: one entry with no language
    description: [
      { __typename: 'ReferenceText', lang: null, value: 'Our text' },
    ],
    names: [{ __typename: 'LocalizedName', lang: 'en', value: 'Fish fats' }],
    builtIn: {
      __typename: 'NutrientValue',
      rev: 2,
      names: [
        {
          __typename: 'LocalizedName',
          lang: 'en',
          value: 'Omega-3 fatty acids',
        },
        { __typename: 'LocalizedName', lang: 'tw', value: 'Omega-3 脂肪酸' },
      ],
      description: [
        { __typename: 'ReferenceText', lang: 'en', value: 'Built-in text' },
        { __typename: 'ReferenceText', lang: 'tw', value: '內建文字' },
      ],
      limits: { __typename: 'NutrientLimits', contains: LIMIT, high: null },
      links: [LINK],
    },
    builtInChangedSince: true,
    effects: [
      {
        __typename: 'NutrientEffect',
        ref: 'h:link1',
        origin: 'own',
        nutrientRef: 'b:omega-3',
        effectRef: 'h:calm',
        direction: 'raises',
        evidence: 'household',
        hidden: false,
        retired: false,
        links: [],
        description: [],
        builtIn: null,
        builtInChangedSince: false,
      },
    ],
  }),
  nutrient({
    ref: 'h:own1',
    origin: 'own',
    names: [{ __typename: 'LocalizedName', lang: 'tw', value: '低 FODMAP' }],
    description: [],
    parentRef: null,
    standardIds: { __typename: 'NutrientIds', infoods: [], fdc: [] },
    limits: { __typename: 'NutrientLimits', contains: null, high: null },
    links: [],
  }),
]

const BY_EFFECT: ItemsByEffectQuery['itemsByEffect'] = {
  __typename: 'ItemsByEffectResult',
  main: [
    {
      __typename: 'ItemEffectMatch',
      item: { __typename: 'Item', id: 'item-fish' },
      strongestEvidence: 'review',
      matches: [
        {
          __typename: 'ItemEffectPickMatch',
          effectRef: 'b:inflammation',
          direction: 'lowers',
          lowers: [
            {
              __typename: 'ItemEffectLink',
              link: {
                __typename: 'NutrientEffect',
                ref: 'b:epa-dha>inflammation',
                origin: 'builtIn',
                nutrientRef: 'b:epa-dha',
                effectRef: 'b:inflammation',
                direction: 'lowers',
                evidence: 'review',
              },
              viaRefs: ['b:epa-dha'],
            },
          ],
          raises: [],
        },
      ],
    },
  ],
  bothWays: [],
  mainCountsByLevel: [
    { __typename: 'EvidenceCount', level: 'review', count: 1 },
  ],
  hiddenCount: 4,
}

const BAD_INPUT = {
  errors: [
    {
      message: 'The app already links this nutrient and effect.',
      extensions: { code: 'BAD_USER_INPUT', reason: 'BUILT_IN_LINK_EXISTS' },
    },
  ],
}
const FORBIDDEN = {
  errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
}

let nutrientReads = 0
let linkAnswer: 'ok' | 'builtIn' | 'forbidden' = 'ok'
let lastOverrideVars: Record<string, unknown> | undefined
let lastPicks: unknown
let bulkCalls: Record<string, unknown>[] = []
let setCalls: Record<string, unknown>[] = []

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>
      <MockedProvider
        cache={createCache()}
        mocks={[
          {
            request: { query: NutrientsDocument },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              nutrientReads++
              return { data: { nutrients: NUTRIENTS } }
            },
          },
          {
            request: {
              query: ItemsByEffectDocument,
              variables: (vars: Record<string, unknown>) => {
                lastPicks = vars.picks
                return true
              },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: { data: { itemsByEffect: BY_EFFECT } },
          },
          {
            request: {
              query: SetReferenceOverrideDocument,
              variables: (vars: Record<string, unknown>) => {
                lastOverrideVars = vars
                return true
              },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: {
              data: {
                setReferenceOverride: {
                  __typename: 'ReferenceOverrideResult',
                  kind: 'nutrient',
                  key: 'omega-3',
                },
              },
            },
          },
          {
            request: {
              query: BulkUpsertNutrientDataDocument,
              variables: (vars: Record<string, unknown>) => {
                bulkCalls.push(vars)
                return true
              },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: {
              data: {
                bulkUpsertNutrientData: {
                  __typename: 'NutrientImportResult',
                  referenceOverrides: 0,
                  effects: 0,
                  nutrients: 0,
                  nutrientEffects: 0,
                  itemNutrients: 2,
                  skipped: 0,
                  unknownKeys: 0,
                },
              },
            },
          },
          {
            request: {
              query: SetItemNutrientsDocument,
              variables: (vars: Record<string, unknown>) => {
                setCalls.push(vars)
                return true
              },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: {
              data: { setItemNutrients: { __typename: 'Item', id: 'rice' } },
            },
          },
          {
            request: {
              query: SetNutrientEffectDocument,
              variables: () => true,
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              if (linkAnswer === 'builtIn') return BAD_INPUT
              if (linkAnswer === 'forbidden') return FORBIDDEN
              return {
                data: {
                  setNutrientEffect: {
                    __typename: 'NutrientEffect',
                    ref: 'h:new',
                  },
                },
              }
            },
          },
        ]}
      >
        {children}
      </MockedProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  nutrientReads = 0
  linkAnswer = 'ok'
  lastOverrideVars = undefined
  lastPicks = undefined
  bulkCalls = []
  setCalls = []
})

afterEach(() => {
  localStorage.removeItem('data-mode')
})

describe('useNutrients (cloud)', () => {
  it('user sees the server answer in the shape of both modes', async () => {
    const { result } = renderHook(() => useNutrients(), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    const [version, own] = result.current.data ?? []

    // A household version: its own text is a string, the built-in value
    // beside it in both languages
    expect(version?.origin).toBe('household')
    expect(version?.names).toEqual({ en: 'Fish fats' })
    expect(version?.description).toBe('Our text')
    expect(version?.builtIn?.description).toEqual({
      en: 'Built-in text',
      tw: '內建文字',
    })
    expect(version?.builtInChangedSince).toBe(true)
    expect(version?.limits.contains).toEqual({
      type: 'amount',
      unit: 'g',
      per100g: 0.3,
      per100kcal: 40,
      kcalRule: 'and',
      source: 'https://example.org/rule',
    })
    // No `kind: null` or `title: null` reaches a link
    expect(version?.links).toEqual([{ url: 'https://example.org/source' }])
    expect(version?.effects[0]?.effectRef).toBe('h:calm')
    // An own row with no text
    expect(own?.description).toBeNull()
    expect(own?.names).toEqual({ tw: '低 FODMAP' })
    expect(own?.limits).toEqual({})
  })
})

describe('useItemsByEffect (cloud)', () => {
  it('user sees the groups with every level counted', async () => {
    const { result } = renderHook(
      () =>
        useItemsByEffect([
          {
            effectRef: 'b:inflammation',
            direction: 'lowers',
            minEvidence: 'review',
          },
        ]),
      { wrapper },
    )

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(lastPicks).toEqual([
      {
        effectRef: 'b:inflammation',
        direction: 'lowers',
        minEvidence: 'review',
      },
    ])
    expect(result.current.data?.main.map((e) => e.itemId)).toEqual([
      'item-fish',
    ])
    expect(result.current.data?.main[0]?.matches[0]?.lowers[0]?.linkRef).toBe(
      'b:epa-dha>inflammation',
    )
    expect(result.current.data?.mainCounts).toEqual({
      authorised: 0,
      review: 1,
      mixed: 0,
      household: 0,
    })
    expect(result.current.data?.hiddenCount).toBe(4)
  })
})

describe('the writes (cloud)', () => {
  it('replaces item nutrients in ONE bulk call, and an item that loses a row with its own setItemNutrients', async () => {
    const { result } = renderHook(() => useReplaceItemNutrients(), { wrapper })
    const fibre = {
      nutrientRef: 'b:dietary-fibre',
      level: 'contains' as const,
      amount: 3.6,
      unit: 'g',
      basis: '100g',
      links: [{ url: 'https://example.org/fdc' }],
    }

    await act(async () => {
      await result.current.replaceItemNutrients([
        { itemId: 'oats', rows: [fibre], dropsRows: false },
        { itemId: 'barley', rows: [fibre], dropsRows: false },
        { itemId: 'rice', rows: [fibre], dropsRows: true },
      ])
    })

    // One bulk call for the two items that only gain rows
    expect(bulkCalls).toHaveLength(1)
    const sent = (
      bulkCalls[0] as { input: { itemNutrients: { itemId: string }[] } }
    ).input.itemNutrients
    expect(sent.map((row) => row.itemId)).toEqual(['oats', 'barley'])
    // The item that loses a row gets its whole list
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]).toMatchObject({
      itemId: 'rice',
      nutrients: [{ nutrientRef: 'b:dietary-fibre', amount: 3.6 }],
    })
  })

  it('user can make a household version: names go as pairs, and the nutrients are read again', async () => {
    const { result } = renderHook(
      () => ({ list: useNutrients(), override: useReferenceOverride() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.list.data).toBeDefined())
    const before = nutrientReads

    await act(async () => {
      await result.current.override.setOverride('nutrient', 'omega-3', {
        names: { en: ' Fish fats ', tw: '' },
        links: [{ url: 'https://example.org/a', kind: 'pubmed' }],
      })
    })

    expect(lastOverrideVars).toEqual({
      input: {
        kind: 'nutrient',
        key: 'omega-3',
        names: [{ lang: 'en', value: 'Fish fats' }],
        links: [{ url: 'https://example.org/a', kind: 'pubmed', title: null }],
      },
    })
    expect(nutrientReads).toBe(before + 1)
  })

  it('a refusal with a shared reason rejects as ReferenceWriteError; another refusal passes as it is', async () => {
    const { result } = renderHook(() => useOwnReferenceWrites(), { wrapper })
    const input = {
      nutrientRef: 'b:epa-dha',
      effectRef: 'b:inflammation',
      direction: 'raises' as const,
    }

    linkAnswer = 'builtIn'
    let error: unknown
    await act(async () => {
      try {
        await result.current.setNutrientEffect(input)
      } catch (err) {
        error = err
      }
    })
    expect(error).toBeInstanceOf(ReferenceWriteError)
    expect((error as ReferenceWriteError).reason).toBe('BUILT_IN_LINK_EXISTS')

    linkAnswer = 'forbidden'
    error = undefined
    await act(async () => {
      try {
        await result.current.setNutrientEffect(input)
      } catch (err) {
        error = err
      }
    })
    expect(error).toBeDefined()
    expect(error).not.toBeInstanceOf(ReferenceWriteError)

    linkAnswer = 'ok'
    let ref: string | undefined
    await act(async () => {
      ref = await result.current.setNutrientEffect(input)
    })
    expect(ref).toBe('h:new')
  })
})
