import { useApolloClient } from '@apollo/client/react'
import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import { db } from '@/db'
import {
  convertTagsToNutrients,
  createEffect,
  createNutrient,
  deleteEffect,
  deleteNutrient,
  getAllItemNutrients,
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
} from '@/db/referenceOperations'
import {
  BulkUpsertNutrientDataDocument,
  type BulkUpsertNutrientDataMutation,
  ConvertTagsToNutrientsDocument,
  type ConvertTagsToNutrientsMutation,
  CreateEffectDocument,
  type CreateEffectMutation,
  CreateNutrientDocument,
  type CreateNutrientMutation,
  DeleteEffectDocument,
  type DeleteEffectMutation,
  DeleteNutrientDocument,
  type DeleteNutrientMutation,
  KeepReferenceOverrideDocument,
  type KeepReferenceOverrideMutation,
  RemoveNutrientEffectDocument,
  type RemoveNutrientEffectMutation,
  RestoreReferenceDocument,
  type RestoreReferenceMutation,
  SetItemNutrientsDocument,
  SetNutrientEffectDocument,
  type SetNutrientEffectMutation,
  SetReferenceOverrideDocument,
  UpdateEffectDocument,
  UpdateNutrientDocument,
  useAllItemNutrientsQuery,
  useEffectsQuery,
  useItemNutrientsQuery,
  useItemsByEffectQuery,
  useNutrientsQuery,
} from '@/generated/graphql'
import {
  type EffectView,
  effectViewOfWire,
  effectViewsOf,
  type ItemNutrientView,
  type ItemsByEffectView,
  itemNutrientViewOfRow,
  itemNutrientViewOfWire,
  itemsByEffectOfGroups,
  itemsByEffectOfWire,
  type NutrientView,
  nutrientViewOfWire,
  nutrientViewsOf,
} from '@/lib/referenceView'
import {
  type EffectWriteInput,
  type ItemNutrientWriteInput,
  type NutrientEffectWriteInput,
  type NutrientWriteInput,
  type ReferenceOverrideFields,
  referenceWriteError,
  type TagConversionResult,
  type TagConversionRowInput,
} from '@/lib/referenceWrites'
import type { ItemNutrientReplace } from '@/lib/templateNutrients'
import {
  type EffectPick,
  effectGroupsOf,
  type LinkInputLike,
  type ReferenceKind,
  type ReferenceNames,
  toNamePairs,
} from '@/types'
import { useDataMode } from './useDataMode'

// Nutrients and effects, both modes (catalog templates design 2026-12-10,
// 10.2, 10.7, 10.11 and 10.13; plan PR N2, task N2.3). Built like
// `useLocationNotes`: one answer shape in both modes (`lib/referenceView.ts`)
// and one error class per refusal (`ReferenceWriteError`).
//
// | Hook | Cloud | Local (TanStack key) |
// |---|---|---|
// | `useNutrients()` | `Nutrients` | `['reference']`: `getLocalReference` (`effectiveReference` over Dexie) |
// | `useEffects()` | `Effects` | `['reference']`, the same read |
// | `useItemNutrients(itemId)` | `ItemNutrients` | `['itemNutrients', itemId]` |
// | `useAllItemNutrients()` | `AllItemNutrients` | `['allItemNutrients']` |
// | `useItemsByEffect(picks)` | `ItemsByEffect` | `['itemsByEffect', picks]`: `effectGroupsOf` over every item |
// | `useReferenceOverride()` | `SetReferenceOverride`, `KeepReferenceOverride`, `RestoreReference` | `setReferenceOverride`, `keepReferenceOverride`, `restoreReference` |
// | `useOwnReferenceWrites()` | the own row mutations | the own row writers |
// | `useSetItemNutrients()` | `SetItemNutrients` | `setItemNutrients` |
// | `useReplaceItemNutrients()` | `BulkUpsertNutrientData` (`itemNutrients` only), `SetItemNutrients` for an item that loses a row | `replaceItemNutrients` |
// | `useConvertTags()` | `ConvertTagsToNutrients` | `convertTagsToNutrients` |
//
// Cloud reads use `cache-and-network` with the usual pair of rules
// (`hooks/CLAUDE.md`, *Cloud read fetch policy*). The live kind `CATALOG`
// refetches the five reads (`QUERIES_BY_KIND.CATALOG`).
//
// After a cloud write the hook reads the five queries again by name
// (`refetchAfterWrite`); the conversion reads every active query (it also
// changes tags and items). After a local write it invalidates the keys
// above (the conversion: every key). A refusal with one of the shared
// reasons rejects as `ReferenceWriteError` in both modes; `TextTooLongError`
// and `LinksInvalidError` are local only (the forms check first).

/** The names of the reads a nutrient write can change. */
const REFERENCE_READS = [
  'Nutrients',
  'Effects',
  'ItemNutrients',
  'AllItemNutrients',
  'ItemsByEffect',
] as const

const LOCAL_REFERENCE_KEYS = [
  ['reference'],
  ['itemNutrients'],
  ['allItemNutrients'],
  ['itemsByEffect'],
] as const

interface ReadResult<T> {
  data: T | undefined
  isLoading: boolean
  isError: boolean
}

function useLocalReference(enabled: boolean) {
  return useQuery({
    queryKey: ['reference'],
    queryFn: getLocalReference,
    enabled,
  })
}

/** Every nutrient: built-in rows first, in the order of the data, then the own rows. */
export function useNutrients(): ReadResult<NutrientView[]> {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const local = useLocalReference(!isCloud)
  const cloud = useNutrientsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })
  if (isCloud) {
    return {
      data: cloud.data?.nutrients.map(nutrientViewOfWire),
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data ? nutrientViewsOf(local.data) : undefined,
    isLoading: local.isPending,
    isError: local.isError,
  }
}

/** Every effect: built-in rows first, then the own rows. */
export function useEffects(): ReadResult<EffectView[]> {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const local = useLocalReference(!isCloud)
  const cloud = useEffectsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })
  if (isCloud) {
    return {
      data: cloud.data?.effects.map(effectViewOfWire),
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data ? effectViewsOf(local.data) : undefined,
    isLoading: local.isPending,
    isError: local.isError,
  }
}

/**
 * The nutrients of one item, `declined` rows included. Skipped while
 * `itemId` is `undefined`. Cloud: an item the answer does not hold (deleted,
 * or another household's) reads as an empty list.
 */
export function useItemNutrients(
  itemId: string | undefined,
): ReadResult<ItemNutrientView[]> {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const local = useQuery({
    queryKey: ['itemNutrients', itemId],
    queryFn: async () =>
      (await getItemNutrients(itemId ?? '')).map(itemNutrientViewOfRow),
    enabled: !isCloud && !!itemId,
  })
  const cloud = useItemNutrientsQuery({
    variables: { id: itemId ?? '' },
    skip: !isCloud || !itemId,
    fetchPolicy: 'cache-and-network',
  })
  if (isCloud) {
    const item = cloud.data?.item
    return {
      data: cloud.data
        ? item && item.id === itemId
          ? item.nutrients.map(itemNutrientViewOfWire)
          : []
        : undefined,
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data,
    isLoading: !!itemId && local.isPending,
    isError: local.isError,
  }
}

/**
 * The nutrients of every item, `declined` rows included, by item id. "Add
 * from template" reads it to find the open suggestions of the household's
 * items (design 10.3.5).
 */
export function useAllItemNutrients(): ReadResult<
  Map<string, ItemNutrientView[]>
> {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const local = useQuery({
    queryKey: ['allItemNutrients'],
    queryFn: async () => {
      const byItem = new Map<string, ItemNutrientView[]>()
      for (const row of await getAllItemNutrients()) {
        const list = byItem.get(row.itemId) ?? []
        list.push(itemNutrientViewOfRow(row))
        byItem.set(row.itemId, list)
      }
      return byItem
    },
    enabled: !isCloud,
  })
  const cloud = useAllItemNutrientsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })
  const cloudItems = cloud.data?.items
  const cloudMap = useMemo(
    () =>
      cloudItems
        ? new Map(
            cloudItems.map((item) => [
              item.id,
              item.nutrients.map(itemNutrientViewOfWire),
            ]),
          )
        : undefined,
    [cloudItems],
  )
  if (isCloud) {
    return {
      data: cloudMap,
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data,
    isLoading: local.isPending,
    isError: local.isError,
  }
}

/** The local answer of `itemsByEffect`: the same pure function the server runs. */
export async function localItemsByEffect(
  picks: readonly EffectPick[],
): Promise<ItemsByEffectView> {
  const [reference, rows, itemIds] = await Promise.all([
    getLocalReference(),
    getAllItemNutrients(),
    db.items.toCollection().primaryKeys(),
  ])
  const byItem = new Map<
    string,
    { nutrientRef: string; level: (typeof rows)[number]['level'] }[]
  >()
  for (const row of rows) {
    const list = byItem.get(row.itemId) ?? []
    list.push({ nutrientRef: row.nutrientRef, level: row.level })
    byItem.set(row.itemId, list)
  }
  const items = (itemIds as string[]).map((id) => ({
    id,
    nutrients: byItem.get(id) ?? [],
  }))
  return itemsByEffectOfGroups(effectGroupsOf(items, picks, reference))
}

/**
 * The effect filter's groups for these picks (design 10.11.1). Skipped while
 * `picks` is `undefined` or empty. Only item ids: the lists join them to the
 * items they already read.
 */
export function useItemsByEffect(
  picks: readonly EffectPick[] | undefined,
): ReadResult<ItemsByEffectView> {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const enabled = !!picks && picks.length > 0
  const local = useQuery({
    queryKey: ['itemsByEffect', picks],
    queryFn: () => localItemsByEffect(picks ?? []),
    enabled: !isCloud && enabled,
  })
  const cloud = useItemsByEffectQuery({
    variables: {
      picks: (picks ?? []).map((p) => ({
        effectRef: p.effectRef,
        direction: p.direction,
        ...(p.minEvidence !== undefined ? { minEvidence: p.minEvidence } : {}),
      })),
    },
    skip: !isCloud || !enabled,
    fetchPolicy: 'cache-and-network',
  })
  if (isCloud) {
    return {
      data: cloud.data
        ? itemsByEffectOfWire(cloud.data.itemsByEffect)
        : undefined,
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data,
    isLoading: enabled && local.isPending,
    isError: local.isError,
  }
}

// ── The writes ──

async function invalidateLocal(queryClient: QueryClient): Promise<void> {
  await Promise.all(
    LOCAL_REFERENCE_KEYS.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey: [...queryKey] }),
    ),
  )
}

/**
 * One write in both modes: the local writer, or the cloud mutation (its
 * refusal turned into `ReferenceWriteError`), then the reads again. Reports
 * `isPending` while any write of this hook runs.
 */
function useReferenceWrite(scope: 'reference' | 'all' = 'reference') {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const [running, setRunning] = useState(0)
  const run = useCallback(
    async <T>(local: () => Promise<T>, cloud: () => Promise<T>): Promise<T> => {
      setRunning((n) => n + 1)
      try {
        if (mode === 'cloud') {
          let answer: T
          try {
            answer = await cloud()
          } catch (err) {
            throw referenceWriteError(err)
          }
          await refetchAfterWrite(
            scope === 'all' ? 'active' : [...REFERENCE_READS],
          )
          return answer
        }
        const answer = await local()
        if (scope === 'all') await queryClient.invalidateQueries()
        else await invalidateLocal(queryClient)
        return answer
      } finally {
        setRunning((n) => n - 1)
      }
    },
    [mode, queryClient, refetchAfterWrite, scope],
  )
  return { run, isPending: running > 0 || isRefetching }
}

/** A link list for a GraphQL input: `{ url, kind, title }`, nothing else. */
function linkInputs(links: readonly LinkInputLike[] | null | undefined) {
  if (links == null) return links
  return links.map((l) => ({
    url: l.url ?? '',
    kind: l.kind ?? null,
    title: l.title ?? null,
  }))
}

function namesInput(names: ReferenceNames | null | undefined) {
  if (names == null) return names
  return toNamePairs(names)
}

/** Only the keys the caller gave: a key left out keeps the stored value on the server. */
function definedKeys<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined),
  ) as Partial<T>
}

/**
 * Household versions of built-in rows (design 10.2.3): make or edit one
 * (`setOverride`), "Keep the household version" (`keep`), "Use the built-in
 * value" (`restore`). `keep` and `restore` answer `false` when there is no
 * version.
 */
export function useReferenceOverride() {
  const client = useApolloClient()
  const { run, isPending } = useReferenceWrite()
  return {
    setOverride: (
      kind: ReferenceKind,
      key: string,
      fields: ReferenceOverrideFields,
    ): Promise<void> =>
      run(
        () => setReferenceOverride(kind, key, fields),
        async () => {
          await client.mutate({
            mutation: SetReferenceOverrideDocument,
            variables: {
              input: definedKeys({
                kind,
                key,
                names: namesInput(fields.names),
                description: fields.description,
                links: linkInputs(fields.links),
                direction: fields.direction,
                goodDirection: fields.goodDirection,
                hidden: fields.hidden,
              }) as never,
            },
          })
        },
      ),
    keep: (kind: ReferenceKind, key: string): Promise<boolean> =>
      run(
        () => keepReferenceOverride(kind, key),
        async () => {
          const result = await client.mutate<KeepReferenceOverrideMutation>({
            mutation: KeepReferenceOverrideDocument,
            variables: { kind, key },
          })
          return result.data?.keepReferenceOverride ?? false
        },
      ),
    restore: (kind: ReferenceKind, key: string): Promise<boolean> =>
      run(
        () => restoreReference(kind, key),
        async () => {
          const result = await client.mutate<RestoreReferenceMutation>({
            mutation: RestoreReferenceDocument,
            variables: { kind, key },
          })
          return result.data?.restoreReference ?? false
        },
      ),
    isPending,
  }
}

function nutrientInput(input: NutrientWriteInput) {
  return definedKeys({
    names: namesInput(input.names),
    description: input.description,
    parentRef: input.parentRef,
    links: linkInputs(input.links),
  })
}

function effectInput(input: EffectWriteInput) {
  return definedKeys({
    names: namesInput(input.names),
    description: input.description,
    goodDirection: input.goodDirection,
    links: linkInputs(input.links),
  })
}

/** The id inside an own ref `h:<id>`; a plain id is passed as it is. */
function ownId(refOrId: string): string {
  return refOrId.startsWith('h:') ? refOrId.slice(2) : refOrId
}

/**
 * The household's own nutrients, effects and links. The creates and
 * `setNutrientEffect` answer the new row's ref (`h:<id>`). The update and
 * delete calls take the own ref or the plain id.
 */
export function useOwnReferenceWrites() {
  const client = useApolloClient()
  const { run, isPending } = useReferenceWrite()
  return {
    createNutrient: (input: NutrientWriteInput): Promise<string> =>
      run(
        () => createNutrient(input),
        async () => {
          const result = await client.mutate<CreateNutrientMutation>({
            mutation: CreateNutrientDocument,
            variables: { input: nutrientInput(input) as never },
          })
          return result.data?.createNutrient.ref ?? ''
        },
      ),
    updateNutrient: (ref: string, input: NutrientWriteInput): Promise<void> =>
      run(
        () => updateNutrient(ownId(ref), input),
        async () => {
          await client.mutate({
            mutation: UpdateNutrientDocument,
            variables: { id: ownId(ref), input: nutrientInput(input) as never },
          })
        },
      ),
    deleteNutrient: (ref: string, deleteChildren = false): Promise<boolean> =>
      run(
        () => deleteNutrient(ownId(ref), deleteChildren),
        async () => {
          const result = await client.mutate<DeleteNutrientMutation>({
            mutation: DeleteNutrientDocument,
            variables: { id: ownId(ref), deleteChildren },
          })
          return result.data?.deleteNutrient ?? false
        },
      ),
    createEffect: (input: EffectWriteInput): Promise<string> =>
      run(
        () => createEffect(input),
        async () => {
          const result = await client.mutate<CreateEffectMutation>({
            mutation: CreateEffectDocument,
            variables: { input: effectInput(input) as never },
          })
          return result.data?.createEffect.ref ?? ''
        },
      ),
    updateEffect: (ref: string, input: EffectWriteInput): Promise<void> =>
      run(
        () => updateEffect(ownId(ref), input),
        async () => {
          await client.mutate({
            mutation: UpdateEffectDocument,
            variables: { id: ownId(ref), input: effectInput(input) as never },
          })
        },
      ),
    deleteEffect: (ref: string): Promise<boolean> =>
      run(
        () => deleteEffect(ownId(ref)),
        async () => {
          const result = await client.mutate<DeleteEffectMutation>({
            mutation: DeleteEffectDocument,
            variables: { id: ownId(ref) },
          })
          return result.data?.deleteEffect ?? false
        },
      ),
    setNutrientEffect: (input: NutrientEffectWriteInput): Promise<string> =>
      run(
        () => setNutrientEffect(input),
        async () => {
          const result = await client.mutate<SetNutrientEffectMutation>({
            mutation: SetNutrientEffectDocument,
            variables: {
              input: definedKeys({
                nutrientRef: input.nutrientRef,
                effectRef: input.effectRef,
                direction: input.direction,
                description: input.description,
                links: linkInputs(input.links),
              }) as never,
            },
          })
          return result.data?.setNutrientEffect.ref ?? ''
        },
      ),
    removeNutrientEffect: (ref: string): Promise<boolean> =>
      run(
        () => removeNutrientEffect(ownId(ref)),
        async () => {
          const result = await client.mutate<RemoveNutrientEffectMutation>({
            mutation: RemoveNutrientEffectDocument,
            variables: { id: ownId(ref) },
          })
          return result.data?.removeNutrientEffect ?? false
        },
      ),
    isPending,
  }
}

/** Replace an item's whole nutrient list, `declined` rows included. */
export function useSetItemNutrients() {
  const client = useApolloClient()
  const { run, isPending } = useReferenceWrite()
  return {
    setItemNutrients: (
      itemId: string,
      nutrients: readonly ItemNutrientWriteInput[],
    ): Promise<void> =>
      run(
        () => setItemNutrients(itemId, nutrients),
        async () => {
          await client.mutate({
            mutation: SetItemNutrientsDocument,
            variables: {
              itemId,
              nutrients: nutrients.map(
                (n) =>
                  definedKeys({
                    nutrientRef: n.nutrientRef,
                    level: n.level,
                    amount: n.amount,
                    unit: n.unit,
                    basis: n.basis,
                    links: linkInputs(n.links),
                  }) as never,
              ),
            },
          })
        },
      ),
    isPending,
  }
}

function itemNutrientWire(n: ItemNutrientWriteInput) {
  return definedKeys({
    nutrientRef: n.nutrientRef,
    level: n.level,
    amount: n.amount,
    unit: n.unit,
    basis: n.basis,
    links: linkInputs(n.links),
  })
}

/**
 * Replace the whole nutrient list of several items (the template's write,
 * `lib/templateNutrients.ts`). Local: one `rw` transaction. Cloud: ONE
 * `bulkUpsertNutrientData` call with only `itemNutrients` for the items that
 * only gain or change rows; an item that also loses a row
 * (`dropsRows`, only when a new app version removes a template nutrient)
 * gets its own `setItemNutrients`. A row the server skips rejects the
 * promise, so the caller can say the write failed.
 */
export function useReplaceItemNutrients() {
  const client = useApolloClient()
  const { run, isPending } = useReferenceWrite()
  return {
    replaceItemNutrients: (
      entries: readonly ItemNutrientReplace[],
    ): Promise<void> =>
      entries.length === 0
        ? Promise.resolve()
        : run(
            () => replaceItemNutrients(entries),
            async () => {
              const upserts = entries.filter((e) => !e.dropsRows)
              const rows = upserts.flatMap((e) =>
                e.rows.map((n) => ({
                  itemId: e.itemId,
                  ...itemNutrientWire(n),
                })),
              )
              if (rows.length > 0) {
                const answer =
                  await client.mutate<BulkUpsertNutrientDataMutation>({
                    mutation: BulkUpsertNutrientDataDocument,
                    variables: {
                      input: { itemNutrients: rows as never },
                    },
                  })
                const skipped = answer.data?.bulkUpsertNutrientData.skipped ?? 0
                if (skipped > 0) {
                  throw new Error(
                    `${skipped} item nutrient rows were not written`,
                  )
                }
              }
              for (const entry of entries.filter((e) => e.dropsRows)) {
                await client.mutate({
                  mutation: SetItemNutrientsDocument,
                  variables: {
                    itemId: entry.itemId,
                    nutrients: entry.rows.map(itemNutrientWire) as never,
                  },
                })
              }
            },
          ),
    isPending,
  }
}

/**
 * Turn composition tags into nutrients in ONE call (cloud) or one `rw`
 * transaction (local) (design 10.8). Every read is refreshed after it: it
 * changes tags and items too.
 */
export function useConvertTags() {
  const client = useApolloClient()
  const { run, isPending } = useReferenceWrite('all')
  return {
    convert: (
      rows: readonly TagConversionRowInput[],
    ): Promise<TagConversionResult> =>
      run(
        () => convertTagsToNutrients(rows),
        async () => {
          const result = await client.mutate<ConvertTagsToNutrientsMutation>({
            mutation: ConvertTagsToNutrientsDocument,
            variables: {
              input: {
                rows: rows.map(
                  (r) =>
                    definedKeys({
                      tagId: r.tagId,
                      action: r.action,
                      nutrientRef: r.nutrientRef ?? undefined,
                      names: r.names ? toNamePairs(r.names) : undefined,
                    }) as never,
                ),
              },
            },
          })
          const answer = result.data?.convertTagsToNutrients
          return {
            converted: answer?.converted ?? 0,
            created: answer?.created ?? 0,
            deleted: answer?.deleted ?? 0,
            skipped: [...(answer?.skipped ?? [])],
          }
        },
      ),
    isPending,
  }
}
