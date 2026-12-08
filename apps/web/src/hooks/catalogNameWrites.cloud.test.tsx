import type { DocumentNode } from '@apollo/client'
import { MockedProvider } from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApplyUnitSwitchDocument,
  CreateRecipeDocument,
  CreateShelfDocument,
  CreateTagDocument,
  CreateTagTypeDocument,
  CreateVendorDocument,
  GetItemsDocument,
  GetRecipeDocument,
  GetRecipesDocument,
  GetShelvesDocument,
  GetTagsDocument,
  GetTagTypesDocument,
  GetVendorsDocument,
  SetItemRecipesDocument,
  UpdateItemDocument,
  UpdateRecipeDocument,
  UpdateShelfDocument,
  UpdateTagDocument,
  UpdateTagTypeDocument,
  UpdateVendorDocument,
} from '@/generated/graphql'
import {
  bootstrapCartsMock,
  cloudItem,
  cloudRecipe,
  cloudShelf,
  cloudTag,
  cloudTagType,
  cloudVendor,
  getLocationsMock,
  LOC_A,
  markLocationVisitedMock,
} from '@/test/cloudFixtures'
import type { PantryItem } from '@/types'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
} from './useActiveLocation'
import * as dataModeHooks from './useDataMode'
import { useApplyUnitSwitch, useUpdateItem } from './useItems'
import {
  useCreateRecipe,
  useSetItemRecipes,
  useUpdateRecipe,
} from './useRecipes'
import { useCreateShelfMutation, useUpdateShelfMutation } from './useShelves'
import {
  useCreateTag,
  useCreateTagType,
  useUpdateTag,
  useUpdateTagType,
} from './useTags'
import { useCreateVendor, useUpdateVendor } from './useVendors'

// Catalog names in the cloud write hooks (plan task W.4). What each hook SENDS
// is the subject, so the REAL generated hooks run through `MockedProvider`,
// and every mutation mock records its variables.
//
// The rule these tests pin (lib/catalogNameInput.ts): a hook sends `names`
// (and the item unit maps) ONLY when the caller passes a new map on purpose
// (`newNames` on an update, `names` on a create input). A map that comes in
// with a spread of a stored row is never sent. The server mirrors
// `mirrorName(map)` (EN first) for a write with `names`, so a stored map sent
// with a TW name edit would lose the edit and turn the mirror into "Milk" (bug
// docs/features/items/2026-11-30-bug-name-mirror-turns-english.md).
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)
vi.mock('./useDataMode', () => ({ useDataMode: vi.fn() }))

type Vars = Record<string, unknown>

// What the mutations received, by operation name, in the order sent
let sent: Record<string, Vars[]> = {}

// A mutation mock that records its variables and answers `answer(vars)`
function recording(
  query: DocumentNode,
  name: string,
  answer: (vars: Vars) => Record<string, unknown>,
) {
  return {
    request: { query, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (vars: Vars) => {
      sent[name] = [...(sent[name] ?? []), vars]
      return { data: answer(vars) }
    },
  }
}

// A read the write hooks refetch after a write
const reading = (query: DocumentNode, data: Record<string, unknown>) => ({
  request: { query, variables: () => true },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data },
})

// Pairs as the server answers them, for a row with both languages
const BOTH_NAMES = [
  { __typename: 'LocalizedName' as const, lang: 'en', value: 'Milk' },
  { __typename: 'LocalizedName' as const, lang: 'tw', value: '牛奶' },
]
const BOTH_UNITS = [
  { __typename: 'LocalizedName' as const, lang: 'en', value: 'bottle' },
  { __typename: 'LocalizedName' as const, lang: 'tw', value: '瓶' },
]

const { createdAt: _createdAt, ...MILK_RESULT } = cloudItem(
  'item-milk',
  '牛奶',
  {
    packageUnit: '瓶',
    names: BOTH_NAMES,
    packageUnitNames: BOTH_UNITS,
  },
)
const RECIPE = { ...cloudRecipe('recipe-1', '吐司'), names: BOTH_NAMES }
const SHELF = { ...cloudShelf('shelf-1', '早餐'), names: BOTH_NAMES }
const TAG = { ...cloudTag('tag-1', '乳製品', 'tt-1'), names: BOTH_NAMES }
const TAG_TYPE = { ...cloudTagType('tt-1', '類別'), names: BOTH_NAMES }
const VENDOR = { ...cloudVendor('vendor-1', '全聯'), names: BOTH_NAMES }

const MOCKS = [
  bootstrapCartsMock,
  markLocationVisitedMock,
  getLocationsMock,
  reading(GetItemsDocument, { items: [] }),
  reading(GetRecipesDocument, { recipes: [] }),
  reading(GetRecipeDocument, { recipe: RECIPE }),
  reading(GetShelvesDocument, { shelves: [] }),
  reading(GetTagsDocument, { tags: [] }),
  reading(GetTagTypesDocument, { tagTypes: [] }),
  reading(GetVendorsDocument, { vendors: [] }),
  recording(UpdateItemDocument, 'UpdateItem', () => ({
    updateItem: MILK_RESULT,
  })),
  recording(ApplyUnitSwitchDocument, 'ApplyUnitSwitch', () => ({
    applyUnitSwitch: MILK_RESULT,
  })),
  recording(CreateRecipeDocument, 'CreateRecipe', () => ({
    createRecipe: RECIPE,
  })),
  recording(UpdateRecipeDocument, 'UpdateRecipe', () => ({
    updateRecipe: RECIPE,
  })),
  recording(SetItemRecipesDocument, 'SetItemRecipes', () => ({
    setItemRecipes: [RECIPE],
  })),
  recording(CreateShelfDocument, 'CreateShelf', () => ({ createShelf: SHELF })),
  recording(UpdateShelfDocument, 'UpdateShelf', () => ({ updateShelf: SHELF })),
  recording(CreateTagDocument, 'CreateTag', () => ({ createTag: TAG })),
  recording(UpdateTagDocument, 'UpdateTag', () => ({ updateTag: TAG })),
  recording(CreateTagTypeDocument, 'CreateTagType', () => ({
    createTagType: TAG_TYPE,
  })),
  recording(UpdateTagTypeDocument, 'UpdateTagType', () => ({
    updateTagType: TAG_TYPE,
  })),
  recording(CreateVendorDocument, 'CreateVendor', () => ({
    createVendor: VENDOR,
  })),
  recording(UpdateVendorDocument, 'UpdateVendor', () => ({
    updateVendor: VENDOR,
  })),
]

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <MockedProvider mocks={MOCKS} mockLinkDefaultOptions={{ delay: 0 }}>
      <QueryClientProvider client={queryClient}>
        <ActiveLocationProvider>{children}</ActiveLocationProvider>
      </QueryClientProvider>
    </MockedProvider>
  )
}

/** The one call of `name`, as the variables it was sent with. */
function onlyCall(name: string): Vars {
  const calls = sent[name] ?? []
  expect(calls, `${name} calls`).toHaveLength(1)
  return calls[0] as Vars
}

// A row as a screen holds it: read through `deserializeItem`, so it carries
// its stored maps
const STORED_MILK = {
  id: 'item-milk',
  name: '牛奶',
  names: { en: 'Milk', tw: '牛奶' },
  packageUnit: '瓶',
  packageUnitNames: { en: 'bottle', tw: '瓶' },
  measurementUnitNames: {},
} as Partial<PantryItem>

const PAIRS = [
  { lang: 'en', value: 'Milk' },
  { lang: 'tw', value: '牛奶' },
]

beforeEach(() => {
  vi.mocked(dataModeHooks.useDataMode).mockReturnValue({
    mode: 'cloud',
    setMode: vi.fn(),
  })
  localStorage.clear()
  localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
  sent = {}
})

describe('cloud item writes and the name maps', () => {
  it('user in TW can save 牛奶 on an item with both names, and the save sends no map', async () => {
    // Given the Info tab's update, built from the stored row, which carries
    // { en: 'Milk', tw: '牛奶' } and the unit map { en: 'bottle', tw: '瓶' }
    const { result } = renderHook(() => useUpdateItem(), { wrapper })

    // When the user saves the TW name and the TW unit
    const saved = await result.current.mutateAsync({
      id: 'item-milk',
      updates: {
        ...STORED_MILK,
        name: '牛奶',
        packageUnit: '瓶',
        description: 'x',
      },
    })

    // Then the request carries the TW values as the old fields, and NO map:
    // with only `name`, the server keeps the EN name and mirrors 牛奶
    const { input } = onlyCall('UpdateItem') as { input: Vars }
    expect(input.name).toBe('牛奶')
    expect(input.packageUnit).toBe('瓶')
    expect(Object.keys(input)).not.toContain('names')
    expect(Object.keys(input)).not.toContain('packageUnitNames')
    expect(Object.keys(input)).not.toContain('measurementUnitNames')

    // And the answer comes back as a map, the same shape a query hook gives
    expect(saved?.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(saved?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
  })

  it('user can save new name and unit maps passed on purpose', async () => {
    const { result } = renderHook(() => useUpdateItem(), { wrapper })

    // When the caller passes new maps in `newNames`
    await result.current.mutateAsync({
      id: 'item-milk',
      updates: { name: 'Milk' },
      newNames: {
        names: { en: 'Milk', tw: '牛奶' },
        packageUnitNames: { tw: '瓶' },
        measurementUnitNames: {},
      },
    })

    // Then each map is sent as pairs, and an empty unit map as [] (clear)
    const { input } = onlyCall('UpdateItem') as { input: Vars }
    expect(input.names).toEqual(PAIRS)
    expect(input.packageUnitNames).toEqual([{ lang: 'tw', value: '瓶' }])
    expect(input.measurementUnitNames).toEqual([])
  })

  it('a unit switch sends no map from the stored row, and answers a map', async () => {
    const { result } = renderHook(() => useApplyUnitSwitch(), { wrapper })

    const switched = await result.current.mutateAsync({
      itemId: 'item-milk',
      updates: { ...STORED_MILK, packageUnit: '瓶', amountPerPackage: 2 },
      stockConversions: [],
      recipeUpdates: [],
    })

    const { input } = onlyCall('ApplyUnitSwitch') as {
      input: { updates: Vars }
    }
    expect(input.updates.packageUnit).toBe('瓶')
    expect(Object.keys(input.updates)).not.toContain('names')
    expect(Object.keys(input.updates)).not.toContain('packageUnitNames')
    expect(switched?.names).toEqual({ en: 'Milk', tw: '牛奶' })
  })
})

// The other five models: an update sends `names` only from `newNames`, never
// from a map inside `updates`; a create sends the map of its input; every
// answer comes back as a map.
describe('cloud writes of the other catalog models and the name maps', () => {
  const STORED = { names: { en: 'Milk', tw: '牛奶' } }

  it('user in TW can rename a tag, a tag type, a vendor, a recipe and a shelf, and no stored map is sent', async () => {
    const { result } = renderHook(
      () => ({
        tag: useUpdateTag(),
        tagType: useUpdateTagType(),
        vendor: useUpdateVendor(),
        recipe: useUpdateRecipe(),
        shelf: useUpdateShelfMutation(),
      }),
      { wrapper },
    )

    // When each update is built from a stored row with both names. The
    // cast is the point: a spread of a stored row is not type-checked, so the
    // hooks must drop the map at run time too.
    const updates = { ...STORED, name: '鮮奶' } as { name: string }
    const answers = await Promise.all([
      result.current.tag.mutateAsync({ id: 'tag-1', updates }),
      result.current.tagType.mutateAsync({ id: 'tt-1', updates }),
      result.current.vendor.mutateAsync({ id: 'vendor-1', updates }),
      result.current.recipe.mutateAsync({ id: 'recipe-1', updates }),
      result.current.shelf.mutateAsync({ id: 'shelf-1', data: updates }),
    ])

    // Then each request has the TW name and no `names`
    for (const op of [
      'UpdateTag',
      'UpdateTagType',
      'UpdateVendor',
      'UpdateRecipe',
      'UpdateShelf',
    ]) {
      const vars = onlyCall(op)
      expect(vars.name, op).toBe('鮮奶')
      expect(Object.keys(vars), op).not.toContain('names')
    }
    // And each answer is a map
    for (const answer of answers) {
      expect(answer?.names).toEqual({ en: 'Milk', tw: '牛奶' })
    }
  })

  it('user can save a new names map on each model through `newNames`', async () => {
    const { result } = renderHook(
      () => ({
        tag: useUpdateTag(),
        tagType: useUpdateTagType(),
        vendor: useUpdateVendor(),
        recipe: useUpdateRecipe(),
        shelf: useUpdateShelfMutation(),
      }),
      { wrapper },
    )
    const newNames = { en: 'Milk', tw: '牛奶' }

    await Promise.all([
      result.current.tag.mutateAsync({ id: 'tag-1', updates: {}, newNames }),
      result.current.tagType.mutateAsync({ id: 'tt-1', updates: {}, newNames }),
      result.current.vendor.mutateAsync({
        id: 'vendor-1',
        updates: {},
        newNames,
      }),
      result.current.recipe.mutateAsync({
        id: 'recipe-1',
        updates: {},
        newNames,
      }),
      result.current.shelf.mutateAsync({ id: 'shelf-1', data: {}, newNames }),
    ])

    for (const op of [
      'UpdateTag',
      'UpdateTagType',
      'UpdateVendor',
      'UpdateRecipe',
      'UpdateShelf',
    ]) {
      expect(onlyCall(op).names, op).toEqual(PAIRS)
    }
  })

  it('user can create each model with a names map, and gets a map back', async () => {
    const { result } = renderHook(
      () => ({
        tag: useCreateTag(),
        tagType: useCreateTagType(),
        vendor: useCreateVendor(),
        recipe: useCreateRecipe(),
        shelf: useCreateShelfMutation(),
      }),
      { wrapper },
    )
    const names = { en: 'Milk', tw: '牛奶' }

    const answers = await Promise.all([
      result.current.tag.mutateAsync({ name: 'Milk', names, typeId: 'tt-1' }),
      result.current.tagType.mutateAsync({ name: 'Milk', names }),
      result.current.vendor.mutateAsync(names),
      result.current.recipe.mutateAsync({ name: 'Milk', names }),
      result.current.shelf.mutateAsync({
        name: 'Milk',
        names,
        type: 'selection',
        order: 0,
      }),
    ])

    for (const op of [
      'CreateTag',
      'CreateTagType',
      'CreateVendor',
      'CreateRecipe',
      'CreateShelf',
    ]) {
      expect(onlyCall(op).names, op).toEqual(PAIRS)
    }
    // A vendor created from a map still sends the `name` GraphQL requires:
    // the map's mirror, EN first
    expect(onlyCall('CreateVendor').name).toBe('Milk')
    for (const answer of answers) {
      expect(answer?.names).toEqual({ en: 'Milk', tw: '牛奶' })
    }
  })

  it('user creating with only a name sends no map', async () => {
    const { result } = renderHook(
      () => ({ vendor: useCreateVendor(), tag: useCreateTag() }),
      { wrapper },
    )

    await result.current.vendor.mutateAsync('全聯')
    await result.current.tag.mutateAsync({ name: '乳製品', typeId: 'tt-1' })

    expect(onlyCall('CreateVendor').name).toBe('全聯')
    expect(Object.keys(onlyCall('CreateVendor'))).not.toContain('names')
    expect(Object.keys(onlyCall('CreateTag'))).not.toContain('names')
  })

  it("an item's recipe Save answers each changed recipe with its names map", async () => {
    const { result } = renderHook(() => useSetItemRecipes(), { wrapper })

    const changed = await result.current.mutateAsync({
      itemId: 'item-milk',
      recipeIds: ['recipe-1'],
    })

    expect(changed?.map((r) => r.names)).toEqual([{ en: 'Milk', tw: '牛奶' }])
  })
})
