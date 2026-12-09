import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createShelf,
  deleteShelf,
  getShelf,
  listShelves,
  reorderShelfItems,
  reorderShelves,
  updateShelf,
} from '@/db/operations'
import {
  GetShelvesDocument,
  useCreateShelfMutation as useCreateShelfMutationGql,
  useDeleteShelfMutation as useDeleteShelfMutationGql,
  useGetShelfQuery,
  useGetShelvesQuery,
  useReorderShelfItemsMutation as useReorderShelfItemsMutationGql,
  useReorderShelvesMutation as useReorderShelvesMutationGql,
  useUpdateShelfMutation as useUpdateShelfMutationGql,
} from '@/generated/graphql'
import { namesVar, withNewNames } from '@/lib/catalogNameInput'
import { descriptionVar } from '@/lib/descriptionInput'
import { deserializeShelf } from '@/lib/deserialization'
import type {
  ConsumableRule,
  FilterConfig,
  LocalizedNames,
  NamePair,
  Shelf,
} from '@/types'
import { consumableRuleOf } from '@/types'
import { useDataMode } from './useDataMode'

export function useShelvesQuery() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['shelves'],
    queryFn: listShelves,
    enabled: !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useGetShelvesQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data?.shelves.map((s) =>
        deserializeShelf(s as Record<string, unknown>),
      ),
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

export function useShelfQuery(id: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['shelves', id],
    queryFn: () => getShelf(id),
    enabled: !!id && !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useGetShelfQuery({
    variables: { id },
    skip: !isCloud || !id,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data?.shelf
        ? deserializeShelf(cloud.data.shelf as Record<string, unknown>)
        : undefined,
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

// Map local FilterConfig to the GraphQL FilterConfigInput shape.
//
// `consumable` is ALWAYS sent. The server keeps the stored rule when the key
// is absent (an old bundle does not know it), and removes it for `null`
// (shelf consumable decision C6). This web knows the whole rule, so "All"
// must go out as an explicit `null`, or a change to "All" would be lost.
// Exported for its test.
export function toGqlFilterConfig(filterConfig: FilterConfig): {
  tagIds?: string[]
  vendorIds?: string[]
  recipeIds?: string[]
  consumable: ConsumableRule | null
} {
  const gql: {
    tagIds?: string[]
    vendorIds?: string[]
    recipeIds?: string[]
    consumable: ConsumableRule | null
  } = { consumable: consumableRuleOf(filterConfig.consumable) ?? null }
  if (filterConfig.tagIds) gql.tagIds = filterConfig.tagIds
  if (filterConfig.vendorIds) gql.vendorIds = filterConfig.vendorIds
  if (filterConfig.recipeIds) gql.recipeIds = filterConfig.recipeIds
  return gql
}

type CreateShelfVars = Omit<Shelf, 'id' | 'createdAt' | 'updatedAt'>
// An update takes a names map only in `newNames`, never inside `data` (see
// lib/catalogNameInput.ts for why). A create may carry a map the caller
// chose for the NEW shelf (catalog names PR 5); it is sent as pairs.
type ShelfUpdateVars = {
  id: string
  data: Partial<Omit<Shelf, 'id' | 'createdAt' | 'names'>>
  newNames?: LocalizedNames
}

const deserializeShelfResult = (raw: unknown): Shelf | undefined =>
  raw ? deserializeShelf(raw as Record<string, unknown>) : undefined

export function useCreateShelfMutation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: (data: CreateShelfVars) => createShelf(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shelves'] })
    },
  })

  const [cloudCreate, { loading: cloudCreateLoading }] =
    useCreateShelfMutationGql({
      refetchQueries: [{ query: GetShelvesDocument }],
    })

  if (mode === 'cloud') {
    const toVars = (data: CreateShelfVars) => ({
      name: data.name,
      ...namesVar(data.names),
      type: data.type,
      ...(data.filterConfig
        ? { filterConfig: toGqlFilterConfig(data.filterConfig) }
        : {}),
      ...(data.itemIds ? { itemIds: data.itemIds } : {}),
    })
    return {
      mutate: (
        data: CreateShelfVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudCreate({ variables: toVars(data) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (data: CreateShelfVars) =>
        cloudCreate({ variables: toVars(data) }).then((r) =>
          deserializeShelfResult(r.data?.createShelf),
        ),
      isPending: cloudCreateLoading,
    }
  }

  return localMutation
}

export function useUpdateShelfMutation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: ({ id, data, newNames }: ShelfUpdateVars) =>
      updateShelf(id, withNewNames(data, newNames)),
    // RETURNED, not fire-and-forget: `mutateAsync` awaits what `onSuccess`
    // returns, so returning the invalidation makes the caller's `await`
    // resolve only once the refetch has landed. The search tail's group action
    // re-enables every row in a `finally` after that await
    // (`useItemSearchTailWiring`) while appending to a `shelf.itemIds` array
    // captured from the render closure — re-enabling against a stale array
    // drops one of two quick presses. One key is enough: invalidation matches
    // by PREFIX, so `['shelves']` already covers `['shelves', id]`.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shelves'] }),
  })

  const [cloudUpdate, { loading: cloudUpdateLoading }] =
    useUpdateShelfMutationGql({
      refetchQueries: [{ query: GetShelvesDocument }],
    })

  if (mode === 'cloud') {
    const toVars = ({ id, data, newNames }: ShelfUpdateVars) => {
      const vars: {
        id: string
        name?: string
        names?: NamePair[]
        type?: string
        order?: number
        // The shape `toGqlFilterConfig` returns: the rule is always sent,
        // `null` for "All" (C6).
        filterConfig?: ReturnType<typeof toGqlFilterConfig>
        itemIds?: string[]
        description?: string | null
      } = { id, ...namesVar(newNames), ...descriptionVar(data) }
      if (data.name !== undefined) vars.name = data.name
      if (data.type !== undefined) vars.type = data.type
      if (data.order !== undefined) vars.order = data.order
      if (data.filterConfig !== undefined) {
        vars.filterConfig = toGqlFilterConfig(data.filterConfig)
      }
      if (data.itemIds !== undefined) vars.itemIds = data.itemIds
      return vars
    }
    return {
      mutate: (
        vars: ShelfUpdateVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudUpdate({ variables: toVars(vars) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (vars: ShelfUpdateVars) =>
        cloudUpdate({ variables: toVars(vars) }).then((r) =>
          deserializeShelfResult(r.data?.updateShelf),
        ),
      isPending: cloudUpdateLoading,
    }
  }

  return localMutation
}

export function useDeleteShelfMutation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: (id: string) => deleteShelf(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shelves'] })
    },
  })

  const [cloudDelete, { loading: cloudDeleteLoading }] =
    useDeleteShelfMutationGql({
      refetchQueries: [{ query: GetShelvesDocument }],
    })

  if (mode === 'cloud') {
    return {
      mutate: (
        id: string,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudDelete({ variables: { id } }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (id: string) =>
        cloudDelete({ variables: { id } }).then((r) => r.data?.deleteShelf),
      isPending: cloudDeleteLoading,
    }
  }

  return localMutation
}

export function useReorderShelvesMutation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: (orderedIds: string[]) => reorderShelves(orderedIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shelves'] })
    },
  })

  const [cloudReorder, { loading: cloudReorderLoading }] =
    useReorderShelvesMutationGql({
      refetchQueries: [{ query: GetShelvesDocument }],
    })

  if (mode === 'cloud') {
    return {
      mutate: (
        orderedIds: string[],
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudReorder({ variables: { orderedIds } }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (orderedIds: string[]) =>
        cloudReorder({ variables: { orderedIds } }).then(
          (r) => r.data?.reorderShelves,
        ),
      isPending: cloudReorderLoading,
    }
  }

  return localMutation
}

export function useReorderShelfItemsMutation() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: ({
      shelfId,
      orderedItemIds,
    }: {
      shelfId: string
      orderedItemIds: string[]
    }) => reorderShelfItems(shelfId, orderedItemIds),
    onSuccess: (_, { shelfId }) => {
      queryClient.invalidateQueries({ queryKey: ['shelves', shelfId] })
    },
  })

  const [cloudReorderItems, { loading: cloudReorderItemsLoading }] =
    useReorderShelfItemsMutationGql({
      refetchQueries: [{ query: GetShelvesDocument }],
    })

  if (mode === 'cloud') {
    return {
      mutate: (
        {
          shelfId,
          orderedItemIds,
        }: { shelfId: string; orderedItemIds: string[] },
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudReorderItems({ variables: { shelfId, orderedItemIds } }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: ({
        shelfId,
        orderedItemIds,
      }: {
        shelfId: string
        orderedItemIds: string[]
      }) =>
        cloudReorderItems({ variables: { shelfId, orderedItemIds } }).then(
          (r) => r.data?.reorderShelfItems,
        ),
      isPending: cloudReorderItemsLoading,
    }
  }

  return localMutation
}
