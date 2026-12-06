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
 * The look of every section heading in a form: left-aligned, `text-sm
 * font-medium`, and a line above it when content comes before it. A folding
 * heading (an accordion trigger) uses the same classes and adds its chevron.
 * See the design guide, *Forms › Section headings*.
 *
 * The heading is NOT `uppercase`. It can hold a location name ("At My Garage
 * (only this location)"), and a location name shows as stored.
 */
export function sectionHeadingClassName({
  lineAbove = true,
}: {
  lineAbove?: boolean
} = {}) {
  return cn(
    'text-left text-sm font-medium',
    lineAbove && 'border-t border-accessory-emphasized pt-3',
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
