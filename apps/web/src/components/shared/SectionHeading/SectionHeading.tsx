import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface SectionHeadingProps {
  /** The heading level. `h3` by default; `h2` when the page title is the `h1` */
  as?: 'h2' | 'h3'
  /** Put on the heading, so a control can name it in `aria-labelledby` */
  id?: string
  /**
   * A line above the heading. `true` by default. Pass `false` for the
   * FIRST heading of a form or dialog: nothing comes before it, so it needs
   * no line.
   */
  lineAbove?: boolean
  /** Extra classes on the heading, for example the space around it */
  className?: string
  children: ReactNode
}

/**
 * The space between the content above and the line of a heading (owner
 * request 2026-12-06: the line is far from the content above it). In a
 * block parent with `space-y-*` this margin collapses with the parent's
 * gap, so the space is at least 24px, never the two added up.
 *
 * A folding heading (an accordion trigger) does not take it: the trigger is
 * a flex item inside Radix's header, so its margin would ADD to the gap
 * above (16px + 24px). Put this class on the `Accordion` around it instead,
 * where it collapses like the margin of a plain heading.
 */
export const SECTION_SPACE_ABOVE = 'mt-6'

/**
 * The line above a heading (owner request 2026-12-06). The line is the
 * heading's top border, so:
 * - `pt-1` is the small gap between the line and the text: the line belongs
 *   to the heading below it;
 * - `border-dashed border-accessory-default`: a light, dashed line. It is
 *   decoration (the heading text names the section), so WCAG asks no
 *   contrast for it.
 * A caller must not pass its own `pt-*` or `mt-*` for a heading with a line:
 * `cn` (tailwind-merge) would replace these.
 */
const LINE_ABOVE = 'border-t border-dashed border-accessory-default pt-1'

/**
 * The look of every section heading in a form: left-aligned, `text-sm
 * font-medium`, and a dashed line above it when content comes before it. A
 * folding heading (an accordion trigger) uses the same classes with
 * `spaceAbove: false`, and adds its chevron. See the design guide, *Forms ›
 * Section headings*.
 *
 * The heading is NOT `uppercase`. It can hold a location name ("At My Garage
 * (only this location)"), and a location name shows as stored.
 */
export function sectionHeadingClassName({
  lineAbove = true,
  spaceAbove = true,
}: {
  lineAbove?: boolean
  /** `false` for an accordion trigger: see `SECTION_SPACE_ABOVE` */
  spaceAbove?: boolean
} = {}) {
  return cn(
    'text-left text-sm font-medium',
    lineAbove && spaceAbove && SECTION_SPACE_ABOVE,
    lineAbove && LINE_ABOVE,
  )
}

/**
 * A section heading that does NOT fold (the item Info and Stock tabs, Add
 * Item, bulk edit and its confirm, the quick edit dialog). A heading that
 * folds is an accordion trigger with `sectionHeadingClassName()`.
 *
 * A caller that puts a tag type name in it wraps that name in a
 * `capitalize` span.
 */
export function SectionHeading({
  as: Heading = 'h3',
  id,
  lineAbove = true,
  className,
  children,
}: SectionHeadingProps) {
  return (
    <Heading
      id={id}
      className={cn(sectionHeadingClassName({ lineAbove }), className)}
    >
      {children}
    </Heading>
  )
}
