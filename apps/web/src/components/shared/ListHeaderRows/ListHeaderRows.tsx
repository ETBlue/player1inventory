import type { ComponentProps, ReactNode } from 'react'
import { SubrowLine } from '@/components/shared/SubrowLine'
import { Toolbar } from '@/components/shared/Toolbar'
import { cn } from '@/lib/utils'

interface ListHeaderRowsProps
  extends Omit<ComponentProps<'div'>, 'children' | 'title'> {
  /** Row 1: page controls (switcher, Back, title, Add). Rendered in a `Toolbar` */
  row1?: ReactNode
  /**
   * The Select mode bar. When given, it REPLACES row 1 (decision BP7). It
   * brings its own landmark and its own row 1 look (`SelectModeBar`).
   */
  selectBar?: ReactNode
  /**
   * The page title when row 1 holds the page `<h1>` (the shelf, vendor and
   * recipe views). While `selectBar` replaces row 1, it is rendered as a
   * visually hidden `<h1>`, so the page keeps exactly one `h1` with the same
   * text in both modes. Leave it out when row 1 has no `h1`.
   */
  title?: ReactNode
  /**
   * A note between row 1 (or the Select mode bar) and row 2, such as the
   * "view only" `ReadOnlyNote` a location viewer sees on the cart and
   * Cooking pages. Row 1 already ends with its own 2px line, so no line is
   * added above the note; ONE `SubrowLine` is drawn under it, between the
   * note and row 2 (toolbar line gaps follow-up). Leave it out, or pass a
   * falsy value, when there is no note.
   */
  note?: ReactNode
  /**
   * Something that lies OVER the page right under row 1 (or the Select mode
   * bar), and takes no room in the flow: the notes panel opened from the top
   * bar (`NotesPanel`, placement `overlay`). No line is drawn for it, so
   * nothing under it moves when it opens.
   */
  overlay?: ReactNode
  /**
   * Row 2: the list controls (`ItemListToolbar` with `variant="row2"`), plus
   * its filter and search rows. No background and no border of its own.
   */
  row2?: ReactNode
  /**
   * The select-all row of Select mode (`SelectAllCheckbox`), under row 2 and
   * above the line, so it stays on screen while the list scrolls (select-all
   * checkbox design, owner answer A1). Leave it out outside Select mode.
   * It is a subrow, so a `SubrowLine` is drawn above it (toolbar subrow
   * lines design).
   */
  selectAll?: ReactNode
  /**
   * For a list inside a page's scroll area (the Settings item tabs): the rows
   * stay at the top while the list scrolls (decision BP6).
   */
  sticky?: boolean
}

/**
 * The header of every item list (bulk edit polish, decision BP4): row 1
 * (or the Select mode bar), an optional note, row 2, the select-all row
 * in Select mode, then ONE 1px line. It owns no state.
 *
 * Every subrow under row 2 (filters, search, select all) starts with a
 * `SubrowLine` ABOVE it, never under it. So the last subrow is followed only
 * by the line below, and two lines never touch.
 *
 * A toolbar must never scroll away with the list. Put this component in the
 * `auto` row of a `grid-rows-[auto_1fr]` page, or pass `sticky` when it lives
 * inside the scroll area. See the design guide, *Patterns › List toolbars*.
 */
export function ListHeaderRows({
  row1,
  selectBar,
  title,
  note,
  overlay,
  row2,
  selectAll,
  sticky = false,
  className,
  ...props
}: ListHeaderRowsProps) {
  return (
    <div
      className={cn(
        sticky && 'sticky top-0 z-10 bg-background-base',
        className,
      )}
      {...props}
    >
      {selectBar ? (
        <>
          {title !== undefined && <h1 className="sr-only">{title}</h1>}
          {selectBar}
        </>
      ) : (
        row1 !== undefined && <Toolbar>{row1}</Toolbar>
      )}
      {overlay}
      {note && (
        <>
          {note}
          <SubrowLine />
        </>
      )}
      {row2}
      {selectAll && (
        <>
          <SubrowLine />
          {selectAll}
        </>
      )}
      <div className="h-px bg-accessory-default" />
    </div>
  )
}
