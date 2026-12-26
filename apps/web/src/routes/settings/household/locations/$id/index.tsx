import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Info, LogOut, Plus, Trash2, UserPlus } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { OfflineWriteError } from '@/apollo/offlineWriteLink'
import { AddLocationPersonDialog } from '@/components/location/AddLocationPersonDialog'
import { LocationDangerZone } from '@/components/location/LocationDangerZone'
import { LocationNameField } from '@/components/location/LocationNameField'
import {
  LocationPeopleList,
  type LocationPersonRow,
} from '@/components/location/LocationPeopleList'
import {
  type MoveConfirmAnswer,
  MoveLocationConfirm,
} from '@/components/location/MoveLocationConfirm'
import { ParentLocationField } from '@/components/location/ParentLocationField'
import {
  SubLocationsDeleteChoice,
  type SubLocationsOnDelete,
} from '@/components/location/SubLocationsDeleteChoice'
import { NotesDeletedToo } from '@/components/notes/NotesDeletedToo'
import { AddNameDialog } from '@/components/shared/AddNameDialog'
import { DeleteButton } from '@/components/shared/DeleteButton'
import {
  DescriptionField,
  descriptionTooLong,
} from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { Button } from '@/components/ui/button'
import type { LocationRole } from '@/generated/graphql'
import { useDataMode } from '@/hooks/useDataMode'
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers'
import { useLocationLayout } from '@/hooks/useLocationLayout'
import { type MovePlan, useLocationMove } from '@/hooks/useLocationMove'
import {
  useLeaveLocation,
  useLocationPeople,
  useRemoveLocationRole,
  useSetLocationRole,
} from '@/hooks/useLocationPeople'
import { useLocationSort } from '@/hooks/useLocationSort'
import {
  useCreateLocation,
  useDeleteLocation,
  useHouseholdLocations,
  useLocations,
  useMaxLocationDepth,
  useUpdateLocation,
} from '@/hooks/useLocations'
import { usePermissions } from '@/hooks/usePermissions'
import { useRegisterSaveControl } from '@/hooks/useSaveControl'
import { hasGraphQLErrorReason } from '@/lib/graphqlErrorCode'
import { moveTargets } from '@/lib/locationMove'
import { showSaveError } from '@/lib/saveError'
import { canAddInside, normalizeText, subtreeIds, topOf } from '@/types'

// The Info tab of the location page: its name (both modes, since 2026-12-07)
// and, in cloud, its people (households H5c, task H.5). The top bar (Back,
// the title switcher, the Save slot) and the leave guard are in the layout,
// `../$id.tsx` (location items tab plan, PR W1).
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
export const Route = createFileRoute('/settings/household/locations/$id/')({
  component: LocationInfoRoute,
})

const ROLES: readonly LocationRole[] = ['organizer', 'participant', 'viewer']

/**
 * Local mode has one person and no roles (decision T41), so its page shows
 * the name only: no people, no Leave, no danger zone. The layout keys its
 * provider by the id, so a switch from the title starts this tab clean: the
 * typed name, the saved name and the people's pending state of one location
 * do not carry over to the next one.
 */
function LocationInfoRoute() {
  const { mode } = useDataMode()
  const { id } = Route.useParams()
  if (mode !== 'cloud') return <LocalLocationPage locationId={id} />
  return <LocationPeoplePage locationId={id} />
}

/**
 * The Info tab in local mode: the name and Save. The layout shows the
 * spinner while the list loads, and sends an id no location has to the
 * locations list.
 */
function LocalLocationPage({ locationId }: { locationId: string }) {
  const { data: locations } = useLocations()
  const location = locations?.find((l) => l.id === locationId)
  if (!location) return null
  return (
    <LocationInfoFields
      locationId={locationId}
      storedName={location.name}
      storedDescription={location.description}
      canRename
      tree={{ location, rows: locations ?? [] }}
    >
      <LocationAddInside location={location} rows={locations ?? []} />
      <LocationDeleteAction location={location} rows={locations ?? []} />
    </LocationInfoFields>
  )
}

/**
 * Delete, at the end of the Info tab (owner review round 4 of #729: it
 * moved here from the Settings › Locations rows). A household owner or
 * manager (`canManageLocations`; always in local mode) may delete any
 * location; an organizer of the top location may also delete a
 * sub-location (owner answer N2). Never the local default location ("My
 * Home"). The same confirm words and the notes line. It looks like the
 * vendor and tag Info tabs' Delete: a full-width button under the form.
 *
 * With sub-locations (sub-locations plan task W1b.3, design 2.4, Q59) the
 * confirm lists the locations right inside and asks what happens to them:
 * "Move them up to {parent}" (the default, each time it opens) or "Delete
 * them too" (`SubLocationsDeleteChoice`). In cloud, a top location's
 * sub-locations keep its people (N3), and the confirm says so.
 *
 * After the delete the person goes back to the Locations list (`replace`,
 * so Back does not open the deleted page). `ActiveLocationProvider` moves
 * the active location off a deleted one, as it did for the row delete. The
 * cloud hook marks the loss first, so no "no longer have access" toast.
 *
 * A failure keeps the page and names the location
 * (`settings.locations.deleteError`), as the row did; offline,
 * `offlineWriteLink` has already said so. The error is not passed on, so
 * `DeleteButton` adds no second message.
 */
function LocationDeleteAction({
  location,
  rows,
}: {
  location: {
    id: string
    name: string
    isDefault?: boolean
    parentId?: string | null
  }
  /** Every location the page knows, for the parent and the sub-locations. */
  rows: readonly { id: string; name: string; parentId?: string | null }[]
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { mode } = useDataMode()
  const { canManageLocations, isOrganizerAt } = usePermissions()
  const deleteLocation = useDeleteLocation()
  const [onDelete, setOnDelete] = useState<SubLocationsOnDelete>('moveUp')
  const parent = location.parentId
    ? rows.find((row) => row.id === location.parentId)
    : undefined
  const children = rows.filter((row) => row.parentId === location.id)
  const canDelete =
    canManageLocations || (parent !== undefined && isOrganizerAt(location.id))
  if (!canDelete || location.isDefault === true) return null

  const handleDelete = async () => {
    const withSubLocations = children.length > 0 && onDelete === 'delete'
    try {
      await deleteLocation.mutateAsync(
        withSubLocations
          ? {
              id: location.id,
              withSubLocations,
              subLocationIds: subtreeIds(rows, location.id).slice(1),
            }
          : location.id,
      )
    } catch (err) {
      if (!(err instanceof OfflineWriteError)) {
        toast.error(
          t('settings.locations.deleteError', { location: location.name }),
        )
      }
      return
    }
    void navigate({ to: '/settings/household/locations', replace: true })
  }

  return (
    <div className="px-4 py-2">
      <DeleteButton
        trigger={
          <>
            <Trash2 />
            {t('common.delete')}
          </>
        }
        buttonAriaLabel={t('settings.locations.deleteLabel', {
          name: location.name,
        })}
        buttonClassName="mt-4 w-full"
        dialogTitle={t('settings.locations.deleteTitle', {
          name: location.name,
        })}
        dialogDescription={
          <>
            {t('settings.locations.deleteDescription', {
              location: location.name,
            })}
            <NotesDeletedToo target={{ kind: 'location', id: location.id }} />
          </>
        }
        onOpen={() => setOnDelete('moveUp')}
        dialogBody={
          children.length > 0 ? (
            <SubLocationsDeleteChoice
              locationName={location.name}
              parentName={parent?.name ?? null}
              childNames={children.map((child) => child.name)}
              keepPeople={mode === 'cloud' && parent === undefined}
              value={onDelete}
              onChange={setOnDelete}
            />
          ) : undefined
        }
        onDelete={handleDelete}
      />
    </div>
  )
}

interface TreeRow {
  id: string
  name: string
  parentId?: string | null
  order: number
  isDefault?: boolean
}

/**
 * **Add a location inside {name}** (sub-locations plan task W1b.4; design
 * 4.6, N1): the create dialog with the parent set. Turned off, with the
 * reason, when the tree is at the depth limit. A move is the Info form's
 * "Parent location" field, not a button here (owner review of #732).
 *
 * Who: an `organizer` of the top location (`isOrganizerAt`, which reads the
 * top's role for a sub-location). Hidden for anyone else: a control that
 * only starts a change is hidden (design guide *Patterns › Permissions*).
 * Local mode: everyone.
 */
function LocationAddInside({
  location,
  rows,
}: {
  location: TreeRow
  rows: readonly TreeRow[]
}) {
  const { t } = useTranslation()
  const { isOrganizerAt } = usePermissions()
  const { mode } = useDataMode()
  const maxDepth = useMaxLocationDepth()
  const createLocation = useCreateLocation()
  const addNoteId = useId()
  const [addOpen, setAddOpen] = useState(false)
  const [addName, setAddName] = useState('')

  const canAct = mode !== 'cloud' || isOrganizerAt(location.id)
  if (!canAct) return null

  const addTooDeep =
    maxDepth !== undefined && canAddInside(rows, location.id, maxDepth) !== 'ok'

  const handleAdd = async () => {
    const name = addName.trim()
    if (!name) return
    try {
      await createLocation.mutateAsync({ name, parentId: location.id })
    } catch (err) {
      showSaveError(err)
      return
    }
    setAddName('')
    setAddOpen(false)
  }

  return (
    <section className="space-y-2 px-4 py-2">
      <Button
        type="button"
        variant="neutral-outline"
        disabled={addTooDeep || maxDepth === undefined}
        aria-describedby={addTooDeep ? addNoteId : undefined}
        onClick={() => setAddOpen(true)}
      >
        <Plus />
        {t('settings.locations.addInside', { name: location.name })}
      </Button>
      {addTooDeep && (
        <p id={addNoteId} className="text-sm text-foreground-muted">
          {t('settings.locations.addInsideTooDeep', {
            name: location.name,
            depth: maxDepth,
          })}
        </p>
      )}
      <AddNameDialog
        open={addOpen}
        title={t('settings.locations.addInsideTitle', { name: location.name })}
        submitLabel={t('common.add')}
        name={addName}
        placeholder={t('settings.locations.namePlaceholder')}
        isPending={createLocation.isPending}
        onNameChange={setAddName}
        onAdd={handleAdd}
        onClose={() => {
          setAddOpen(false)
          setAddName('')
        }}
      />
    </section>
  )
}

/**
 * The name field, the description and their Save, shared by the local tab
 * and the cloud tab. `children` is what comes under the fields (the cloud
 * tab's people).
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
 * - "Parent location" (owner review of #732: the same field as a tag's
 *   parent) is part of the same draft and the same Save. Save first plans
 *   the move (a read, `useLocationMove().plan`). When the move changes who
 *   has access (cloud), Save opens the move confirm and writes NOTHING yet;
 *   Cancel keeps every draft. Then, in this order: the name and the
 *   description (`updateLocation`), then the move (`moveLocation`). A
 *   failed name write stops before the move. A refused move keeps the
 *   parent draft and the name already saved; on `LOCATION_MOVE_CHANGED` the
 *   page plans again and shows the confirm with the new lists. Who: the
 *   same people who may rename (`canRename`: an organizer of the top in
 *   cloud). The local default "My Home" shows the field turned off, with
 *   the reason (N11).
 * - Save goes into the layout's top bar (`saveSlot`). The dirty state and
 *   the save go to the layout too, so Back, a pick in the title and the
 *   unsaved changes dialog work as on the tag, vendor, recipe and shelf
 *   pages. After a Save the person stays: the people are on the same page.
 */
function LocationInfoFields({
  locationId,
  storedName,
  storedDescription,
  canRename,
  showFields = true,
  tree,
  children,
}: {
  locationId: string
  /** The stored name; `undefined` while the page does not know it. */
  storedName: string | undefined
  /** The stored description; `undefined` when there is none. */
  storedDescription: string | undefined
  canRename: boolean
  /** `false` on the no-access screen: no field at all, not even read only. */
  showFields?: boolean
  /** The location and every location, for the "Parent location" field. */
  tree?: { location: TreeRow; rows: readonly TreeRow[] }
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const updateLocation = useUpdateLocation()
  const { mode } = useDataMode()
  const { isOrganizerAt } = usePermissions()
  const { sorted } = useLocationSort()
  const maxDepth = useMaxLocationDepth()
  const { plan, move } = useLocationMove()
  const {
    saveSlot,
    registerDirtyState,
    registerSaveControl,
    savedName,
    setSavedName,
  } = useLocationLayout()
  // The form lock around the two fields and Save, not Back or the switcher
  // (design guide, *Patterns › Forms*, *While a save runs*)
  const lock = useFormLock()
  // What the person typed; `null` while they have not typed.
  const [draft, setDraft] = useState<string | null>(null)
  // `savedName` (the layout's) holds the name just saved until the stored
  // name shows it; the layout clears it.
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
  // The parent: `undefined` while the person has not picked one; `null` is
  // "None (top location)". `savedParent` holds the parent just saved until
  // the stored row shows it.
  const [parentDraft, setParentDraft] = useState<string | null | undefined>(
    undefined,
  )
  const [savedParent, setSavedParent] = useState<string | null | undefined>(
    undefined,
  )
  const storedParent = tree ? (tree.location.parentId ?? null) : undefined
  if (savedParent !== undefined && storedParent === savedParent)
    setSavedParent(undefined)
  const baseParent = savedParent !== undefined ? savedParent : storedParent
  const parentValue = parentDraft !== undefined ? parentDraft : baseParent
  const isDefault = tree?.location.isDefault === true
  const canMove = editable && tree !== undefined && !isDefault
  const parentChanged =
    canMove && parentDraft !== undefined && parentDraft !== baseParent
  const [confirm, setConfirm] = useState<
    | (Extract<MovePlan, { kind: 'confirm' }> & {
        parentId: string | null
        changed: boolean
        key: number
      })
    | null
  >(null)

  const isDirty = nameChanged || descriptionChanged || parentChanged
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

  const moveError = t('settings.locations.move.error', {
    name: tree?.location.name ?? '',
  })

  const showConfirm = (
    next: Extract<MovePlan, { kind: 'confirm' }>,
    parentId: string | null,
    changed: boolean,
  ) =>
    setConfirm((prev) => ({
      ...next,
      parentId,
      changed,
      key: (prev?.key ?? 0) + 1,
    }))

  // Save: plan the move first (a read). A move that changes who has access
  // opens the confirm and writes nothing; the confirm's Move runs
  // `writeAll` with the person's answer.
  const write = async (): Promise<boolean> => {
    if (parentChanged && tree && parentDraft !== undefined) {
      let next: MovePlan
      try {
        next = await plan(tree.rows, locationId, parentDraft)
      } catch (err) {
        showSaveError(err, moveError)
        return false
      }
      if (next.kind === 'confirm') {
        showConfirm(next, parentDraft, false)
        return false
      }
    }
    return (await writeAll({ expectedGain: [], expectedLoss: [] })) === 'saved'
  }

  // The writes, in order: the name and the description, then the move. A
  // failed name write stops before the move, so nothing moves.
  const writeAll = async (
    answer: MoveConfirmAnswer,
  ): Promise<'saved' | 'failed' | 'changed'> => {
    if (nameChanged || descriptionChanged) {
      if (!(await writeFields())) return 'failed'
    }
    if (parentChanged && parentDraft !== undefined) {
      return writeMove(parentDraft, answer)
    }
    return 'saved'
  }

  const writeFields = async (): Promise<boolean> => {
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

  // The move. On LOCATION_MOVE_CHANGED (the people changed after the plan)
  // it plans again: the confirm shows the new lists, or, when nobody gains
  // or loses access now, a toast asks the person to look again. The parent
  // draft stays in every failure.
  const writeMove = async (
    parentId: string | null,
    answer: MoveConfirmAnswer,
  ): Promise<'saved' | 'failed' | 'changed'> => {
    if (!tree) return 'failed'
    try {
      await move({ id: locationId, parentId, ...answer })
      setSavedParent(parentId)
      setParentDraft(undefined)
      return 'saved'
    } catch (err) {
      if (!hasGraphQLErrorReason(err, 'LOCATION_MOVE_CHANGED')) {
        showSaveError(err, moveError)
        return 'failed'
      }
      try {
        const again = await plan(tree.rows, locationId, parentId)
        if (again.kind === 'confirm') {
          showConfirm(again, parentId, true)
        } else {
          setConfirm(null)
          toast.error(
            t('settings.locations.move.changed', { name: tree.location.name }),
          )
        }
      } catch (planErr) {
        showSaveError(planErr, moveError)
      }
      return 'changed'
    }
  }

  // The confirm's Move. It closes after the save; a failure keeps it open
  // (the throw), and LOCATION_MOVE_CHANGED has already replaced it.
  const handleConfirm = async (answer: MoveConfirmAnswer) => {
    const result = await writeAll(answer)
    if (result === 'saved') setConfirm(null)
    if (result === 'failed') throw new Error('save failed')
  }

  // The layout's leave guard and its unsaved changes dialog (Cancel ·
  // Discard · Save, design 2026-11-25). The dialog's Save runs this same
  // `save`, then goes where the user pressed.
  useEffect(() => {
    registerDirtyState(isDirty)
  }, [isDirty, registerDirtyState])
  useEffect(() => () => registerDirtyState(false), [registerDirtyState])
  useRegisterSaveControl(registerSaveControl, canSave, save)

  return (
    <>
      {editable && (
        <FormLockProvider lock={lock}>
          <TopBarSaveButton
            saveSlot={saveSlot}
            onClick={save}
            disabled={!canSave}
            isLoading={lock.locked}
          />
        </FormLockProvider>
      )}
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
        {showFields &&
          tree !== undefined &&
          baseName !== undefined &&
          maxDepth !== undefined && (
            <div className="-mt-4 px-4 pb-4">
              <ParentLocationField
                id={`location-parent-${locationId}`}
                locationName={tree.location.name}
                targets={moveTargets(
                  sorted(tree.rows),
                  locationId,
                  maxDepth,
                  mode === 'cloud' ? isOrganizerAt : undefined,
                )}
                maxDepth={maxDepth}
                value={parentValue ?? null}
                onChange={setParentDraft}
                disabled={!canMove || lock.locked}
                {...(editable && isDefault
                  ? {
                      note: t('settings.locations.move.defaultStaysTop', {
                        name: tree.location.name,
                      }),
                    }
                  : {})}
              />
            </div>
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
      {confirm && tree && (
        <MoveLocationConfirm
          key={confirm.key}
          locationName={tree.location.name}
          targetName={confirm.targetName}
          topName={confirm.topName}
          gain={confirm.gain}
          loss={confirm.loss}
          {...(confirm.promotionPeople
            ? { promotionPeople: confirm.promotionPeople }
            : {})}
          changed={confirm.changed}
          onConfirm={handleConfirm}
          // Cancel keeps every draft: nothing was written
          onClose={() => setConfirm(null)}
        />
      )}
      {children}
    </>
  )
}

function LocationPeoplePage({ locationId }: { locationId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManageLocations,
    isOrganizerAt,
    roleAt,
    canChangeRole,
    canOpenLocationPage,
  } = usePermissions()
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
  // A sub-location has no people of its own: they come from its top
  // location (sub-locations design 3.1, 4.6; plan task W1b.6). Its page
  // shows them read only, with a link to the top's page, and no Add person
  // or Leave. The server answers `locationPeople` of a bag with its top's
  // people.
  const treeRows = locations.data ?? []
  const topRow =
    location?.parentId != null
      ? treeRows.find((row) => row.id === topOf(treeRows, locationId))
      : undefined
  const isBag = topRow !== undefined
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
        {location && <LocationAddInside location={location} rows={treeRows} />}

        {!isBag && location?.hasOrganizer === false && (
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
            {topRow ? (
              <p className="text-xs text-foreground-muted">
                {t('settings.locations.people.fromTop', { top: topRow.name })}{' '}
                {canOpenLocationPage(topRow.id) && (
                  <Link
                    to="/settings/household/locations/$id"
                    params={{ id: topRow.id }}
                    className="text-foreground underline underline-offset-2"
                  >
                    {t('settings.locations.people.openTop', {
                      top: topRow.name,
                    })}
                  </Link>
                )}
              </p>
            ) : (
              <p className="text-xs text-foreground-muted">
                {t('settings.locations.people.description', {
                  location: name,
                })}
              </p>
            )}
          </div>
          <LocationPeopleList
            people={rows}
            locationName={name}
            // A bag's people are read only: no role picker, no Remove
            canChange={isBag ? () => false : canChange}
            onSetRole={handleSetRole}
            onRemove={handleRemove}
            removingUserIds={removingIds}
            pendingRoles={pendingRoles}
          />
        </section>

        {!isBag && givableRoles.length > 0 && (
          <AddPersonSection
            locationId={locationId}
            locationName={name}
            people={rows}
            roles={givableRoles}
            onAdd={setRole}
            errorText={errorText}
          />
        )}

        {!isBag && roleAt(locationId) !== null && (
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

        {location && (
          <LocationDeleteAction
            location={location}
            rows={locations.data ?? []}
          />
        )}
      </>
    )
  }

  return (
    <LocationInfoFields
      locationId={locationId}
      storedName={location?.name}
      storedDescription={location?.description}
      // Only an organizer of this location. Not on the no-access screen: an
      // organizer always has access, so this is only a safe default.
      canRename={isOrganizerAt(locationId) && people.errorCode !== 'FORBIDDEN'}
      showFields={people.errorCode !== 'FORBIDDEN'}
      {...(location ? { tree: { location, rows: treeRows } } : {})}
    >
      {body}
    </LocationInfoFields>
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

  // The dialog locks until this settles. It does not reject.
  const handleAdd = async (userId: string, role: LocationRole) => {
    try {
      await onAdd(locationId, userId, role)
      setOpen(false)
    } catch (err) {
      showSaveError(err, errorText)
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
          onAdd={handleAdd}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
