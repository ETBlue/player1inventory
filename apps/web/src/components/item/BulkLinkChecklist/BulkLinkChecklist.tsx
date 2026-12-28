import { useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'

/** One tag or vendor row of the bulk edit tick list (issue #715). */
export interface BulkLinkRow {
  id: string
  /** The shown name, already built with `useDisplayName()(row)` */
  label: string
  /** 0 for a top-level tag, 1 for its child, and so on. Vendors: 0 */
  depth?: number
  /**
   * `true`: every picked item will have it (a tick). `false`: none will
   * (empty). `'indeterminate'`: some have it, and the person has not
   * touched the row (a dash).
   */
  checked: boolean | 'indeterminate'
}

export interface BulkLinkChecklistProps {
  /** A tag type's name over its tags. Left out: no heading (vendors) */
  heading?: string | undefined
  rows: readonly BulkLinkRow[]
  onToggle: (id: string) => void
  /**
   * Tag and tag type names show in title case (`capitalize`). Vendor names
   * never do (root `CLAUDE.md`, *Name Display Convention*): pass `false`.
   */
  capitalize?: boolean
}

/**
 * One group of the bulk edit dialog's tag or vendor tick list (issue #715):
 * a checkbox per row, ticked, empty or a dash. It holds no state: the
 * dialog decides what a tap does (`nextLinkChoice` in `lib/bulkItemEdit`).
 *
 * The checkbox is the shared `Checkbox`, so the dash is the same as the one
 * of "Select all shown", and the form lock turns every row off while a save
 * runs. A row is 32px high, above the 24px target size (WCAG 2.2 AA), and
 * the whole label is part of the target.
 */
export function BulkLinkChecklist({
  heading,
  rows,
  onToggle,
  capitalize = true,
}: BulkLinkChecklistProps) {
  const ids = useId()
  const headingId = `${ids}-heading`
  return (
    // A `fieldset` (a group): named by the tag type heading, so a screen
    // reader says "storage, group" before its first tag
    <fieldset
      {...(heading ? { 'aria-labelledby': headingId } : {})}
      className="m-0 min-w-0 space-y-1 border-0 p-0"
    >
      {heading && (
        // h4: under the dialog's section heading (h3)
        <h4
          id={headingId}
          className={cn(
            'text-xs font-medium text-foreground-muted',
            capitalize && 'capitalize',
          )}
        >
          {heading}
        </h4>
      )}
      <ul>
        {rows.map((row) => {
          const id = `${ids}-${row.id}`
          return (
            <li
              key={row.id}
              className="flex min-h-8 items-center gap-2"
              // Children sit under their parent, like the item Tags tab
              style={{ paddingLeft: `${(row.depth ?? 0) * 1.25}rem` }}
            >
              <Checkbox
                id={id}
                checked={row.checked}
                onCheckedChange={() => onToggle(row.id)}
              />
              <label
                htmlFor={id}
                className={cn(
                  'flex-1 cursor-pointer select-none py-1 text-sm',
                  capitalize ? 'capitalize' : 'normal-case',
                )}
              >
                {row.label}
              </label>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
