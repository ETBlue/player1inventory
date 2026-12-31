# Bug: the quick edit dialog grows when the Move button comes in

Date: 2026-12-31. Reported by the owner. Status: fixed on branch
`fix/quick-edit-move-height-jump`.

## Symptom

The person opens the quick edit dialog from a pantry view. The dialog shows.
A moment later the **Move…** button appears below "Active at …", and the
dialog grows. Everything below the button jumps down.

Measured in the local app at 390 px (Water at My Home and Car): the dialog was
458 px tall in its first frame and 502 px after the read (44 px jump).

## Root cause

`MoveStockAction` (`apps/web/src/components/item/MoveStockAction/MoveStockAction.tsx`)
rendered nothing until `useItemStocks(item.id)` answered. It needs those rows
to know whether the source holds stock, and for the `updatedAt` values of the
move. No pantry view reads this query, so the read starts only when the
dialog opens. In local mode it is a Dexie read; in cloud mode it is the
`ItemStocksForItem` request when the Apollo cache does not have it.

The locations and the roles were not the cause: the pantry views already
read them, so they are ready in the first frame.

## Fix

- Until the rows are read, the button uses the item's own row to decide
  whether the source holds stock, when that row is the source's row. The
  quick edit always passes the source's row, so the button shows in the
  first frame.
- The button stays off (disabled, same size, no hint) until the rows are
  read, because the move needs their `updatedAt`. This is usually a few
  milliseconds in local mode.
- The item Stock tab uses the same component, so it gets the same fix.
  There the rows are usually read already by the pager.

## Known gap

If the item's row says the source holds stock but the fresh rows say it does
not (another tab emptied it a moment before), the button still goes away
after the read. That is rare and correct.

## Tests

- `MoveStockAction.test.tsx`, "user sees the Move button in the first frame,
  before the stock rows load": the button is there on the first render, off,
  and turns on after the read.
- Mutations: reading the rows only (no fallback to the item's row) makes the
  test fail; leaving the button on while loading makes it fail too.

## Owner review round 1 (2027-01-01): the hint

The "save first" line ("Save or discard your changes before you move stock.")
sat below the button. It made the dialog 20 px taller when the person edited a
field. It now sits to the right of the button, in one row that is always two
text lines tall (32 px). Measured at 390 px: the row is 32 px with and without
the line, in EN (the line takes two lines) and TW (one line), in the quick
edit and on the Stock tab. Rule: design guide *Components › Dialog*, *The move
stock dialog*.

## Owner review round 2 (2027-01-01): shorter EN text

The owner shortened the EN line to "Save or discard changes first." The TW
line did not change. Both now fit on one line next to the button, so the
fixed two-line row (`min-h-8`) is gone. The row keeps the button's height
with and without the line.
