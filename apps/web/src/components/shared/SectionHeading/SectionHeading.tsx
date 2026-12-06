import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface SectionHeadingProps {
  /** The heading level. `h3` by default; `h2` when the page title is the `h1` */
  as?: 'h2' | 'h3'
  /** Put on the heading, so a control can name it in `aria-labelledby` */
  id?: string
  /** The spacing of the row: `pt-2` in item forms, `my-2` in lists */
  className?: string
  children: ReactNode
}

/**
 * A section heading that does NOT fold: centered, with a line on each side
 * (the item Info tab, the bulk edit dialog). A heading that folds is a
 * left-aligned accordion trigger instead. See the design guide,
 * *Forms › Section headings*.
 *
 * The heading is NOT `uppercase`. It can hold a location name ("At My Garage
 * (only this location)"), and a location name shows as stored. A caller that
 * puts a tag type name in it wraps that name in a `capitalize` span.
 */
export function SectionHeading({
  as: Heading = 'h3',
  id,
  className,
  children,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-[1fr_auto_1fr] gap-4 items-center',
        className,
      )}
    >
      <div className="h-px bg-accessory-emphasized" />
      <Heading id={id} className="text-sm font-medium">
        {children}
      </Heading>
      <div className="h-px bg-accessory-emphasized" />
    </div>
  )
}
