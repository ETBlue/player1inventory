import { useCallback, useMemo } from 'react'
import { type RelationDraft, useRelationDraft } from './useRelationDraft'

// The draft of a Settings Items tab (location items tab plan, task W2.3;
// design docs/features/locations/2026-12-18-location-items-tab-design.md,
// section 3). Built on `useRelationDraft`: the same press rule, the same
// clean-up on a new saved list, the same `reset(sent)`. It adds what a long
// item list needs:
//
// - `canRemoveSaved: false`: a SAVED tick cannot be taken off (a location
//   participant; only an organizer may remove). A tick the person made in
//   this draft can still be taken off.
// - `setMany(ids, on)`: "Select all shown" ticks or unticks the given rows,
//   in the draft only. A row the person may not change is left as it is.

export interface ItemTickDraftOptions {
  /** `false`: nothing may change (read only). The draft is emptied. */
  canEdit?: boolean
  /** `false`: a saved tick stays on (see above). */
  canRemoveSaved?: boolean
}

export interface ItemTickDraft extends RelationDraft {
  /** Ticked on screen: `(saved ∪ added) − removed`. */
  isTicked: (id: string) => boolean
  /** The person may press this row now. */
  canPress: (id: string) => boolean
  /** Ticks (`on`) or unticks every row of `ids` the person may change. */
  setMany: (ids: readonly string[], on: boolean) => void
}

/**
 * Which rows of `ids` must be pressed so that each is `on`, given what is
 * shown and what may be pressed. A pure function for the tests.
 */
export function idsToPress(
  ids: readonly string[],
  on: boolean,
  isTicked: (id: string) => boolean,
  canPress: (id: string) => boolean,
): string[] {
  return ids.filter((id) => isTicked(id) !== on && canPress(id))
}

export function useItemTickDraft(
  saved: readonly string[],
  existingIds: readonly string[] | undefined,
  { canEdit = true, canRemoveSaved = true }: ItemTickDraftOptions = {},
): ItemTickDraft {
  const draft = useRelationDraft(saved, existingIds, { canEdit })
  const { press } = draft

  const shownSet = useMemo(() => new Set(draft.shown), [draft.shown])
  const savedSet = useMemo(() => new Set(saved), [saved])
  const removedSet = useMemo(() => new Set(draft.removed), [draft.removed])

  const isTicked = useCallback((id: string) => shownSet.has(id), [shownSet])
  // A saved tick that is still on may be taken off only with
  // `canRemoveSaved`. A saved tick already taken off (in `removed`) may be
  // put back by anyone who may edit.
  const canPress = useCallback(
    (id: string) =>
      canEdit && (canRemoveSaved || !savedSet.has(id) || removedSet.has(id)),
    [canEdit, canRemoveSaved, savedSet, removedSet],
  )

  const guardedPress = useCallback(
    (id: string) => {
      if (canPress(id)) press(id)
    },
    [canPress, press],
  )

  const setMany = useCallback(
    (ids: readonly string[], on: boolean) => {
      for (const id of idsToPress(ids, on, isTicked, canPress)) press(id)
    },
    [isTicked, canPress, press],
  )

  return { ...draft, press: guardedPress, isTicked, canPress, setMany }
}
