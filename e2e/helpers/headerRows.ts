import type { Locator } from '@playwright/test'

/** One direct child of a list header, as the browser paints it. */
export interface HeaderRow {
  /** A painted row 1px high: computed height 1 and a background colour */
  line: boolean
  /** The computed bottom border width, in px ('2px' for row 1's Toolbar) */
  borderBottom: string
  /** The row's text, trimmed */
  text: string
  /** The placeholder of a text field inside the row, or '' */
  placeholder: string
  /** The `aria-label`s of the buttons inside the row */
  buttons: string[]
}

/**
 * Reads every direct child of the list header that holds `child`, in DOM
 * order (toolbar subrow lines design and its follow-up,
 * docs/features/items/2026-12-05-toolbar-subrow-lines-design.md).
 *
 * `child` must be a DIRECT child of the header, for example the view-only
 * note `<p>` or the search row. A "line" is read from computed styles, not
 * from class names, so the check sees what is painted.
 */
export function readHeaderRows(child: Locator): Promise<HeaderRow[]> {
  return child.evaluate((el) => {
    const header = el.parentElement as HTMLElement
    return Array.from(header.children).map((row) => {
      const style = getComputedStyle(row)
      return {
        line:
          row.getBoundingClientRect().height === 1 &&
          style.backgroundColor !== 'rgba(0, 0, 0, 0)',
        borderBottom: style.borderBottomWidth,
        text: (row.textContent ?? '').trim(),
        placeholder:
          row.querySelector('input')?.getAttribute('placeholder') ?? '',
        buttons: Array.from(row.querySelectorAll('button')).map(
          (b) => b.getAttribute('aria-label') ?? '',
        ),
      }
    })
  })
}
