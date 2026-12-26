import { Check, MapPin } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import type { MoveTarget } from '@/lib/locationMove'
import { cn } from '@/lib/utils'

export interface MoveLocationPickerProps {
  /** The location that moves, as stored. */
  locationName: string
  /** The rows, from `moveTargets` (`lib/locationMove.ts`). */
  targets: readonly MoveTarget[]
  /** The household depth setting, for the "too deep" reason. */
  maxDepth: number
  /** A pick of a row that can be picked: the new parent, `null` = top. */
  onPick: (parentId: string | null) => void
  onClose: () => void
  /** A pick is being checked or saved: every row is off. */
  pending?: boolean
}

/**
 * The **Move to…** picker of the location page (sub-locations plan task
 * W1b.1, design 4.6, Q42, Q45, Q46). A dialog with the tree: "No parent
 * (top level)" first, then every location, indented by its level. The
 * location itself and its sub-locations are not in `targets`.
 *
 * A row that cannot be picked is shown turned off, with its reason under the
 * name (design guide *Patterns › Permissions*: never hidden): the place the
 * location is now, a tree where the person is not an organizer, or a target
 * that would make the tree deeper than the depth setting. A pick of any other
 * row calls `onPick` at once; the page decides whether the move needs the
 * confirm (two taps when no access changes, Q46).
 *
 * Mount it only while open.
 */
export function MoveLocationPicker({
  locationName,
  targets,
  maxDepth,
  onPick,
  onClose,
  pending = false,
}: MoveLocationPickerProps) {
  const { t } = useTranslation()
  const reasonIdPrefix = useId()

  const reasonOf = (target: MoveTarget): string | null => {
    switch (target.status) {
      case 'current':
        return target.id === null
          ? t('settings.locations.move.currentTop', { name: locationName })
          : t('settings.locations.move.current', { name: locationName })
      case 'notOrganizer':
        return t('settings.locations.move.notOrganizer', {
          top: target.topName,
        })
      case 'tooDeep':
        return t('settings.locations.move.tooDeep', { depth: maxDepth })
      default:
        return null
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('settings.locations.move.pickerTitle', { name: locationName })}
          </DialogTitle>
        </DialogHeader>
        <DialogMain className="space-y-3">
          <DialogDescription>
            {t('settings.locations.move.pickerDescription', {
              name: locationName,
            })}
          </DialogDescription>
          <ul className="space-y-px">
            {targets.map((target, index) => {
              const reason = reasonOf(target)
              const reasonId = `${reasonIdPrefix}-${index}`
              return (
                <li key={target.id ?? '(top)'}>
                  <button
                    type="button"
                    disabled={target.status !== 'ok' || pending}
                    aria-describedby={reason ? reasonId : undefined}
                    aria-current={
                      target.status === 'current' ? 'true' : undefined
                    }
                    onClick={() => onPick(target.id)}
                    // Indent by level, the same step as the switcher's tree
                    style={{ paddingLeft: `${0.75 + target.depth * 1.25}rem` }}
                    className={cn(
                      'flex w-full items-start gap-2 rounded-md py-2 pr-3 text-left',
                      'hover:bg-background-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      'disabled:cursor-not-allowed disabled:hover:bg-transparent',
                    )}
                  >
                    {target.status === 'current' ? (
                      <Check
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                    ) : (
                      <MapPin
                        aria-hidden="true"
                        className={cn(
                          'mt-0.5 h-4 w-4 shrink-0',
                          target.status !== 'ok' && 'text-foreground-muted',
                        )}
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate',
                          target.status !== 'ok' && 'text-foreground-muted',
                        )}
                      >
                        {target.id === null
                          ? t('settings.locations.move.topLevel')
                          : target.name}
                      </span>
                      {reason && (
                        <span
                          id={reasonId}
                          className="block text-xs text-foreground-muted"
                        >
                          {reason}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </DialogMain>
        <DialogFooter>
          <Button
            type="button"
            variant="neutral-outline"
            disabled={pending}
            onClick={onClose}
          >
            {t('common.cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
