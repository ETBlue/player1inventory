import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  CartDescriptionEditor,
  type CartDescriptionPatch,
} from '@/components/notes/CartDescriptionEditor'
import { NoteAbout } from '@/components/notes/NoteAbout'
import { NoteCard } from '@/components/notes/NoteCard'
import {
  type UnsavedDraftKind,
  useUnsavedDrafts,
} from '@/components/notes/NoteDraftGuard'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { NotesSeparator } from '@/components/notes/NotesSeparator'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Button } from '@/components/ui/button'
import { useLocationNotes, useSetLocationNote } from '@/hooks/useLocationNotes'
import { useLocations } from '@/hooks/useLocations'
import { usePermissions } from '@/hooks/usePermissions'
import {
  useCartsOfVendor,
  useSetCartDescription,
} from '@/hooks/useShoppingCart'
import { aboutOf, cartAboutOf, hasAboutContent } from '@/lib/noteAbout'
import { markNotesSeen } from '@/lib/noteSeen'
import { showSaveError } from '@/lib/saveError'
import {
  cartIdFor,
  type Location,
  type NoteTarget,
  noteTargetKey,
  type ShoppingCart,
} from '@/types'

/** A vendor, shelf or recipe: a target with a row (never a "none" group). */
export interface RowNoteTarget {
  kind: Exclude<NoteTarget['kind'], 'location'>
  id: string
}

export interface TargetNotesListProps {
  target: RowNoteTarget
  /** The row's display name (`useDisplayName()`), for the headings. */
  name: string
  /**
   * The names of the locations with an unsaved draft (the note, or the
   * vendor's description there), each name once, in list order (`[]` for
   * none). The Notes tab passes them to `NoteDraftGuard`, so
   * leaving the tab asks first (gap G4). `kind` is `changes` when at least
   * one draft is a description, else `notes`.
   */
  onUnsavedChange?: (locations: string[], kind: UnsavedDraftKind) => void
}

/** What the note of one location shows, so the list knows when nothing does. */
type NoteState = 'loading' | 'shown' | 'hidden'

/** The vendor's carts at every location. */
type VendorCarts = ReturnType<typeof useCartsOfVendor>

/**
 * One location can have two drafts, the note and the cart description. Each
 * has its own key, so closing one does not forget the other.
 */
const noteDraftKey = (locationId: string) => `note:${locationId}`
const cartDraftKey = (locationId: string) => `cart:${locationId}`

/**
 * The note about one vendor, shelf or recipe at EVERY location the person
 * has a role at (notes descriptions plan PR A; design
 * `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`,
 * 4.1 and 5.1). Used by the Notes tab of the vendor, shelf and recipe
 * Settings pages.
 *
 * - One `LocationNoteRow` per location of `useLocations()` (the switcher
 *   list: only locations with a role). Each row reads its OWN location's
 *   notes, never the active location's (V1, V2).
 * - A participant or organizer there edits; a known viewer there reads, with
 *   the read-only line. A location with no note shows "Add a note" to a
 *   person who can edit there, and nothing to anyone else (V3, V5).
 * - For a VENDOR, the list also shows each location's cart description and
 *   links, with Edit or "Add a description" for a person who may write it
 *   (cart description design 6.3). A shelf or a recipe reads no carts.
 * - The order is the notes panel's (owner, 2026-12-15): ALL notes, one
 *   separator, then ALL descriptions, each group in list order. No separator
 *   when one of the groups shows nothing.
 * - Viewing does not mark notes seen; a save marks the saved note seen (V4,
 *   V8).
 */
export function TargetNotesList({
  target,
  name,
  onUnsavedChange,
}: TargetNotesListProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const { data: locations, isLoading } = useLocations()
  const { canEditCartDescription } = usePermissions()
  const [states, setStates] = useState<Record<string, NoteState>>({})
  const report = useCallback((locationId: string, state: NoteState) => {
    setStates((prev) =>
      prev[locationId] === state ? prev : { ...prev, [locationId]: state },
    )
  }, [])

  // No vendor id: the hook reads nothing, and its `answer` stays `waiting`
  const vendorCarts = useCartsOfVendor(
    target.kind === 'vendor' ? target.id : undefined,
  )
  const carts = target.kind === 'vendor' ? vendorCarts : undefined
  const list: Location[] = locations ?? []
  const drafts = useUnsavedDrafts()
  // One string, so the effect runs only when the names or the kind change
  const unsavedNames = list
    .filter(
      (l) =>
        drafts.keys.includes(noteDraftKey(l.id)) ||
        drafts.keys.includes(cartDraftKey(l.id)),
    )
    .map((l) => l.name)
  const unsavedKind: UnsavedDraftKind = list.some((l) =>
    drafts.keys.includes(cartDraftKey(l.id)),
  )
    ? 'changes'
    : 'notes'
  const unsavedSignature = JSON.stringify([unsavedNames, unsavedKind])
  const onUnsavedChangeRef = useRef(onUnsavedChange)
  onUnsavedChangeRef.current = onUnsavedChange
  useEffect(() => {
    const [names, kind] = JSON.parse(unsavedSignature) as [
      string[],
      UnsavedDraftKind,
    ]
    onUnsavedChangeRef.current?.(names, kind)
  }, [unsavedSignature])
  const noLocations = !isLoading && locations !== undefined && list.length === 0

  // The descriptions to show. Each waits until the note read of its own
  // location has answered. A note never waits for the carts.
  const descriptions = list.flatMap((location) => {
    if (!carts || (states[location.id] ?? 'loading') === 'loading') return []
    // This location's own cart: its id names the location and the vendor
    const cart = carts.data.find(
      (c) => c.id === cartIdFor(location.id, target.id),
    )
    const canEdit = canEditCartDescription(location.id)
    const shows =
      hasAboutContent(aboutOf(cart, name)) ||
      carts.answer === 'failed' ||
      (carts.answer === 'answered' && canEdit)
    return shows ? [{ location, cart, canEdit, answer: carts.answer }] : []
  })
  const anyNoteShown = list.some((l) => states[l.id] === 'shown')
  // Only when every read has answered and there is nothing to show
  const nothingShown =
    list.length > 0 &&
    list.every((l) => states[l.id] === 'hidden') &&
    descriptions.length === 0 &&
    carts?.answer !== 'waiting'

  return (
    <section
      aria-labelledby={headingId}
      // A vendor's list looks like the notes panel on Shopping
      className={target.kind === 'vendor' ? 'space-y-3' : 'space-y-4'}
    >
      <h2 id={headingId} className="sr-only">
        {t('settings.notes.heading', { name })}
      </h2>
      {list.map((location) => (
        <LocationNoteRow
          key={location.id}
          location={location}
          target={target}
          name={name}
          onState={report}
          onDirtyChange={drafts.report}
        />
      ))}
      {anyNoteShown && descriptions.length > 0 && <NotesSeparator />}
      {descriptions.map(({ location, cart, canEdit, answer }) => (
        <CartDescriptionBlock
          key={location.id}
          locationId={location.id}
          locationName={location.name}
          vendorId={target.id}
          vendorName={name}
          cart={cart}
          answer={answer}
          canEdit={canEdit}
          onDirtyChange={(dirty) =>
            drafts.report(cartDraftKey(location.id), dirty)
          }
        />
      ))}
      {nothingShown && (
        <p className="text-sm text-foreground-muted">
          <Trans
            // A vendor's note is the cart note, and TW Mandarin says so
            i18nKey={
              target.kind === 'vendor'
                ? 'settings.notes.noneVendor'
                : 'settings.notes.none'
            }
            values={{ name }}
            components={{
              name: (
                <span
                  className={
                    target.kind === 'vendor' ? undefined : 'capitalize'
                  }
                />
              ),
            }}
          />
        </p>
      )}
      {noLocations && (
        <p className="text-sm text-foreground-muted">
          {t('settings.notes.noLocations')}
        </p>
      )}
    </section>
  )
}

function LocationNoteRow({
  location,
  target,
  name,
  onState,
  onDirtyChange,
}: {
  location: Location
  target: RowNoteTarget
  name: string
  onState: (locationId: string, state: NoteState) => void
  onDirtyChange: (key: string, dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const { canEditLocation, roleAt } = usePermissions()
  // This row's own location, never the active one (V1)
  const { data: notes, isLoading, isError } = useLocationNotes(location.id)
  const { setNote } = useSetLocationNote()
  const locationName = location.name
  const canEdit = canEditLocation(location.id)
  // The read-only line only for a KNOWN viewer, never while the roles load
  const showReadOnly = roleAt(location.id) === 'viewer'
  const note = notes?.get(noteTargetKey(target))
  const noteFailed = isError && !notes

  const state: NoteState = isLoading
    ? 'loading'
    : noteFailed || note || canEdit
      ? 'shown'
      : 'hidden'
  useEffect(() => {
    onState(location.id, state)
  }, [onState, location.id, state])

  if (state !== 'shown') return null

  // Bound to THIS row's location when it renders (V4)
  const onSave = async (text: string, baseUpdatedAt: Date | null) => {
    const saved = await setNote({
      locationId: location.id,
      target,
      text,
      baseUpdatedAt,
    })
    if (saved) markNotesSeen(location.id, [saved])
    toast.success(saved ? t('notes.saved') : t('notes.cleared'))
  }

  if (noteFailed)
    return (
      <p role="alert" className="text-sm text-status-error-foreground">
        {t('settings.notes.loadError', { location: locationName })}
      </p>
    )

  return (
    <div className="space-y-1">
      <NoteCard
        heading={
          <NoteHeading target={target} name={name} location={locationName} />
        }
        note={note}
        canEdit={canEdit}
        onSave={onSave}
        onDirtyChange={(dirty) =>
          onDirtyChange(noteDraftKey(location.id), dirty)
        }
      />
      {showReadOnly && note && (
        <ReadOnlyNote text={t('notes.readOnly')} className="px-0 py-0" />
      )}
    </div>
  )
}

/**
 * The description and links of one vendor at one location, after the notes of
 * all locations (cart description design 6.3).
 *
 * Edit and Add show only after the server answered (`answer`). Before that,
 * the saved cloud cache can show "none" for a cart that has a description, and
 * a draft started then would write over a text the person never saw.
 */
function CartDescriptionBlock({
  locationId,
  locationName,
  vendorId,
  vendorName,
  cart,
  answer,
  canEdit,
  onDirtyChange,
}: {
  locationId: string
  locationName: string
  vendorId: string
  vendorName: string
  cart: ShoppingCart | undefined
  answer: VendorCarts['answer']
  canEdit: boolean
  onDirtyChange: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const { mutateAsync } = useSetCartDescription()
  const [editing, setEditing] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)
  const names = { vendor: vendorName, location: locationName }

  // After the editor closes, the focus goes back to Edit or Add
  useEffect(() => {
    if (editing || !returnFocus.current) return
    returnFocus.current = false
    buttonRef.current?.focus()
  }, [editing])

  const save = async (patch: CartDescriptionPatch) => {
    try {
      await mutateAsync({ locationId, vendorId, ...patch })
      return true
    } catch (err) {
      showSaveError(err)
      return false
    }
  }

  if (editing) {
    return (
      <CartDescriptionEditor
        vendor={vendorName}
        location={locationName}
        initialDescription={cart?.description}
        initialLinks={cart?.links}
        onSave={save}
        onClose={() => {
          returnFocus.current = true
          setEditing(false)
        }}
        onDirtyChange={onDirtyChange}
      />
    )
  }

  const about = cartAboutOf(cart, names, t)
  const mayWrite = canEdit && answer === 'answered'

  if (hasAboutContent(about)) {
    return (
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {/* Settings: the whole text, never folded (owner, 2026-12-17) */}
          <NoteAbout about={about} kind="vendor" fold={false} />
        </div>
        {mayWrite && (
          <Button
            ref={buttonRef}
            type="button"
            variant="neutral-ghost"
            size="icon-sm"
            className="-my-1"
            aria-label={t('settings.notes.editCartDescription', names)}
            onClick={() => setEditing(true)}
          >
            <Pencil />
          </Button>
        )}
      </div>
    )
  }

  // An empty answer of the saved cache is not proof that there is none
  if (answer === 'failed') {
    return (
      <p role="alert" className="text-sm text-status-error-foreground">
        {t('settings.notes.cartLoadError', names)}
      </p>
    )
  }

  if (!mayWrite) return null

  return (
    <div className="space-y-1">
      <h3 className="text-sm font-medium">
        {t('notes.cartAboutHeading', names)}
      </h3>
      <Button
        ref={buttonRef}
        type="button"
        variant="neutral-outline"
        size="sm"
        icon={<Plus />}
        aria-label={t('settings.notes.addCartDescriptionFor', names)}
        onClick={() => setEditing(true)}
      >
        {t('settings.notes.addCartDescription')}
      </Button>
    </div>
  )
}
