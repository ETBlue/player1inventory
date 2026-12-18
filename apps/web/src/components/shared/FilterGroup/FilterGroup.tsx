import { Button } from '@/components/ui/button'

interface FilterGroupProps<T extends string> {
  /** The name of the filter, for screen readers (the `legend`). */
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  labelOf: (value: T) => string
}

/**
 * One row of toggle buttons: a filter with one value picked. The picked
 * button is `aria-pressed`. The label shows before the buttons, and a
 * screen reader reads it as the `legend` of the group.
 *
 * Used by the review pages: Missing names (state, kind, language) and
 * Suggested links (state). Moved out of `routes/settings/household/names.tsx`
 * in vendor links plan PR V2b.
 */
export function FilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  labelOf,
}: FilterGroupProps<T>) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="mr-1 text-sm text-foreground-muted">
        {label}
      </span>
      {options.map((option) => (
        <Button
          key={option}
          size="xs"
          variant={option === value ? 'neutral' : 'neutral-outline'}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {labelOf(option)}
        </Button>
      ))}
    </fieldset>
  )
}
