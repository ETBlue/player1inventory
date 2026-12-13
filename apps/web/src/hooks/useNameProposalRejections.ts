import { useApolloClient } from '@apollo/client/react'
import { liveQuery } from 'dexie'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { refetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  getNameProposalRejections,
  type NameProposalInputLocal,
  rejectNameProposalsLocal,
  restoreNameProposalsLocal,
} from '@/db/nameProposalRejections'
import {
  type CatalogKind,
  type NameProposalRejectionFieldsFragment,
  RejectNameProposalsDocument,
  type RejectNameProposalsMutation,
  RestoreNameProposalsDocument,
  type RestoreNameProposalsMutation,
  useRejectedNameProposalsQuery,
} from '@/generated/graphql'
import type {
  MissingNameField,
  NameProposalRejectionView,
} from '@/lib/missingNames'
import { useDataMode } from './useDataMode'
import { NAME_WRITE_LIMIT } from './useNameSuggestions'

// Rejected TEMPLATE name proposals (catalog templates plan PR M2b; design
// 9.6, owner decision 3 of 2026-12-13). Both modes, one shape.
//
// | Hook | Cloud | Local (Dexie v27) | After the write |
// |---|---|---|---|
// | `useNameProposalRejections()` | `rejectedNameProposals` | a Dexie `liveQuery` of `getNameProposalRejections` | — (a read) |
// | `useNameProposalRejectionWrites().reject(proposals)` | `rejectNameProposals` | `rejectNameProposalsLocal` | cloud: `RejectedNameProposals` read again; local: the `liveQuery` sees the write |
// | `.restore(ids)` | `restoreNameProposals` | `restoreNameProposalsLocal` | the same |
//
// **The local read uses Dexie's `liveQuery`, not TanStack Query.** The read
// runs inside `useNameProposals`, which the Info forms call, and several
// forms render with no `QueryClientProvider` (the tag type form's stories,
// the tags page tests): `useQuery` would throw "No QueryClient set" there.
// A `liveQuery` also follows every write to the table, the catalog delete
// cascades included, with no key to invalidate.
//
// Every cloud write publishes household-level `CATALOG` to the OTHER tabs,
// and `RejectedNameProposals` is in `QUERIES_BY_KIND.CATALOG`. The tab that
// wrote reads again itself (`refetchAfterWrite`).
//
// The cloud writes go through `useApolloClient().mutate`, like
// `useNameSuggestions.ts`, so only the query hook is stubbed in
// `src/test/setup.ts`.

/** The proposal to reject: the row, the field, the language, the text. */
export interface NameProposalToReject {
  /** The server's `CatalogKind` (a unit is a field of its item). */
  kind: NameProposalInputLocal['kind']
  targetId: string
  field: MissingNameField
  lang: string
  text: string
}

function fromWire(
  row: NameProposalRejectionFieldsFragment,
): NameProposalRejectionView {
  return {
    id: row.id,
    kind: row.kind,
    targetId: row.targetId,
    field: row.field as MissingNameField,
    lang: row.lang,
    text: row.text,
    by: row.rejectedBy?.displayName ?? null,
    rejectedAt: row.rejectedAt,
  }
}

const NONE: NameProposalRejectionView[] = []

/**
 * The household's rejected template proposals. `skip`: no read and `[]`
 * (a read-only name field on an Info tab shows no proposals, so it does
 * not ask).
 */
export function useNameProposalRejections(options: { skip?: boolean } = {}): {
  data: NameProposalRejectionView[] | undefined
  isLoading: boolean
  isError: boolean
} {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const skip = options.skip === true

  const local = useLocalRejections(!isCloud && !skip)

  const cloud = useRejectedNameProposalsQuery({
    skip: !isCloud || skip,
    fetchPolicy: 'cache-and-network',
  })
  const rows = cloud.data?.rejectedNameProposals
  const cloudData = useMemo(() => rows?.map(fromWire), [rows])

  if (skip) return { data: NONE, isLoading: false, isError: false }
  if (isCloud) {
    return {
      data: cloudData,
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data,
    isLoading: !local.data && !local.isError,
    isError: local.isError,
  }
}

/** The local rows, kept up to date by a Dexie `liveQuery`. */
function useLocalRejections(enabled: boolean): {
  data: NameProposalRejectionView[] | undefined
  isError: boolean
} {
  const [state, setState] = useState<{
    data: NameProposalRejectionView[] | undefined
    isError: boolean
  }>({ data: undefined, isError: false })
  useEffect(() => {
    if (!enabled) return
    const subscription = liveQuery(getNameProposalRejections).subscribe({
      next: (rows) =>
        setState({
          data: rows.map(
            (row): NameProposalRejectionView => ({
              id: row.id,
              kind: row.kind,
              targetId: row.targetId,
              field: row.field,
              lang: row.lang,
              text: row.text,
              by: null,
              rejectedAt: row.rejectedAt.toISOString(),
            }),
          ),
          isError: false,
        }),
      error: () => setState((before) => ({ ...before, isError: true })),
    })
    return () => subscription.unsubscribe()
  }, [enabled])
  return state
}

function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += NAME_WRITE_LIMIT) {
    out.push(list.slice(i, i + NAME_WRITE_LIMIT))
  }
  return out
}

/**
 * Reject and restore template proposals, in both modes. Each answers how
 * many rows changed: `reject` counts the NEW rejections (a text rejected
 * before is not counted), `restore` the rows it removed (0 when someone
 * restored them first). A refusal rejects.
 */
export function useNameProposalRejectionWrites(): {
  reject: (proposals: readonly NameProposalToReject[]) => Promise<number>
  restore: (ids: readonly string[]) => Promise<number>
} {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const client = useApolloClient()

  const reject = useCallback(
    async (proposals: readonly NameProposalToReject[]) => {
      if (proposals.length === 0) return 0
      // Local: the `liveQuery` of the read sees the write by itself
      if (!isCloud) return rejectNameProposalsLocal(proposals)
      let count = 0
      try {
        for (const part of chunks(proposals)) {
          const result = await client.mutate<RejectNameProposalsMutation>({
            mutation: RejectNameProposalsDocument,
            variables: {
              proposals: part.map((p) => ({
                kind: p.kind as CatalogKind,
                targetId: p.targetId,
                field: p.field,
                lang: p.lang,
                text: p.text.trim(),
              })),
            },
          })
          count += result.data?.rejectNameProposals ?? 0
        }
      } finally {
        await refetchAfterWrite(client, ['RejectedNameProposals'])
      }
      return count
    },
    [client, isCloud],
  )

  const restore = useCallback(
    async (ids: readonly string[]) => {
      if (ids.length === 0) return 0
      if (!isCloud) return restoreNameProposalsLocal(ids)
      let count = 0
      try {
        for (const part of chunks(ids)) {
          const result = await client.mutate<RestoreNameProposalsMutation>({
            mutation: RestoreNameProposalsDocument,
            variables: { ids: part },
          })
          count += result.data?.restoreNameProposals ?? 0
        }
      } finally {
        await refetchAfterWrite(client, ['RejectedNameProposals'])
      }
      return count
    },
    [client, isCloud],
  )

  return { reject, restore }
}
