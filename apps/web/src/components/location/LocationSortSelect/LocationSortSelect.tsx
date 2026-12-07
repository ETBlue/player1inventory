import * as SelectPrimitive from '@radix-ui/react-select'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@/components/ui/select'
import type { LocationSortValue } from '@/lib/locationSort'

interface LocationSortSelectProps {
  /** The sort shown now. */
  value: LocationSortValue
  /**
   * The sorts to offer, in this order. Cloud offers four; local mode offers
   * Name and Custom only (owner decision O54-B).
   */
  options: readonly LocationSortValue[]
  onChange: (sort: LocationSortValue) => void
}

/**
 * The **Sort by** control of Settings › Locations (households H7b, task M.4).
 * It only shows and reports the choice. `useLocationSort` saves it, and
 * `sortLocations` (`lib/locationSort.ts`) does the sorting, so the settings
 * list and the location switcher always agree (owner decision O53-A).
 *
 * **It looks like the Sort by of the item lists** (`ItemListToolbar`, issue
 * #539, design guide *Patterns › List Toolbars*, *Sort by in the second
 * row*): a `neutral-ghost` button with the same classes, and the text
 * "Sort by" only from `lg` up. It stays a Radix `Select`, not the item
 * lists' `DropdownMenu`: a select is a `combobox` named "Sort by" whose
 * options carry `aria-selected`, so a screen reader hears the current sort.
 * The label is `display: none` on a phone, but `aria-labelledby` still
 * reads it, so the name stays "Sort by" at every width. The trigger is the
 * Radix primitive with `asChild`, because `SelectTrigger` (`ui/select`)
 * draws a border and a chevron the item lists do not have.
 */
export function LocationSortSelect({
  value,
  options,
  onChange,
}: LocationSortSelectProps) {
  const { t } = useTranslation()
  const labelId = useId()

  return (
    <div className="flex items-center gap-1 lg:gap-2 truncate">
      <span
        id={labelId}
        className="hidden lg:inline text-sm text-foreground-muted"
      >
        {t('settings.locations.sortBy')}
      </span>
      <Select
        value={value}
        onValueChange={(next) => onChange(next as LocationSortValue)}
      >
        {/* The classes of the item lists' sort trigger (ItemListToolbar). */}
        <SelectPrimitive.Trigger asChild aria-labelledby={labelId}>
          <Button
            size="default"
            variant="neutral-ghost"
            className="px-0 min-w-6 font-normal truncate"
          >
            <span className="truncate">
              <SelectValue />
            </span>
          </Button>
        </SelectPrimitive.Trigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {t(`settings.locations.sort.${option}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
