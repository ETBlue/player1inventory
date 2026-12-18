import { useApolloClient } from '@apollo/client/react'
import { useCallback, useMemo } from 'react'
import { refetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  AcceptLinkSuggestionsDocument,
  type AcceptLinkSuggestionsMutation,
  DeleteLinkSuggestionsDocument,
  type DeleteLinkSuggestionsMutation,
  type LinkSuggestionFieldsFragment,
  type LinkSuggestionState,
  RejectLinkSuggestionsDocument,
  type RejectLinkSuggestionsMutation,
  RestoreLinkSuggestionsDocument,
  type RestoreLinkSuggestionsMutation,
  useLinkSuggestionsQuery,
} from '@/generated/graphql'
import { useDataMode } from './useDataMode'

// Stored vendor link suggestions (vendor links design 4.4 and 4.7; plan PR
// V2b). Cloud only: an AI agent sends them through the MCP tool
// `suggest_links`, and local mode has no server.
//
// | Hook | Server field | After the write |
// |---|---|---|
// | `useLinkSuggestions(state)` | `linkSuggestions(state)` | — (a read) |
// | `useLinkSuggestionWrites().accept(ids)` | `acceptLinkSuggestions` | `LinkSuggestions`, `GetVendors` (links change on vendors) |
// | `.reject(ids)` | `rejectLinkSuggestions` | `LinkSuggestions` |
// | `.restore(ids)` | `restoreLinkSuggestions` | `LinkSuggestions` |
// | `.deleteForever(ids)` | `deleteLinkSuggestions` (rejected rows only) | `LinkSuggestions` |
//
// Every write publishes household-level `CATALOG` to the OTHER tabs, and
// `LinkSuggestions` is in `QUERIES_BY_KIND.CATALOG`. The tab that wrote gets
// no event, so each write reads again itself (`refetchAfterWrite`), like
// `useNameSuggestions.ts`.

/** The server takes at most this many ids per call. */
export const LINK_WRITE_LIMIT = 500

/** One suggestion, as the page shows it. */
export interface LinkSuggestionView {
  id: string
  vendorId: string
  url: string
  kind: string
  /** The title the AI gave, or null. Text from an AI, not from a person. */
  title: string | null
  /** The display name of the person whose token sent it; null when gone. */
  by: string | null
  createdAt: string
  rejectedAt: string | null
}

/** Why `acceptLinkSuggestions` did not add one suggestion. */
export type LinkSkipReason = 'NOT_FOUND' | 'ALREADY_LINKED' | 'LINKS_TOO_MANY'

function toView(row: LinkSuggestionFieldsFragment): LinkSuggestionView {
  return {
    id: row.id,
    vendorId: row.vendorId,
    url: row.url,
    kind: row.kind,
    title: row.title ?? null,
    by: row.suggestedBy?.displayName ?? null,
    createdAt: row.createdAt,
    rejectedAt: row.rejectedAt ?? null,
  }
}

const LOCAL_NONE: LinkSuggestionView[] = []

/**
 * The household's stored link suggestions in one state, oldest first.
 * `cache-and-network`. Local mode: always `[]`, and no request.
 */
export function useLinkSuggestions(state: LinkSuggestionState): {
  data: LinkSuggestionView[] | undefined
  isLoading: boolean
  isError: boolean
} {
  const { mode } = useDataMode()
  const skip = mode !== 'cloud'
  const cloud = useLinkSuggestionsQuery({
    variables: { state },
    skip,
    fetchPolicy: 'cache-and-network',
  })
  const rows = cloud.data?.linkSuggestions
  const data = useMemo(() => rows?.map(toView), [rows])
  if (skip) return { data: LOCAL_NONE, isLoading: false, isError: false }
  return {
    data,
    isLoading: cloud.loading && !cloud.data,
    isError: !!cloud.error && !cloud.data,
  }
}

function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += LINK_WRITE_LIMIT) {
    out.push(list.slice(i, i + LINK_WRITE_LIMIT))
  }
  return out
}

/**
 * The four review writes. Cloud only: call them only in cloud mode. Each
 * sends at most `LINK_WRITE_LIMIT` ids per call and splits a longer list.
 * A refusal rejects.
 */
export function useLinkSuggestionWrites(): {
  /** Adds the links to their vendors. Answers how many, and the skipped ones. */
  accept: (ids: readonly string[]) => Promise<{
    added: number
    skipped: { id: string; reason: LinkSkipReason }[]
  }>
  reject: (ids: readonly string[]) => Promise<number>
  /** Answers how many: 0 when the address is a link of its vendor now. */
  restore: (ids: readonly string[]) => Promise<number>
  /** Deletes REJECTED suggestions forever. Answers how many. */
  deleteForever: (ids: readonly string[]) => Promise<number>
} {
  const client = useApolloClient()

  const accept = useCallback(
    async (ids: readonly string[]) => {
      let added = 0
      const skipped: { id: string; reason: LinkSkipReason }[] = []
      try {
        for (const part of chunks(ids)) {
          const result = await client.mutate<AcceptLinkSuggestionsMutation>({
            mutation: AcceptLinkSuggestionsDocument,
            variables: { ids: part },
          })
          const answer = result.data?.acceptLinkSuggestions
          added += answer?.added ?? 0
          for (const skip of answer?.skipped ?? []) {
            skipped.push({ id: skip.id, reason: skip.reason as LinkSkipReason })
          }
        }
      } finally {
        // Also after a failed second part: the first part was written
        await refetchAfterWrite(client, ['LinkSuggestions', 'GetVendors'])
      }
      return { added, skipped }
    },
    [client],
  )

  const countWrite = useCallback(
    async (
      ids: readonly string[],
      send: (part: string[]) => Promise<number>,
    ) => {
      let count = 0
      try {
        for (const part of chunks(ids)) count += await send(part)
      } finally {
        await refetchAfterWrite(client, ['LinkSuggestions'])
      }
      return count
    },
    [client],
  )

  const reject = useCallback(
    (ids: readonly string[]) =>
      countWrite(ids, async (part) => {
        const result = await client.mutate<RejectLinkSuggestionsMutation>({
          mutation: RejectLinkSuggestionsDocument,
          variables: { ids: part },
        })
        return result.data?.rejectLinkSuggestions ?? 0
      }),
    [client, countWrite],
  )

  const restore = useCallback(
    (ids: readonly string[]) =>
      countWrite(ids, async (part) => {
        const result = await client.mutate<RestoreLinkSuggestionsMutation>({
          mutation: RestoreLinkSuggestionsDocument,
          variables: { ids: part },
        })
        return result.data?.restoreLinkSuggestions ?? 0
      }),
    [client, countWrite],
  )

  const deleteForever = useCallback(
    (ids: readonly string[]) =>
      countWrite(ids, async (part) => {
        const result = await client.mutate<DeleteLinkSuggestionsMutation>({
          mutation: DeleteLinkSuggestionsDocument,
          variables: { ids: part },
        })
        return result.data?.deleteLinkSuggestions ?? 0
      }),
    [client, countWrite],
  )

  return { accept, reject, restore, deleteForever }
}
