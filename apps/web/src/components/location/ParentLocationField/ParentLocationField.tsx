import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { MoveTarget } from '@/lib/locationMove'

// Radix Select refuses an empty string as a value, so "None (top location)"
// has its own value. No location id has this form.
const TOP = '(top)'

export interface ParentLocationFieldProps {
  /** The trigger's id; the label points to it. */
  id: string
  /**
   * The location this field moves (named in the `inside` reason). Left out
   * for a new location: it has nothing inside it yet.
   */
  locationName?: string
  /** Every choice, from `moveTargets` (`lib/locationMove.ts`). */
  targets: readonly MoveTarget[]
  /** The household's "Levels inside a location" (named in `tooDeep`). */
  maxDepth: number
  /** The picked parent; `null` is "None (top location)". */
  value: string | null
  onChange: (parentId: string | null) => void
  /** Read only: shown, never hidden (design guide *Patterns › Permissions*). */
  disabled?: boolean
  /** A line under the field, read with it (for example why it is off). */
  note?: string
}

/**
 * "Parent location" of the location Info tab (owner review of #732: the
 * same field as a tag's parent). A Select with "None (top location)" and
 * the location tree, indented by level. A choice that cannot be picked
 * stays in the list, off, with its reason on a second line: the location
 * itself or inside it, too deep for the depth setting, or (cloud) another
 * tree where the person is not an organizer. The stored parent may always
 * be picked again.
 *
 * The field only changes a draft. On the location page the top bar's Save
 * does the move (`LocationInfoFields`,
 * `routes/settings/household/locations/$id/index.tsx`). In the Add location
 * dialog of Settings › Locations the new location is created inside the
 * picked parent (owner review round 2 of #732: the tree changes only
 * through this field, like a tag's parent).
 */
export function ParentLocationField({
  id,
  locationName,
  targets,
  maxDepth,
  value,
  onChange,
  disabled = false,
  note,
}: ParentLocationFieldProps) {
  const { t } = useTranslation()
  const noteId = useId()

  const reasonOf = (target: MoveTarget): string | undefined => {
    switch (target.status) {
      case 'inside':
        return t('settings.locations.parent.inside', {
          name: locationName ?? '',
        })
      case 'notOrganizer':
        return t('settings.locations.parent.notOrganizer', {
          top: target.topName,
        })
      case 'tooDeep':
        return t('settings.locations.move.tooDeep', { depth: maxDepth })
      default:
        return undefined
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{t('settings.locations.parent.label')}</Label>
      <Select
        value={value ?? TOP}
        onValueChange={(next) => onChange(next === TOP ? null : next)}
        disabled={disabled}
      >
        <SelectTrigger id={id} aria-describedby={note ? noteId : undefined}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {targets.map((target) => {
            const reason = reasonOf(target)
            return (
              <SelectItem
                key={target.id ?? TOP}
                value={target.id ?? TOP}
                disabled={reason !== undefined}
                hint={reason}
                // The check sits in the first 2rem; then one step per level,
                // the same step as the switcher's tree
                style={{ paddingLeft: `${2 + target.depth * 1.25}rem` }}
              >
                {target.id === null
                  ? t('settings.locations.parent.none')
                  : target.name}
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>
      {note && (
        <p id={noteId} className="text-sm text-foreground-muted">
          {note}
        </p>
      )}
    </div>
  )
}
