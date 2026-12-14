import { useApolloClient } from '@apollo/client/react'
import { useCallback, useMemo } from 'react'
import { refetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  ApplyNamesDocument,
  type ApplyNamesMutation,
  type CatalogKind,
  DeleteNameSuggestionsDocument,
  type DeleteNameSuggestionsMutation,
  type NameFillInput,
  type NameSuggestionFieldsFragment,
  type NameSuggestionState,
  RejectNameSuggestionsDocument,
  type RejectNameSuggestionsMutation,
  RestoreNameSuggestionsDocument,
  type RestoreNameSuggestionsMutation,
  useNameSuggestionsQuery,
} from '@/generated/graphql'
import type { MissingNameField, NameSuggestionView } from '@/lib/missingNames'
import { useDataMode } from './useDataMode'

// Stored name suggestions (catalog templates design 9.6; plan PR M2). Cloud
// only: an AI agent sends them through the MCP tool `suggest_names`, and
// local mode has no server.
//
// | Hook | Server field | After the write |
// |---|---|---|
// | `useNameSuggestions(state)` | `nameSuggestions(state)` | — (a read) |
// | `useNameSuggestionWrites().apply(fills)` | `applyNames` | every ACTIVE query (names change on catalog rows) |
// | `.reject(ids)` | `rejectNameSuggestions` | `NameSuggestions` |
// | `.restore(ids)` | `restoreNameSuggestions` | `NameSuggestions` |
// | `.deleteForever(ids)` (plan PR M2b) | `deleteNameSuggestions` (rejected rows only) | `NameSuggestions` |
//
// Every write publishes household-level `CATALOG` to the OTHER tabs, and
// `NameSuggestions` is in `QUERIES_BY_KIND.CATALOG`. The tab that wrote gets
// no event, so each write reads again itself (`refetchAfterWrite`: a failed
// read does not reject a write that worked). The writes go through
// `useApolloClient().mutate`, like `useNutrients.ts`, so only the query hook
// is stubbed in `src/test/setup.ts`.

/** The server takes at most this many fills, or ids, per call. */
export const NAME_WRITE_LIMIT = 500

function toView(row: NameSuggestionFieldsFragment): NameSuggestionView {
  return {
    id: row.id,
    kind: row.kind,
    targetId: row.targetId,
    field: row.field as MissingNameField,
    lang: row.lang,
    text: row.text,
    by: row.suggestedBy?.displayName ?? null,
    createdAt: row.createdAt,
    rejectedAt: row.rejectedAt ?? null,
  }
}

/**
 * The household's stored suggestions in one state. `cache-and-network` with
 * the usual pair of rules (`hooks/CLAUDE.md`). Local mode: always `[]`.
 * `skip` (plan PR M2c): no request, and `[]` (a read-only name field on an
 * Info tab shows no proposals, so it does not ask).
 */
export function useNameSuggestions(
  state: NameSuggestionState,
  options: { skip?: boolean } = {},
): {
  data: NameSuggestionView[] | undefined
  isLoading: boolean
  isError: boolean
} {
  const { mode } = useDataMode()
  const skip = mode !== 'cloud' || options.skip === true
  const cloud = useNameSuggestionsQuery({
    variables: { state },
    skip,
    fetchPolicy: 'cache-and-network',
  })
  const rows = cloud.data?.nameSuggestions
  const data = useMemo(() => rows?.map(toView), [rows])
  if (skip) return { data: LOCAL_NONE, isLoading: false, isError: false }
  return {
    data,
    isLoading: cloud.loading && !cloud.data,
    isError: !!cloud.error && !cloud.data,
  }
}

const LOCAL_NONE: NameSuggestionView[] = []

/** One fill for `applyNames`. `kind` is the server's `CatalogKind`. */
export interface NameFill {
  kind: string
  targetId: string
  field: MissingNameField
  lang: string
  text: string
  suggestionId?: string
}

function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += NAME_WRITE_LIMIT) {
    out.push(list.slice(i, i + NAME_WRITE_LIMIT))
  }
  return out
}

/**
 * The three review writes. Cloud only: call them only in cloud mode. Each
 * sends at most `NAME_WRITE_LIMIT` per call and splits a longer list.
 * A refusal rejects.
 */
export function useNameSuggestionWrites(): {
  /** Fills empty languages. Answers how many were filled, and the skipped ids. */
  apply: (
    fills: readonly NameFill[],
  ) => Promise<{ filled: number; skipped: string[] }>
  reject: (ids: readonly string[]) => Promise<number>
  /** Answers how many were restored: 0 when the slot has a waiting one or the language is filled now. */
  restore: (ids: readonly string[]) => Promise<number>
  /** Deletes REJECTED suggestions forever. Answers how many were deleted. */
  deleteForever: (ids: readonly string[]) => Promise<number>
} {
  const client = useApolloClient()

  const apply = useCallback(
    async (fills: readonly NameFill[]) => {
      let filled = 0
      const skipped: string[] = []
      try {
        for (const part of chunks(fills)) {
          const input: NameFillInput[] = part.map((fill) => ({
            kind: fill.kind as CatalogKind,
            targetId: fill.targetId,
            field: fill.field,
            lang: fill.lang,
            text: fill.text,
            ...(fill.suggestionId ? { suggestionId: fill.suggestionId } : {}),
          }))
          const result = await client.mutate<ApplyNamesMutation>({
            mutation: ApplyNamesDocument,
            variables: { fills: input },
          })
          filled += result.data?.applyNames.filled ?? 0
          skipped.push(...(result.data?.applyNames.skipped ?? []))
        }
      } finally {
        // Also after a failed second part: the first part was written
        await refetchAfterWrite(client, 'active')
      }
      return { filled, skipped }
    },
    [client],
  )

  const reject = useCallback(
    async (ids: readonly string[]) => {
      let count = 0
      try {
        for (const part of chunks(ids)) {
          const result = await client.mutate<RejectNameSuggestionsMutation>({
            mutation: RejectNameSuggestionsDocument,
            variables: { ids: part },
          })
          count += result.data?.rejectNameSuggestions ?? 0
        }
      } finally {
        await refetchAfterWrite(client, ['NameSuggestions'])
      }
      return count
    },
    [client],
  )

  const restore = useCallback(
    async (ids: readonly string[]) => {
      let count = 0
      try {
        for (const part of chunks(ids)) {
          const result = await client.mutate<RestoreNameSuggestionsMutation>({
            mutation: RestoreNameSuggestionsDocument,
            variables: { ids: part },
          })
          count += result.data?.restoreNameSuggestions ?? 0
        }
      } finally {
        await refetchAfterWrite(client, ['NameSuggestions'])
      }
      return count
    },
    [client],
  )

  const deleteForever = useCallback(
    async (ids: readonly string[]) => {
      let count = 0
      try {
        for (const part of chunks(ids)) {
          const result = await client.mutate<DeleteNameSuggestionsMutation>({
            mutation: DeleteNameSuggestionsDocument,
            variables: { ids: part },
          })
          count += result.data?.deleteNameSuggestions ?? 0
        }
      } finally {
        await refetchAfterWrite(client, ['NameSuggestions'])
      }
      return count
    },
    [client],
  )

  return { apply, reject, restore, deleteForever }
}
