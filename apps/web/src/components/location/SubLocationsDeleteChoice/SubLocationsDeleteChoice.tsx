import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** What happens to the sub-locations when their location is deleted. */
export type SubLocationsOnDelete = 'moveUp' | 'delete'

export interface SubLocationsDeleteChoiceProps {
  /** The location being deleted, as stored. */
  locationName: string
  /** Its parent's name, or `null` for a top location. */
  parentName: string | null
  /** The names of the locations right inside it, in list order. */
  childNames: string[]
  /**
   * Cloud, a TOP location: its sub-locations become top locations and get
   * its people (owner answer N3). The choice says so.
   */
  keepPeople: boolean
  value: SubLocationsOnDelete
  onChange: (value: SubLocationsOnDelete) => void
  disabled?: boolean
}

/**
 * The sub-locations part of the location delete confirm (sub-locations
 * design 2.4, Q59, N3; plan task W1b.3). It lists the locations right
 * inside, then offers two buttons: "Move them up to {parent}" (the default,
 * chosen by the caller) and "Delete them too". A choice of two is a button
 * group, not a dropdown (design guide *Patterns › Forms*, *A choice of 2 or
 * 3 options*). Every text names the locations: never "here" or "this
 * location". Names as stored (no `capitalize`).
 *
 * It goes in `DeleteButton`'s `dialogBody`. The caller keeps the value and
 * sends `withSubLocations` with the delete.
 */
export function SubLocationsDeleteChoice({
  locationName,
  parentName,
  childNames,
  keepPeople,
  value,
  onChange,
  disabled,
}: SubLocationsDeleteChoiceProps) {
  const { t } = useTranslation()
  const option = (
    choice: SubLocationsOnDelete,
    label: string,
    edge: string,
  ) => (
    <Button
      type="button"
      aria-pressed={value === choice}
      variant={value === choice ? 'neutral' : 'neutral-outline'}
      disabled={disabled}
      onClick={() => onChange(choice)}
      className={cn('h-auto min-h-9 flex-1 whitespace-normal py-2', edge)}
    >
      {label}
    </Button>
  )
  return (
    <div className="space-y-3 text-sm">
      <div className="space-y-1">
        <p className="font-medium">
          {t('settings.locations.deleteSubLocations.heading', {
            location: locationName,
          })}
        </p>
        <ul className="list-disc pl-5 normal-case">
          {childNames.map((name, index) => (
            // Two sub-locations may share a name
            // biome-ignore lint/suspicious/noArrayIndexKey: names only
            <li key={`${index}-${name}`}>{name}</li>
          ))}
        </ul>
      </div>
      {/* A fieldset is the native group; no legend, the name is the label */}
      <fieldset
        aria-label={t('settings.locations.deleteSubLocations.label', {
          location: locationName,
        })}
        className="mx-0 flex min-w-0 border-0 p-0"
      >
        {option(
          'moveUp',
          parentName === null
            ? t('settings.locations.deleteSubLocations.moveUpTop')
            : t('settings.locations.deleteSubLocations.moveUp', {
                parent: parentName,
              }),
          'rounded-r-none -mr-px',
        )}
        {option(
          'delete',
          t('settings.locations.deleteSubLocations.deleteToo'),
          'rounded-l-none',
        )}
      </fieldset>
      <p className="text-foreground-muted">
        {value === 'delete'
          ? t('settings.locations.deleteSubLocations.deleteTooNote')
          : keepPeople
            ? t('settings.locations.deleteSubLocations.keepPeople', {
                location: locationName,
              })
            : t('settings.locations.deleteSubLocations.moveUpNote')}
      </p>
    </div>
  )
}
