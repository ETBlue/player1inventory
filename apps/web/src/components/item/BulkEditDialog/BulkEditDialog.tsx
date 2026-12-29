import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActiveHereSwitch } from '@/components/item/ActiveHereSwitch'
import {
  BulkLinkDialog,
  type BulkLinkDialogGroup,
} from '@/components/item/BulkLinkDialog'
import { ExpirationFields } from '@/components/item/ExpirationFields'
import {
  ItemSettingsChangeLines,
  ItemSettingsChangeTables,
} from '@/components/item/ItemSettingsChangeSummary'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import {
  StockNumberGrid,
  StockNumberRow,
} from '@/components/item/StockNumberGrid'
import { StockSettingsFields } from '@/components/item/StockSettingsFields'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { SectionHeading } from '@/components/shared/SectionHeading'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import type { BulkUpdateItemsBatchInput } from '@/db/operations'
import type { BulkEditAccess } from '@/hooks/useBulkItemEdit'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import {
  type BulkChanges,
  type BulkField,
  type BulkItem,
  type BulkLinkChoice,
  bulkFieldState,
  bulkFieldValues,
  bulkInput,
  bulkLinkChanges,
  bulkLinkState,
  type ConsumableOffPlan,
  mergeRecipeUpdates,
  numbersEnabled,
  numberUnitLabel,
  packedMustBeWhole,
  packedUnitLabel,
  plansForConsumableOff,
  plansForConsumeAmount,
  stockConversionsFromPlans,
  unpackedAllowed,
  wholeNumbersOnly,
} from '@/lib/bulkItemEdit'
import { isBulkLimitError, MAX_BULK_CONVERSIONS } from '@/lib/bulkUpdateErrors'
import { sortRowsByName } from '@/lib/catalogNameRows'
import {
  CONVERSION_LOCK_NOTE_KEY,
  type ConversionEdits,
  changedSettingGroups,
  consumeAmountStep,
  conversionEditState,
  editsFromPlan,
  type ItemSettingsPlan,
  planRewritesMore,
  type StockSettingsValues,
} from '@/lib/itemSettingsChange'
import { pressOnEnter } from '@/lib/submitShortcut'
import { buildDepthFirstTagList } from '@/lib/tagUtils'
import type { ExpirationMode, LocalizedNames, RecipeItem } from '@/types'
import { isConsumable } from '@/types'

// The bulk edit dialog (design docs/features/items/2026-12-05-bulk-edit-items-design.md,
// decisions B8 to B19, B21, B22; plan task B.5). One dialog for many items,
// with quick edit's fields: "At {location}" (Target, Refill, Active here),
// Stock Settings (Consumable, Package Unit, Amount per Consume) and Advanced
// Stock Settings (the expiration fields only).
//
// Bulk edit polish PR C (docs/features/items/2026-12-05-bulk-edit-polish-design.md,
// BP17 to BP19): "At {location}" starts with Packed (or Amount) and
// Unpacked. Each item whose amount changes gets a stock count log row.
//
// Every field starts "not changed". It shows the value every picked item
// holds, or Mixed (`bulkFieldState`). A change makes it "changed", with a
// Reset button. Update sends ONLY the changed fields (`bulkInput`).
//
// The dialog reads nothing itself: `access` comes from `useBulkItemEdit`,
// and `onSave` is its `save` (`useBulkUpdateItems`). So its tests and stories
// need no Dexie or Apollo.

export interface BulkEditDialogProps {
  // The picked items, each joined with its row at the active location
  // (`PantryItem`). Every one is stocked there (design B4).
  items: BulkItem[]
  isOpen: boolean
  onClose: () => void
  access: BulkEditAccess
  // Rejects when the save fails; the dialog then stays open and says so.
  // On success the caller closes the dialog and ends Select mode (B19).
  onSave: (input: BulkUpdateItemsBatchInput) => Promise<void>
}

// The fields the person changed. A key that is present is "changed"; the
// numbers are kept as the typed text ('' while typed, '1.').
interface Draft {
  packedQuantity?: string
  unpackedQuantity?: string
  targetQuantity?: string
  refillThreshold?: string
  isActive?: boolean
  consumable?: boolean
  consumeAmount?: string
  packageUnitNames?: LocalizedNames
  expirationMode?: ExpirationMode
  estimatedDueDays?: string
  expirationThreshold?: string
}

// The tag and vendor rows the person tapped (issue #715), by id. A row
// that is not here is "not touched": it stays as each item has it.
interface LinkChoices {
  tags: Record<string, BulkLinkChoice>
  vendors: Record<string, BulkLinkChoice>
}
const NO_LINK_CHOICES: LinkChoices = { tags: {}, vendors: {} }

// What Update took, kept while the steps are open, so a refetch does not
// change what the person reads or what is written (quick edit's
// `PendingConfirm`).
interface Pending {
  // The picked items when Update was pressed. The plans, the confirm list and
  // the save all use these, so a live update that drops an item while the
  // steps are open changes nothing the person reads or sends (review M2).
  items: BulkItem[]
  // The active location when Update was pressed. Apply writes the "At
  // {location}" fields there, even if the active location changes while the
  // steps are open (main session review M1 of tasks B.7 and B.8).
  locationId: string
  // Its name, for the confirm: it names where Apply writes, not the live
  // active location (final review of PR B, item 2)
  locationName: string
  changes: BulkChanges
  offPlans: ConsumableOffPlan[]
  recipeUpdates: { recipeId: string; items: RecipeItem[] }[]
  // The converted amounts step's edits, by item id
  edits: Record<string, ConversionEdits>
  step: 'conversions' | 'confirm'
}

// The label keys of the changed fields, for the confirm.
// Packed's label is "Amount" when no item is consumable (see `packedLabelKey`).
const AT_LOCATION_FIELDS: [keyof BulkChanges, string][] = [
  ['packedQuantity', 'pantry.bulkEdit.packedField'],
  ['unpackedQuantity', 'pantry.bulkEdit.unpackedField'],
  ['targetQuantity', 'pantry.bulkEdit.targetField'],
  ['refillThreshold', 'pantry.bulkEdit.refillField'],
  ['isActive', 'items.form.isActive.label'],
]
const CATALOG_FIELDS: (keyof BulkChanges)[] = [
  'consumable',
  'packageUnitNames',
  'consumeAmount',
  'expirationMode',
  'estimatedDueDays',
  'expirationThreshold',
]

// The confirm lists at most this many names, then "and {n} more" (B15).
const NAMES_SHOWN = 10
// A tag or vendor summary names at most this many per line
const NAMES_IN_SUMMARY = 3

// One stock field ("Amount") when no item is consumable, like quick edit;
// else "Packed" (BP18). A non-consumable item counts whole pieces.
function packedLabelKey(items: readonly BulkItem[]): string {
  return items.length > 0 && items.every((item) => !isConsumable(item))
    ? 'pantry.bulkEdit.amountField'
    : 'pantry.bulkEdit.packedField'
}

// The number fields of "At {location}"
type NumberField =
  | 'packedQuantity'
  | 'unpackedQuantity'
  | 'targetQuantity'
  | 'refillThreshold'

function numberOf(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text)
}

export function BulkEditDialog({
  items,
  isOpen,
  onClose,
  access,
  onSave,
}: BulkEditDialogProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { defaultPackageUnit, packageUnit } = useUnitName()
  const language = useAppLanguage()
  const ids = useId()
  const updateButtonRef = useRef<HTMLButtonElement>(null)
  // The child dialog of tags or vendors (owner review round 1 of PR #755)
  // The kind stays after the dialog closes, so the focus goes back to the
  // button of the same kind
  const [linkKind, setLinkKind] = useState<'tags' | 'vendors'>('tags')
  const [linkOpen, setLinkOpen] = useState(false)
  function openLinkDialog(kind: 'tags' | 'vendors') {
    setLinkKind(kind)
    setLinkOpen(true)
  }
  const tagsButtonRef = useRef<HTMLButtonElement>(null)
  const vendorsButtonRef = useRef<HTMLButtonElement>(null)

  const [draft, setDraft] = useState<Draft>({})
  const [linkChoices, setLinkChoices] = useState<LinkChoices>(NO_LINK_CHOICES)
  const [pending, setPending] = useState<Pending | null>(null)
  // The numbers typed on the converted amounts step of a save that failed,
  // by item id. The next Update starts from them (review L4).
  const [keptEdits, setKeptEdits] = useState<Record<string, ConversionEdits>>(
    {},
  )
  // Next replaces the step's content, so its button goes and the focus with
  // it. The confirm's Cancel takes it (review L5).
  const confirmCancelRef = useRef<HTMLButtonElement>(null)
  const step = pending?.step
  const previousStep = useRef(step)
  useEffect(() => {
    if (previousStep.current === 'conversions' && step === 'confirm')
      confirmCancelRef.current?.focus()
    previousStep.current = step
  }, [step])
  // The form lock (design guide, *Patterns › Forms*, *While a save runs*).
  // From the press of Apply until the save settles, every field is read
  // only, every button is off, and Escape, the close buttons and a click
  // outside do nothing. The provider wraps the dialog and its steps.
  const lock = useFormLock()
  const locked = lock.locked
  // A failed save: `tooLarge` when it was refused for its size (review M1)
  const [saveError, setSaveError] = useState<'failed' | 'tooLarge' | null>(null)

  // Start fresh each time the dialog OPENS, never while it is open (a live
  // update must not reset what the person types). The quick edit rule.
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setDraft({})
      setLinkChoices(NO_LINK_CHOICES)
      setLinkOpen(false)
      setPending(null)
      setKeptEdits({})
      setSaveError(null)
    }
  }

  const count = items.length
  const catalog = access.canEditCatalog
  const stateOf = <F extends BulkField>(field: F) =>
    bulkFieldState(items, field)
  // Mixed only while the field is not changed: an edit clears it
  const mixedOf = (field: BulkField) =>
    !(field in draft) && stateOf(field).kind === 'mixed'
  const sameOf = <F extends BulkField>(field: F) => {
    const state = stateOf(field)
    return state.kind === 'same' ? state.value : undefined
  }

  function change<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
  }
  function reset(field: keyof Draft) {
    setDraft((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  // B12: a Consumable change turns the three numbers off, and drops what
  // was typed in them, so two sources never set one number. The amounts go
  // too (BP19): the server refuses them with a stock conversion.
  function changeConsumable(checked: boolean) {
    setDraft((current) => {
      const {
        targetQuantity: _t,
        refillThreshold: _r,
        consumeAmount: _c,
        packedQuantity: _p,
        unpackedQuantity: _u,
        ...rest
      } = current
      return { ...rest, consumable: checked }
    })
  }

  const consumableChanged = 'consumable' in draft
  const numbersOn = numbersEnabled(items, consumableChanged)
  const numbersNote = numbersOn
    ? undefined
    : consumableChanged
      ? t('pantry.bulkEdit.consumableFirst')
      : t('pantry.bulkEdit.unitsDiffer')
  const numbersNoteId = `${ids}-numbers-note`
  const unitLabel = numberUnitLabel(items, language)
  const unitText =
    unitLabel.kind === 'unit'
      ? unitLabel.unit
      : unitLabel.kind === 'packs'
        ? t('pantry.bulkEdit.packs')
        : ''
  const wholeOnly = wholeNumbersOnly(items, draft.consumable)
  const firstItem = items[0]
  const sameConsume = sameOf('consumeAmount')
  const inPackages = (firstItem?.targetUnit ?? 'package') === 'package'
  const numberStep =
    wholeOnly || inPackages || !sameConsume || sameConsume <= 0
      ? 1
      : sameConsume

  // The amounts (BP18, BP19). Off while Consumable changes. Packed needs no
  // shared tracking unit (a package is a package); Unpacked shows only when
  // every item is consumable and tracked in one unit, in that unit.
  const amountsOn = !consumableChanged
  const showUnpacked = unpackedAllowed(items)
  const allNotConsumable =
    packedLabelKey(items) === 'pantry.bulkEdit.amountField'
  const packedUnit = packedUnitLabel(items, language)
  const packedUnitText =
    packedUnit.kind === 'unit' ? packedUnit.unit : t('pantry.bulkEdit.packs')
  const packedWhole = packedMustBeWhole(items)
  const unpackedStep =
    sameConsume !== undefined && sameConsume > 0 ? sameConsume : 1

  // The typed values, checked. A field with an error keeps Update off.
  const errors: Partial<Record<keyof Draft, string>> = {}
  const changes: BulkChanges = {}
  if (amountsOn && draft.packedQuantity !== undefined) {
    const n = numberOf(draft.packedQuantity)
    if (!(n >= 0)) errors.packedQuantity = t('pantry.bulkEdit.numberError')
    else if (packedWhole && !Number.isInteger(n))
      errors.packedQuantity = t(
        'items.detail.unitSwitchDialog.wholeNumberError',
      )
    else changes.packedQuantity = n
  }
  if (amountsOn && showUnpacked && draft.unpackedQuantity !== undefined) {
    const n = numberOf(draft.unpackedQuantity)
    if (!(n >= 0)) errors.unpackedQuantity = t('pantry.bulkEdit.numberError')
    else changes.unpackedQuantity = n
  }
  for (const field of ['targetQuantity', 'refillThreshold'] as const) {
    const text = draft[field]
    if (text === undefined || !numbersOn) continue
    const n = numberOf(text)
    if (!(n >= 0)) errors[field] = t('pantry.bulkEdit.numberError')
    else if (wholeOnly && !Number.isInteger(n))
      errors[field] = t('items.detail.unitSwitchDialog.wholeNumberError')
    else changes[field] = n
  }
  if (draft.isActive !== undefined) changes.isActive = draft.isActive
  if (catalog) {
    if (draft.consumable !== undefined) changes.consumable = draft.consumable
    if (draft.packageUnitNames !== undefined)
      changes.packageUnitNames = draft.packageUnitNames
    if (draft.consumeAmount !== undefined && numbersOn) {
      const n = numberOf(draft.consumeAmount)
      if (n > 0) changes.consumeAmount = n
      else errors.consumeAmount = t('validation.positiveNumber')
    }
    if (draft.expirationMode !== undefined) {
      changes.expirationMode = draft.expirationMode
      // Leaving "days from purchase" clears "Expires in" (B18, quick edit
      // Q10). The confirm then lists "Expires in" too, though the person did
      // not touch it: it is true, the stored days are cleared (review L2).
      if (draft.expirationMode !== 'days from purchase')
        changes.estimatedDueDays = null
      // Moving INTO "days from purchase" while "Expires in" is Mixed: the
      // field shows no number, so saving nothing would keep each item's old
      // days, which the person cannot see. Ask for the days (review L1).
      // When every item holds the same days, the field shows them, and
      // nothing is hidden.
      // A field left blank counts as not typed: a digit typed and deleted
      // leaves '' (main session review L1 of tasks B.7 and B.8).
      else if (
        (draft.estimatedDueDays ?? '').trim() === '' &&
        stateOf('estimatedDueDays').kind === 'mixed' &&
        items.some(
          (item) =>
            bulkFieldValues(item).expirationMode !== 'days from purchase',
        )
      )
        errors.estimatedDueDays = t('pantry.bulkEdit.daysRequired')
    }
    if (
      draft.estimatedDueDays !== undefined &&
      !('estimatedDueDays' in changes) &&
      !('estimatedDueDays' in errors)
    ) {
      const n = numberOf(draft.estimatedDueDays)
      if (draft.estimatedDueDays.trim() === '') changes.estimatedDueDays = null
      else if (Number.isInteger(n) && n >= 1) changes.estimatedDueDays = n
      else errors.estimatedDueDays = t('pantry.bulkEdit.daysError')
    }
    if (draft.expirationThreshold !== undefined) {
      const n = numberOf(draft.expirationThreshold)
      if (draft.expirationThreshold.trim() === '')
        changes.expirationThreshold = null
      else if (Number.isInteger(n) && n >= 0) changes.expirationThreshold = n
      else
        errors.expirationThreshold = t(
          'items.detail.unitSwitchDialog.wholeNumberError',
        )
    }
    // Tags and vendors (issue #715). A row deleted in another tab while the
    // dialog is open is dropped (`bulkLinkChanges`).
    const tagChanges = bulkLinkChanges(
      linkChoices.tags,
      (access.tags ?? []).map((tag) => tag.id),
    )
    const vendorChanges = bulkLinkChanges(
      linkChoices.vendors,
      (access.vendors ?? []).map((vendor) => vendor.id),
    )
    if (tagChanges.add.length > 0) changes.addTagIds = tagChanges.add
    if (tagChanges.remove.length > 0) changes.removeTagIds = tagChanges.remove
    if (vendorChanges.add.length > 0) changes.addVendorIds = vendorChanges.add
    if (vendorChanges.remove.length > 0)
      changes.removeVendorIds = vendorChanges.remove
  }

  // From the built changes, not the draft: a typed number that a live update
  // turned off (B10) is in the draft but is not sent (review L3)
  const hasChanges = Object.keys(changes).length > 0
  const hasErrors = Object.keys(errors).length > 0
  // B13: the plans need every picked item's stock rows and the recipes
  const readsReady =
    access.recipes !== undefined && access.stocksByItem !== undefined
  // `count === 0`: a live update can leave no picked item (main session
  // review L2 of tasks B.7 and B.8)
  const updateOff =
    count === 0 || !hasChanges || hasErrors || !readsReady || locked

  function handleUpdate() {
    if (updateOff || !access.recipes || !access.stocksByItem) return
    const offPlans =
      changes.consumable === false
        ? plansForConsumableOff({
            items,
            recipes: access.recipes,
            stocksByItem: access.stocksByItem,
            locations: access.locations,
            language,
          })
        : []
    const consumePlans =
      changes.consumeAmount !== undefined
        ? plansForConsumeAmount({
            items,
            consumeAmount: changes.consumeAmount,
            recipes: access.recipes,
            language,
          })
        : []
    const recipeUpdates = mergeRecipeUpdates(
      [...offPlans, ...consumePlans],
      access.recipes,
    )
    const rewrites = offPlans.some((p) => planRewritesMore(p.plan))
    const edits = Object.fromEntries(
      offPlans.map((p) => {
        const fromPlan = editsFromPlan(p.plan)
        const kept = keptEdits[p.itemId] ?? {}
        // A kept number counts only for a location the new plan still has
        const keptHere = Object.fromEntries(
          Object.entries(kept).filter(([locationId]) => locationId in fromPlan),
        )
        return [p.itemId, { ...fromPlan, ...keptHere }]
      }),
    )
    // The server and the local batch refuse more than this many conversion
    // rows. Say so now, before any step opens (review M1).
    if (
      stockConversionsFromPlans(offPlans, edits).length > MAX_BULK_CONVERSIONS
    ) {
      setSaveError('tooLarge')
      return
    }
    setSaveError(null)
    setPending({
      items,
      locationId: access.locationId,
      locationName: access.locationName,
      changes,
      offPlans,
      recipeUpdates,
      edits,
      step: rewrites ? 'conversions' : 'confirm',
    })
  }

  // The converted amounts step: one lock rule per item (quick edit's
  // `conversionEditState`). One blocked item keeps Next off.
  const conversionItems = pending
    ? pending.offPlans.filter((p) => planRewritesMore(p.plan))
    : []
  const conversionStates = new Map(
    conversionItems.map((p) => [
      p.itemId,
      conversionEditState(
        p.plan,
        pending?.edits[p.itemId] ?? {},
        access.canEditLocation,
        { locationRoles: access.locationRoles },
      ),
    ]),
  )
  const conversionsBlocked = [...conversionStates.values()].some(
    (s) => s.blocked,
  )

  // A second press while the lock runs is refused. A failure is caught
  // here, so the run never rejects.
  function handleApply() {
    if (!pending) return
    const current = pending
    const input = bulkInput({
      itemIds: pending.items.map((item) => item.id),
      changes: pending.changes,
      locationId: pending.locationId,
      consumableOff:
        pending.offPlans.length > 0
          ? {
              plans: pending.offPlans,
              stockConversions: stockConversionsFromPlans(
                pending.offPlans,
                pending.edits,
              ),
            }
          : undefined,
      recipeUpdates: pending.recipeUpdates,
    })
    return lock.run(async () => {
      setSaveError(null)
      try {
        await onSave(input)
        // The caller closes the dialog and ends Select mode (B19)
      } catch (err) {
        setSaveError(isBulkLimitError(err) ? 'tooLarge' : 'failed')
        setKeptEdits(current.edits)
      } finally {
        setPending(null)
      }
    })
  }

  // Tags by tag type, each type's tags in tree order, like the item Tags
  // tab. A type with no tag shows nothing. Each row carries its start across
  // the picked items; the child dialog (`BulkLinkDialog`) applies the taps.
  const tagGroups: BulkLinkDialogGroup[] = sortRowsByName(
    access.tagTypes ?? [],
    language,
  )
    .map((tagType) => ({
      id: tagType.id,
      heading: displayName(tagType),
      rows: buildDepthFirstTagList(access.tags ?? [], language, tagType.id).map(
        (tag) => ({
          id: tag.id,
          label: displayName(tag),
          depth: tag.depth,
          start: bulkLinkState(items, 'tagIds', tag.id),
        }),
      ),
    }))
    .filter((group) => group.rows.length > 0)
  const vendorGroups: BulkLinkDialogGroup[] = (access.vendors ?? []).length
    ? [
        {
          id: 'vendors',
          rows: sortRowsByName(access.vendors ?? [], language).map(
            (vendor) => ({
              id: vendor.id,
              label: displayName(vendor),
              start: bulkLinkState(items, 'vendorIds', vendor.id),
            }),
          ),
        },
      ]
    : []

  // The summary of a tag or vendor section: "No changes", or the names to
  // add and to remove (at most `NAMES_IN_SUMMARY` each, then "and {n} more").
  // Names stay out of the translated text (i18n CLAUDE.md).
  function linkSummary(
    kind: 'tags' | 'vendors',
    groups: readonly BulkLinkDialogGroup[],
    id: string,
  ) {
    const labels = new Map(
      groups.flatMap((group) => group.rows.map((row) => [row.id, row.label])),
    )
    const { add, remove } = bulkLinkChanges(linkChoices[kind], [
      ...labels.keys(),
    ])
    const line = (labelKey: string, ids: string[]) => {
      if (ids.length === 0) return null
      const names = ids
        .slice(0, NAMES_IN_SUMMARY)
        .map((rowId) => labels.get(rowId))
      const more = ids.length - names.length
      return (
        <span className="block">
          {t(labelKey)}{' '}
          <span className={kind === 'tags' ? 'capitalize' : 'normal-case'}>
            {names.join(', ')}
          </span>
          {more > 0 && <> {t('pantry.bulkEdit.andMore', { count: more })}</>}
        </span>
      )
    }
    return (
      <p id={id} className="flex-1 text-sm text-foreground-muted">
        {add.length + remove.length === 0
          ? t('pantry.bulkEdit.noLinkChanges')
          : null}
        {line('pantry.bulkEdit.summaryAdd', add)}
        {/* A space, so a screen reader does not join the two lines */}
        {add.length > 0 && remove.length > 0 && ' '}
        {line('pantry.bulkEdit.summaryRemove', remove)}
      </p>
    )
  }

  const resetButton = (field: keyof Draft, labelKey: string) =>
    field in draft ? (
      <Button
        type="button"
        variant="neutral-ghost"
        size="sm"
        onClick={() => reset(field)}
        aria-label={t('pantry.bulkEdit.resetField', {
          field: t(labelKey, { location: access.locationName }),
        })}
      >
        {t('pantry.bulkEdit.reset')}
      </Button>
    ) : null

  // One number row of "At {location}": label, stepper, Reset, then the error
  // under it. A row of the quick edit grid (`StockNumberGrid`, decision BP13),
  // so the steppers line up the same way as in the quick edit dialog.
  // `on`: the row may be changed; when it is off, the note says why.
  function numberRow({
    field,
    labelKey,
    decreaseKey,
    increaseKey,
    unit,
    step,
    on,
  }: {
    field: NumberField
    labelKey: string
    decreaseKey: string
    increaseKey: string
    unit: string
    step: number
    on: boolean
  }) {
    const same = sameOf(field)
    // Off (B10, B12): the common value still shows, so the person can read it
    const text = draft[field] ?? (same === undefined ? '' : String(same))
    // From Mixed the buttons step from 0; the field then shows the number
    // and the Reset button, so the change is never silent (review L3).
    const value = Number.isFinite(numberOf(text)) ? numberOf(text) : 0
    const errorId = `${ids}-${field}-error`
    const describedBy = [
      errors[field] && errorId,
      !on && numbersNote && numbersNoteId,
    ]
      .filter(Boolean)
      .join(' ')
    const label = t(labelKey)
    return (
      <StockNumberRow
        key={field}
        label={
          <>
            {label}{' '}
            {unit && <span className="text-xs font-normal">({unit})</span>}
          </>
        }
        control={
          <QuantityStepper
            value={value}
            onStep={(next) => change(field, String(next))}
            step={step}
            decreaseLabel={t(decreaseKey)}
            increaseLabel={t(increaseKey)}
            disabled={!on}
            mixed={on && mixedOf(field)}
            inputProps={{
              'aria-label': unit ? `${label} (${unit})` : label,
              step,
              value: text,
              onChange: (e) => change(field, e.target.value),
              'aria-invalid': errors[field] ? true : undefined,
              ...(describedBy ? { 'aria-describedby': describedBy } : {}),
            }}
          />
        }
        end={resetButton(field, labelKey)}
        below={
          errors[field] && (
            <p id={errorId} className="text-sm text-status-error-foreground">
              {errors[field]}
            </p>
          )
        }
      />
    )
  }

  // The package unit as the field shows it: the changed map, the common map,
  // or none (Mixed).
  const shownPackageUnitNames =
    draft.packageUnitNames ?? sameOf('packageUnitNames') ?? {}
  const shownConsumeText =
    draft.consumeAmount ??
    (sameConsume === undefined ? '' : String(sameConsume))
  const shownConsume = Number.isFinite(numberOf(shownConsumeText))
    ? numberOf(shownConsumeText)
    : 0
  const shownMode = draft.expirationMode ?? sameOf('expirationMode')
  const sameDueDays = sameOf('estimatedDueDays')
  const sameThreshold = sameOf('expirationThreshold')

  // The confirm: the changed fields under their group heading (B15).
  const atLocationChanged = pending
    ? AT_LOCATION_FIELDS.filter(([field]) => field in pending.changes).map(
        ([field, key]): [keyof BulkChanges, string] => [
          field,
          field === 'packedQuantity' ? packedLabelKey(pending.items) : key,
        ],
      )
    : []
  // BP19: an amount writes a stock count row per changed item
  const amountChanged =
    pending !== null &&
    ('packedQuantity' in pending.changes ||
      'unpackedQuantity' in pending.changes)
  const catalogGroups = pending
    ? changedSettingGroups(
        Object.fromEntries(
          CATALOG_FIELDS.filter((field) => field in pending.changes).map(
            (field) => [field, true],
          ),
        ) as Partial<StockSettingsValues>,
      )
    : []
  // The confirm's tag and vendor lines (issue #715): each list with the
  // names, in the form order. A row deleted since Update shows no name.
  const linkLines = pending
    ? (
        [
          ['addTagIds', 'pantry.bulkEdit.addTags', access.tags],
          ['removeTagIds', 'pantry.bulkEdit.removeTags', access.tags],
          ['addVendorIds', 'pantry.bulkEdit.addVendors', access.vendors],
          ['removeVendorIds', 'pantry.bulkEdit.removeVendors', access.vendors],
        ] as const
      ).flatMap(([field, labelKey, rows]) => {
        const ids = pending.changes[field] ?? []
        if (ids.length === 0) return []
        const names = ids.flatMap((id) => {
          const row = (rows ?? []).find((r) => r.id === id)
          return row ? [{ id, name: displayName(row) }] : []
        })
        return [{ field, labelKey, names, isVendor: field.includes('Vendor') }]
      })
    : []
  // The confirm names the items Update took (review M2)
  const confirmItems = pending?.items ?? items
  // and the location Update took (final review of PR B, item 2)
  const confirmLocationName = pending?.locationName ?? access.locationName
  const confirmCount = confirmItems.length
  const shownNames = confirmItems.slice(0, NAMES_SHOWN)
  const moreCount = confirmItems.length - shownNames.length
  const namesHeadingId = `${ids}-names`

  return (
    <FormLockProvider lock={lock}>
      <Dialog
        open={isOpen}
        onOpenChange={(open) => !open && !locked && onClose()}
      >
        <DialogContent className="flex flex-col max-h-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>{t('pantry.bulkEdit.title', { count })}</DialogTitle>
          </DialogHeader>

          {/* Enter in a field presses Update (design guide, *Patterns ›
            Forms*, *Enter submits the form*). Update opens the confirm;
            Enter never applies the confirm itself. */}
          <DialogMain
            className="m-0 px-4 py-3 overflow-y-auto min-h-0 flex-1 space-y-6"
            onKeyDown={pressOnEnter(updateButtonRef)}
          >
            <section className="space-y-3">
              {/* The first heading of the dialog: no line above it */}
              <SectionHeading lineAbove={false}>
                {t('common.headingAtLocation', {
                  location: access.locationName,
                })}
              </SectionHeading>
              <StockNumberGrid>
                {numberRow({
                  field: 'packedQuantity',
                  labelKey: packedLabelKey(items),
                  decreaseKey: allNotConsumable
                    ? 'pantry.quickUpdate.decreaseAmount'
                    : 'pantry.quickUpdate.decreasePacked',
                  increaseKey: allNotConsumable
                    ? 'pantry.quickUpdate.increaseAmount'
                    : 'pantry.quickUpdate.increasePacked',
                  unit: packedUnitText,
                  step: 1,
                  on: amountsOn,
                })}
                {showUnpacked &&
                  numberRow({
                    field: 'unpackedQuantity',
                    labelKey: 'pantry.bulkEdit.unpackedField',
                    decreaseKey: 'pantry.quickUpdate.decreaseUnpacked',
                    increaseKey: 'pantry.quickUpdate.increaseUnpacked',
                    // The tracking unit, the same as Target's
                    unit: unitText,
                    step: unpackedStep,
                    on: amountsOn,
                  })}
                {numberRow({
                  field: 'targetQuantity',
                  labelKey: 'pantry.bulkEdit.targetField',
                  decreaseKey: 'pantry.quickUpdate.decreaseTarget',
                  increaseKey: 'pantry.quickUpdate.increaseTarget',
                  unit: unitText,
                  step: numberStep,
                  on: numbersOn,
                })}
                {numberRow({
                  field: 'refillThreshold',
                  labelKey: 'pantry.bulkEdit.refillField',
                  decreaseKey: 'pantry.quickUpdate.decreaseRefill',
                  increaseKey: 'pantry.quickUpdate.increaseRefill',
                  unit: unitText,
                  step: numberStep,
                  on: numbersOn,
                })}
              </StockNumberGrid>
              {/* BP18: the reason is visible text, not only a missing field.
                  Not when no item is consumable: such an item has no
                  opened stock at all, so there is nothing to explain. */}
              {!showUnpacked && !allNotConsumable && (
                <p className="text-xs text-foreground-muted">
                  {t('pantry.bulkEdit.unpackedHidden')}
                </p>
              )}
              {numbersNote && (
                <p id={numbersNoteId} className="text-xs text-foreground-muted">
                  {numbersNote}
                </p>
              )}
              <div className="flex items-center gap-2">
                <ActiveHereSwitch
                  id={`${ids}-isActive`}
                  locationName={access.locationName}
                  checked={draft.isActive ?? sameOf('isActive') ?? false}
                  onCheckedChange={(checked) => change('isActive', checked)}
                  mixed={mixedOf('isActive')}
                  className="flex-1"
                />
                {resetButton('isActive', 'items.form.isActive.label')}
              </div>
            </section>

            {access.showMemberNote && (
              <p className="text-sm text-foreground-muted">
                {t('pantry.bulkEdit.memberNote')}
              </p>
            )}

            {catalog && (
              <section className="space-y-4">
                <SectionHeading>
                  {t('common.headingEveryLocation', {
                    heading: t('items.form.stockSettingsHeading'),
                  })}
                </SectionHeading>
                <StockSettingsFields
                  ids={{
                    consumable: `${ids}-consumable`,
                    packageUnit: `${ids}-packageUnit`,
                    consumeAmount: `${ids}-consumeAmount`,
                  }}
                  consumable={draft.consumable ?? sameOf('consumable') ?? false}
                  onConsumableChange={changeConsumable}
                  packageUnitNames={shownPackageUnitNames}
                  onPackageUnitNamesChange={(names) =>
                    change('packageUnitNames', names)
                  }
                  consumeAmount={shownConsume}
                  consumeAmountStep={consumeAmountStep({
                    targetUnit: firstItem?.targetUnit ?? 'package',
                    amountPerPackage: firstItem?.amountPerPackage,
                  })}
                  onConsumeAmountStep={(next) =>
                    change('consumeAmount', String(next))
                  }
                  consumeAmountInputProps={{
                    value: shownConsumeText,
                    onChange: (e) => change('consumeAmount', e.target.value),
                    onBlur: () => {},
                  }}
                  consumeAmountUnit={
                    unitLabel.kind === 'none'
                      ? undefined
                      : unitText || defaultPackageUnit
                  }
                  consumeAmountError={errors.consumeAmount}
                  consumeAmountDisabled={!numbersOn}
                  consumeAmountNote={numbersNote}
                  readOnly={locked}
                  mixed={{
                    consumable: mixedOf('consumable'),
                    packageUnit: mixedOf('packageUnitNames'),
                    consumeAmount: numbersOn && mixedOf('consumeAmount'),
                  }}
                  fieldEnd={{
                    consumable: resetButton(
                      'consumable',
                      'items.form.consumable.label',
                    ),
                    packageUnit: resetButton(
                      'packageUnitNames',
                      'items.form.packageUnit.label',
                    ),
                    consumeAmount: resetButton(
                      'consumeAmount',
                      'items.form.consumeAmount.label',
                    ),
                  }}
                />
              </section>
            )}

            {catalog && (
              <section className="space-y-4">
                <SectionHeading>
                  {t('common.headingEveryLocation', {
                    heading: t('items.form.advancedStockSettingsHeading'),
                  })}
                </SectionHeading>
                <ExpirationFields
                  ids={{
                    expirationMode: `${ids}-expirationMode`,
                    estimatedDueDays: `${ids}-dueDays`,
                    expirationThreshold: `${ids}-threshold`,
                  }}
                  expirationMode={shownMode ?? 'disabled'}
                  onExpirationModeChange={(mode) =>
                    change('expirationMode', mode)
                  }
                  estimatedDueDays={
                    draft.estimatedDueDays ??
                    (sameDueDays === undefined ? '' : String(sameDueDays))
                  }
                  onEstimatedDueDaysChange={(text) =>
                    change('estimatedDueDays', text)
                  }
                  expirationThreshold={
                    draft.expirationThreshold ??
                    (sameThreshold === undefined ? '' : String(sameThreshold))
                  }
                  onExpirationThresholdChange={(text) =>
                    change('expirationThreshold', text)
                  }
                  readOnly={locked}
                  errors={{
                    estimatedDueDays: errors.estimatedDueDays,
                    expirationThreshold: errors.expirationThreshold,
                  }}
                  mixed={{
                    expirationMode: mixedOf('expirationMode'),
                    estimatedDueDays: mixedOf('estimatedDueDays'),
                    expirationThreshold: mixedOf('expirationThreshold'),
                  }}
                  fieldEnd={{
                    expirationMode: resetButton(
                      'expirationMode',
                      'items.form.expirationMode.label',
                    ),
                    estimatedDueDays: resetButton(
                      'estimatedDueDays',
                      'items.form.estimatedDueDays.label',
                    ),
                    expirationThreshold: resetButton(
                      'expirationThreshold',
                      'items.form.expirationThreshold.label',
                    ),
                  }}
                />
              </section>
            )}

            {/* Tags and vendors (issue #715): one compact row each, the
                summary and a button that opens the tick list in its own
                dialog (owner review round 1 of PR #755). Catalog data, so
                only for an owner or a manager, like the two sections above. */}
            {catalog && tagGroups.length > 0 && (
              <section className="space-y-2">
                <SectionHeading>
                  {t('common.headingEveryLocation', {
                    heading: t('pantry.bulkEdit.tagsField'),
                  })}
                </SectionHeading>
                <div className="flex items-start gap-2">
                  {linkSummary('tags', tagGroups, `${ids}-tags-summary`)}
                  <Button
                    ref={tagsButtonRef}
                    type="button"
                    variant="neutral-outline"
                    size="sm"
                    aria-describedby={`${ids}-tags-summary`}
                    onClick={() => openLinkDialog('tags')}
                  >
                    {t('pantry.bulkEdit.editTags')}
                  </Button>
                </div>
              </section>
            )}

            {catalog && vendorGroups.length > 0 && (
              <section className="space-y-2">
                <SectionHeading>
                  {t('common.headingEveryLocation', {
                    heading: t('pantry.bulkEdit.vendorsField'),
                  })}
                </SectionHeading>
                <div className="flex items-start gap-2">
                  {linkSummary(
                    'vendors',
                    vendorGroups,
                    `${ids}-vendors-summary`,
                  )}
                  <Button
                    ref={vendorsButtonRef}
                    type="button"
                    variant="neutral-outline"
                    size="sm"
                    aria-describedby={`${ids}-vendors-summary`}
                    onClick={() => openLinkDialog('vendors')}
                  >
                    {t('pantry.bulkEdit.editVendors')}
                  </Button>
                </div>
              </section>
            )}

            {/* The fresh read of the stock rows has not answered yet (main
                session review L3 of tasks B.7 and B.8) */}
            {!readsReady && !access.readsFailed && (
              <p className="text-sm text-foreground-muted">
                {t('pantry.bulkEdit.loadingStock')}
              </p>
            )}
            {access.readsFailed && (
              <p className="text-sm text-status-error-foreground">
                {t('pantry.bulkEdit.readsFailed')}
              </p>
            )}
            {saveError && (
              <p role="alert" className="text-sm text-status-error-foreground">
                {saveError === 'tooLarge'
                  ? t('pantry.bulkEdit.tooLarge')
                  : t('common.saveFailed')}
              </p>
            )}
          </DialogMain>

          <DialogFooter>
            <Button variant="neutral-outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              ref={updateButtonRef}
              isLoading={locked}
              disabled={updateOff}
              onClick={handleUpdate}
            >
              {t('pantry.quickUpdate.submit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* The tag or vendor tick list, in its own dialog. A sibling of the
        bulk edit dialog, not inside it: a key press in it must not reach
        the bulk edit dialog's Enter rule. Esc closes only this one. */}
      <BulkLinkDialog
        open={isOpen && linkOpen}
        title={t(
          linkKind === 'vendors'
            ? 'pantry.bulkEdit.editVendors'
            : 'pantry.bulkEdit.editTags',
        )}
        groups={linkKind === 'vendors' ? vendorGroups : tagGroups}
        choices={linkChoices[linkKind]}
        capitalize={linkKind !== 'vendors'}
        onDone={(choices) => {
          setLinkChoices((current) => ({ ...current, [linkKind]: choices }))
          setLinkOpen(false)
        }}
        onCancel={() => setLinkOpen(false)}
        returnFocusTo={
          linkKind === 'vendors' ? vendorsButtonRef : tagsButtonRef
        }
      />

      {/* The converted amounts step (B14), then the confirm (B15). One
        alert dialog; `pending.step` picks the content. */}
      <AlertDialog
        open={isOpen && pending !== null}
        onOpenChange={(open) => {
          if (!open && !locked) setPending(null)
        }}
      >
        <AlertDialogContent
          className="flex flex-col max-h-[calc(100%-2rem)]"
          onEscapeKeyDown={(e) => {
            if (locked) e.preventDefault()
          }}
          onCloseAutoFocus={(e) => {
            // Update opened the steps; focus goes back to it (quick edit's
            // rule). After a successful save Update is gone.
            if (!updateButtonRef.current?.isConnected) return
            e.preventDefault()
            updateButtonRef.current.focus()
          }}
        >
          {pending?.step === 'conversions' ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t('pantry.bulkEdit.conversionsTitle')}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t('pantry.bulkEdit.conversionsIntro')}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="overflow-y-auto min-h-0 space-y-4">
                {conversionItems.map((p) => {
                  const item = pending.items.find((i) => i.id === p.itemId)
                  const state = conversionStates.get(p.itemId)
                  if (!item || !state) return null
                  const headingId = `${ids}-conv-${p.itemId}`
                  return (
                    <section key={p.itemId} aria-labelledby={headingId}>
                      <h3 id={headingId} className="font-medium capitalize">
                        {displayName(item)}
                      </h3>
                      <p className="text-sm text-foreground-muted">
                        <ItemSettingsChangeLines
                          plan={p.plan as ItemSettingsPlan}
                          fromConsumeAmount={item.consumeAmount}
                          toConsumeAmount={
                            p.perItem?.consumeAmount ?? item.consumeAmount
                          }
                          switchedToUnit={packageUnit(item)}
                        />
                      </p>
                      <ItemSettingsChangeTables
                        plan={p.plan}
                        edits={pending.edits[p.itemId] ?? {}}
                        onEditsChange={(edits) =>
                          setPending((current) =>
                            current
                              ? {
                                  ...current,
                                  edits: {
                                    ...current.edits,
                                    [p.itemId]: edits,
                                  },
                                }
                              : current,
                          )
                        }
                        errors={state.errors}
                        lockedLocationIds={state.lockedLocationIds}
                        {...(state.lockedReason
                          ? {
                              lockedNoteKey:
                                CONVERSION_LOCK_NOTE_KEY[state.lockedReason],
                            }
                          : {})}
                      />
                    </section>
                  )
                })}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                <Button
                  disabled={conversionsBlocked}
                  onClick={() =>
                    setPending((current) =>
                      current ? { ...current, step: 'confirm' } : current,
                    )
                  }
                >
                  {t('pantry.bulkEdit.next')}
                </Button>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t('pantry.bulkEdit.confirmTitle', { count: confirmCount })}
                </AlertDialogTitle>
              </AlertDialogHeader>
              {/* A `div` (`asChild`), not Radix's `p`: the groups hold
                headings and lists. */}
              <AlertDialogDescription asChild>
                <div className="overflow-y-auto min-h-0 space-y-3">
                  {/* No sentence before the groups (owner request
                    2026-12-06): "This changes N items." said the title
                    again. So the FIRST group heading has no line above it;
                    every later one has a line. */}
                  {atLocationChanged.length > 0 && (
                    <div>
                      <SectionHeading
                        lineAbove={false}
                        className="text-foreground"
                      >
                        {t('pantry.bulkEdit.changesAtLocation', {
                          location: confirmLocationName,
                        })}
                      </SectionHeading>
                      <ul className="list-disc pl-5">
                        {atLocationChanged.map(([field, key]) => (
                          <li key={field}>
                            {t(key, { location: confirmLocationName })}
                          </li>
                        ))}
                      </ul>
                      {amountChanged && (
                        <span className="block">
                          {t('pantry.bulkEdit.logNote')}
                        </span>
                      )}
                    </div>
                  )}
                  {/* ONE group for every setting that applies to every
                    location (owner text, 2026-12-06: "Changes for every
                    location" / 「在所有據點的變更」). The fields keep the
                    form order: Stock Settings, then Advanced. */}
                  {(catalogGroups.length > 0 || linkLines.length > 0) && (
                    <div>
                      <SectionHeading
                        lineAbove={atLocationChanged.length > 0}
                        className="text-foreground"
                      >
                        {t('pantry.bulkEdit.changesEveryLocation')}
                      </SectionHeading>
                      <ul className="list-disc pl-5">
                        {catalogGroups.flatMap((group) =>
                          group.fieldKeys.map((key) => (
                            <li key={key}>{t(key)}</li>
                          )),
                        )}
                        {linkLines.map((line) => (
                          <li key={line.field}>
                            {t(line.labelKey)}
                            <ul className="list-[circle] pl-5">
                              {line.names.map(({ id, name }) => (
                                <li
                                  key={id}
                                  className={
                                    line.isVendor ? 'normal-case' : 'capitalize'
                                  }
                                >
                                  {name}
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {pending && pending.recipeUpdates.length > 0 && (
                    <span className="block">
                      {t('pantry.bulkEdit.recipeAmounts', {
                        count: pending.recipeUpdates.length,
                      })}
                    </span>
                  )}
                  <div>
                    <SectionHeading
                      id={namesHeadingId}
                      className="text-foreground"
                    >
                      {t('pantry.bulkEdit.itemsHeading')}
                    </SectionHeading>
                    <ul
                      aria-labelledby={namesHeadingId}
                      className="list-disc pl-5"
                    >
                      {shownNames.map((item) => (
                        <li key={item.id} className="capitalize">
                          {displayName(item)}
                        </li>
                      ))}
                      {moreCount > 0 && (
                        <li>
                          {t('pantry.bulkEdit.andMore', { count: moreCount })}
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
              </AlertDialogDescription>
              <AlertDialogFooter>
                {/* The only AlertDialogCancel, so Radix focuses it first:
                  Enter right away cancels, never applies. */}
                <AlertDialogCancel ref={confirmCancelRef} disabled={locked}>
                  {t('common.cancel')}
                </AlertDialogCancel>
                <Button
                  isLoading={locked}
                  disabled={locked}
                  onClick={handleApply}
                >
                  {t('pantry.quickUpdate.settings.apply')}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </FormLockProvider>
  )
}
