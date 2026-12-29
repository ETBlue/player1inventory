import type { LocationWarningSwitches } from '@p1i/types'
import { useState } from 'react'
import {
  type LocationWarningDraft,
  notCheckedDaysValid,
} from '@/components/location/LocationWarningSettings'

function toDraft(switches: LocationWarningSwitches): LocationWarningDraft {
  return { ...switches, notCheckedDays: String(switches.notCheckedDays) }
}

function sameSwitches(
  a: LocationWarningSwitches,
  b: LocationWarningSwitches,
): boolean {
  return (
    a.warnExpiring === b.warnExpiring &&
    a.warnNotChecked === b.warnNotChecked &&
    a.notCheckedDays === b.notCheckedDays &&
    a.warnLowStock === b.warnLowStock
  )
}

/**
 * The draft of the location page's "Warnings" (sub-locations plan PR W3,
 * task W3.3), with the same rules as the name and the description drafts:
 * `null` while the person has not changed anything, and the values just
 * saved held until the stored row shows them (no flash of the old values
 * while the list reads again).
 *
 * `stored`: the location's switches (`locationSwitchesOf`), or `undefined`
 * while the page does not know the location. `changed` is `false` for a
 * person who may not edit. `invalid`: "Not checked" is on and the days are
 * not a whole number from 1 to 365; Save stays off then.
 */
export function useLocationWarningDraft(
  stored: LocationWarningSwitches | undefined,
  editable: boolean,
) {
  const [draft, setDraft] = useState<LocationWarningDraft | null>(null)
  const [saved, setSaved] = useState<LocationWarningSwitches | null>(null)
  if (saved && stored && sameSwitches(saved, stored)) setSaved(null)
  const base = saved ?? stored
  const baseDraft = base ? toDraft(base) : undefined
  const value = draft ?? baseDraft
  const daysOk = value ? notCheckedDaysValid(value.notCheckedDays) : true
  const invalid = value?.warnNotChecked && !daysOk
  // The days count only when valid; a typed but invalid text is a change too
  const changed =
    editable &&
    draft !== null &&
    base !== undefined &&
    (draft.warnExpiring !== base.warnExpiring ||
      draft.warnNotChecked !== base.warnNotChecked ||
      draft.warnLowStock !== base.warnLowStock ||
      !daysOk ||
      Number(draft.notCheckedDays.trim()) !== base.notCheckedDays)

  /** The fields `updateLocation` sends. Invalid days are left out (they
   * can only be left while "Not checked" is off). */
  const updates = (): Partial<LocationWarningSwitches> =>
    value
      ? {
          warnExpiring: value.warnExpiring,
          warnNotChecked: value.warnNotChecked,
          warnLowStock: value.warnLowStock,
          ...(daysOk
            ? { notCheckedDays: Number(value.notCheckedDays.trim()) }
            : {}),
        }
      : {}

  /** After a good save: hold what was sent until the stored row shows it. */
  const markSaved = () => {
    if (base) setSaved({ ...base, ...updates() })
    setDraft(null)
  }

  return { value, changed, invalid, set: setDraft, updates, markSaved }
}
