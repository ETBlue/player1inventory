import { useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'

export interface PlaceChoiceOption {
  /** The location id. */
  value: string
  /** A location path or name, as stored: never `capitalize`. */
  label: string
  /** What the place holds ("2 left · Mar 1, 2027"). */
  detail?: string
}

export interface PlaceChoiceRow {
  /** The item id. */
  id: string
  /** The item's display name (the caller uses `useDisplayName`). */
  itemLabel: string
  /** The places, in the order they are used (expiry order for a cook). */
  options: PlaceChoiceOption[]
  /** The ticked places. */
  checked: string[]
}

export interface PlaceChoiceListProps {
  /** What the choice is for ("Take from"). */
  heading: string
  /** One line under the heading that says how the order works. */
  hint?: string
  rows: PlaceChoiceRow[]
  onChange: (id: string, checked: string[]) => void
  disabled?: boolean
}

/**
 * One group of place checkboxes per item, in a confirm dialog (sub-locations
 * plan PR W2b, design 4.4): the cook asks which places an item is taken from
 * (owner answer of 2026-12-28 on PR #749). The places are taken in the order
 * shown; one ticked place gives all of it. The last ticked place cannot be
 * unticked. Rules: design guide *Patterns › List Toolbars*, *Sub-locations
 * in the list*.
 *
 * Renders nothing when no row has a choice to make.
 */
export function PlaceChoiceList({
  heading,
  hint,
  rows,
  onChange,
  disabled = false,
}: PlaceChoiceListProps) {
  const headingId = useId()
  const hintId = useId()
  if (rows.length === 0) return null
  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={hint ? hintId : undefined}
      className="space-y-2"
    >
      <p id={headingId} className="text-sm font-medium">
        {heading}
      </p>
      {hint && (
        <p id={hintId} className="text-xs text-foreground-muted">
          {hint}
        </p>
      )}
      <ul className="space-y-3">
        {rows.map((row) => (
          <PlaceChoiceRowView
            key={row.id}
            row={row}
            onChange={onChange}
            disabled={disabled}
          />
        ))}
      </ul>
    </section>
  )
}

function PlaceChoiceRowView({
  row,
  onChange,
  disabled,
}: {
  row: PlaceChoiceRow
  onChange: (id: string, checked: string[]) => void
  disabled: boolean
}) {
  const baseId = useId()
  const toggle = (value: string, on: boolean) => {
    const next = new Set(row.checked)
    if (on) next.add(value)
    else next.delete(value)
    // Keep the option order, so the caller gets the places in order
    onChange(
      row.id,
      row.options.map((o) => o.value).filter((v) => next.has(v)),
    )
  }
  return (
    <li>
      <fieldset className="space-y-1">
        <legend className="block text-sm capitalize">{row.itemLabel}</legend>
        <ul className="space-y-1">
          {row.options.map((option) => {
            const isChecked = row.checked.includes(option.value)
            const isLast = isChecked && row.checked.length === 1
            const id = `${baseId}-${option.value}`
            return (
              <li key={option.value} className="flex items-start gap-2 pl-1">
                <Checkbox
                  id={id}
                  className="mt-0.5"
                  checked={isChecked}
                  disabled={disabled || isLast}
                  aria-describedby={option.detail ? `${id}-detail` : undefined}
                  onCheckedChange={(state) =>
                    toggle(option.value, state === true)
                  }
                />
                <span className="text-sm leading-tight">
                  <label htmlFor={id}>{option.label}</label>
                  {option.detail && (
                    <span
                      id={`${id}-detail`}
                      className="block text-xs text-foreground-muted"
                    >
                      {option.detail}
                    </span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </fieldset>
    </li>
  )
}
