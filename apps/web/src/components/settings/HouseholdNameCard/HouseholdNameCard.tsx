import { Home } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { OfflineWriteError } from '@/apollo/offlineWriteLink'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import {
  type CloudHousehold,
  HOUSEHOLD_NAME_MAX_LENGTH,
  useHousehold,
  useRenameHousehold,
} from '@/hooks/useHousehold'
import { hasGraphQLErrorCode } from '@/lib/graphqlErrorCode'

/**
 * The household name card on `/settings/household` (households H3a, task
 * 3.13, decision H4). Cloud mode only: local mode has no household, and the
 * card renders nothing there. It also renders nothing until the name has
 * loaded, so it never shows an empty field.
 *
 * - The `owner` gets a name field and a Description field (notes design
 *   2026-12-07, D2, D6) with one Save: `renameHousehold(name, description)`.
 * - A `manager` or `member` sees the name and the description read only,
 *   the empty description too (design guide, *Read only, never hidden*).
 *   `settings.household.name.ownerOnly` says why for both. The server refuses a rename from them too
 *   (`renameHousehold` needs `owner`).
 *
 * The name is shown as stored, with no `capitalize` (root `CLAUDE.md`,
 * *Name Display Convention*).
 */
export function HouseholdNameCard() {
  const { t } = useTranslation()
  const { data } = useHousehold()
  if (!data) return null

  return (
    <Card className="space-y-2 px-4">
      <CardHeader className="flex items-center gap-4">
        <Home className="h-5 w-5 text-foreground-muted shrink-0" />
        <div className="min-w-0">
          <CardTitle id="household-name-title">
            {t('settings.household.name.label')}
          </CardTitle>
          {data.role !== 'owner' && (
            <CardDescription>
              {t('settings.household.name.ownerOnly')}
            </CardDescription>
          )}
        </div>
      </CardHeader>
      <CardContent className="ml-9 block">
        {data.role === 'owner' ? (
          // Keyed on the stored name, as before notes PR 6: when the name
          // changes on the server (this device's Save, or another device's),
          // the form starts again from the new name. NOT keyed on the
          // description (review of #569): a description saved on another
          // device would remount the form and drop what the owner is typing.
          // The description follows the stored text by itself while it has
          // no unsaved edit (`useDescriptionDraft`).
          <HouseholdNameForm key={data.name} household={data} />
        ) : (
          // Both fields read only, the empty description too (design guide,
          // *Patterns › Permissions and read-only*, *Read only, never
          // hidden*, 2026-12-09). Until then the name was plain text and the
          // description showed only when it had text.
          <div className="space-y-3">
            <Input
              aria-labelledby="household-name-title"
              value={data.name}
              readOnly
            />
            <DescriptionField
              id="household-description"
              value={data.description ?? ''}
              onChange={() => {}}
              readOnly
              // `settings.household.name.ownerOnly` above covers both
              readOnlyHint={false}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function HouseholdNameForm({ household }: { household: CloudHousehold }) {
  const { t } = useTranslation()
  const rename = useRenameHousehold()
  // On from the press of Save until the rename has settled (design guide,
  // *Patterns › Forms*, *While a save runs*). `isPending` turns on one task
  // late and stays only as an extra guard
  const lock = useFormLock()
  const [name, setName] = useState(household.name)
  // Follows a newer stored text while it has no unsaved edit
  const description = useDescriptionDraft(household.description ?? undefined)

  const trimmed = name.trim()
  // `maxLength` on the input stops a longer name being typed, but not every
  // long name: a stored name can already be longer (the add_households
  // migration made names from `User.displayName` with no cap), and `maxLength`
  // does not cut a value that was set without typing. So the length gets a
  // message too, and the owner can shorten the name and save it. The server
  // checks both rules again. Both count UTF-16 code units (`String.length`).
  const nameError =
    trimmed === ''
      ? t('validation.required')
      : trimmed.length > HOUSEHOLD_NAME_MAX_LENGTH
        ? t('settings.household.name.invalidError', {
            max: HOUSEHOLD_NAME_MAX_LENGTH,
          })
        : undefined
  const isDirty = trimmed !== household.name || description.changed
  // Over 1000 characters: the field shows why, and Save is off
  const blocked = !!nameError || description.tooLong

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (blocked || !isDirty || rename.isPending || lock.locked) return
    // Sent only when it changed, so a rename alone keeps the stored text.
    // A blank field clears it (the server reads blank as "none").
    // `mutate` answers after its own callbacks, and never rejects: the toast
    // is shown from `onError`
    void lock.run(() => {
      const descriptionSave = description.beginSave()
      return rename.mutate(trimmed, {
        ...descriptionSave.patch,
        onSuccess: () => {
          toast.success(t('settings.household.name.saved'))
        },
        onError: (err) => {
          // The description is an unsaved change again
          descriptionSave.revert()
          // Offline, `offlineWriteLink` has already shown "You are offline".
          // One toast is enough.
          if (err instanceof OfflineWriteError) return
          if (hasGraphQLErrorCode(err, 'FORBIDDEN')) {
            toast.error(t('settings.household.name.forbiddenError'))
          } else if (hasGraphQLErrorCode(err, 'BAD_USER_INPUT')) {
            toast.error(
              t('settings.household.name.invalidError', {
                max: HOUSEHOLD_NAME_MAX_LENGTH,
              }),
            )
          } else {
            toast.error(t('settings.household.name.saveError'))
          }
        },
      })
    })
  }

  return (
    <FormLockProvider lock={lock}>
      <form className="space-y-3" onSubmit={onSubmit}>
        <Input
          aria-labelledby="household-name-title"
          value={name}
          maxLength={HOUSEHOLD_NAME_MAX_LENGTH}
          onChange={(e) => setName(e.target.value)}
          error={nameError}
        />
        <DescriptionField
          id="household-description"
          value={description.value}
          onChange={description.setValue}
        />
        {/* One Save for both fields, at the end of the form */}
        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={blocked || !isDirty || rename.isPending || lock.locked}
            isLoading={lock.locked}
          >
            {t('common.save')}
          </Button>
        </div>
      </form>
    </FormLockProvider>
  )
}
