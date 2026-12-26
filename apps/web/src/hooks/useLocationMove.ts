import { useApolloClient } from '@apollo/client/react'
import { useCallback } from 'react'
import type { MoveConfirmPerson } from '@/components/location/MoveLocationConfirm'
import {
  LocationPeopleDocument,
  type LocationPeopleQuery,
} from '@/generated/graphql'
import { useDataMode } from '@/hooks/useDataMode'
import { useMoveLocation } from '@/hooks/useLocations'
import { accessChange } from '@/lib/locationMove'
import { type LocationTreeRow, topOf } from '@/types'

interface Row extends LocationTreeRow {
  name: string
}

/**
 * What a picked move needs (sub-locations design 2.4, Q45, Q46, Q47):
 *
 * - `now`: nobody gains or loses access. The page moves at once (two taps).
 * - `confirm`: the move confirm shows the lists first. A promotion carries
 *   `promotionPeople` (every person who sees the location now).
 */
export type MovePlan =
  | { kind: 'now' }
  | {
      kind: 'confirm'
      targetName: string | null
      topName: string
      gain: MoveConfirmPerson[]
      loss: MoveConfirmPerson[]
      promotionPeople?: MoveConfirmPerson[]
    }

/**
 * The move of the location page: the plan, then the write (sub-locations
 * plan tasks W1b.1 and W1b.2).
 *
 * `plan` decides whether access changes. Local mode has no people, so every
 * move is `now`. In cloud, it reads the people of the old and the new TOP
 * location from the server (`LocationPeople`, `network-only`: the confirm
 * must show what the server will compare) and compares them the way the
 * server's `moveLocation` does:
 *
 * | Move | Before | After |
 * |---|---|---|
 * | inside one tree | — | — (`now`, no read) |
 * | to another tree, or a top into a tree | old top's people | new top's people |
 * | promotion (to the top level) | old top's people | the people the confirm keeps; with nobody, `now` |
 *
 * `move` sends the lists the confirm showed (`expectedGain`, `expectedLoss`;
 * empty for `now`). The server refuses with `LOCATION_MOVE_CHANGED` when
 * they no longer match; the page then plans again.
 */
export function useLocationMove() {
  const { mode } = useDataMode()
  const client = useApolloClient()
  const moveLocation = useMoveLocation()

  const peopleOf = useCallback(
    async (locationId: string): Promise<MoveConfirmPerson[]> => {
      const { data } = await client.query<LocationPeopleQuery>({
        query: LocationPeopleDocument,
        variables: { locationId },
        fetchPolicy: 'network-only',
      })
      return (data?.locationPeople ?? []).map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        role: p.role,
      }))
    },
    [client],
  )

  const plan = useCallback(
    async (
      rows: readonly Row[],
      id: string,
      parentId: string | null,
    ): Promise<MovePlan> => {
      if (mode !== 'cloud') return { kind: 'now' }
      const fromTop = topOf(rows, id)
      const nameOf = (rowId: string) =>
        rows.find((r) => r.id === rowId)?.name ?? ''
      if (parentId === null) {
        const before = await peopleOf(fromTop)
        if (before.length === 0) return { kind: 'now' }
        return {
          kind: 'confirm',
          targetName: null,
          topName: nameOf(id),
          gain: [],
          loss: [],
          promotionPeople: before,
        }
      }
      const toTop = topOf(rows, parentId)
      if (toTop === fromTop) return { kind: 'now' }
      const [before, after] = await Promise.all([
        peopleOf(fromTop),
        peopleOf(toTop),
      ])
      const { gain, loss } = accessChange(before, after)
      if (gain.length === 0 && loss.length === 0) return { kind: 'now' }
      return {
        kind: 'confirm',
        targetName: nameOf(parentId),
        topName: nameOf(toTop),
        gain,
        loss,
      }
    },
    [mode, peopleOf],
  )

  return {
    plan,
    move: moveLocation.mutateAsync,
    isPending: moveLocation.isPending,
  }
}
