// The web side of "Move stock" (design
// `docs/features/locations/2026-12-28-move-stock-design.md`; plan
// `2026-12-29-move-stock-plan.md`, M2). The date rules themselves are shared
// with the server in `@p1i/types` (`movedStockDate`, `moveNeedsDateChoice`).

import { computeExpiryDate } from '@/lib/expiration'
import { hasGraphQLErrorReason } from '@/lib/graphqlErrorCode'
import {
  type ExpirationMode,
  type MoveDateChoice,
  movedStockDate,
  moveNeedsDateChoice,
} from '@/types'

/**
 * The reasons a move is refused. The same strings as the server's
 * `MOVE_REASONS` (`apps/server/src/lib/moveStock.ts`), so the dialog reads
 * one value in both modes.
 */
export const MOVE_REASONS = {
  INVALID_AMOUNT: 'INVALID_AMOUNT',
  NOTHING_TO_MOVE: 'NOTHING_TO_MOVE',
  SAME_LOCATION: 'SAME_LOCATION',
  NOT_ENOUGH_STOCK: 'NOT_ENOUGH_STOCK',
  STOCK_CHANGED: 'STOCK_CHANGED',
} as const

export type MoveStockReason = (typeof MOVE_REASONS)[keyof typeof MOVE_REASONS]

/** A local move that was refused. Nothing was written. */
export class MoveStockError extends Error {
  readonly reason: MoveStockReason
  constructor(reason: MoveStockReason, message: string) {
    super(message)
    this.name = 'MoveStockError'
    this.reason = reason
  }
}

/**
 * Did the move fail because a stock row changed after the dialog read it?
 * Local: a `MoveStockError`. Cloud: `BAD_USER_INPUT` with
 * `extensions.reason` `STOCK_CHANGED`.
 */
export function isStockChangedError(err: unknown): boolean {
  if (err instanceof MoveStockError) {
    return err.reason === MOVE_REASONS.STOCK_CHANGED
  }
  return hasGraphQLErrorReason(err, MOVE_REASONS.STOCK_CHANGED)
}

/** What the move dialog shows about the date the target gets (design 2.3). */
export type MoveDatePreview =
  | { kind: 'none' }
  | { kind: 'result'; expiry: Date | null }
  | {
      kind: 'ask'
      /** The expiry each choice gives. `null` = no date. */
      expiries: Record<MoveDateChoice, Date | null>
    }

export interface MoveDatePreviewInput {
  /** The item's expiration mode. `disabled` shows nothing. */
  mode: ExpirationMode
  estimatedDueDays?: number | undefined
  targetHolds: boolean
  /**
   * The target's date and the moved stock's date: the due dates in "date"
   * mode, the purchase dates in "days from purchase" mode.
   */
  targetDate: Date | null
  movedDate: Date | null
}

/**
 * The date part of the move dialog. "date" mode compares due dates; "days
 * from purchase" compares purchase dates, but each choice shows the EXPIRY
 * it gives, so the person compares expiry dates (design 2.3).
 */
export function moveDatePreview(input: MoveDatePreviewInput): MoveDatePreview {
  if (input.mode === 'disabled') return { kind: 'none' }
  const expiryOf = (date: Date | null): Date | null => {
    if (input.mode === 'date') return date
    if (!date) return null
    return (
      computeExpiryDate(
        {
          expirationMode: 'days from purchase',
          ...(input.estimatedDueDays !== undefined
            ? { estimatedDueDays: input.estimatedDueDays }
            : {}),
        },
        date,
      ) ?? null
    )
  }
  const dates = {
    targetHolds: input.targetHolds,
    targetDate: input.targetDate,
    movedDate: input.movedDate,
  }
  if (moveNeedsDateChoice(dates)) {
    const choices: MoveDateChoice[] = ['EARLIEST', 'TARGET', 'MOVED']
    const expiries = Object.fromEntries(
      choices.map((choice) => [
        choice,
        expiryOf(movedStockDate({ ...dates, choice })),
      ]),
    ) as Record<MoveDateChoice, Date | null>
    return { kind: 'ask', expiries }
  }
  return { kind: 'result', expiry: expiryOf(movedStockDate(dates)) }
}
