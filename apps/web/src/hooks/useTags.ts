import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { db } from '@/db'
import {
  createTag,
  createTagType,
  deleteTag,
  deleteTagType,
  getAllTags,
  getAllTagTypes,
  getItemCountByTag,
  getItemCountsByTag,
  getTagCountByType,
  getTagsByType,
  updateTag,
  updateTagType,
} from '@/db/operations'
import {
  GetTagsDocument,
  GetTagTypesDocument,
  useCreateTagMutation,
  useCreateTagTypeMutation,
  useDeleteTagMutation,
  useDeleteTagTypeMutation,
  useGetTagsByTypeQuery,
  useGetTagsQuery,
  useGetTagTypesQuery,
  useItemCountByTagQuery,
  useItemCountsByTagQuery,
  useTagCountByTypeQuery,
  useUpdateTagMutation,
  useUpdateTagTypeMutation,
} from '@/generated/graphql'
import { namesVar, withNewNames } from '@/lib/catalogNameInput'
import { descriptionVar } from '@/lib/descriptionInput'
import { deserializeTag, deserializeTagType } from '@/lib/deserialization'
import { buildDepthFirstTagList, getTagAndDescendantIds } from '@/lib/tagUtils'
import type { LocalizedNames, Tag, TagColor, TagType } from '@/types'
import { useDataMode } from './useDataMode'
import { useAppLanguage } from './useDisplayName'

export function useTagTypes() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['tagTypes'],
    queryFn: getAllTagTypes,
    enabled: !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useGetTagTypesQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  // Turn the GraphQL names pairs into a map (`deserialize*` in
  // lib/deserialization.ts). Memoised, so the list keeps its identity while
  // the Apollo result is the same, the way Apollo's own array did.
  const cloudData = useMemo(
    () =>
      cloud.data?.tagTypes.map((row) =>
        deserializeTagType(row as Record<string, unknown>),
      ),
    [cloud.data],
  )

  if (isCloud) {
    return {
      data: cloudData,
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

// A create may carry a names map the caller chose for the NEW row (catalog
// names PR 5); it is sent as pairs. An update takes a map only in
// `newNames`, never inside `updates` (see lib/catalogNameInput.ts for why).
type CreateTagTypeVars = {
  name: string
  names?: LocalizedNames
  color?: TagColor
}
type TagTypeUpdateVars = {
  id: string
  updates: Partial<Omit<TagType, 'names'>>
  newNames?: LocalizedNames
}

export function useCreateTagType() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: (input: CreateTagTypeVars) => createTagType(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tagTypes'] })
    },
  })

  const [cloudCreate, { loading: cloudCreateLoading }] =
    useCreateTagTypeMutation({
      refetchQueries: [{ query: GetTagTypesDocument }],
    })

  if (mode === 'cloud') {
    const toVars = (input: CreateTagTypeVars) => ({
      name: input.name,
      ...namesVar(input.names),
      color: input.color ?? 'teal',
    })
    return {
      mutate: (
        input: CreateTagTypeVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudCreate({ variables: toVars(input) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (input: CreateTagTypeVars) =>
        cloudCreate({ variables: toVars(input) }).then((r) =>
          r.data?.createTagType
            ? deserializeTagType(
                r.data.createTagType as Record<string, unknown>,
              )
            : undefined,
        ),
      isPending: cloudCreateLoading,
    }
  }

  return localMutation
}

export function useUpdateTagType() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: ({ id, updates, newNames }: TagTypeUpdateVars) =>
      updateTagType(id, withNewNames(updates, newNames)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tagTypes'] })
    },
  })

  const [cloudUpdate, { loading: cloudUpdateLoading }] =
    useUpdateTagTypeMutation({
      refetchQueries: [{ query: GetTagTypesDocument }],
    })

  if (mode === 'cloud') {
    const toVars = ({ id, updates, newNames }: TagTypeUpdateVars) => ({
      id,
      ...(updates.name !== undefined && { name: updates.name }),
      ...namesVar(newNames),
      ...(updates.color !== undefined && { color: updates.color }),
      ...descriptionVar(updates),
    })
    return {
      mutate: (
        vars: TagTypeUpdateVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudUpdate({ variables: toVars(vars) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (vars: TagTypeUpdateVars) =>
        cloudUpdate({ variables: toVars(vars) }).then((r) =>
          r.data?.updateTagType
            ? deserializeTagType(
                r.data.updateTagType as Record<string, unknown>,
              )
            : undefined,
        ),
      isPending: cloudUpdateLoading,
    }
  }

  return localMutation
}

export function useDeleteTagType() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: deleteTagType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tagTypes'] })
      queryClient.invalidateQueries({ queryKey: ['tags'] })
      queryClient.invalidateQueries({ queryKey: ['items'] })
    },
  })

  const [cloudDelete, { loading: cloudDeleteLoading }] =
    useDeleteTagTypeMutation({
      refetchQueries: [
        { query: GetTagTypesDocument },
        { query: GetTagsDocument },
      ],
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
        cloudDelete({ variables: { id } }).then((r) => r.data?.deleteTagType),
      isPending: cloudDeleteLoading,
    }
  }

  return localMutation
}

export function useTags() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['tags'],
    queryFn: getAllTags,
    enabled: !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useGetTagsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  // Turn the GraphQL names pairs into a map (`deserialize*` in
  // lib/deserialization.ts). Memoised, so the list keeps its identity while
  // the Apollo result is the same, the way Apollo's own array did.
  const cloudData = useMemo(
    () =>
      cloud.data?.tags.map((row) =>
        deserializeTag(row as Record<string, unknown>),
      ),
    [cloud.data],
  )

  if (isCloud) {
    return {
      data: cloudData,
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

/**
 * Returns all tags (optionally filtered by typeId) in depth-first order,
 * with each tag annotated with its depth in the hierarchy (0 = top-level).
 *
 * Order: each top-level tag is emitted first, then all of its descendants
 * recursively, before moving to the next top-level tag.
 */
export function useTagsWithDepth(typeId?: string) {
  const { data, isLoading, isError } = useTags()
  const language = useAppLanguage()

  const sorted = data
    ? buildDepthFirstTagList(data, language, typeId)
    : undefined

  return { data: sorted, isLoading, isError }
}

export function useTagsByType(typeId: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['tags', 'byType', typeId],
    queryFn: () => getTagsByType(typeId),
    enabled: !!typeId && !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useGetTagsByTypeQuery({
    variables: { typeId },
    skip: !isCloud || !typeId,
    fetchPolicy: 'cache-and-network',
  })

  // Turn the GraphQL names pairs into a map (`deserialize*` in
  // lib/deserialization.ts). Memoised, so the list keeps its identity while
  // the Apollo result is the same, the way Apollo's own array did.
  const cloudData = useMemo(
    () =>
      cloud.data?.tagsByType.map((row) =>
        deserializeTag(row as Record<string, unknown>),
      ),
    [cloud.data],
  )

  if (isCloud) {
    return {
      data: cloudData,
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

export function useCreateTag() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: (input: Omit<Tag, 'id'>) => createTag(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tags'] })
    },
  })

  const [cloudCreate, { loading: cloudCreateLoading }] = useCreateTagMutation({
    refetchQueries: [{ query: GetTagsDocument }],
  })

  if (mode === 'cloud') {
    const toVars = (input: Omit<Tag, 'id'>) => ({
      name: input.name,
      // A map the caller chose for the NEW tag. The web's create paths send
      // one (catalog names PR 5); `name` alone is for old callers and tests.
      ...namesVar(input.names),
      typeId: input.typeId,
      ...(input.parentId !== undefined && { parentId: input.parentId }),
    })
    return {
      mutate: (
        input: Omit<Tag, 'id'>,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudCreate({ variables: toVars(input) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (input: Omit<Tag, 'id'>) =>
        cloudCreate({ variables: toVars(input) }).then((r) =>
          r.data?.createTag
            ? deserializeTag(r.data.createTag as Record<string, unknown>)
            : undefined,
        ),
      isPending: cloudCreateLoading,
    }
  }

  return localMutation
}

type TagUpdateVars = {
  id: string
  updates: Partial<Omit<Tag, 'names'>>
  newNames?: LocalizedNames
}

export function useUpdateTag() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: ({ id, updates, newNames }: TagUpdateVars) =>
      updateTag(id, withNewNames(updates, newNames)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tags'] })
    },
  })

  const [cloudUpdate, { loading: cloudUpdateLoading }] = useUpdateTagMutation({
    refetchQueries: [{ query: GetTagsDocument }],
  })

  if (mode === 'cloud') {
    const toVars = ({ id, updates, newNames }: TagUpdateVars) => ({
      id,
      ...(updates.name !== undefined && { name: updates.name }),
      ...namesVar(newNames),
      ...(updates.typeId !== undefined && { typeId: updates.typeId }),
      ...(updates.parentId !== undefined && { parentId: updates.parentId }),
      ...descriptionVar(updates),
    })
    return {
      mutate: (
        vars: TagUpdateVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudUpdate({ variables: toVars(vars) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (vars: TagUpdateVars) =>
        cloudUpdate({ variables: toVars(vars) }).then((r) =>
          r.data?.updateTag
            ? deserializeTag(r.data.updateTag as Record<string, unknown>)
            : undefined,
        ),
      isPending: cloudUpdateLoading,
    }
  }

  return localMutation
}

export function useDeleteTag() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: async ({
      id,
      deleteChildren = false,
    }: {
      id: string
      deleteChildren?: boolean
    }) => {
      if (deleteChildren) {
        // Recursively delete all descendants, then the tag itself
        const allTags = await getAllTags()
        const idsToDelete = getTagAndDescendantIds(id, allTags)
        for (const tagId of idsToDelete) {
          await deleteTag(tagId)
        }
      } else {
        // Reparent direct children to top-level (clear parentId), then delete
        const allTags = await getAllTags()
        const directChildren = allTags.filter((t) => t.parentId === id)
        for (const child of directChildren) {
          // Use Dexie modify to delete the parentId field entirely (exactOptionalPropertyTypes)
          await db.tags
            .where('id')
            .equals(child.id)
            .modify((t) => {
              delete t.parentId
            })
        }
        await deleteTag(id)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tags'] })
      queryClient.invalidateQueries({ queryKey: ['items'] })
    },
  })

  const [cloudDelete, { loading: cloudDeleteLoading }] = useDeleteTagMutation({
    refetchQueries: [{ query: GetTagsDocument }],
  })

  if (mode === 'cloud') {
    return {
      mutate: (
        {
          id,
          deleteChildren = false,
        }: { id: string; deleteChildren?: boolean },
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudDelete({ variables: { id, deleteChildren } }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: ({
        id,
        deleteChildren = false,
      }: {
        id: string
        deleteChildren?: boolean
      }) =>
        cloudDelete({ variables: { id, deleteChildren } }).then(
          (r) => r.data?.deleteTag,
        ),
      isPending: cloudDeleteLoading,
    }
  }

  return localMutation
}

export function useItemCountByTag(tagId: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['items', 'countByTag', tagId],
    queryFn: () => getItemCountByTag(tagId),
    enabled: !!tagId && !isCloud,
  })

  const cloud = useItemCountByTagQuery({
    variables: { tagId },
    fetchPolicy: 'cache-and-network',
    skip: !isCloud || !tagId,
  })

  if (isCloud) {
    return {
      data: cloud.data?.itemCountByTag as number | undefined,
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

const NO_COUNTS: ReadonlyMap<string, number> = new Map()

/**
 * The direct item count of every tag, from ONE request in cloud
 * (`ItemCountsByTag`) and one Dexie pass in local mode. Settings › Tags
 * passes each badge its count from this map, so no badge sends its own
 * `ItemCountByTag` (docs/features/tags/2026-12-05-item-counts-by-tag-design.md).
 * A tag with no item is not in the map: read it with `?? 0`.
 *
 * The same count as `useItemCountByTag` (direct assignments only). It is
 * NOT `useTagItemCounts`, which also counts each tag's descendants.
 */
export function useItemCountsByTag() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  // Under the `items` key, so every write that invalidates `['items']`
  // refreshes it, like `useItemCountByTag`'s `['items', 'countByTag', id]`.
  const local = useQuery({
    queryKey: ['items', 'countsByTag'],
    queryFn: getItemCountsByTag,
    enabled: !isCloud,
  })

  const cloud = useItemCountsByTagQuery({
    fetchPolicy: 'cache-and-network',
    skip: !isCloud,
  })

  const cloudCounts = useMemo(
    () =>
      cloud.data
        ? new Map(cloud.data.itemCountsByTag.map((r) => [r.tagId, r.count]))
        : undefined,
    [cloud.data],
  )

  if (isCloud) {
    return {
      data: (cloudCounts ?? NO_COUNTS) as ReadonlyMap<string, number>,
      // `&& !cloud.data`: see `useItemCountByTag`
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: (local.data ?? NO_COUNTS) as ReadonlyMap<string, number>,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

export function useTagCountByType(typeId: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['tags', 'countByType', typeId],
    queryFn: () => getTagCountByType(typeId),
    enabled: !!typeId && !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useTagCountByTypeQuery({
    variables: { typeId },
    skip: !isCloud || !typeId,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data?.tagCountByType as number | undefined,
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
