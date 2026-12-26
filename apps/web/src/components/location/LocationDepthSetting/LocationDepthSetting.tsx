import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MAX_LOCATION_DEPTH, MIN_LOCATION_DEPTH } from '@/types'

const DEPTHS = Array.from(
  { length: MAX_LOCATION_DEPTH - MIN_LOCATION_DEPTH + 1 },
  (_, index) => MIN_LOCATION_DEPTH + index,
)

export interface LocationDepthSettingProps {
  /** The stored setting; `undefined` while it loads. */
  value: number | undefined
  /** A household owner or manager (local mode: always). */
  canChange: boolean
  /** The role is known: the read-only note shows only then. */
  roleKnown: boolean
  onChange: (depth: number) => void
  /** A change is being saved. */
  pending?: boolean
  /** Why the last change was refused, already translated. */
  error?: string | undefined
}

/**
 * "Levels inside a location" on Settings › Locations (sub-locations design
 * 2.3 and 4.6, Q43; plan task W1b.5): how many levels of sub-locations a top
 * location may hold, 1 to 8. Eight values, so a dropdown (design guide
 * *Patterns › Forms*, *A choice of 2 or 3 options*: more go in a dropdown).
 * A pick saves at once, like **Sort by**.
 *
 * A person who may not change it sees the value in the dropdown, turned off,
 * with the read-only note (design guide *Patterns › Permissions*: a control
 * that shows data is disabled, not hidden). A refused value shows the
 * caller's `error` under it, which names the deeper tree ("Go bag is 3
 * levels deep…").
 */
export function LocationDepthSetting({
  value,
  canChange,
  roleKnown,
  onChange,
  pending,
  error,
}: LocationDepthSettingProps) {
  const { t } = useTranslation()
  const labelId = useId()
  const hintId = useId()
  const errorId = useId()
  const noteId = useId()
  const describedBy = [
    hintId,
    error ? errorId : null,
    !canChange && roleKnown ? noteId : null,
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <section className="space-y-2 px-4 py-4">
      <div className="flex items-center gap-3">
        <span id={labelId} className="flex-1 text-sm font-medium">
          {t('settings.locations.depth.label')}
        </span>
        <Select
          value={value === undefined ? '' : String(value)}
          disabled={!canChange || pending || value === undefined}
          onValueChange={(next) => {
            const depth = Number(next)
            if (depth !== value) onChange(depth)
          }}
        >
          <SelectTrigger
            className="w-20"
            aria-labelledby={labelId}
            aria-describedby={describedBy}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DEPTHS.map((depth) => (
              <SelectItem key={depth} value={String(depth)}>
                {depth}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p id={hintId} className="text-sm text-foreground-muted">
        {t('settings.locations.depth.hint')}
      </p>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-sm text-importance-destructive-foreground"
        >
          {error}
        </p>
      )}
      {!canChange && roleKnown && (
        <ReadOnlyNote
          id={noteId}
          className="px-0"
          text={t('settings.catalogReadOnlyItem')}
        />
      )}
    </section>
  )
}
