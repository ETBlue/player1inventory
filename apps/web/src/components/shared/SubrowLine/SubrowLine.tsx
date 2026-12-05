/**
 * The 1px line ABOVE each subrow under row 2 of an item list header: the
 * filter row, the search row and the select-all row of Select mode (toolbar
 * subrow lines design, 2026-12-05). It is the same line as the one that ends
 * the header (`ListHeaderRows`). It always sits above its subrow, never under
 * it, so the last subrow is followed by the header's own line only and two
 * lines never touch.
 *
 * `data-subrow-line` lets tests find it. See the design guide,
 * *Patterns › List toolbars › Subrows*.
 */
export function SubrowLine() {
  return (
    <div
      aria-hidden="true"
      data-subrow-line=""
      className="h-px bg-accessory-default"
    />
  )
}
