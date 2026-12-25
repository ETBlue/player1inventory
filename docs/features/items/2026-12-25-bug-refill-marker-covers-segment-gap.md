# Bug: the refill tick covers the gap between segments

Date: 2026-12-25. Branch: `fix/refill-marker-behind-segments`.

## Symptom

Owner report: on the item stock bar, the refill tick hides the gap between two
segments. With a target of 2 and refill at 1, the bar looks like ONE segment, as if
the target were 1.

## Root cause

`ItemProgressBar` drew the tick (`RefillMarker`) AFTER the bar, as an 8px wide pill
(`w-2`) with a border. A whole-number threshold puts the tick in the centre of the
2px gap after that segment. The pill was 3px wider than the gap on each side and was
painted on top, so it covered the gap and the edges of both segments.

## Fix

The owner asked for the tick to go behind the bar.

- The tick is now rendered BEFORE the bar. The bar sits in a `relative` wrapper
  (`data-testid="progress-track"`). A positioned element with no z-index paints over
  an earlier positioned sibling, so the bar covers the tick.
- The tick is now 2px wide (`w-0.5`, the gap width) and 16px tall (`h-4`, `-top-1`).
  It shows 4px above and 4px below the 8px bar, and in the gap. It has no border.
- Why not keep the 8px width behind the bar: the empty part of a segment is
  transparent (no background). An 8px tick behind it would show through the first
  2px of the empty segment next to the gap, and look like stock. An opaque segment
  background is not possible either: the bar sits on several backgrounds (the card
  colours by stock status, dialogs, the Stock tab).
- Colour: `bg-foreground-muted`, the same token as before. Checked in light and dark.
- The screen reader text (`Refill when below N`) and the bar's role and value did not
  change.

Changed: `apps/web/src/components/item/ItemProgressBar/ItemProgressBar.tsx`. Every
caller (`ItemCard` through `ItemStockSummary`, `StockProgressRow` in the quick edit
dialog and the Stock tab) gets the fix. `GroupCard` passes no threshold, so it draws
no tick. `ItemCountBar` (non-consumable items) already used a 1px line and is not
changed.

## Test

`user sees the segment gap at the refill marker: the marker is behind the
segmented bar` / `... continuous bar` in `ItemProgressBar.test.tsx`. jsdom does not
paint, so the test checks what decides the paint order: the tick comes before the
track in the DOM, and the track has `relative`. It also checks that the tick is
`w-0.5`, not `w-2`.

Mutations, each went red (2 tests failed), then restored to green:

1. Move the tick back after the track.
2. Make the tick `w-2` again.
3. Remove `relative` from the track.

Story: `RefillMarkerInGap` (target 2 with refill 1, full and empty; target 5 with
refill 2; a continuous bar).
