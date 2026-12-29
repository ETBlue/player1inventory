import { Package, PackageOpen } from 'lucide-react'
import { type ReactNode, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActiveHereSwitch } from '@/components/item/ActiveHereSwitch'
import { ExpirationFields } from '@/components/item/ExpirationFields'
import {
  ItemSettingsChangeLines,
  ItemSettingsChangeTables,
} from '@/components/item/ItemSettingsChangeSummary'
import { ItemStockSummary } from '@/components/item/ItemStockSummary'
import { MeasurementFields } from '@/components/item/MeasurementFields'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import {
  StockNumberGrid,
  StockNumberRow,
} from '@/components/item/StockNumberGrid'
import { StockProgressRow } from '@/components/item/StockProgressRow'
import { StockSettingsFields } from '@/components/item/StockSettingsFields'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import {
  SECTION_SPACE_ABOVE,
  SectionHeading,
  sectionHeadingClassName,
} from '@/components/shared/SectionHeading'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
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
import { Input } from '@/components/ui/input'
import { useDisplayName, useUnitName } from '@/hooks/useDisplayName'
import { rowUnitNames } from '@/lib/catalogNameRows'
import {
  amountsInTrackedUnit,
  CONVERSION_LOCK_NOTE_KEY,
  type ConversionEdits,
  changedSettingGroups,
  changedStockSettings,
  consumeAmountStep,
  conversionEditState,
  conversionsWithEdits,
  editsFromPlan,
  planRewritesMore,
  type QuickUpdateSettingsAccess,
  type QuickUpdateSettingsChange,
  type QuickUpdateStockValues,
  type StockSettingsValues,
  storedExpirationMode,
  switchedToUnitOf,
  type TrackedAmounts,
  unitToggleScale,
} from '@/lib/itemSettingsChange'
import {
  computeFillToFull,
  computePack,
  computeUnpack,
  getStockPreview,
  roundToStep,
  type TrackedQuantities,
  toNonConsumableQuantities,
} from '@/lib/quantityUtils'
import { pressOnEnter } from '@/lib/submitShortcut'
import type { StockPlace } from '@/lib/treeStock'
import { cn } from '@/lib/utils'
import type { ExpirationMode, LocalizedNames, PantryItem } from '@/types'
import { isConsumable, isStockActive } from '@/types'

// `dueDate` is deliberately OPTIONAL, not always-present: the field only
// renders when the LOCAL expiration mode is 'date' (see the render block below),
// and the key must be entirely ABSENT from the submitted object otherwise.
// `toUpdateItemInput()` (cloud) and `updateItem()` (local) both read "key
// absent" as "leave the stored value alone" and "key present, even as
// undefined" as "clear it" — so an item in 'days from purchase' or 'disabled'
// mode must never see a `dueDate` key at all, or pressing Update would wipe
// that location's stored due date. Mirrors `ItemUpdatePayload` in
// `routes/items/$id/stock.tsx`.
interface QuickUpdateDialogProps {
  item: PantryItem
  isOpen: boolean
  onClose: () => void
  //
  // `settings` is handed over only when a stock setting changed (plan
  // `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`,
  // decision 2): only the changed settings, and the plan of the change.
  onSubmit: (
    updates: QuickUpdateStockValues,
    settings?: QuickUpdateSettingsChange,
  ) => Promise<void>
  // What the person may do with the nine stock settings, and the plan
  // builder (`useQuickUpdateSave`). Required, so `tsc` finds a caller, a
  // story or a test that forgets it.
  settingsAccess: QuickUpdateSettingsAccess
  // The total view (sub-locations plan PR W2, owner answer N6): every place
  // in the tree that holds the item, the active location first. With two or
  // more, the dialog lists them, each with its own amount, and `item` is the
  // picked place's own row: the fields below change that place only. A pick
  // calls `onSelectPlace`, and the caller passes that place's row as `item`.
  places?: StockPlace[] | undefined
  onSelectPlace?: ((locationId: string) => void) | undefined
  // The **Move…** button of the picked place (move stock plan M2.5), below
  // its fields. The caller renders `MoveStockAction`; the dialog says when
  // it is off: while the dialog has unsaved edits or a save runs, a move
  // would not carry them.
  moveAction?:
    | ((state: { disabled: boolean; disabledHint?: string }) => ReactNode)
    | undefined
}

// What the confirm shows and hands over (plan task Q.7). Taken when Update
// is pressed and kept while the confirm is open, like the Info tab's
// `PendingSave`: a refetch must not change what the person reads, and the
// plan and the updates must describe the same change.
//
// `settings.stockConversions` is filled when Apply is pressed, from the
// edits the person made in the confirm's table (shelf design C29).
interface PendingConfirm {
  stock: QuickUpdateStockValues
  settings: Omit<QuickUpdateSettingsChange, 'stockConversions'>
  fromConsumeAmount: number
  switchedToUnit: string
  // The new Target and Refill of each location, as typed in the confirm.
  // Starts from the plan's suggested values (`editsFromPlan`).
  edits: ConversionEdits
}

// `YYYY-MM-DD` string an `<input type="date">` needs — same conversion
// `itemToFormValues` uses in `routes/items/$id/stock.tsx`.
function dueDateString(item: PantryItem): string {
  return item.dueDate ? (item.dueDate.toISOString().split('T')[0] ?? '') : ''
}

export function QuickUpdateDialog({
  item,
  isOpen,
  onClose,
  onSubmit,
  settingsAccess,
  places,
  onSelectPlace,
  moveAction,
}: QuickUpdateDialogProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { unit, defaultPackageUnit } = useUnitName()
  // The stored measurement unit as a map of names. The Advanced section can
  // change it (quick edit settings UX, decision Q7).
  const storedMeasurementUnitNames = rowUnitNames(item, 'measurementUnit')
  // The stored package unit as a map of names (catalog names, D.5). The
  // field edits one language at a time; a unit suggestion sets both (F.3).
  const storedPackageUnitNames = rowUnitNames(item, 'packageUnit')
  const [localPacked, setLocalPacked] = useState(item.packedQuantity)
  const [localUnpacked, setLocalUnpacked] = useState(item.unpackedQuantity)
  const [localTarget, setLocalTarget] = useState(item.targetQuantity)
  const [localRefill, setLocalRefill] = useState(item.refillThreshold)
  // The "Active here" switch. A row with no stored value reads through
  // `isStockActive`'s fallback (target 0 = off), the same as the card.
  const storedActive = isStockActive(item)
  const [localActive, setLocalActive] = useState(storedActive)
  const itemDueDateString = dueDateString(item)
  const [localDueDate, setLocalDueDate] = useState(itemDueDateString)

  // The stock settings (plan task Q.6; nine since the Advanced section,
  // decision Q6). Shared by every location; the dialog compares them with
  // the item's STORED values (decision 2). The first three are here, the
  // Advanced six below.
  const storedConsumable = isConsumable(item)
  const [localConsumable, setLocalConsumable] = useState(storedConsumable)
  const [localPackageUnitNames, setLocalPackageUnitNames] = useState(
    storedPackageUnitNames,
  )
  // The consume amount as a number (what the step buttons step from), and
  // the text being typed when it is not that number yet ('', '1.', '-').
  // A draft describes one number: when the number moves, the number wins.
  const [localConsumeAmount, setLocalConsumeAmount] = useState(
    item.consumeAmount,
  )
  const [consumeDraft, setConsumeDraft] = useState<{
    text: string
    value: number
  } | null>(null)
  // The Advanced Stock Settings (quick edit settings UX, design
  // `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`,
  // decisions Q6 to Q10). The three numbers are kept as the typed text
  // ('' is none), the same as the Info tab's form.
  const storedAmountText = String(item.amountPerPackage ?? '')
  const storedDueDaysText = String(item.estimatedDueDays ?? '')
  const storedThresholdText = String(item.expirationThreshold ?? '')
  const storedMode = storedExpirationMode(item)
  const [localTargetUnit, setLocalTargetUnit] = useState(item.targetUnit)
  const [localMeasurementUnitNames, setLocalMeasurementUnitNames] =
    useState<LocalizedNames>(storedMeasurementUnitNames)
  const [localAmountPerPackage, setLocalAmountPerPackage] =
    useState(storedAmountText)
  const [localExpirationMode, setLocalExpirationMode] =
    useState<ExpirationMode>(storedMode)
  const [localDueDays, setLocalDueDays] = useState(storedDueDaysText)
  const [localThreshold, setLocalThreshold] = useState(storedThresholdText)
  // What was there before Consumable was turned off, put back when it is
  // turned on again (decision 4). Since 2026-12-04 also the tracked unit and
  // the consume amount: turning Consumable off moves an item tracked in a
  // measurement unit to packages (decision Q3).
  const [beforeNotConsumable, setBeforeNotConsumable] = useState<
    | (TrackedQuantities & {
        targetUnit: 'package' | 'measurement'
        consumeAmount: number
      })
    | null
  >(null)
  // While the tracked unit differs from the stored one (decision Q15): the
  // dialog's amounts in the STORED unit, taken when the switch first moved
  // (`stored`), and the amounts the dialog itself last worked out from them
  // (`shown`). A field that still holds its `shown` value follows the
  // package size and the measurement unit; a field the person changed by
  // hand keeps their number. `null` while the unit is the stored one.
  const [unitBase, setUnitBase] = useState<{
    stored: TrackedAmounts
    shown: TrackedAmounts
  } | null>(null)
  const groupIdBase = useId()

  // The form lock (design guide, *Patterns › Forms*, *While a save runs*).
  // From the press of Update or Apply until the save settles, every field
  // is read only, every button is off, and Escape, the close button and a
  // click outside do nothing. The provider wraps both dialogs, so the
  // confirm and its converted amounts share the one lock.
  const lock = useFormLock()
  const locked = lock.locked
  // Shown inline when a save fails, the same way `ShelfFilterPicksDialog`
  // does. The dialog stays open with the numbers kept, so the person can try
  // again.
  const [saveFailed, setSaveFailed] = useState(false)
  // The confirm "Change settings for all locations?", open while not null.
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null)
  // Update opened the confirm, so focus goes back to it when the confirm
  // closes. The confirm has no Radix trigger, so without this the focus
  // would land on the page body, outside the quick edit dialog.
  const updateButtonRef = useRef<HTMLButtonElement>(null)

  // Seed the values when the dialog OPENS (false → true), never when the item
  // changes while it is open: a live update from another tab must not reset
  // what the person is typing, and after a failed second write the dialog
  // must keep the values (plan, *What the developer gets*, costs). On mount
  // the `useState` starts above already hold the item's values. State is set
  // during render, not in an effect, so no frame shows the old values.
  //
  // A pick of another place (total view) seeds the values of that place's
  // row: a draft typed for one place is never saved at another.
  const [wasOpen, setWasOpen] = useState(isOpen)
  const [seededPlace, setSeededPlace] = useState(item.locationId)
  if (isOpen !== wasOpen || (isOpen && item.locationId !== seededPlace)) {
    setWasOpen(isOpen)
    setSeededPlace(item.locationId)
    if (isOpen) {
      setLocalPacked(item.packedQuantity)
      setLocalUnpacked(item.unpackedQuantity)
      setLocalTarget(item.targetQuantity)
      setLocalRefill(item.refillThreshold)
      setLocalActive(storedActive)
      setLocalDueDate(itemDueDateString)
      setLocalConsumable(storedConsumable)
      setLocalPackageUnitNames(storedPackageUnitNames)
      setLocalConsumeAmount(item.consumeAmount)
      setConsumeDraft(null)
      setLocalTargetUnit(item.targetUnit)
      setLocalMeasurementUnitNames(storedMeasurementUnitNames)
      setLocalAmountPerPackage(storedAmountText)
      setLocalExpirationMode(storedMode)
      setLocalDueDays(storedDueDaysText)
      setLocalThreshold(storedThresholdText)
      setBeforeNotConsumable(null)
      setUnitBase(null)
      setSaveFailed(false)
      setConfirm(null)
    }
  }

  // Every branch below reads the LOCAL Consumable switch, so turning it off
  // shows the one Amount row, the squares and no "Expires on" at once
  // (decision 4). A non-consumable item (cups) counts whole packs: no opened
  // packs and no due date (design, PR 2).
  const consumable = localConsumable

  // The tracked unit, the measurement unit and the package size the dialog
  // shows: the LOCAL ones, so a change in the Advanced section shows before
  // Update (decision Q7).
  const shownMeasurementUnit = unit(localMeasurementUnitNames)
  const amountNumber =
    Number(localAmountPerPackage) > 0 ? Number(localAmountPerPackage) : 0
  const amountProp = amountNumber > 0 ? { amountPerPackage: amountNumber } : {}
  const unitChanged = localTargetUnit !== item.targetUnit

  // The consume amount text shown in the field, and the number it means.
  // '' and '-' mean no number: NaN, which counts as a change and keeps
  // Update off (the error says why). '1.0' over a stored 1 is the number 1,
  // so it is no change.
  const consumeAmountText =
    consumeDraft && consumeDraft.value === localConsumeAmount
      ? consumeDraft.text
      : String(localConsumeAmount)
  const typedConsumeAmount =
    consumeAmountText.trim() !== '' &&
    Number.isFinite(Number(consumeAmountText))
      ? Number(consumeAmountText)
      : Number.NaN
  const consumeAmountInvalid = !(typedConsumeAmount > 0)

  // The Info tab's rule for the three numbers: '' is none (`undefined`).
  const numberOrNone = (text: string) => (text ? Number(text) : undefined)
  const localSettings: StockSettingsValues = {
    consumable: localConsumable,
    packageUnitNames: localPackageUnitNames,
    consumeAmount: typedConsumeAmount,
    targetUnit: localTargetUnit,
    measurementUnitNames: localMeasurementUnitNames,
    amountPerPackage: numberOrNone(localAmountPerPackage),
    expirationMode: localExpirationMode,
    estimatedDueDays: numberOrNone(localDueDays),
    expirationThreshold: numberOrNone(localThreshold),
  }
  // A person who may not change the catalog cannot change a field, but the
  // rule is kept here too: nothing is handed over for them.
  const settingsChanges = settingsAccess.canEdit
    ? changedStockSettings(item, localSettings)
    : {}
  const settingsChanged = Object.keys(settingsChanges).length > 0
  // The plan must describe the same change as `settingsChanges`.
  // `changedStockSettings` compares the consume amount to 12 figures, so a
  // stored 0.30000000000000004 and a stepped-back 0.3 are no change. The
  // plan compares with `!==`, so it gets the STORED number then; else it
  // would adjust recipes for a consume amount that is not saved.
  const planSettings: StockSettingsValues =
    'consumeAmount' in settingsChanges
      ? localSettings
      : { ...localSettings, consumeAmount: item.consumeAmount }
  // An old item can be stored with consume amount 0 (the field shows the
  // error). That must not block a stock-only Update: only a CHANGED consume
  // amount has to be valid.
  // The Info tab's checks (decision Q8): while tracked in a measurement
  // unit, the unit and the package size are required. Shown only while the
  // fields show (Consumable on).
  const measurementUnitError =
    consumable && localTargetUnit === 'measurement' && !shownMeasurementUnit
      ? t('items.form.measurementUnit.error')
      : undefined
  const amountPerPackageError =
    consumable && localTargetUnit === 'measurement' && !localAmountPerPackage
      ? t('items.form.amountPerPackage.error')
      : undefined
  const settingsBlocked =
    ('consumeAmount' in settingsChanges && consumeAmountInvalid) ||
    (settingsChanged && settingsAccess.plan === null) ||
    (settingsChanged && !!(measurementUnitError || amountPerPackageError))

  // Moving the tracked unit converts every amount held in it, the Info
  // tab's rule (`unitToggleScale`). Nothing converts with no measurement
  // unit or no package size.
  const scaleTo = (toMeasurement: boolean) =>
    unitToggleScale({
      toMeasurement,
      amountPerPackage: localAmountPerPackage,
      hasMeasurementUnit: !!shownMeasurementUnit,
    })

  function setConsumeAmountNumber(next: number) {
    setLocalConsumeAmount(next)
    setConsumeDraft(null)
  }

  // The tracked amounts after a change of the tracked unit, the package size
  // or the measurement unit (review of 2026-12-04, decision Q15). They are
  // always worked out from the amounts in the STORED unit with the CURRENT
  // settings (`amountsInTrackedUnit`), the rule the plan uses for every other
  // location. So the active location never ends in a different scale, and
  // the dialog shows before Update the numbers that will be saved.
  //
  // - A field the person changed by hand after the switch keeps their
  //   number when the package size or the measurement unit changes.
  // - Back to the stored unit: every field the person did not change gets
  //   its stored number back exactly (no inverse scale, so no 99.999). A
  //   field they changed is converted back with the package size of now.
  function followUnit(next: {
    targetUnit: 'package' | 'measurement'
    amountPerPackage: string
    measurementUnitNames: LocalizedNames
  }) {
    const current: TrackedAmounts = {
      unpackedQuantity: localUnpacked,
      targetQuantity: localTarget,
      refillThreshold: localRefill,
      consumeAmount: localConsumeAmount,
    }
    // The first move away from the stored unit takes the base: the
    // dialog's amounts are in the stored unit then.
    const base =
      unitBase ??
      (localTargetUnit === item.targetUnit
        ? { stored: current, shown: current }
        : null)
    // No base: the unit was moved by Consumable off, which sets its own
    // numbers (decision Q3). Nothing to follow.
    if (!base) return
    const hasMeasurementUnit = !!unit(next.measurementUnitNames)
    const backToStored = next.targetUnit === item.targetUnit
    const wanted = amountsInTrackedUnit(base.stored, {
      storedUnit: item.targetUnit,
      targetUnit: next.targetUnit,
      amountPerPackage: next.amountPerPackage,
      hasMeasurementUnit,
    })
    // A field changed by hand, on the way back to the stored unit.
    const handBack = backToStored
      ? unitToggleScale({
          toMeasurement: next.targetUnit === 'measurement',
          amountPerPackage: next.amountPerPackage,
          hasMeasurementUnit,
        })
      : null
    const pick = (key: keyof TrackedAmounts) => {
      if (current[key] === base.shown[key]) return wanted[key]
      if (handBack && localTargetUnit !== next.targetUnit)
        return handBack(current[key])
      return current[key]
    }
    const result: TrackedAmounts = {
      unpackedQuantity: pick('unpackedQuantity'),
      targetQuantity: pick('targetQuantity'),
      refillThreshold: pick('refillThreshold'),
      consumeAmount: pick('consumeAmount'),
    }
    setLocalUnpacked(result.unpackedQuantity)
    setLocalTarget(result.targetQuantity)
    setLocalRefill(result.refillThreshold)
    if (result.consumeAmount !== localConsumeAmount) {
      setConsumeAmountNumber(result.consumeAmount)
    }
    // A field changed by hand stays changed: its `shown` value is the one
    // the dialog would have given it.
    setUnitBase(backToStored ? null : { stored: base.stored, shown: wanted })
  }

  function handleTargetUnitChange(checked: boolean) {
    const targetUnit = checked ? 'measurement' : 'package'
    followUnit({
      targetUnit,
      amountPerPackage: localAmountPerPackage,
      measurementUnitNames: localMeasurementUnitNames,
    })
    setLocalTargetUnit(targetUnit)
  }

  function handleAmountPerPackageChange(text: string) {
    setLocalAmountPerPackage(text)
    if (unitBase) {
      followUnit({
        targetUnit: localTargetUnit,
        amountPerPackage: text,
        measurementUnitNames: localMeasurementUnitNames,
      })
    }
  }

  function handleMeasurementUnitNamesChange(names: LocalizedNames) {
    setLocalMeasurementUnitNames(names)
    if (unitBase) {
      followUnit({
        targetUnit: localTargetUnit,
        amountPerPackage: localAmountPerPackage,
        measurementUnitNames: names,
      })
    }
  }

  // Consumable can be turned off for every item (owner request 2026-12-04,
  // decision Q3; until then it was locked for an item tracked in a
  // measurement unit). Like the Info tab, turning it off on such an item
  // also moves it to packages; Update then shows the converted amounts
  // (decision Q4).
  function handleConsumableChange(checked: boolean) {
    if (!checked) {
      // Turning it off: the same numbers the save will write at every
      // location (unpacked 0, target and refill rounded up to whole pieces).
      const snapshot = {
        unpackedQuantity: localUnpacked,
        targetQuantity: localTarget,
        refillThreshold: localRefill,
        targetUnit: localTargetUnit,
        consumeAmount: localConsumeAmount,
      }
      const next = toNonConsumableQuantities(snapshot, {
        targetUnit: localTargetUnit,
        ...amountProp,
      })
      setBeforeNotConsumable(snapshot)
      setLocalUnpacked(next.unpackedQuantity)
      setLocalTarget(next.targetQuantity)
      setLocalRefill(next.refillThreshold)
      if (localTargetUnit === 'measurement') {
        const scale = scaleTo(false)
        if (scale) setConsumeAmountNumber(scale(localConsumeAmount))
        setLocalTargetUnit('package')
      }
    } else if (beforeNotConsumable) {
      setLocalUnpacked(beforeNotConsumable.unpackedQuantity)
      setLocalTarget(beforeNotConsumable.targetQuantity)
      setLocalRefill(beforeNotConsumable.refillThreshold)
      setLocalTargetUnit(beforeNotConsumable.targetUnit)
      setConsumeAmountNumber(beforeNotConsumable.consumeAmount)
      setBeforeNotConsumable(null)
    }
    setLocalConsumable(checked)
  }

  // Guard on `> 0`, not on nullish: `?? 1` does not fire for a stored 0, which
  // left `step` at 0 and made both +/− a no-op and `step="0"` invalid HTML.
  // Matches cooking.tsx and the recipe items tab.
  //
  // A stepper falls back to 1 where ItemForm deliberately does the opposite
  // (`quantityStep` → `step="any"`, no rounding, see ItemForm.tsx). That is not
  // an inconsistency to unify: a +/− increment must be non-zero to be usable at
  // all, so it needs *some* unit; a free-text number field can simply accept
  // whatever the user types and leave the unset consume amount visible as the
  // unconfigured setting it is.
  //
  // After a unit change in this dialog the stored consume amount is in the
  // old unit, so the steppers use the converted one (decision Q7).
  const stepBase = unitChanged ? localConsumeAmount : item.consumeAmount
  const step = stepBase > 0 ? stepBase : 1

  // Labels — matches item info tab format exactly. They read the LOCAL
  // package unit, so a new one shows before Update (decision 4). It is the
  // unit shown in the app language; with no package unit, the translated
  // default ("pack" / 包; catalog names, D.5).
  const shownLocalPackageUnit = unit(localPackageUnitNames)
  const packedUnit = shownLocalPackageUnit || defaultPackageUnit
  // A non-consumable item counts whole pieces in the package unit, so its
  // target and refill threshold are in the package unit too, whatever the
  // measurement settings say (owner decision 2026-11-26).
  const unpackedUnit =
    consumable && localTargetUnit === 'measurement'
      ? shownMeasurementUnit || packedUnit
      : packedUnit
  // A non-consumable item has ONE stock field, "Amount", in whole pieces. It
  // edits `packedQuantity`; `unpackedQuantity` is saved as 0.
  const packedAriaLabel = t(
    consumable
      ? 'pantry.quickUpdate.packedField'
      : 'pantry.quickUpdate.amountField',
    { unit: packedUnit },
  )
  const unpackedAriaLabel = t('pantry.quickUpdate.unpackedField', {
    unit: unpackedUnit,
  })
  // Target and refill are stored in the item's TRACKING unit — the same unit
  // the unpacked row uses, not the package unit.
  const targetAriaLabel = t('pantry.quickUpdate.targetField', {
    unit: unpackedUnit,
  })
  const refillAriaLabel = t('pantry.quickUpdate.refillField', {
    unit: unpackedUnit,
  })

  // Stock-settings steps mirror ItemForm's `step` values for the same two
  // fields: the target counts whole packages in package mode
  // (`targetUnit === 'package' ? 1 : quantityStep`), while the refill threshold
  // always moves by the consume amount. Only the fallback differs — see the
  // `step` comment above.
  //
  // A non-consumable item: both are whole pieces, so both step by 1 and a
  // typed fraction is rounded up, the same rule as `getPieceCounts`.
  const targetStep = !consumable || localTargetUnit === 'package' ? 1 : step
  const refillStep = consumable ? step : 1
  const normalizeTarget = (value: number) =>
    !consumable
      ? Math.ceil(value)
      : localTargetUnit === 'package'
        ? value
        : roundToStep(value, step)
  const normalizeRefill = (value: number) =>
    consumable ? roundToStep(value, step) : Math.ceil(value)
  const normalizePacked = (value: number) =>
    consumable ? value : Math.floor(value)

  // The item as the pack, unpack and fill rules see it: the LOCAL unit and
  // package size (decision Q7).
  const liveItem = {
    targetUnit: localTargetUnit,
    consumeAmount: stepBase,
    ...amountProp,
  }

  // Progress display values — every display below reads the LOCAL
  // target/refill, never the stored ones, so the preview follows what has
  // been typed but not yet saved.
  const preview = getStockPreview(
    {
      targetUnit: localTargetUnit,
      ...(shownMeasurementUnit
        ? { measurementUnit: shownMeasurementUnit }
        : {}),
      packageUnit: packedUnit,
      ...amountProp,
      consumeAmount: stepBase,
      consumable,
    },
    {
      packedQuantity: localPacked,
      unpackedQuantity: localUnpacked,
      targetQuantity: localTarget,
      refillThreshold: localRefill,
      // The live switch, so the bar turns grey before Update is pressed.
      isActive: localActive,
    },
  )
  const localDisplayPacked = preview.displayPacked
  const localTotal = preview.current
  const localProgressStatus = preview.status
  const unitLabel = preview.unitLabel
  const quantityLabel = preview.quantityLabel
  const isAtZero = preview.isAtZero
  const isAtFull = preview.isAtFull
  // Fill to Full aims at the target currently in the input, not the stored
  // one — computed separately (not read off `preview`) because `onFill`
  // below needs the destination quantities, not just whether they're reached.
  //
  // A non-consumable item fills to its target in whole pieces, with no opened
  // stock (`preview.target` is already in pieces).
  const fillToFullState = consumable
    ? computeFillToFull({
        ...liveItem,
        targetQuantity: localTarget,
      })
    : { packedQuantity: preview.target, unpackedQuantity: 0 }
  const isUntouched =
    !settingsChanged &&
    localPacked === item.packedQuantity &&
    localUnpacked === item.unpackedQuantity &&
    localTarget === item.targetQuantity &&
    localRefill === item.refillThreshold &&
    localActive === storedActive &&
    localDueDate === itemDueDateString

  // Unpack: open one package → unpacked. Mirrors item info tab exactly.
  // Unpack disabled: mirrors item info tab (packedQuantity < 1)
  const unpackDisabled = localPacked < 1 || locked

  function handleUnpack() {
    const next = computeUnpack(liveItem, {
      packedQuantity: localPacked,
      unpackedQuantity: localUnpacked,
    })
    setLocalPacked(next.packedQuantity)
    setLocalUnpacked(next.unpackedQuantity)
  }

  // Pack: consolidate unpacked → packed. Mirrors item info tab exactly.
  const packDisabled =
    locked ||
    (localTargetUnit === 'package'
      ? localUnpacked < 1
      : localTargetUnit === 'measurement'
        ? !amountNumber || localUnpacked < amountNumber
        : true)

  function handlePack() {
    const next = computePack(liveItem, {
      packedQuantity: localPacked,
      unpackedQuantity: localUnpacked,
    })
    setLocalPacked(next.packedQuantity)
    setLocalUnpacked(next.unpackedQuantity)
  }

  // The stock values the person sees, as the caller takes them.
  function stockValues(): QuickUpdateStockValues {
    return {
      packedQuantity: localPacked,
      // A non-consumable item has no opened stock: always 0, which also
      // clears what an old row still held (owner decision 2026-11-26).
      unpackedQuantity: consumable ? localUnpacked : 0,
      targetQuantity: localTarget,
      refillThreshold: localRefill,
      isActive: localActive,
      // The `dueDate` key is included ONLY when the field is actually
      // rendered (`expirationMode === 'date'`) — see the doc comment on
      // `QuickUpdateDialogProps.onSubmit` above. An item in another mode
      // must submit no `dueDate` key at all, not an undefined one.
      // A non-consumable item hides the field, so it sends no key either.
      // Since 2026-12-04 the mode is the LOCAL one (decision Q9): leaving
      // date mode sends no key, so the stored date is kept.
      ...(consumable && localExpirationMode === 'date'
        ? { dueDate: localDueDate ? new Date(localDueDate) : undefined }
        : {}),
    }
  }

  // A second press while the lock runs is refused: `lock.run` answers at
  // once and runs nothing. The save never rejects: a failure is caught here.
  function save(
    stock: QuickUpdateStockValues,
    settings?: QuickUpdateSettingsChange,
  ) {
    return lock.run(async () => {
      setSaveFailed(false)
      try {
        if (settings) {
          await onSubmit(stock, settings)
        } else {
          await onSubmit(stock)
        }
        // onClose() is called by the parent on success — don't call it here
      } catch {
        // Keep the dialog open and say why. Until 2026-11-19 this showed
        // nothing, so the dialog looked frozen
        // (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
        setSaveFailed(true)
      } finally {
        // The confirm closes after the save, whether it worked or not.
        // After a failure the settings may already be saved (the unit
        // switch went through, the stock write failed), so a confirm left
        // open would ask about a change that is no longer pending. The next
        // Update compares with the stored row again and builds a NEW plan
        // (plan decision 6).
        setConfirm(null)
      }
    })
  }

  async function handleSubmit() {
    if (!settingsChanged) {
      await save(stockValues())
      return
    }
    // Update is the guard against a setting that cannot be saved (an invalid
    // consume amount, a plan not read yet). Apply is reached only through
    // here, so it needs no check of its own.
    if (settingsBlocked) return
    // The plan is built now, from the values the person sees (through
    // `planSettings`), and kept while the confirm is open. Never in an
    // effect: in cloud `settingsAccess.plan` is a new function on every
    // render.
    const plan = settingsAccess.plan?.(planSettings)
    if (!plan) return
    setSaveFailed(false)
    setConfirm({
      stock: stockValues(),
      settings: { updates: settingsChanges, plan },
      edits: editsFromPlan(plan),
      fromConsumeAmount: item.consumeAmount,
      // The unit the item is tracked in after the change: the Advanced
      // section and Consumable off can change it (decisions Q3, Q7).
      switchedToUnit: switchedToUnitOf({
        targetUnit: localTargetUnit,
        shownMeasurementUnit,
        shownPackageUnit: shownLocalPackageUnit,
        defaultPackageUnit,
      }),
    })
  }

  // The confirm's table (shelf design C29, C33, C34). The ACTIVE location's
  // row is set by the numbers typed in this dialog: the second write of
  // `useQuickUpdateSave` writes them. So the row shows those numbers as
  // text, and they are also what the first write sends for it. After a unit
  // switch these numbers follow the FINAL unit and package size
  // (`followUnit`, decision Q15), so they are in the same scale as every
  // other location's row. A location
  // the person may not write is read-only, and Apply is off.
  const activeLocationId = item.locationId
  const activeRowAfter: TrackedQuantities | null = confirm
    ? {
        unpackedQuantity: confirm.stock.unpackedQuantity,
        targetQuantity: confirm.stock.targetQuantity,
        refillThreshold: confirm.stock.refillThreshold,
      }
    : null
  const {
    lockedLocationIds,
    lockedReason,
    errors: editErrors,
    blocked: applyBlocked,
  } = confirm
    ? conversionEditState(
        confirm.settings.plan,
        confirm.edits,
        settingsAccess.canEditLocation,
        {
          readOnlyLocationIds: activeLocationId ? [activeLocationId] : [],
          locationRoles: settingsAccess.locationRoles,
        },
      )
    : {
        lockedLocationIds: [],
        lockedReason: null,
        errors: {},
        blocked: false,
      }

  function handleApply() {
    if (!confirm || applyBlocked) return
    const stockConversions = conversionsWithEdits(
      confirm.settings.plan,
      confirm.edits,
    ).map((conversion) =>
      conversion.locationId === activeLocationId && activeRowAfter
        ? { ...conversion, after: activeRowAfter }
        : conversion,
    )
    void save(confirm.stock, { ...confirm.settings, stockConversions })
  }

  return (
    <FormLockProvider lock={lock}>
      {/* While locked, `DialogContent` refuses Escape and a click outside,
          and the close button is off. The guard here is a second check. */}
      <Dialog
        open={isOpen}
        onOpenChange={(open) => !open && !locked && onClose()}
      >
        {/* A phone (decision Q1): the dialog is never taller than the
          screen, the body scrolls, and the footer stays outside the scroll
          area, so Cancel and Update are always on screen. The same layout
          as Add Item; no viewport unit (`lib/pageHeightRule.test.ts`). */}
        <DialogContent className="flex flex-col max-h-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>
              {t('pantry.quickUpdate.title')}{' '}
              <span className="capitalize">{displayName(item)}</span>
            </DialogTitle>
          </DialogHeader>

          {/* Enter in a field presses Update (design guide, *Patterns ›
            Forms*, *Enter submits the form*). The confirm below is not
            reached by Enter from a field: it is its own step. */}
          <DialogMain
            className="m-0 px-4 py-3 overflow-y-auto min-h-0 flex-1"
            onKeyDown={pressOnEnter(updateButtonRef)}
          >
            {/* The stock numbers and Active here are kept per location, so
              their heading names the location (owner request 2026-12-06).
              The same look as the folding triggers below it (they use
              `sectionHeadingClassName`), with no chevron because it does not
              fold. The first heading of the dialog, so no line above it. An
              `h3`, like the triggers (Radix's accordion header). */}
            {places && places.length > 1 && (
              <>
                <SectionHeading lineAbove={false} className="pb-2">
                  {t('pantry.subLocations.places')}
                </SectionHeading>
                <div className="flex flex-col gap-1 pb-3">
                  {places.map((place) => {
                    const picked = place.locationId === item.locationId
                    return (
                      <button
                        key={place.locationId}
                        type="button"
                        aria-pressed={picked}
                        disabled={locked}
                        onClick={() =>
                          !picked && onSelectPlace?.(place.locationId)
                        }
                        className={cn(
                          'block w-full rounded-md border px-3 py-2 text-left',
                          picked
                            ? 'border-importance-primary-background bg-background-surface'
                            : 'border-accessory-default',
                        )}
                      >
                        <ItemStockSummary
                          item={place.item}
                          nameAs="span"
                          // A location path: never `capitalize`
                          name={
                            <span className="normal-case">{place.label}</span>
                          }
                        />
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            <SectionHeading
              lineAbove={!!places && places.length > 1}
              className="pb-2"
            >
              {t('common.headingAtLocation', {
                location: settingsAccess.locationName,
              })}
            </SectionHeading>
            <StockNumberGrid>
              {/* ONE grid for the whole body, the progress bar included. The
                label column and the stepper column have to line up above AND
                below the bar, and two adjacent grids size their columns
                independently — so the bar joins this grid as a `col-span-3`
                row instead of sitting outside it as a sibling. Column 3
                carries Unpack on row 1, Pack on row 2, the "Expires on" hint
                on row 3, nothing on the Active here row, and the two muted
                stock-setting hints on the Target and Refill rows. The Active
                here hint has its own row across columns 2-3.

                Row order (designer ruling, 2026-09-22; Active here added
                2026-11-27 as the first stock setting): Packed and Unpacked
                are the values edited most often, so they lead, and "Expires
                on" is per-location state updated at the same time. Target and
                Refill below configure the bar — `getStockPreview`
                (`lib/quantityUtils.ts`) passes `targetQuantity` through as the
                bar's `target` (its denominator) and derives the colour from
                `refillThreshold` via `getStockStatus` — so they follow it
                rather than precede it. `ItemForm`'s Stock tab uses the same
                order on purpose. Reasoning:
                `docs/features/pantry/2026-08-27-brainstorming-quick-update-stock-settings.md`
                (addendum 2026-09-22). */}
              {/* Packed row — label format matches item info tab. For a
                non-consumable item it is the one "Amount" row, in whole
                pieces of the package unit. */}
              <StockNumberRow
                label={
                  <>
                    {consumable
                      ? t('pantry.quickUpdate.packedLabel')
                      : t('pantry.quickUpdate.amountLabel')}{' '}
                    <span className="text-xs font-normal">({packedUnit})</span>
                  </>
                }
                control={
                  <QuantityStepper
                    value={localPacked}
                    onStep={setLocalPacked}
                    step={1}
                    decreaseLabel={
                      consumable
                        ? t('pantry.quickUpdate.decreasePacked')
                        : t('pantry.quickUpdate.decreaseAmount')
                    }
                    increaseLabel={
                      consumable
                        ? t('pantry.quickUpdate.increasePacked')
                        : t('pantry.quickUpdate.increaseAmount')
                    }
                    inputProps={{
                      'aria-label': packedAriaLabel,
                      value: localPacked,
                      onChange: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setLocalPacked(Number.isNaN(parsed) ? 0 : parsed)
                      },
                      onBlur: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setLocalPacked(
                          Math.max(
                            0,
                            Number.isNaN(parsed) ? 0 : normalizePacked(parsed),
                          ),
                        )
                      },
                    }}
                  />
                }
                // Disabled condition mirrors item info tab: packedQuantity < 1.
                // A non-consumable item has no opened packs, so no Unpack; the
                // row's empty end cell keeps the grid's three columns.
                end={
                  consumable ? (
                    <Button
                      type="button"
                      variant="neutral-outline"
                      size="sm"
                      disabled={unpackDisabled}
                      onClick={handleUnpack}
                      icon={<PackageOpen />}
                    >
                      {t('pantry.quickUpdate.unpack')}
                    </Button>
                  ) : undefined
                }
              />

              {/* Unpacked row — label format matches item info tab. Hidden for
                a non-consumable item, like the Stock tab. A fragment, so the
                three cells stay in the grid's columns. */}
              {consumable && (
                <StockNumberRow
                  label={
                    <>
                      {t('pantry.quickUpdate.unpackedLabel')}{' '}
                      <span className="text-xs font-normal">
                        ({unpackedUnit})
                      </span>
                    </>
                  }
                  control={
                    <QuantityStepper
                      value={localUnpacked}
                      onStep={setLocalUnpacked}
                      step={step}
                      round={(n) => roundToStep(n, step)}
                      decreaseLabel={t('pantry.quickUpdate.decreaseUnpacked')}
                      increaseLabel={t('pantry.quickUpdate.increaseUnpacked')}
                      inputProps={{
                        step,
                        'aria-label': unpackedAriaLabel,
                        value: localUnpacked,
                        onChange: (e) => {
                          const parsed = Number.parseFloat(e.target.value)
                          setLocalUnpacked(
                            Number.isNaN(parsed)
                              ? 0
                              : roundToStep(parsed, step),
                          )
                        },
                        onBlur: (e) => {
                          const parsed = Number.parseFloat(e.target.value)
                          setLocalUnpacked(
                            Math.max(
                              0,
                              Number.isNaN(parsed)
                                ? 0
                                : roundToStep(parsed, step),
                            ),
                          )
                        },
                      }}
                    />
                  }
                  // Disabled condition mirrors item info tab exactly
                  end={
                    <Button
                      type="button"
                      variant="neutral-outline"
                      size="sm"
                      disabled={packDisabled}
                      onClick={handlePack}
                      icon={<Package />}
                    >
                      {t('pantry.quickUpdate.pack')}
                    </Button>
                  }
                />
              )}

              {/* Expires on row — the due date is the one expiration field
                that is genuinely per-location — "when THIS one expires".
                The mode that gates it is global. The LOCAL mode gates it:
                since 2026-12-04 the Advanced section can change the mode
                (decision Q9), and the row follows before Update. Mirrors the
                same block in
                ItemForm's Stock tab. Joins the same grid as every other
                row (a fragment, not a wrapping element, so the three cells
                land in their own grid columns rather than as one item) so
                its label/hint line up with Packed and Unpacked above it and
                with Target/Refill below the progress bar. */}
              {consumable && localExpirationMode === 'date' && (
                <StockNumberRow
                  label={t('common.expiresOn')}
                  labelFor="quickUpdateDueDate"
                  control={
                    <Input
                      id="quickUpdateDueDate"
                      type="date"
                      value={localDueDate}
                      onChange={(e) => setLocalDueDate(e.target.value)}
                    />
                  }
                  end={
                    <span className="text-xs text-foreground-muted">
                      {t('common.expiresOnHint', {
                        location: settingsAccess.locationName,
                      })}
                    </span>
                  }
                />
              )}

              {/* Progress bar + clear/fill actions. `my-2` on the spanning row
                restores the 16px this row had as a `space-y-4` sibling: the
                grid contributes 8px of `gap-2` and the margin adds the other
                8px (grid-item margins add to the gap, they do not collapse). */}
              <div className="col-span-3 my-2">
                <StockProgressRow
                  quantityLabel={quantityLabel}
                  unitLabel={unitLabel}
                  current={localTotal}
                  // In the bar's unit: whole pieces for a non-consumable item.
                  target={preview.target}
                  status={localProgressStatus}
                  // Squares for a non-consumable item, like its pantry card.
                  consumable={consumable}
                  targetUnit={localTargetUnit}
                  packed={localDisplayPacked}
                  unpacked={localUnpacked}
                  {...(shownMeasurementUnit
                    ? { measurementUnit: shownMeasurementUnit }
                    : {})}
                  {...amountProp}
                  // From the live stepper value, not item.refillThreshold, so
                  // the tick moves before Update is pressed (whole pieces for a
                  // non-consumable item).
                  refillThreshold={preview.refillThreshold}
                  onClear={() => {
                    setLocalPacked(0)
                    setLocalUnpacked(0)
                  }}
                  onFill={() => {
                    setLocalPacked(fillToFullState.packedQuantity)
                    setLocalUnpacked(fillToFullState.unpackedQuantity)
                  }}
                  clearDisabled={locked || isAtZero}
                  fillDisabled={locked || isAtFull}
                  clearLabel={t('common.clear')}
                  fillLabel={t('common.fillToFull')}
                />
              </div>

              {/* Stock settings — the same per-location target/refill pair the
                item form owns, editable here so a low-stock warning can be
                tuned from the pantry list. */}
              {/* Target row */}
              <StockNumberRow
                label={
                  <>
                    {t('pantry.quickUpdate.targetLabel')}{' '}
                    <span className="text-xs font-normal">
                      ({unpackedUnit})
                    </span>
                  </>
                }
                control={
                  <QuantityStepper
                    value={localTarget}
                    onStep={setLocalTarget}
                    step={targetStep}
                    round={normalizeTarget}
                    decreaseLabel={t('pantry.quickUpdate.decreaseTarget')}
                    increaseLabel={t('pantry.quickUpdate.increaseTarget')}
                    inputProps={{
                      step: targetStep,
                      'aria-label': targetAriaLabel,
                      value: localTarget,
                      onChange: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setLocalTarget(
                          Number.isNaN(parsed) ? 0 : normalizeTarget(parsed),
                        )
                      },
                      onBlur: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setLocalTarget(
                          Math.max(
                            0,
                            Number.isNaN(parsed) ? 0 : normalizeTarget(parsed),
                          ),
                        )
                      },
                    }}
                  />
                }
                end={
                  <span className="text-xs text-foreground-muted">
                    {t('pantry.quickUpdate.targetHint')}
                  </span>
                }
              />

              {/* Refill row */}
              <StockNumberRow
                label={
                  <>
                    {t('pantry.quickUpdate.refillLabel')}{' '}
                    <span className="text-xs font-normal">
                      ({unpackedUnit})
                    </span>
                  </>
                }
                control={
                  <QuantityStepper
                    value={localRefill}
                    onStep={setLocalRefill}
                    step={refillStep}
                    round={normalizeRefill}
                    decreaseLabel={t('pantry.quickUpdate.decreaseRefill')}
                    increaseLabel={t('pantry.quickUpdate.increaseRefill')}
                    inputProps={{
                      step: refillStep,
                      'aria-label': refillAriaLabel,
                      value: localRefill,
                      onChange: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setLocalRefill(
                          Number.isNaN(parsed) ? 0 : normalizeRefill(parsed),
                        )
                      },
                      onBlur: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setLocalRefill(
                          Math.max(
                            0,
                            Number.isNaN(parsed) ? 0 : normalizeRefill(parsed),
                          ),
                        )
                      },
                    }}
                  />
                }
                end={
                  <span className="text-xs text-foreground-muted">
                    {t('pantry.quickUpdate.refillHint')}
                  </span>
                }
              />
            </StockNumberGrid>

            {/* Active here (owner requests 2026-12-04, decision Q2): the
              same switch as on the item Stock tab (`ActiveHereSwitch`),
              below Refill and outside the grid, with no description. Off
              makes the item inactive at this location; Target and Refill
              keep their values (owner answer 2 of 2026-11-27). */}
            <ActiveHereSwitch
              id="quickUpdateIsActive"
              locationName={settingsAccess.locationName}
              checked={localActive}
              onCheckedChange={setLocalActive}
              className="mt-4"
            />
            {moveAction?.(
              locked || !isUntouched
                ? {
                    disabled: true,
                    ...(locked
                      ? {}
                      : { disabledHint: t('items.moveStock.saveFirst') }),
                  }
                : { disabled: false },
            )}

            {/* Stock settings — the nine settings every location shares
              (plan decision 8; the Advanced six since decision Q6). The
              dialog's ONE fold (since 2026-12-06; Advanced was a second,
              nested fold before). Closed each time the dialog opens: no
              `defaultValue`, and Radix unmounts closed content, so their
              field ids do not exist until it is opened. */}
            {/* The space above the folding heading goes on the Accordion,
              not on the trigger (`SECTION_SPACE_ABOVE`). */}
            <Accordion
              type="single"
              collapsible
              className={SECTION_SPACE_ABOVE}
            >
              <AccordionItem value="settings" className="border-b-0">
                <AccordionTrigger
                  className={cn(
                    'pb-2',
                    sectionHeadingClassName({ spaceAbove: false }),
                  )}
                >
                  {/* The heading says the scope (owner request 2026-12-06):
                    the settings apply to every location. Same key as the
                    bulk edit headings. */}
                  {t('common.headingEveryLocation', {
                    heading: t('pantry.quickUpdate.settings.toggle'),
                  })}
                </AccordionTrigger>
                <AccordionContent className="space-y-4 pt-2">
                  {settingsAccess.showReadOnlyNote && (
                    <ReadOnlyNote
                      text={t('settings.catalogReadOnlyItem')}
                      className="px-0 py-0"
                    />
                  )}
                  {settingsAccess.readsFailed && (
                    <p className="text-sm text-status-error-foreground">
                      {t('items.detail.readsFailed')}
                    </p>
                  )}
                  <StockSettingsFields
                    ids={{
                      consumable: 'quickUpdateConsumable',
                      packageUnit: 'quickUpdatePackageUnit',
                      consumeAmount: 'quickUpdateConsumeAmount',
                    }}
                    consumable={localConsumable}
                    onConsumableChange={handleConsumableChange}
                    // The whole map: the field edits one language, a unit
                    // suggestion sets both (catalog names, plan task F.3)
                    packageUnitNames={localPackageUnitNames}
                    onPackageUnitNamesChange={setLocalPackageUnitNames}
                    consumeAmount={localConsumeAmount}
                    // The LOCAL unit and package size, so the step follows
                    // the Advanced section before Update (decision Q7; until
                    // 2026-12-04 the stored ones, decision 1c).
                    consumeAmountStep={consumeAmountStep({
                      targetUnit: localTargetUnit,
                      amountPerPackage: localAmountPerPackage,
                    })}
                    onConsumeAmountStep={setConsumeAmountNumber}
                    consumeAmountInputProps={{
                      value: consumeAmountText,
                      onChange: (e) => {
                        const raw = e.target.value
                        const parsed = Number(raw)
                        const isNumber =
                          raw.trim() !== '' && Number.isFinite(parsed)
                        // '', '-' and '.' are not numbers yet: keep the text
                        // on screen and leave the number where it was.
                        setConsumeDraft({
                          text: raw,
                          value: isNumber ? parsed : localConsumeAmount,
                        })
                        if (isNumber) setLocalConsumeAmount(parsed)
                      },
                      // Leaving the field settles the text: a number stays, and
                      // anything else becomes 0, which shows the error. So in a
                      // real browser `+` on an emptied field steps from 0 (the
                      // click blurs the field first), the same as the Info tab.
                      onBlur: () => {
                        setConsumeDraft(null)
                        setLocalConsumeAmount(
                          Number.isNaN(typedConsumeAmount)
                            ? 0
                            : typedConsumeAmount,
                        )
                      },
                    }}
                    consumeAmountUnit={
                      // Shown in the app language. With no unit: the
                      // translated default, never `UnitInline`'s 'pack'.
                      localTargetUnit === 'measurement'
                        ? shownMeasurementUnit || packedUnit
                        : packedUnit
                    }
                    consumeAmountError={
                      consumeAmountInvalid
                        ? t('validation.positiveNumber')
                        : undefined
                    }
                    readOnly={!settingsAccess.canEdit || locked}
                    size="sm"
                  />

                  {/* Advanced Stock Settings (owner request 2026-12-04,
                    decision Q6): the Info tab's block. Only while Consumable
                    is on, as on the Info tab. Since 2026-12-06 (owner
                    request) it does not fold: "Stock settings" is the one
                    fold, so opening it shows these fields too, and closing
                    it hides them. Its heading is a plain `SectionHeading`
                    with the line above it. Its `mt-6` and the 16px gap of
                    this `space-y-4` block collapse, so the space above the
                    line is 24px, the same as before. */}
                  {consumable && (
                    <>
                      <SectionHeading>
                        {t('common.headingEveryLocation', {
                          heading: t('items.form.advancedStockSettingsHeading'),
                        })}
                      </SectionHeading>
                      <MeasurementFields
                        ids={{
                          targetUnit: 'quickUpdateTargetUnit',
                          measurementUnit: 'quickUpdateMeasurementUnit',
                          amountPerPackage: 'quickUpdateAmountPerPackage',
                        }}
                        targetUnit={localTargetUnit}
                        onTargetUnitChange={handleTargetUnitChange}
                        measurementUnitNames={localMeasurementUnitNames}
                        onMeasurementUnitNamesChange={
                          handleMeasurementUnitNamesChange
                        }
                        amountPerPackage={localAmountPerPackage}
                        onAmountPerPackageChange={handleAmountPerPackageChange}
                        measurementUnitError={measurementUnitError}
                        amountPerPackageError={amountPerPackageError}
                        readOnly={!settingsAccess.canEdit || locked}
                      />
                      <ExpirationFields
                        ids={{
                          expirationMode: 'quickUpdateExpirationMode',
                          estimatedDueDays: 'quickUpdateDueDays',
                          expirationThreshold: 'quickUpdateThreshold',
                        }}
                        expirationMode={localExpirationMode}
                        onExpirationModeChange={setLocalExpirationMode}
                        estimatedDueDays={localDueDays}
                        onEstimatedDueDaysChange={setLocalDueDays}
                        expirationThreshold={localThreshold}
                        onExpirationThresholdChange={setLocalThreshold}
                        readOnly={!settingsAccess.canEdit || locked}
                      />
                    </>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            {saveFailed && (
              <p
                role="alert"
                className="mt-4 text-sm text-status-error-foreground"
              >
                {t('common.saveFailed')}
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
              disabled={locked || isUntouched || settingsBlocked}
              onClick={handleSubmit}
            >
              {t('pantry.quickUpdate.submit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* The confirm (plan task Q.7, owner decision 3): the settings are
        shared by every location, so the person agrees to that first. When
        the change also rewrites recipes or other locations' numbers, the
        same lines and tables as the Info tab's dialog show what. */}
      <AlertDialog
        open={isOpen && confirm !== null}
        onOpenChange={(open) => {
          if (!open && !locked) setConfirm(null)
        }}
      >
        <AlertDialogContent
          onEscapeKeyDown={(e) => {
            if (locked) e.preventDefault()
          }}
          onCloseAutoFocus={(e) => {
            // After a successful save the parent closes both dialogs, and
            // Update is gone: then Radix's own close focus runs.
            if (!updateButtonRef.current?.isConnected) return
            e.preventDefault()
            updateButtonRef.current.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('pantry.quickUpdate.settings.confirmTitle')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          {/* ONE description element (Radix points aria-describedby at it):
            the confirm sentence, then the change lines. The lines start
            with no top margin of their own, so their block gets `mt-2`. */}
          {/* A `div` (`asChild`), not Radix's `p`: the field groups hold a
            heading and a `ul`, which a `p` may not hold. */}
          <AlertDialogDescription asChild>
            <div>
              <span className="block">
                {settingsAccess.scope === 'household'
                  ? t('pantry.quickUpdate.settings.confirmCloud')
                  : t('pantry.quickUpdate.settings.confirmLocal')}
              </span>
              {/* The changed fields, under the heading of their form section
              (owner request 6 of 2026-12-04, decision Q14). A group with no
              changed field is left out. Each group is an `h3` and a `ul`,
              so a screen reader reads the section name, then the list. */}
              {confirm &&
                changedSettingGroups(confirm.settings.updates).map(
                  (group, index) => {
                    const headingId = `${groupIdBase}-${index}`
                    return (
                      <div key={group.headingKey} className="mt-2">
                        {/* The same scope words and look as the section
                          headings (owner request 2026-12-06). The confirm
                          sentence comes first, so every group has a line. */}
                        <SectionHeading
                          id={headingId}
                          className="text-foreground"
                        >
                          {t('common.headingEveryLocation', {
                            heading: t(group.headingKey),
                          })}
                        </SectionHeading>
                        <ul className="list-disc pl-5">
                          {group.fieldKeys.map((fieldKey) => (
                            <li key={fieldKey}>{t(fieldKey)}</li>
                          ))}
                        </ul>
                      </div>
                    )
                  },
                )}
              {confirm && planRewritesMore(confirm.settings.plan) && (
                <span className="mt-2 block">
                  <ItemSettingsChangeLines
                    plan={confirm.settings.plan}
                    fromConsumeAmount={confirm.fromConsumeAmount}
                    toConsumeAmount={
                      confirm.settings.updates.consumeAmount ??
                      confirm.fromConsumeAmount
                    }
                    switchedToUnit={confirm.switchedToUnit}
                  />
                </span>
              )}
            </div>
          </AlertDialogDescription>

          {confirm && (
            <ItemSettingsChangeTables
              plan={confirm.settings.plan}
              edits={confirm.edits}
              onEditsChange={(edits) =>
                setConfirm((current) =>
                  current ? { ...current, edits } : current,
                )
              }
              errors={editErrors}
              lockedLocationIds={lockedLocationIds}
              {...(lockedReason
                ? { lockedNoteKey: CONVERSION_LOCK_NOTE_KEY[lockedReason] }
                : {})}
              {...(activeLocationId && activeRowAfter
                ? {
                    readOnlyRows: [
                      {
                        locationId: activeLocationId,
                        after: activeRowAfter,
                        note: t('pantry.quickUpdate.settings.activeRowNote'),
                      },
                    ],
                  }
                : {})}
            />
          )}

          <AlertDialogFooter>
            {/* The only AlertDialogCancel, so Radix focuses it when the
              confirm opens: Enter right away cancels, never applies. */}
            <AlertDialogCancel disabled={locked}>
              {t('common.cancel')}
            </AlertDialogCancel>
            {/* A plain Button, not AlertDialogAction: an action closes the
              confirm on click, before the save ends, so there would be no
              spinner and Cancel would stay on. */}
            <Button
              isLoading={locked}
              disabled={locked || applyBlocked}
              onClick={handleApply}
            >
              {t('pantry.quickUpdate.settings.apply')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FormLockProvider>
  )
}
