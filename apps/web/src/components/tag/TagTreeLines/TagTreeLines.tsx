/** The indent of one tag tree level, in px */
export const TAG_TREE_INDENT = 16

interface TagTreeLinesProps {
  /** The tag's depth (0 = top level: nothing is drawn) */
  depth: number
  /**
   * How far left of the row the line of the nearest level sits, in px. Each
   * level further up is `TAG_TREE_INDENT` more to the left.
   */
  inset: number
  /** The width of the short line from the vertical line to the row, in px */
  stubWidth: number
  /**
   * The space between two rows, in px, outside the box these lines are
   * drawn in (for example the row's own vertical padding). A line starts at
   * the middle of the row above: half this box's height plus this space.
   */
  rowGap?: number
}

/**
 * The tree lines of a child tag: one vertical line per level, from the
 * middle of the row above to the middle of this row, and a short line to the
 * row. Used by the tag filter dropdown (`TagTypeDropdown`) and the tag
 * switcher (`EntitySwitcher`).
 *
 * Put it as the FIRST child of a `relative` box that is indented by
 * `depth * TAG_TREE_INDENT`. The lines are drawn outside that box, to the
 * left and up, so they pass behind the row above: that row's first visible
 * part (a checkbox, a filled pill) must cover them (`relative z-10` and a
 * background).
 */
export function TagTreeLines({
  depth,
  inset,
  stubWidth,
  rowGap = 0,
}: TagTreeLinesProps) {
  if (depth <= 0) return null
  return (
    <>
      {Array.from({ length: depth }, (_, i) => i * TAG_TREE_INDENT + inset).map(
        (leftPx) => (
          <div
            key={`connector-at-${leftPx}px`}
            aria-hidden="true"
            data-testid="tag-tree-line"
            className="border-r border-accessory-default absolute"
            style={{
              right: 'auto',
              top: `calc(-50% - ${rowGap}px)`,
              bottom: '50%',
              left: `-${leftPx}px`,
            }}
          />
        ),
      )}
      <div
        aria-hidden="true"
        data-testid="tag-tree-stub"
        className="absolute h-px bg-accessory-default"
        style={{ left: `-${inset}px`, width: `${stubWidth}px` }}
      />
    </>
  )
}
