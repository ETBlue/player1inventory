import { useCallback, useMemo, useState } from 'react'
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
// - `canAddId(id)`: `false` for a row that may not be ticked ON (a recipe
//   takes only consumable items). A saved tick taken off may still go back.
// - `amounts` (task W4.1, the recipe tab): a changed amount per item id,
//   compared with `savedAmounts`. Only the person's own changes are kept.

export interface ItemTickDraftOptions {
  /** `false`: nothing may change (read only). The draft is emptied. */
  canEdit?: boolean
  /** `false`: a saved tick stays on (see above). */
  canRemoveSaved?: boolean
  /** `false` for an id that may not be ticked on (see above). */
  canAddId?: (id: string) => boolean
  /**
   * The saved amount of each saved id (a recipe's `defaultAmount`). Give it
   * when the tab edits amounts; a changed amount then makes the draft dirty.
   */
  savedAmounts?: Readonly<Record<string, number>>
}

export type ItemAmounts = Readonly<Record<string, number>>

export interface ItemTickDraft extends RelationDraft {
  /** Ticked on screen: `(saved ∪ added) − removed`. */
  isTicked: (id: string) => boolean
  /** The person may press this row now. */
  canPress: (id: string) => boolean
  /** Ticks (`on`) or unticks every row of `ids` the person may change. */
  setMany: (ids: readonly string[], on: boolean) => void
  /**
   * The amounts the person changed, for ticked ids only, and only where they
   * differ from `savedAmounts`.
   */
  amounts: ItemAmounts
  /** Changes the amount of a ticked id, in the draft only. */
  setAmount: (id: string, amount: number) => void
}

/**
 * The amounts that still count as a change: the id is ticked on screen, and
 * the amount differs from the saved one (an id that is not saved always
 * differs). A pure function for the tests.
 */
export function cleanUpAmounts(
  amounts: ItemAmounts,
  savedAmounts: ItemAmounts,
  isTicked: (id: string) => boolean,
): Record<string, number> {
  const next: Record<string, number> = {}
  for (const [id, amount] of Object.entries(amounts)) {
    if (!isTicked(id)) continue
    if (id in savedAmounts && savedAmounts[id] === amount) continue
    next[id] = amount
  }
  return next
}

function sameAmounts(a: ItemAmounts, b: ItemAmounts) {
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  )
}

const NO_AMOUNTS: ItemAmounts = {}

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
  {
    canEdit = true,
    canRemoveSaved = true,
    canAddId,
    savedAmounts = NO_AMOUNTS,
  }: ItemTickDraftOptions = {},
): ItemTickDraft {
  const draft = useRelationDraft(saved, existingIds, { canEdit })
  const { press, reset: resetTicks } = draft

  const shownSet = useMemo(() => new Set(draft.shown), [draft.shown])
  const savedSet = useMemo(() => new Set(saved), [saved])
  const removedSet = useMemo(() => new Set(draft.removed), [draft.removed])

  const isTicked = useCallback((id: string) => shownSet.has(id), [shownSet])
  // A saved tick that is still on may be taken off only with
  // `canRemoveSaved`. A saved tick already taken off (in `removed`) may be
  // put back by anyone who may edit.
  // An id that is not ticked and not a saved tick taken off is an ADD:
  // `canAddId` may refuse it.
  const canPress = useCallback(
    (id: string) => {
      if (!canEdit) return false
      if (!shownSet.has(id) && !savedSet.has(id) && canAddId && !canAddId(id))
        return false
      return canRemoveSaved || !savedSet.has(id) || removedSet.has(id)
    },
    [canEdit, canRemoveSaved, canAddId, shownSet, savedSet, removedSet],
  )

  // ── Amounts ──
  // The state keeps every amount the person set; the clean-up below drops
  // the ones that no longer count (an untick, or the saved amount now equal),
  // whenever the ticks or the saved amounts change. The clean-up is stored,
  // so an amount that matched once does not come back when the saved amount
  // moves again (the same rule as the ticks).
  const [amountState, setAmountState] = useState<ItemAmounts>(NO_AMOUNTS)
  const amounts = useMemo(
    () => (canEdit ? cleanUpAmounts(amountState, savedAmounts, isTicked) : {}),
    [canEdit, amountState, savedAmounts, isTicked],
  )
  if (!sameAmounts(amounts, amountState)) {
    // Setting state during render: React renders again at once, before it
    // commits (as in `useRelationDraft`)
    setAmountState(amounts)
  }

  const setAmount = useCallback(
    (id: string, amount: number) => {
      if (!canEdit || !shownSet.has(id)) return
      setAmountState((s) => ({ ...s, [id]: amount }))
    },
    [canEdit, shownSet],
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

  // After a Save that worked: the sent ids take their amounts out too
  const reset = useCallback(
    (sent: readonly string[]) => {
      resetTicks(sent)
      setAmountState((s) => {
        const next: Record<string, number> = {}
        for (const [id, amount] of Object.entries(s)) {
          if (!sent.includes(id)) next[id] = amount
        }
        return next
      })
    },
    [resetTicks],
  )

  const amountsDirty = Object.keys(amounts).length > 0

  return {
    ...draft,
    dirty: draft.dirty || amountsDirty,
    reset,
    press: guardedPress,
    isTicked,
    canPress,
    setMany,
    amounts,
    setAmount,
  }
}
