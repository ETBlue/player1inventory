import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { LocationRole } from '@/generated/graphql'

const ROLES: readonly LocationRole[] = ['organizer', 'participant', 'viewer']
const NO_ACCESS = 'none'

export interface MoveConfirmPerson {
  userId: string
  displayName: string
  role: LocationRole
}

/** What the confirm sends back: the lists it showed, and a promotion's roles. */
export interface MoveConfirmAnswer {
  expectedGain: string[]
  expectedLoss: string[]
  members?: { userId: string; role: LocationRole }[]
}

export interface MoveLocationConfirmProps {
  /** The location that moves, as stored. */
  locationName: string
  /**
   * The new parent's name; `null` for a promotion (the location becomes a
   * top location).
   */
  targetName: string | null
  /** The new top location's name: the people come from it. */
  topName: string
  /** People who will see the location after the move and do not now. */
  gain: readonly MoveConfirmPerson[]
  /** People who see it now and will not after the move. */
  loss: readonly MoveConfirmPerson[]
  /**
   * A promotion: the people who see it now (through the old top). Each gets
   * a role picker, set to their role; "No access" moves them to "Lose
   * access". `gain` and `loss` are not read then.
   */
  promotionPeople?: readonly MoveConfirmPerson[]
  /**
   * The server refused the last try with `LOCATION_MOVE_CHANGED`: the lists
   * were read again, and the confirm says so.
   */
  changed?: boolean
  /** Moves. Reject on a failure: the dialog stays open. */
  onConfirm: (answer: MoveConfirmAnswer) => Promise<void>
  onClose: () => void
}

/**
 * The move confirm of the location page (sub-locations plan task W1b.2,
 * design 2.4, 4.6, Q45, Q47; design guide *Components › Dialog*, *The move
 * confirm*). It shows only when access changes.
 *
 * - A move to another tree: "Gain access to {name}" and "Lose access to
 *   {name}", each a list of names with the role.
 * - A promotion: every person who sees the location now, with a role
 *   picker set to their role (all kept by default, Q47) and "No access".
 *
 * Move sends back exactly what the dialog showed (`expectedGain`,
 * `expectedLoss`), like checkout: when the people changed meanwhile, the
 * server refuses with `LOCATION_MOVE_CHANGED` and writes nothing. The form
 * lock keeps every control off while the move runs.
 *
 * Mount it only while open: the role pickers take their start values once.
 */
export function MoveLocationConfirm({
  locationName,
  targetName,
  topName,
  gain,
  loss,
  promotionPeople,
  changed = false,
  onConfirm,
  onClose,
}: MoveLocationConfirmProps) {
  const { t } = useTranslation()
  const lock = useFormLock()
  const [roles, setRoles] = useState<
    ReadonlyMap<string, LocationRole | typeof NO_ACCESS>
  >(() => new Map((promotionPeople ?? []).map((p) => [p.userId, p.role])))

  const promotion = promotionPeople !== undefined
  const shownLoss = promotion
    ? (promotionPeople ?? []).filter((p) => roles.get(p.userId) === NO_ACCESS)
    : loss

  const answer = (): MoveConfirmAnswer => {
    if (!promotion) {
      return {
        expectedGain: gain.map((p) => p.userId),
        expectedLoss: loss.map((p) => p.userId),
      }
    }
    const members: { userId: string; role: LocationRole }[] = []
    for (const person of promotionPeople ?? []) {
      const role = roles.get(person.userId)
      if (role && role !== NO_ACCESS)
        members.push({ userId: person.userId, role })
    }
    return {
      expectedGain: [],
      expectedLoss: shownLoss.map((p) => p.userId),
      members,
    }
  }

  const personList = (people: readonly MoveConfirmPerson[]) => (
    <ul className="space-y-1">
      {people.map((person) => (
        <li key={person.userId} className="flex items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{person.displayName}</span>
          <span className="text-foreground-muted">
            {t(`roles.location.${person.role}`)}
          </span>
        </li>
      ))}
    </ul>
  )

  return (
    <FormLockProvider lock={lock}>
      <Dialog open onOpenChange={(next) => !next && !lock.locked && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {promotion
                ? t('settings.locations.move.confirmTitleTop', {
                    name: locationName,
                  })
                : t('settings.locations.move.confirmTitle', {
                    name: locationName,
                    target: targetName,
                  })}
            </DialogTitle>
            <DialogDescription>
              {promotion
                ? t('settings.locations.move.confirmDescriptionTop', {
                    name: locationName,
                  })
                : t('settings.locations.move.confirmDescription', {
                    name: locationName,
                    top: topName,
                  })}
            </DialogDescription>
          </DialogHeader>
          <DialogMain className="space-y-4">
            {changed && (
              <p
                role="alert"
                className="flex items-start gap-2 text-sm text-importance-destructive-foreground"
              >
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>
                  {t('settings.locations.move.changed', { name: locationName })}
                </span>
              </p>
            )}

            {promotion && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">
                  {t('settings.locations.move.peopleTitle', {
                    name: locationName,
                  })}
                </h3>
                <ul className="space-y-2">
                  {(promotionPeople ?? []).map((person) => (
                    <li
                      key={person.userId}
                      className="flex items-center gap-2 text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {person.displayName}
                      </span>
                      <Select
                        value={roles.get(person.userId) ?? NO_ACCESS}
                        disabled={lock.locked}
                        onValueChange={(next) =>
                          setRoles((prev) =>
                            new Map(prev).set(
                              person.userId,
                              next as LocationRole | typeof NO_ACCESS,
                            ),
                          )
                        }
                      >
                        <SelectTrigger
                          className="w-36"
                          aria-label={t('settings.locations.move.roleLabel', {
                            name: person.displayName,
                          })}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {t(`roles.location.${role}`)}
                            </SelectItem>
                          ))}
                          <SelectItem value={NO_ACCESS}>
                            {t('settings.locations.move.noAccess')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {!promotion && gain.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">
                  {t('settings.locations.move.gain', { name: locationName })}
                </h3>
                {personList(gain)}
              </section>
            )}

            {shownLoss.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">
                  {t('settings.locations.move.loss', { name: locationName })}
                </h3>
                {personList(shownLoss)}
              </section>
            )}
          </DialogMain>
          <DialogFooter>
            <Button
              type="button"
              variant="neutral-outline"
              disabled={lock.locked}
              onClick={onClose}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              isLoading={lock.locked}
              onClick={() => {
                void lock
                  .run(() => onConfirm(answer()))
                  .catch(() => {
                    // The caller shows the error; the dialog stays open
                  })
              }}
            >
              {t('settings.locations.move.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
