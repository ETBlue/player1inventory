import type { ComponentProps, ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/**
 * ONE grid for a dialog's stock numbers: label, stepper, extra cell. Every
 * row joins the same grid, so the labels and the steppers line up from the
 * first row to the last. Two grids side by side would size their columns on
 * their own. Used by the quick edit dialog and the bulk edit dialog
 * (bulk edit polish, decision BP13).
 */
export function StockNumberGrid({
  className,
  ...props
}: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'grid grid-cols-[auto_auto_auto] items-center gap-2',
        className,
      )}
      {...props}
    />
  )
}

interface StockNumberRowProps {
  /** Column 1: the label text, often with its unit */
  label: ReactNode
  /** When given, column 1 is a `<label>` for the input with this id */
  labelFor?: string
  /** Column 2: the stepper or the input */
  control: ReactNode
  /** Column 3: a button, a hint or a Reset. An empty cell when left out */
  end?: ReactNode
  /** A cell across all 3 columns under the row: an error or a note */
  below?: ReactNode
}

/**
 * One row of a `StockNumberGrid`. A fragment, so its cells are cells of the
 * parent grid. Column 3 is always rendered (an empty `<span />` when `end` is
 * left out), so the next row starts in column 1.
 */
export function StockNumberRow({
  label,
  labelFor,
  control,
  end,
  below,
}: StockNumberRowProps) {
  const labelClass = 'text-sm text-foreground-muted shrink-0'
  return (
    <>
      {labelFor ? (
        <Label htmlFor={labelFor} className={labelClass}>
          {label}
        </Label>
      ) : (
        <span className={labelClass}>{label}</span>
      )}
      {control}
      {end ?? <span />}
      {below !== undefined && below !== null && below !== false && (
        <div className="col-span-3">{below}</div>
      )}
    </>
  )
}
