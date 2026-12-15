import { createFileRoute, Navigate, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Info, LogOut, UserPlus } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AddLocationPersonDialog } from '@/components/location/AddLocationPersonDialog'
import { LocationDangerZone } from '@/components/location/LocationDangerZone'
import { LocationNameField } from '@/components/location/LocationNameField'
import {
  LocationPeopleList,
  type LocationPersonRow,
} from '@/components/location/LocationPeopleList'
import { DeleteButton } from '@/components/shared/DeleteButton'
import {
  DescriptionField,
  descriptionTooLong,
} from '@/components/shared/DescriptionField'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Toolbar } from '@/components/shared/Toolbar'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { Button } from '@/components/ui/button'
import type { LocationRole } from '@/generated/graphql'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers'
import {
  useLeaveLocation,
  useLocationPeople,
  useRemoveLocationRole,
  useSetLocationRole,
} from '@/hooks/useLocationPeople'
import { useLocationSort } from '@/hooks/useLocationSort'
import {
  useHouseholdLocations,
  useLocations,
  useUpdateLocation,
} from '@/hooks/useLocations'
import { usePermissions } from '@/hooks/usePermissions'
import { showSaveError } from '@/lib/saveError'
import { normalizeText } from '@/types'

// The page of one location: its name (both modes, since 2026-12-07) and, in
// cloud, its people (households H5c, task H.5).
//
// The name is edited here, with Save in the top bar (owner request
// 2026-12-07; design guide, *Patterns › Forms*, *Save in the top bar*). Until
// then a Rename dialog did it, from a pencil on each row of the Locations list
// and in this page's top bar. Only an organizer of the location may rename it
// (`isOrganizerAt`; the server asks `organizer`). Anyone else sees the name
// and the description read only, with no Save (design guide, *Read only, never
// hidden*; before 2026-12-09 they saw the name in the heading only). Local mode
// has one person, who may rename every location, the default one too.
//
// | Who | Sees |
// |---|---|
// | household owner or manager | every location's page, also with No access (owner decision O24-A); a role picker with every role and Remove on every other row; Add person; the No organizer action sentence |
// | location organizer (household member) | the people; a picker with participant and viewer on participant and viewer rows, and Remove there; nothing on an organizer's row, their own included; Add person (participant or viewer); the name field and Save |
// | location participant or viewer | the people and roles, and Leave location (O24-A). No other control |
// | location organizer, any household role | also the danger zone with Remove all items (households H6, task J.7). A household owner or manager with no role here does not get it |
// | anyone else | "You do not have access to this location." (decision T41) |
//
// The rights come from `usePermissions()` (`canChangeRole`, the shared rule of
// decision T33). The server checks every write; this page only hides what it
// would refuse. The page reads no stock, cart or log of the location
// (Review Focus 4): only `LocationPeople`, `GetHouseholdLocations` (the name
// and `hasOrganizer`) and `HouseholdMembers` (for Add person).
export const Route = createFileRoute('/settings/household/locations/$id')({
  component: LocationPeopleRoute,
})

const ROLES: readonly LocationRole[] = ['organizer', 'participant', 'viewer']

/**
 * Local mode has one person and no roles (decision T41), so its page shows
 * the name only: no people, no Leave, no danger zone.
 */
function LocationPeopleRoute() {
  const { mode } = useDataMode()
  const { id } = Route.useParams()
  // `key`: a switch from the title keeps this route mounted. Without a key,
  // the typed name, the saved name and the people's pending state of one
  // location would carry over to the next one.
  if (mode !== 'cloud') return <LocalLocationPage key={id} locationId={id} />
  return <LocationPeoplePage key={id} locationId={id} />
}

/**
 * The location page in local mode: the name and Save. An id no location has
 * goes to the locations list.
 */
export function LocalLocationPage({ locationId }: { locationId: string }) {
  const { data: locations } = useLocations()
  if (!locations) return <LoadingSpinner />
  const location = locations.find((l) => l.id === locationId)
  if (!location) return <Navigate to="/settings/household/locations" replace />
  return (
    <LocationPageFrame
      locationId={locationId}
      storedName={location.name}
      storedDescription={location.description}
      canRename
    />
  )
}

/**
 * The top bar (Back, the name, Save), the name field and the leave guard,
 * shared by the local page and the cloud page. `children` is what comes
 * under the name field (the cloud page's people).
 *
 * - The field starts on the stored name. A change of the stored name while
 *   nothing is typed (a save, another tab) shows at once.
 * - Save is off while nothing changed (the TRIMMED name equals the stored
 *   one), while the field is empty (`validation.required` under it) and
 *   while a save runs.
 * - Save, and Enter in the field, send the trimmed name. A failed save shows
 *   the usual toast (`showSaveError`) and keeps what was typed.
 * - The description (notes design 2026-12-07, D2, D6, 10.5) is under the
 *   name and saved by the same Save, in the same `updateLocation`. It is sent
 *   only when it changed. Over 1000 characters turns Save off.
 * - A person who cannot rename the location sees the name and the
 *   description read only, the empty description too, with the line that
 *   says who can change them (design guide, *Read only, never hidden*,
 *   2026-12-09). Not on the no-access screen (`showFields` false).
 * - Back with a change asks first (`UnsavedChangesDialog` with
 *   `useDetailLeaveGuard`, the same as the tag, vendor, recipe and shelf
 *   pages). After a Save on the page the person stays: the people are on the
 *   same page.
 */
function LocationPageFrame({
  locationId,
  storedName,
  storedDescription,
  title,
  canRename,
  showFields = true,
  children,
}: {
  locationId: string
  /** The stored name; `undefined` while the page does not know it. */
  storedName: string | undefined
  /** The stored description; `undefined` when there is none. */
  storedDescription: string | undefined
  /** The heading when the stored name is not known. */
  title?: string
  canRename: boolean
  /** `false` on the no-access screen: no field at all, not even read only. */
  showFields?: boolean
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { goBack } = useAppNavigation('/settings/household/locations')
  const updateLocation = useUpdateLocation()
  // The form lock around the two fields and Save, not Back or the switcher
  // (design guide, *Patterns › Forms*, *While a save runs*)
  const lock = useFormLock()
  // What the person typed; `null` while they have not typed.
  const [draft, setDraft] = useState<string | null>(null)
  // The name just saved, until the stored name shows it. The list is read
  // again after a save, so for a moment the stored name is still the old one.
  const [savedName, setSavedName] = useState<string | null>(null)
  if (savedName !== null && storedName === savedName) setSavedName(null)
  const baseName = savedName ?? storedName
  // The description: the same draft rule as the name. `savedDescription`
  // holds the text just saved until the stored one shows it.
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null)
  const [savedDescription, setSavedDescription] = useState<string | null>(null)
  if (
    savedDescription !== null &&
    (storedDescription ?? '') === savedDescription
  )
    setSavedDescription(null)
  const baseDescription = savedDescription ?? storedDescription ?? ''
  const descriptionValue = descriptionDraft ?? baseDescription

  const editable = canRename && baseName !== undefined
  const value = draft ?? baseName ?? ''
  const trimmed = value.trim()
  const nameError =
    editable && draft !== null && trimmed === ''
      ? t('validation.required')
      : undefined
  const nameChanged = editable && draft !== null && trimmed !== baseName
  const descriptionChanged =
    editable &&
    descriptionDraft !== null &&
    descriptionDraft !== baseDescription
  const isDirty = nameChanged || descriptionChanged
  const canSave =
    isDirty &&
    !nameError &&
    !descriptionTooLong(descriptionValue) &&
    !updateLocation.isPending &&
    !lock.locked

  const save = async (): Promise<boolean> => {
    if (!canSave) return false
    return (await lock.run(write)) ?? false
  }

  const write = async (): Promise<boolean> => {
    try {
      await updateLocation.mutateAsync({
        id: locationId,
        // The name is always sent (as before); the description only when it
        // changed, so a rename keeps the stored text. Blank clears it.
        updates: {
          name: trimmed,
          ...(descriptionChanged ? { description: descriptionValue } : {}),
        },
      })
      setSavedName(trimmed)
      setDraft(null)
      if (descriptionChanged) {
        // What the stored text will be: the cleaned one (`cleanText`)
        setSavedDescription(normalizeText(descriptionValue) ?? '')
        setDescriptionDraft(null)
      }
      return true
    } catch (err) {
      showSaveError(err)
      return false
    }
  }

  const guard = useDetailLeaveGuard({ isDirty, goBack })

  // The title switcher (owner request 2026-12-10; design guide *Patterns ›
  // Entity Switcher*): the location pages this person can open, in the order
  // of Settings › Locations (`useLocationSort().sorted`). The same rows the
  // list shows as links (`canOpenLocationPage`): an owner or manager gets
  // every location, "No access" rows too (owner decision O24-A); anyone else
  // only the locations where they hold a role. Local mode: every location.
  const { data: householdLocations } = useHouseholdLocations()
  const { sorted } = useLocationSort()
  const { canOpenLocationPage } = usePermissions()
  const switchable = sorted(householdLocations ?? []).filter((location) =>
    canOpenLocationPage(location.id),
  )

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <Toolbar>
        {/* Back follows the one Back rule (`useAppNavigation`, design
            decision 10): the page the user came from, or the Locations
            list when there is none. With an unsaved name it asks first. */}
        <Button
          variant="neutral-ghost"
          size="icon"
          className="lg:w-auto lg:px-3"
          onClick={guard.back}
          aria-label={t('settings.locations.people.back')}
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden lg:inline">
            {t('settings.locations.people.back')}
          </span>
        </Button>
        {/* As stored: no `capitalize` (Name Display Convention). A switcher
            only while the page knows the name and the location is one of
            the switcher's rows; else plain text (the no-access screen). */}
        <h1 className="min-w-0 flex-1 truncate">
          {baseName !== undefined &&
          switchable.some((location) => location.id === locationId) ? (
            <EntitySwitcher
              kind="location"
              currentId={locationId}
              currentLabel={baseName}
              groups={[
                {
                  id: 'all',
                  entries: switchable.map((location) => ({
                    id: location.id,
                    label:
                      location.id === locationId ? baseName : location.name,
                  })),
                },
              ]}
              onSelect={(nextId) =>
                guard.switchTo(`/settings/household/locations/${nextId}`)
              }
              nameClassName="normal-case"
            />
          ) : (
            (baseName ?? title ?? t('settings.locations.people.unnamed'))
          )}
        </h1>
        {editable && (
          <FormLockProvider lock={lock}>
            <TopBarSaveButton
              onClick={save}
              disabled={!canSave}
              isLoading={lock.locked}
            />
          </FormLockProvider>
        )}
      </Toolbar>

      <div className="overflow-y-auto [container-type:size] space-y-4 pb-4">
        {/* A person who may not rename still sees both fields, read only,
            the empty Description too (design guide, *Patterns › Permissions
            and read-only*, *Read only, never hidden*). Nothing shows until
            the name is known. */}
        <FormLockProvider lock={lock}>
          {editable ? (
            <LocationNameField
              id={`location-name-${locationId}`}
              value={value}
              onChange={setDraft}
              onSubmit={save}
              error={nameError}
            />
          ) : (
            showFields &&
            baseName !== undefined && (
              <LocationNameField
                id={`location-name-${locationId}`}
                value={baseName}
                onChange={() => {}}
                onSubmit={() => {}}
                readOnly
              />
            )
          )}
          {editable ? (
            <DescriptionField
              id={`location-description-${locationId}`}
              // -mt-4: the name field above ends with its own 16 px padding
              className="-mt-4 px-4"
              value={descriptionValue}
              onChange={setDescriptionDraft}
              // The field is outside the name's form, so Ctrl+Enter or
              // ⌘+Enter runs the top bar's Save itself. `save` does nothing
              // while Save is off (`canSave`)
              onSubmitShortcut={() => void save()}
            />
          ) : (
            showFields &&
            baseName !== undefined && (
              <DescriptionField
                id={`location-description-${locationId}`}
                className="-mt-4 px-4"
                value={baseDescription}
                onChange={() => {}}
                readOnly
              />
            )
          )}
        </FormLockProvider>
        {children}
      </div>

      {/* Cancel · Discard · Save (design 2026-11-25). Its Save runs the
          same save as the top bar's, then goes where the user pressed. */}
      <UnsavedChangesDialog
        open={guard.dialogOpen}
        onCancel={guard.cancel}
        onLeave={guard.confirm}
        saveControl={{ canSave, save }}
      />
    </div>
  )
}

export function LocationPeoplePage({ locationId }: { locationId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { canManageLocations, isOrganizerAt, roleAt, canChangeRole } =
    usePermissions()
  const locations = useHouseholdLocations()
  const location = locations.data?.find((l) => l.id === locationId)
  const people = useLocationPeople(locationId)
  const { setRole } = useSetLocationRole()
  const { remove } = useRemoveLocationRole()
  const { leave } = useLeaveLocation()

  // A remove or a leave is running. The confirm closes at once, so without
  // these the same button could be confirmed again (the H5b G.9 finding).
  const [removingIds, setRemovingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [leaving, setLeaving] = useState(false)
  // A role change is running, per person: the picker shows the picked role
  // and is off until the change and its reads are done. Without it the
  // picker jumped back to the old role until the list was read again, and a
  // second, different pick could be sent meanwhile.
  const [pendingRoles, setPendingRoles] = useState<
    ReadonlyMap<string, LocationRole>
  >(() => new Map())
  const peopleHeadingRef = useRef<HTMLHeadingElement>(null)

  const errorText = t('settings.locations.people.error')
  // A member with no role here, an unknown id or a failed list read has no
  // name for the location; the heading must still say something.
  const name = location?.name ?? t('settings.locations.people.unnamed')
  const canChange = (from: LocationRole | null, to: LocationRole | null) =>
    canChangeRole(locationId, from, to)
  // The roles the caller may GIVE to a person with no role here.
  const givableRoles = ROLES.filter((r) => canChange(null, r))

  const handleSetRole = (person: LocationPersonRow, role: LocationRole) => {
    if (pendingRoles.has(person.userId)) return
    setPendingRoles((prev) => new Map(prev).set(person.userId, role))
    setRole(locationId, person.userId, role)
      .catch((err) => showSaveError(err, errorText))
      .finally(() =>
        setPendingRoles((prev) => {
          const next = new Map(prev)
          next.delete(person.userId)
          return next
        }),
      )
  }

  // `false` from the server means the person had no role here any more (a
  // second press, or another tab was first, decision T38). That is not an
  // error, so nothing is shown; the list is read again either way.
  const handleRemove = async (person: LocationPersonRow) => {
    if (removingIds.has(person.userId)) return
    setRemovingIds((prev) => new Set(prev).add(person.userId))
    try {
      await remove(locationId, person.userId)
      // The row, and the button that had focus, are gone.
      peopleHeadingRef.current?.focus()
    } catch (err) {
      showSaveError(err, errorText)
    } finally {
      setRemovingIds((prev) => {
        const next = new Set(prev)
        next.delete(person.userId)
        return next
      })
    }
  }

  // After a leave an owner or manager can still open the page, so they stay.
  // Anyone else can no longer read it and goes to the list.
  const handleLeave = async () => {
    if (leaving) return
    setLeaving(true)
    try {
      await leave(locationId)
      if (canManageLocations) {
        setLeaving(false)
        // The Leave button, which had focus, is gone.
        peopleHeadingRef.current?.focus()
      } else {
        await navigate({ to: '/settings/household/locations' })
      }
    } catch (err) {
      setLeaving(false)
      showSaveError(err, errorText)
    }
  }

  const rows = people.data ?? []
  const me = rows.find((p) => p.isMe)
  const onlyOrganizer =
    me?.role === 'organizer' &&
    rows.filter((p) => p.role === 'organizer').length === 1

  let body: React.ReactNode
  // The CODE, not `isError`: after a leave Apollo keeps the old rows next to
  // the FORBIDDEN, so `isError` stays false (`useLocationPeople`).
  if (people.errorCode === 'FORBIDDEN') {
    body = (
      <p className="px-4 py-4">
        {location?.name
          ? t('settings.locations.people.noAccess', { location: name })
          : t('settings.locations.people.noAccessUnnamed')}
      </p>
    )
  } else if (people.isLoading || (locations.isLoading && !location)) {
    body = <LoadingSpinner />
  } else if (people.isError) {
    body = (
      <div className="flex flex-wrap items-center gap-2 px-4 py-4">
        <output>{t('settings.locations.people.loadError')}</output>
        <Button variant="neutral-outline" onClick={people.refetch}>
          {t('settings.locations.people.retry')}
        </Button>
      </div>
    )
  } else {
    body = (
      <>
        {location?.hasOrganizer === false && (
          <div className="flex items-start gap-2 px-4 py-2 text-sm text-foreground-muted">
            <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">
                {t('settings.locations.noOrganizer')}
              </p>
              <p>
                {t('settings.locations.people.noOrganizerNote', {
                  location: name,
                })}
              </p>
              {canManageLocations && (
                <p>{t('settings.locations.people.noOrganizerAction')}</p>
              )}
            </div>
          </div>
        )}

        <section className="space-y-px">
          <div className="px-4 py-2">
            <h2
              ref={peopleHeadingRef}
              tabIndex={-1}
              className="text-sm font-medium text-foreground-muted outline-none"
            >
              {t('settings.locations.people.title')}
            </h2>
            <p className="text-xs text-foreground-muted">
              {t('settings.locations.people.description', { location: name })}
            </p>
          </div>
          <LocationPeopleList
            people={rows}
            locationName={name}
            canChange={canChange}
            onSetRole={handleSetRole}
            onRemove={handleRemove}
            removingUserIds={removingIds}
            pendingRoles={pendingRoles}
          />
        </section>

        {givableRoles.length > 0 && (
          <AddPersonSection
            locationId={locationId}
            locationName={name}
            people={rows}
            roles={givableRoles}
            onAdd={setRole}
            errorText={errorText}
          />
        )}

        {roleAt(locationId) !== null && (
          <div className="px-4 py-2">
            {leaving ? (
              <output className="text-sm text-foreground-muted">
                {t('settings.locations.people.leaving')}
              </output>
            ) : (
              <DeleteButton
                trigger={
                  <>
                    <LogOut />
                    {t('settings.locations.people.leave')}
                  </>
                }
                buttonVariant="destructive-outline"
                dialogTitle={t('settings.locations.people.leave')}
                dialogDescription={
                  onlyOrganizer
                    ? `${t('settings.locations.people.leaveConfirm', {
                        location: name,
                      })} ${t('settings.locations.people.leaveOnlyOrganizer', { location: name })}`
                    : t('settings.locations.people.leaveConfirm', {
                        location: name,
                      })
                }
                confirmLabel={t('settings.locations.people.leave')}
                confirmIcon={<LogOut />}
                onDelete={handleLeave}
              />
            )}
          </div>
        )}

        {/* Only with the stored name: the person types it to confirm. */}
        {location && (
          <LocationDangerZone
            locationId={locationId}
            locationName={location.name}
          />
        )}
      </>
    )
  }

  return (
    <LocationPageFrame
      locationId={locationId}
      storedName={location?.name}
      storedDescription={location?.description}
      title={name}
      // Only an organizer of this location. Not on the no-access screen: an
      // organizer always has access, so this is only a safe default.
      canRename={isOrganizerAt(locationId) && people.errorCode !== 'FORBIDDEN'}
      showFields={people.errorCode !== 'FORBIDDEN'}
    >
      {body}
    </LocationPageFrame>
  )
}

/**
 * Add person, for a caller who may give at least one role. It reads the
 * household's members only here, so a participant or viewer never asks for
 * them. The choices are the members with no role on this location
 * (decision T43), in the members list's order.
 */
function AddPersonSection({
  locationId,
  locationName,
  people,
  roles,
  onAdd,
  errorText,
}: {
  locationId: string
  /** As stored: the "everyone has a role" line names it. */
  locationName: string
  people: LocationPersonRow[]
  roles: LocationRole[]
  onAdd: (
    locationId: string,
    userId: string,
    role: LocationRole,
  ) => Promise<unknown>
  errorText: string
}) {
  const { t } = useTranslation()
  const members = useHouseholdMembers()
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  if (members.isError) {
    return (
      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        <output className="text-sm">
          {t('settings.locations.people.membersLoadError')}
        </output>
        <Button variant="neutral-outline" onClick={members.refetch}>
          {t('settings.locations.people.retry')}
        </Button>
      </div>
    )
  }
  if (!members.data) return null
  const listed = new Set(people.map((p) => p.userId))
  const candidates = members.data
    .filter((m) => !listed.has(m.userId))
    .map((m) => ({ userId: m.userId, displayName: m.displayName }))

  const handleAdd = async (userId: string, role: LocationRole) => {
    setAdding(true)
    try {
      await onAdd(locationId, userId, role)
      setOpen(false)
    } catch (err) {
      showSaveError(err, errorText)
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="px-4 py-2">
      {candidates.length === 0 ? (
        <p className="text-sm text-foreground-muted">
          {t('settings.locations.people.noOneToAdd', {
            location: locationName,
          })}
        </p>
      ) : (
        <Button variant="neutral-outline" onClick={() => setOpen(true)}>
          <UserPlus />
          {t('settings.locations.people.add')}
        </Button>
      )}
      {open && (
        <AddLocationPersonDialog
          candidates={candidates}
          roles={roles}
          isPending={adding}
          onAdd={handleAdd}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
