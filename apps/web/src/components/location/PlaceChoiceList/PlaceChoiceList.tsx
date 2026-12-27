import { useId } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export interface PlaceChoiceOption {
  value: string
  /** A location path or name, as stored: never `capitalize`. */
  label: string
}

export interface PlaceChoiceRow {
  /** The item id. */
  id: string
  /** The item's display name (the caller uses `useDisplayName`). */
  name: string
  value: string
  options: PlaceChoiceOption[]
}

export interface PlaceChoiceListProps {
  /** What the choice is for ("Put the new stock in"). */
  heading: string
  rows: PlaceChoiceRow[]
  onChange: (id: string, value: string) => void
  disabled?: boolean
}

/**
 * One place choice per item, in a confirm dialog (sub-locations plan PR W2b,
 * design 4.4): the checkout asks where an item's new stock goes (Q55), and
 * the cook asks where an item is taken from (N6). Rules: design guide
 * *Patterns › List Toolbars*, *Sub-locations in the list*.
 *
 * Renders nothing when no row has a choice to make.
 */
export function PlaceChoiceList({
  heading,
  rows,
  onChange,
  disabled = false,
}: PlaceChoiceListProps) {
  const headingId = useId()
  if (rows.length === 0) return null
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <p id={headingId} className="text-sm font-medium">
        {heading}
      </p>
      <ul className="space-y-2">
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
  onChange: (id: string, value: string) => void
  disabled: boolean
}) {
  const nameId = useId()
  return (
    <li className="flex items-center gap-2">
      <span id={nameId} className="min-w-0 flex-1 truncate text-sm capitalize">
        {row.name}
      </span>
      <Select
        value={row.value}
        onValueChange={(value) => onChange(row.id, value)}
        disabled={disabled}
      >
        <SelectTrigger aria-labelledby={nameId} className="w-auto max-w-[60%]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {row.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </li>
  )
}
