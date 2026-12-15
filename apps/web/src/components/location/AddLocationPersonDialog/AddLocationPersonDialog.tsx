import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { LocationRole } from '@/generated/graphql'

/** A household member who may be given a role here. */
export interface AddLocationPersonCandidate {
  userId: string
  displayName: string
}

export interface AddLocationPersonDialogProps {
  /**
   * Household members with no role on this location (households H5c,
   * decision T43). Names render as stored.
   */
  candidates: AddLocationPersonCandidate[]
  /** The roles the caller may give, strongest first. Not empty. */
  roles: LocationRole[]
  /**
   * The page sends the write, reports a failure, and closes on success.
   * Return the promise of the write: the dialog is locked until it settles
   * (design guide, *Patterns › Forms*, *While a save runs*). It must not
   * reject: catch a refusal and show the toast.
   */
  onAdd: (userId: string, role: LocationRole) => unknown
  onClose: () => void
}

/**
 * "Add person" on a location's people page. Mount it only while open: the
 * choices start fresh each time.
 *
 * The role starts on `participant` when the caller may give it (the most
 * common role in a family), else on the first role offered.
 */
export function AddLocationPersonDialog({
  candidates,
  roles,
  onAdd,
  onClose,
}: AddLocationPersonDialogProps) {
  const { t } = useTranslation()
  const personId = useId()
  const roleId = useId()
  const [userId, setUserId] = useState<string>('')
  const [role, setRole] = useState<LocationRole | undefined>(
    roles.includes('participant') ? 'participant' : roles[0],
  )
  // The form lock: from the press of Add until the write settles, the two
  // choices, Cancel, the close button and Escape are locked. A second press
  // is refused.
  const lock = useFormLock()
  const canSubmit = userId !== '' && role !== undefined && !lock.locked

  return (
    <FormLockProvider lock={lock}>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('settings.locations.people.add')}</DialogTitle>
          </DialogHeader>
          <DialogMain className="space-y-4">
            <div className="space-y-2">
              <Label id={personId}>
                {t('settings.locations.people.addPerson')}
              </Label>
              <Select value={userId} onValueChange={setUserId}>
                <SelectTrigger aria-labelledby={personId}>
                  <SelectValue
                    placeholder={t('settings.locations.people.choosePerson')}
                  />
                </SelectTrigger>
                <SelectContent>
                  {candidates.map((c) => (
                    <SelectItem key={c.userId} value={c.userId}>
                      {c.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label id={roleId}>
                {t('settings.locations.people.addRole')}
              </Label>
              <Select
                value={role ?? ''}
                onValueChange={(next) => setRole(next as LocationRole)}
              >
                <SelectTrigger aria-labelledby={roleId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`roles.location.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </DialogMain>
          <DialogFooter>
            <Button type="button" variant="neutral-outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={!canSubmit}
              isLoading={lock.locked}
              onClick={() => {
                if (!canSubmit || !role) return
                void lock.run(async () => {
                  await onAdd(userId, role)
                })
              }}
            >
              {t('settings.locations.people.add')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
