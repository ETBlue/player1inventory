import { Check, Package, PackageOpen } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ActiveHereSwitch } from '@/components/item/ActiveHereSwitch'
import { ExpirationFields } from '@/components/item/ExpirationFields'
import { MeasurementFields } from '@/components/item/MeasurementFields'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import { StockProgressRow } from '@/components/item/StockProgressRow'
import { StockSettingsFields } from '@/components/item/StockSettingsFields'
import {
  DescriptionField,
  descriptionTooLong,
} from '@/components/shared/DescriptionField'
import {
  type FormLock,
  FormLockProvider,
  useFormLock,
} from '@/components/shared/FormLock'
import { LinksField } from '@/components/shared/LinksField'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { UnitInline } from '@/components/shared/UnitInline'
import { useTemplateSuggestions } from '@/components/template/TemplateSuggestions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAppLanguage, useUnitName } from '@/hooks/useDisplayName'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import {
  type ConsumeValue,
  type FillField,
  type FillMemory,
  rememberFill,
  templateFill,
  wasText,
} from '@/lib/applyTemplate'
import { consumeAmountStep, unitToggleScale } from '@/lib/itemSettingsChange'
import { linksHaveError, sameLinks } from '@/lib/linkField'
import type { MissingNameField } from '@/lib/missingNames'
import { hasAnyName, sameNames } from '@/lib/nameField'
import type { NameProposal, RowNameProposals } from '@/lib/nameProposals'
import {
  computeFillToFull,
  computePack,
  computeUnpack,
  getStockPreview,
  roundToStep,
} from '@/lib/quantityUtils'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import type {
  ExpirationMode,
  Link,
  LocalizedNames,
  NameLanguage,
} from '@/types'
import { NAME_LANGUAGES, normaliseNames } from '@/types'

// The form always holds every value — both sections read from them (the
// per-location quantity labels need the global units, for instance) — but each
// section only RENDERS its own half.
export type ItemFormValues = {
  // Per-location stock STATE (rendered by the 'stock' section)
  packedQuantity: number
  unpackedQuantity: number
  targetQuantity: number
  refillThreshold: number
  // The "Active here" switch of THIS location. Off makes the item inactive
  // here; the target and refill keep their values (owner answer 2).
  isActive: boolean
  dueDate: string
  // Item identity (rendered by the 'info' section). The name and the two
  // units are MAPS, one value per language (catalog names, plan task D.5).
  // Each is a `LocalizedNameField`: the app-language input, and the other
  // language in a fold (catalog names, plan tasks F.2 and F.3). The unit
  // fields also suggest units from the built-in table.
  names: LocalizedNames
  // The item's links (catalog templates plan task L2.4). It was the one
  // `wikidataUrl` text until then.
  links: Link[]
  // What the item is (notes design D4, D6). It was `note` until notes PR 6.
  description: string
  // Global stock CONFIGURATION (rendered by the 'info' section since v16)
  packageUnitNames: LocalizedNames
  consumeAmount: number
  targetUnit: 'package' | 'measurement'
  measurementUnitNames: LocalizedNames
  amountPerPackage: string | number
  expirationMode: ExpirationMode
  estimatedDueDays: string | number
  expirationThreshold: string | number
  // `false` for an item that is not used up (cups). Off hides the measurement
  // settings, the opened packs and the expiration settings, and KEEPS their
  // values, so turning it on again shows them as they were.
  consumable: boolean
}

// The five values held as NUMBERS and edited through a `type="number"` input.
// (`amountPerPackage`, `estimatedDueDays` and `expirationThreshold` are
// `string | number` and already keep the user's raw text, so they never had
// this problem.)
type NumericField =
  | 'packedQuantity'
  | 'unpackedQuantity'
  | 'targetQuantity'
  | 'refillThreshold'
  | 'consumeAmount'

// What the user is part-way through typing into one number field: the raw text
// plus the number that text produced, so a value that moves underneath the
// draft (Pack/Unpack, the unit switch, a prop-sync reset) invalidates it.
type NumericDraft = { text: string; value: number }

const DEFAULT_VALUES: ItemFormValues = {
  packedQuantity: 0,
  unpackedQuantity: 0,
  dueDate: '',
  estimatedDueDays: '',
  names: {},
  links: [],
  description: '',
  packageUnitNames: {},
  targetQuantity: 0,
  refillThreshold: 0,
  // A new item opens active (owner question 2).
  isActive: true,
  consumeAmount: 1,
  expirationMode: 'disabled',
  expirationThreshold: '',
  targetUnit: 'package',
  measurementUnitNames: {},
  amountPerPackage: '',
  consumable: true,
}

interface ItemFormProps {
  initialValues?: Partial<ItemFormValues>
  sections?: ('stock' | 'info')[]
  /**
   * Called on submit and NOT awaited. It must not reject: the caller catches
   * a failed save and shows the message (`showSaveError`), because this form
   * has no place for one. Both callers, `routes/items/$id/index.tsx` and
   * `routes/items/$id/stock.tsx`, do. When the save fails the caller does not
   * bump `savedAt`, so the form keeps its values and stays dirty.
   *
   * It may answer whether the save worked (`Promise<boolean>`). The form's
   * own Save ignores the answer; `onSaveControlChange`'s `save` passes it on.
   * Only `false` counts as "failed"; no answer counts as "worked".
   */
  onSubmit: (values: ItemFormValues) => unknown
  onDirtyChange?: (isDirty: boolean) => void
  savedAt?: number
  submitLabel?: string
  isPending?: boolean
  /**
   * `true` keeps Save off, with no spinner and no error text of its own. It
   * joins `isSubmitDisabled`, so it turns off all three Saves: the button in
   * the form, the one in `submitSlot`, and `canSave` of
   * `onSaveControlChange`. The Info tab sets it until the recipes and the
   * stock rows have loaded, because `onSubmit` needs both to decide whether
   * the converted amounts dialog opens (bug 2026-11-26,
   * `docs/features/items/2026-11-26-bug-save-before-recipes-load.md`).
   */
  submitBlocked?: boolean
  /**
   * For a household member on the Info tab (households H5 task F.5). Every
   * info field is `readOnly` (the text can still be selected), the switch
   * and the select are disabled, and there is no submit button. Only the
   * Info tab passes it for a member. Since task F.6 the Stock tab passes it
   * for a location `viewer`: every stock number is `readOnly`, and the
   * steppers, Pack, Unpack, Clear and Fill to Full are disabled.
   */
  readOnly?: boolean
  /**
   * The stock section's location, as stored (the Stock tab's viewed page).
   * The "Active at …" switch and the "Expires on" hint name it. Left out:
   * `common.currentLocation` ("your current location").
   */
  stockLocationName?: string
  /**
   * Where Save goes (owner decision 2026-11-25). Left out: Save is the last
   * row of the form, full width. An element: Save is rendered into it with a
   * React portal, as a `<button type="submit" form={id}>` linked to this form
   * by the HTML `form` attribute, so a click, Enter in a field, the
   * validation and `isPending` work as before. `null`: the element is not
   * there yet (the item page's top bar mounts first), so no Save shows.
   * The item page's Info and Stock tabs pass the top bar's slot.
   */
  submitSlot?: HTMLElement | null
  /**
   * Hands the item page's layout a "save now" for its unsaved-changes dialog
   * (design `docs/global/ui-polish/2026-11-25-unsaved-dialog-save-design.md`).
   * `canSave` is the same rule as the Save button (`isSubmitDisabled`, and not
   * `readOnly`); `save` runs the same `onSubmit` as Save and answers whether
   * it worked. The form gives `null` when it unmounts.
   */
  onSaveControlChange?: RegisterSaveControl
  /**
   * Show the item template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * Off on a read-only form. A pick fills the name and the stock settings
   * as unsaved changes, with "Was: …" under each changed field (template
   * fill form task F.8).
   */
  templateSuggestions?: boolean
  /**
   * The AI and template proposals of the item's EMPTY name and unit
   * languages (catalog templates plan PR M2c). The item Info tab passes
   * `useNameProposals({ kind: 'item', row: item, enabled: canEditCatalog })`.
   * Each empty language field gets a dropdown of them; a pick fills the
   * field as an unsaved change. Left out: no proposals.
   */
  nameProposals?: RowNameProposals | undefined
  /**
   * A proposal was picked in a name or unit field (plan PR M2c). The Info
   * tab passes `useNameProposalFills().onPick`, so Save can send a picked AI
   * suggestion through `applyNames`.
   */
  onNameProposalPick?:
    | ((
        field: MissingNameField,
      ) => (lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
  /**
   * The form lock (design guide, *Patterns › Forms*, *While a save runs*).
   * The page owns it and runs its write through `lock.run`, because only
   * the page knows when the save really starts: the Info tab's Save may
   * first open the converted amounts dialog, and the lock starts only at
   * its Confirm (form lock design, trap T10). The form puts the provider
   * around its fields and its Save (also the portalled one), and Save
   * spins and is off while locked. Left out: the form never locks.
   */
  lock?: FormLock | undefined
}

export function ItemForm({
  initialValues,
  sections = ['info'],
  onSubmit,
  onDirtyChange,
  savedAt,
  submitLabel,
  isPending = false,
  submitBlocked = false,
  readOnly = false,
  stockLocationName,
  submitSlot,
  onSaveControlChange,
  templateSuggestions = false,
  nameProposals,
  onNameProposalPick,
  lock,
}: ItemFormProps) {
  const { t } = useTranslation()
  // A form with no lock from the page gets one that never runs
  const ownLock = useFormLock()
  const formLock = lock ?? ownLock
  const stockLocation = stockLocationName || t('common.currentLocation')
  const { unit: unitName, defaultPackageUnit } = useUnitName()
  const language = useAppLanguage()
  const formId = useId()
  const merged = { ...DEFAULT_VALUES, ...initialValues }

  const [packedQuantity, setPackedQuantity] = useState(merged.packedQuantity)
  const [unpackedQuantity, setUnpackedQuantity] = useState(
    merged.unpackedQuantity,
  )
  const [dueDate, setDueDate] = useState(merged.dueDate)
  const [estimatedDueDays, setEstimatedDueDays] = useState(
    merged.estimatedDueDays,
  )

  const [names, setNames] = useState(merged.names)
  // The fields a template pick set since the last save, with their SAVED
  // values (template fill form task F.8; design T1, T4, T5). Each one shows
  // a "Was: …" line while it differs from the field. Cleared by Save
  // (`savedAt`) and by a form reset.
  const [fillMemory, setFillMemory] = useState<FillMemory>({})
  // The name's Other languages fold: a pick opens it (T12)
  const [nameFoldOpen, setNameFoldOpen] = useState(false)
  const nameSuggestions = useTemplateSuggestions({
    kind: 'item',
    value: names,
    onChange: setNames,
    // `fillFromTemplate` is a function declaration below, so it is ready
    onPick: templateSuggestions ? (e) => fillFromTemplate(e) : undefined,
    enabled: !readOnly,
    proposals: nameProposals?.names,
    textClassName: 'capitalize',
    onProposalPick: onNameProposalPick?.('names'),
  })
  const [links, setLinks] = useState<Link[]>(merged.links)
  const [description, setDescription] = useState(merged.description)
  const [packageUnitNames, setPackageUnitNames] = useState(
    merged.packageUnitNames,
  )
  const [targetQuantity, setTargetQuantity] = useState(merged.targetQuantity)
  const [refillThreshold, setRefillThreshold] = useState(merged.refillThreshold)
  const [isActive, setIsActive] = useState(merged.isActive)
  const [consumeAmount, setConsumeAmount] = useState(merged.consumeAmount)
  const [expirationMode, setExpirationMode] = useState<ExpirationMode>(
    merged.expirationMode,
  )
  const [expirationThreshold, setExpirationThreshold] = useState(
    merged.expirationThreshold,
  )

  const [targetUnit, setTargetUnit] = useState<'package' | 'measurement'>(
    merged.targetUnit,
  )
  const [measurementUnitNames, setMeasurementUnitNames] = useState(
    merged.measurementUnitNames,
  )
  // The units as shown (the app language, else the other one), for the
  // labels and the checks below. `''` when the item has no such unit.
  const packageUnit = unitName(packageUnitNames)
  const measurementUnit = unitName(measurementUnitNames)
  // What a unit label shows when the item has no such unit: the translated
  // default ("pack" / 包). `UnitInline`'s own fallback is the English word.
  const packageUnitLabel = packageUnit || defaultPackageUnit
  const measurementUnitLabel = measurementUnit || defaultPackageUnit
  const [amountPerPackage, setAmountPerPackage] = useState(
    merged.amountPerPackage,
  )
  const [consumable, setConsumable] = useState(merged.consumable)

  // A number input that stores a NUMBER cannot represent what the user is
  // half-way through typing. `Number('') === 0`, so backspacing the last digit
  // of a field showing 0 produced no state change at all — React then
  // force-wrote "0" back into the DOM node and put the caret at the end, which
  // reads as "the field lost focus and swallowed my keystroke". `'2.'` and
  // `'-'` are unrepresentable for the same reason. So each number field keeps
  // the user's raw text here while it is being edited, and the numeric state
  // follows only once that text parses. Nothing else in the form changes: the
  // submitted payload stays numeric.
  const [numericDrafts, setNumericDrafts] = useState<
    Partial<Record<NumericField, NumericDraft>>
  >({})

  const [baseValues, setBaseValues] = useState<ItemFormValues>({ ...merged })

  const currentValuesRef = useRef<ItemFormValues>(merged)

  const currentValues: ItemFormValues = {
    packedQuantity,
    unpackedQuantity,
    dueDate,
    estimatedDueDays,
    names,
    links,
    description,
    packageUnitNames,
    targetQuantity,
    refillThreshold,
    isActive,
    consumeAmount,
    expirationMode,
    expirationThreshold,
    targetUnit,
    measurementUnitNames,
    amountPerPackage,
    consumable,
  }
  currentValuesRef.current = currentValues

  const isDirty =
    packedQuantity !== baseValues.packedQuantity ||
    unpackedQuantity !== baseValues.unpackedQuantity ||
    dueDate !== baseValues.dueDate ||
    estimatedDueDays !== baseValues.estimatedDueDays ||
    // Every language of each map counts (design *Other rules*)
    !sameNames(names, baseValues.names) ||
    !sameLinks(links, baseValues.links) ||
    description !== baseValues.description ||
    !sameNames(packageUnitNames, baseValues.packageUnitNames) ||
    targetQuantity !== baseValues.targetQuantity ||
    refillThreshold !== baseValues.refillThreshold ||
    isActive !== baseValues.isActive ||
    consumeAmount !== baseValues.consumeAmount ||
    expirationMode !== baseValues.expirationMode ||
    expirationThreshold !== baseValues.expirationThreshold ||
    targetUnit !== baseValues.targetUnit ||
    !sameNames(measurementUnitNames, baseValues.measurementUnitNames) ||
    amountPerPackage !== baseValues.amountPerPackage ||
    consumable !== baseValues.consumable

  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty

  const prevIsDirtyRef = useRef<boolean | null>(null)
  useEffect(() => {
    if (isDirty === prevIsDirtyRef.current) return
    prevIsDirtyRef.current = isDirty
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const prevInitialValuesRef = useRef<Partial<ItemFormValues> | undefined>(
    initialValues,
  )
  useEffect(() => {
    if (!initialValues) return
    if (isDirtyRef.current) return
    // Skip if values haven't actually changed (handles unstable object identity from callers)
    const prev = prevInitialValuesRef.current
    prevInitialValuesRef.current = initialValues
    const next = { ...DEFAULT_VALUES, ...initialValues }
    const prevNext = { ...DEFAULT_VALUES, ...prev }
    // The three name maps are new objects on every call, so they are
    // compared by value
    // and so is the links list
    const unchanged = (Object.keys(next) as (keyof ItemFormValues)[]).every(
      (k) =>
        k === 'links'
          ? sameLinks(next.links, prevNext.links)
          : k === 'names' ||
              k === 'packageUnitNames' ||
              k === 'measurementUnitNames'
            ? sameNames(next[k], prevNext[k])
            : next[k] === prevNext[k],
    )
    if (unchanged) return
    setPackedQuantity(next.packedQuantity)
    setUnpackedQuantity(next.unpackedQuantity)
    setDueDate(next.dueDate)
    setEstimatedDueDays(next.estimatedDueDays)
    setNames(next.names)
    setLinks(next.links)
    setDescription(next.description)
    setPackageUnitNames(next.packageUnitNames)
    setTargetQuantity(next.targetQuantity)
    setRefillThreshold(next.refillThreshold)
    setIsActive(next.isActive)
    setConsumeAmount(next.consumeAmount)
    setExpirationMode(next.expirationMode)
    setExpirationThreshold(next.expirationThreshold)
    setTargetUnit(next.targetUnit)
    setMeasurementUnitNames(next.measurementUnitNames)
    setAmountPerPackage(next.amountPerPackage)
    setConsumable(next.consumable)
    setBaseValues({ ...next })
    // A form reset replaces every value, so no in-progress text may survive it.
    setNumericDrafts({})
    // ...and no "Was" line either (T4)
    setFillMemory({})
  }, [initialValues])

  useEffect(() => {
    if (savedAt === undefined) return
    setBaseValues({ ...currentValuesRef.current })
    // Save ends the fill: the "Was" lines go (T4)
    setFillMemory({})
  }, [savedAt])

  // Switching the tracked unit rescales every quantity held in it. Since v16
  // `targetUnit` and `consumeAmount` are global and edited on the Info tab,
  // where the per-location quantities are not rendered and not submitted — so
  // in practice only `consumeAmount` is persisted by this conversion. The
  // quantity conversions stay because the values are still in form state and a
  // section showing both would need them.
  //
  // The rule is `unitToggleScale` (`lib/itemSettingsChange.ts`), shared with
  // the quick edit dialog.
  const handleTargetUnitChange = (checked: boolean) => {
    const scale = unitToggleScale({
      toMeasurement: checked,
      amountPerPackage,
      hasMeasurementUnit: !!measurementUnit,
    })
    if (scale) {
      setUnpackedQuantity((prev) => scale(prev))
      setTargetQuantity((prev) => scale(prev))
      setRefillThreshold((prev) => scale(prev))
      setConsumeAmount((prev) => scale(prev))
    }
    setTargetUnit(checked ? 'measurement' : 'package')
  }

  // Turning Consumable off on an item tracked in a measurement unit also moves
  // it to packages (design, PR 2): a non-consumable counts whole pieces. It
  // is the same change as turning "Track in measurement" off, so the same
  // conversion runs, and on Save the Info tab shows the same converted
  // amounts dialog as a unit change (`applyUnitSwitch`). Turning it on again
  // does NOT move the item back to the measurement unit; the person can do
  // that with the switch, which shows again.
  const handleConsumableChange = (checked: boolean) => {
    if (!checked && targetUnit === 'measurement') handleTargetUnitChange(false)
    setConsumable(checked)
  }

  // `value` / `onChange` / `onBlur` for one number input. Spread it LAST so it
  // owns those three props.
  const numericInputProps = (
    field: NumericField,
    value: number,
    setValue: (next: number) => void,
    // Applied when the field is left, never on a keystroke: rounding a
    // partially typed decimal destroys it (typing "2.5" used to land on 3
    // before the "5" was even pressed).
    normalizeOnBlur?: (n: number) => number,
  ) => {
    const draft = numericDrafts[field]
    // A draft describes exactly one number. If the value moved underneath it,
    // the number wins.
    const text = draft && draft.value === value ? draft.text : String(value)
    return {
      value: text,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const raw = e.target.value
        const parsed = Number(raw)
        const isNumber = raw.trim() !== '' && Number.isFinite(parsed)
        // '', '-' and '.' are not numbers yet: keep the text on screen and
        // leave the numeric state where it was.
        setNumericDrafts((prev) => ({
          ...prev,
          [field]: { text: raw, value: isNumber ? parsed : value },
        }))
        if (isNumber) setValue(parsed)
      },
      onBlur: () => {
        setNumericDrafts((prev) => {
          if (!(field in prev)) return prev
          const next = { ...prev }
          delete next[field]
          return next
        })
        const parsed = Number(text)
        const resolved =
          text.trim() !== '' && Number.isFinite(parsed) ? parsed : 0
        const settled = normalizeOnBlur ? normalizeOnBlur(resolved) : resolved
        if (settled !== value) setValue(settled)
      },
    }
  }

  // The consume amount with its unit, the way "Was: 1 pack" shows it (T8)
  const consumeValue = (v: ItemFormValues): ConsumeValue => ({
    amount: v.consumeAmount,
    targetUnit: v.targetUnit,
    unitNames:
      v.targetUnit === 'measurement'
        ? v.measurementUnitNames
        : v.packageUnitNames,
  })
  // The value of each field a pick can set, in `wasText`'s shapes
  const fillValues = (v: ItemFormValues): Record<FillField, unknown> => ({
    names: v.names,
    packageUnitNames: v.packageUnitNames,
    measurementUnitNames: v.measurementUnitNames,
    amountPerPackage: v.amountPerPackage,
    consumeAmount: consumeValue(v),
  })

  // A template pick (template fill form task F.8, design B5, T6, T9, T11,
  // T28): every field the template sets becomes an unsaved change. The unit
  // group is set as a whole, so a unit the template lacks empties. A
  // non-consumable item gets the names and the package unit only (T9). A new
  // `targetUnit` is the same change as moving "Track in measurement" by
  // hand, so Save runs the same unit switch checks and stock conversion.
  // The consume amount comes in the template's unit, so it is set, not
  // converted. No tags: this form has none (T13).
  function fillFromTemplate(entry: TemplateSuggestion) {
    const fill = templateFill(entry, { consumable })
    const fields: FillField[] = ['names']
    setNames(fill.names)
    if (fill.packageUnitNames) {
      fields.push('packageUnitNames')
      setPackageUnitNames(fill.packageUnitNames)
    }
    if (fill.measurementUnitNames) {
      fields.push('measurementUnitNames')
      setMeasurementUnitNames(fill.measurementUnitNames)
    }
    if (fill.amountPerPackage !== undefined) {
      fields.push('amountPerPackage')
      // `null`: the template has no amount, so the field empties (T28)
      setAmountPerPackage(fill.amountPerPackage ?? '')
    }
    if (fill.consumeAmount !== undefined) {
      fields.push('consumeAmount')
      setConsumeAmount(fill.consumeAmount)
    }
    if (fill.targetUnit !== undefined) setTargetUnit(fill.targetUnit)
    // The old value is the SAVED one, never the search text (T1); a second
    // pick keeps the first old value (T5)
    setFillMemory((m) => rememberFill(m, fields, fillValues(baseValues)))
    // Open the name fold when the other names change (T12)
    const held = normaliseNames(names)
    if (
      NAME_LANGUAGES.some(
        (lang) => lang !== language && fill.names[lang] !== held[lang],
      )
    ) {
      setNameFoldOpen(true)
    }
  }

  // The "Was: …" text of a field, or `undefined` for no line
  const nowValues = fillValues(currentValues)
  const was = (field: FillField): string | undefined => {
    if (!(field in fillMemory)) return undefined
    const text = wasText(field, fillMemory[field], nowValues[field], {
      language,
      createForm: false,
      unitLabel: (unitNames) => unitName(unitNames) || defaultPackageUnit,
    })
    return text === undefined
      ? undefined
      : t('common.templateFill.was', { value: text })
  }

  const showStock = sections.includes('stock')
  const showInfo = sections.includes('info')

  // Required only when the item has no name in ANY language (decision D5):
  // an empty app-language field is fine while the other language has one.
  const nameError = !hasAnyName(names) ? t('items.form.name.error') : undefined
  // A link that is not https://, or the same address twice (catalog
  // templates design 5.2). The field shows the error under the row; Save is
  // off until it is fixed. Until plan PR L2 the one Wikidata URL field took
  // http:// too and never turned Save off.
  const linksError = linksHaveError(links)
  const measurementUnitError =
    targetUnit === 'measurement' && !measurementUnit
      ? t('items.form.measurementUnit.error')
      : undefined
  const amountPerPackageError =
    targetUnit === 'measurement' && !amountPerPackage
      ? t('items.form.amountPerPackage.error')
      : undefined
  const consumeAmountError =
    consumeAmount <= 0 ? t('validation.positiveNumber') : undefined
  // Over 1000 characters (D5). The field shows its own error text.
  const descriptionError = descriptionTooLong(description)

  // `consumeAmount === 0` means "no step size configured" — NOT a step of 1.
  // It is no longer the create default (that reverted to 1 on 2026-08-24), but
  // it is still reachable: a caller may pass an explicit 0, a backup may
  // restore one, and items created while the 0 default was live still carry
  // it. So the honest handling stays. Fabricating the 1 silently rounded
  // an unconfigured item's Unpacked quantity to whole numbers. HTML rejects
  // `step={0}`, so "no step" is spelled `step="any"`: the field accepts what
  // the user typed instead of snapping to a unit they never chose. The Info
  // tab's "Must be greater than 0." error is the signal that it needs setting
  // up; the quantity fields must not pretend it already is.
  const quantityStep: number | 'any' = consumeAmount > 0 ? consumeAmount : 'any'

  // The +/- STEPPER buttons take a different fallback than quantityStep above:
  // a +/- increment must be non-zero to do anything, so an unconfigured
  // consumeAmount falls back to 1 here rather than to "any". This mirrors
  // QuickUpdateDialog's `step` (see its comment) and is a deliberate split,
  // not an inconsistency to unify — quantityStep still drives the <input>
  // element's own `step` attribute and blur rounding below, unchanged; only
  // the QuantityStepper's button clicks and its `round` normalizer take this
  // fallback-to-1 value.
  const stepperStep = consumeAmount > 0 ? consumeAmount : 1
  const normalizeTargetStep = (value: number) =>
    targetUnit === 'package' ? value : roundToStep(value, stepperStep)

  // A non-consumable item (cups) has ONE stock field, "Amount", in whole
  // pieces of the package unit; it edits `packedQuantity`. Its target and
  // refill threshold are whole pieces too, whatever the measurement settings
  // say (owner decision 2026-11-26). So all three step by 1, a typed fraction
  // is rounded (Amount down, target and threshold up, the same rule as
  // `getPieceCounts`), and every label shows the package unit.
  const stockUnit =
    consumable && targetUnit === 'measurement'
      ? measurementUnitLabel
      : packageUnitLabel
  const targetStepValue: number | 'any' =
    !consumable || targetUnit === 'package' ? 1 : quantityStep
  const targetStepperStep =
    !consumable || targetUnit === 'package' ? 1 : stepperStep
  const normalizeTarget = (value: number) =>
    consumable ? normalizeTargetStep(value) : Math.ceil(value)
  const refillStepValue: number | 'any' = consumable ? quantityStep : 1
  const refillStepperStep = consumable ? stepperStep : 1
  const normalizeRefill = (value: number) =>
    consumable ? roundToStep(value, stepperStep) : Math.ceil(value)

  // Progress row preview — mirrors QuickUpdateDialog's live computations
  // exactly (both call `getStockPreview`), but reads ItemForm's own
  // in-progress state instead of a saved PantryItem, so raising/lowering a
  // field updates the preview immediately.
  const preview = getStockPreview(
    {
      targetUnit,
      measurementUnit,
      // Never `''`: an item created with just a name has no package unit, and
      // an empty string rendered a bordered, empty UnitBadge on the Stock tab.
      // The translated default ("pack" / 包) instead, the same as
      // QuickUpdateDialog (catalog names, plan task D.5).
      packageUnit: packageUnit || defaultPackageUnit,
      // `> 0`, not bare truthiness: the raw string '0' is truthy but its
      // coerced number isn't — the caller-side test and getStockPreview's
      // internal test must agree, or a measurement item saved with
      // amountPerPackage 0 sees one behaviour here and another inside.
      ...(Number(amountPerPackage) > 0
        ? { amountPerPackage: Number(amountPerPackage) }
        : {}),
      consumeAmount,
      consumable,
    },
    {
      packedQuantity,
      unpackedQuantity,
      targetQuantity,
      refillThreshold,
      // The live switch, so the bar turns grey before Save.
      isActive,
    },
  )
  const currentStockQuantity = preview.current
  const displayPackedQuantity = preview.displayPacked
  const stockStatus = preview.status
  const progressUnitLabel = preview.unitLabel
  const progressQuantityLabel = preview.quantityLabel
  const isStockAtZero = preview.isAtZero
  const isStockAtFull = preview.isAtFull

  // Fill to Full aims at the target currently in the input, not a saved one —
  // computed separately (not read off `preview`) because the `onFill` handler
  // below needs the destination quantities, not just whether they're reached.
  // A non-consumable item fills to its target in whole pieces, with no opened
  // stock (`preview.target` is already in pieces).
  const fillToFullState = consumable
    ? computeFillToFull({
        targetUnit,
        targetQuantity,
        consumeAmount,
        ...(amountPerPackage
          ? { amountPerPackage: Number(amountPerPackage) }
          : {}),
      })
    : { packedQuantity: preview.target, unpackedQuantity: 0 }

  // Only errors the active sections actually RENDER may block submission. All
  // four validated fields live in the info section, so a sections={['stock']}
  // form (the item detail Stock tab) has no validated field on screen at all —
  // gating its Save on them left the button permanently disabled with no error
  // text and no field to fix it in — for any item carrying consumeAmount 0, and
  // equally for `nameError`, which no default can rule out. Still required
  // after the create default became 1: it closes the hole, not one trigger.
  const hasFieldError =
    showInfo &&
    !!(
      nameError ||
      measurementUnitError ||
      amountPerPackageError ||
      consumeAmountError ||
      descriptionError ||
      linksError
    )
  const isSubmitDisabled =
    hasFieldError ||
    (onDirtyChange !== undefined && !isDirty) ||
    !!isPending ||
    formLock.locked ||
    submitBlocked

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (readOnly || isSubmitDisabled) return
    onSubmit(currentValuesRef.current)
  }

  const canSave = !readOnly && !isSubmitDisabled
  useRegisterSaveControl(onSaveControlChange, canSave, async () => {
    if (!canSave) return false
    try {
      return (await onSubmit(currentValuesRef.current)) !== false
    } catch {
      return false
    }
  })

  return (
    <FormLockProvider lock={formLock}>
      <form
        id={formId}
        onSubmit={handleSubmit}
        className="space-y-4 max-w-2xl mx-auto"
        noValidate
      >
        {showInfo && (
          <div className="space-y-2">
            {/* The app-language name, then the other languages in a fold
              (catalog names, plan task F.2) */}
            <LocalizedNameField
              id="name"
              label={t('common.nameLabel')}
              value={names}
              description={was('names')}
              foldOpen={nameFoldOpen}
              onFoldOpenChange={setNameFoldOpen}
              readOnly={readOnly}
              autoFocus
              inputClassName="capitalize"
              error={nameError}
              // `onChange`, the combobox props and the template list
              {...nameSuggestions}
            />

            {/* The description (notes design D5, D6): over 1000 characters
              shows the error and turns Save off (`descriptionError` below).
              An old note longer than 1000 is kept until the person changes
              something: the same rule, so Save stays off until it is
              shortened. */}
            <DescriptionField
              id="description"
              value={description}
              onChange={setDescription}
              readOnly={readOnly}
              readOnlyHint={false}
            />

            {/* The links (catalog templates plan task L2.4), after the
              description: the source of a name or a nutrient amount. The
              kind is read from each address */}
            <LinksField
              id="links"
              entity="item"
              value={links}
              onChange={setLinks}
              readOnly={readOnly}
            />

            {/* Stock SETTINGS — global to the item. How it is packaged,
              measured, expires and is consumed does not vary by location, so
              it lives on the Info tab; the Stock tab holds only the
              per-location numbers. The heading says so (owner request
              2026-12-06), like the bulk edit and quick edit dialogs. */}
            <SectionHeading as="h2">
              {t('common.headingEveryLocation', {
                heading: t('items.form.stockSettingsHeading'),
              })}
            </SectionHeading>

            <StockSettingsFields
              ids={{
                consumable: 'consumable',
                packageUnit: 'packageUnit',
                consumeAmount: 'consumeAmount',
              }}
              consumable={consumable}
              onConsumableChange={handleConsumableChange}
              // The whole package unit map, in a `LocalizedNameField` with
              // unit suggestions (catalog names, plan task F.3)
              packageUnitNames={packageUnitNames}
              onPackageUnitNamesChange={setPackageUnitNames}
              packageUnitProposals={nameProposals?.packageUnitNames}
              packageUnitProposalPick={onNameProposalPick?.('packageUnitNames')}
              consumeAmount={consumeAmount}
              // From the LIVE form state, so the step follows "Track in
              // measurement" and "Amount per Package" before Save (owner
              // decision P3).
              consumeAmountStep={consumeAmountStep({
                targetUnit,
                amountPerPackage,
              })}
              // A stepped value drops the field's draft by itself: a draft
              // describes one number (see `numericInputProps`).
              onConsumeAmountStep={setConsumeAmount}
              consumeAmountInputProps={numericInputProps(
                'consumeAmount',
                consumeAmount,
                setConsumeAmount,
              )}
              // With no unit: the translated default ("pack" / 包), never
              // `UnitInline`'s hard-coded 'pack' (catalog names, D.5).
              consumeAmountUnit={
                targetUnit === 'measurement'
                  ? measurementUnitLabel
                  : packageUnitLabel
              }
              consumeAmountError={consumeAmountError}
              readOnly={readOnly}
              // The same size as this tab's other steppers.
              size="default"
              // "Was: …" after a template pick (task F.8)
              was={{
                packageUnit: was('packageUnitNames'),
                consumeAmount: was('consumeAmount'),
              }}
            />

            {/* A non-consumable item has no measurement unit, opened packs or
              expiry. The values stay in the form and are saved unchanged. */}
            {consumable && (
              <>
                <SectionHeading as="h2">
                  {t('common.headingEveryLocation', {
                    heading: t('items.form.advancedStockSettingsHeading'),
                  })}
                </SectionHeading>

                <MeasurementFields
                  ids={{
                    targetUnit: 'targetUnit',
                    measurementUnit: 'measurementUnit',
                    amountPerPackage: 'amountPerPackage',
                  }}
                  targetUnit={targetUnit}
                  onTargetUnitChange={handleTargetUnitChange}
                  measurementUnitNames={measurementUnitNames}
                  onMeasurementUnitNamesChange={setMeasurementUnitNames}
                  measurementUnitProposals={nameProposals?.measurementUnitNames}
                  measurementUnitProposalPick={onNameProposalPick?.(
                    'measurementUnitNames',
                  )}
                  amountPerPackage={amountPerPackage}
                  onAmountPerPackageChange={setAmountPerPackage}
                  measurementUnitError={measurementUnitError}
                  amountPerPackageError={amountPerPackageError}
                  readOnly={readOnly}
                  // "Was: …" after a template pick (task F.8)
                  was={{
                    measurementUnit: was('measurementUnitNames'),
                    amountPerPackage: was('amountPerPackage'),
                  }}
                />

                <ExpirationFields
                  ids={{
                    expirationMode: 'expirationMode',
                    estimatedDueDays: 'expirationDueDays',
                    expirationThreshold: 'expirationThreshold',
                  }}
                  expirationMode={expirationMode}
                  onExpirationModeChange={setExpirationMode}
                  estimatedDueDays={estimatedDueDays}
                  onEstimatedDueDaysChange={setEstimatedDueDays}
                  expirationThreshold={expirationThreshold}
                  onExpirationThresholdChange={setExpirationThreshold}
                  readOnly={readOnly}
                />
              </>
            )}
          </div>
        )}

        {showStock && (
          <div className="space-y-2">
            {/* No "At {location}" heading here (owner request 2026-12-06): on
              the Stock tab the location pager right above the form already
              names the location, so the heading said it twice. */}
            {/* Row order (designer ruling, 2026-09-22): Packed → Unpacked →
              Expires on (date mode only) → progress bar → Target Quantity →
              Refill When Below → Active here. Active here is the last row,
              below Refill, in both places (since 2026-12-04; from 2026-11-27
              it was above the target). Packed and Unpacked are the values edited most
              often, so they lead, and "Expires on" is per-location state
              updated at the same time. Target and Refill configure the bar —
              `getStockPreview` (`lib/quantityUtils.ts`) passes
              `targetQuantity` as the bar's `target` (its denominator) and
              derives the colour from `refillThreshold` — so they follow it.
              `QuickUpdateDialog` uses the same order on purpose. Reasoning:
              `docs/features/pantry/2026-08-27-brainstorming-quick-update-stock-settings.md`
              (addendum 2026-09-22). */}
            <div>
              {/* A non-consumable item shows this one field as "Amount": whole
                pieces of the package unit. It still edits `packedQuantity`;
                the Stock tab saves `unpackedQuantity: 0` for it. */}
              <Label htmlFor="packedQuantity">
                {consumable
                  ? t('items.form.packedQuantity.label')
                  : t('items.form.amount.label')}{' '}
                <UnitInline unit={packageUnitLabel} />
              </Label>
              <div className="grid grid-cols-[auto_8rem] gap-2">
                <QuantityStepper
                  value={packedQuantity}
                  onStep={setPackedQuantity}
                  step={1}
                  decreaseLabel={
                    consumable
                      ? t('items.form.packedQuantity.decrease')
                      : t('items.form.amount.decrease')
                  }
                  increaseLabel={
                    consumable
                      ? t('items.form.packedQuantity.increase')
                      : t('items.form.amount.increase')
                  }
                  disabled={isPending}
                  readOnly={readOnly}
                  size="default"
                  inputProps={{
                    id: 'packedQuantity',
                    step: 1,
                    ...numericInputProps(
                      'packedQuantity',
                      packedQuantity,
                      setPackedQuantity,
                      consumable ? undefined : (n) => Math.floor(n),
                    ),
                  }}
                />
                {consumable && (
                  <Button
                    type="button"
                    variant="neutral-outline"
                    disabled={readOnly || packedQuantity < 1}
                    onClick={() => {
                      const next = computeUnpack(
                        {
                          targetUnit,
                          consumeAmount,
                          ...(amountPerPackage
                            ? { amountPerPackage: Number(amountPerPackage) }
                            : {}),
                        },
                        { packedQuantity, unpackedQuantity },
                      )
                      setPackedQuantity(next.packedQuantity)
                      setUnpackedQuantity(next.unpackedQuantity)
                    }}
                  >
                    <PackageOpen />
                    {t('items.form.unpack')}
                  </Button>
                )}
              </div>
              <p className="text-xs text-foreground-muted">
                {consumable
                  ? t('items.form.packedQuantity.hint')
                  : t('items.form.amount.hint')}
              </p>
            </div>

            {/* A non-consumable item counts whole packs only: no opened packs. */}
            {consumable && (
              <div>
                <Label htmlFor="unpackedQuantity">
                  {t('items.form.unpackedQuantity.label')}{' '}
                  <UnitInline
                    unit={
                      targetUnit === 'measurement'
                        ? measurementUnitLabel
                        : packageUnitLabel
                    }
                  />
                </Label>
                <div className="grid grid-cols-[auto_8rem] gap-2">
                  <QuantityStepper
                    value={unpackedQuantity}
                    onStep={setUnpackedQuantity}
                    step={stepperStep}
                    round={(n) => roundToStep(n, stepperStep)}
                    decreaseLabel={t('items.form.unpackedQuantity.decrease')}
                    increaseLabel={t('items.form.unpackedQuantity.increase')}
                    disabled={isPending}
                    readOnly={readOnly}
                    size="default"
                    inputProps={{
                      id: 'unpackedQuantity',
                      step: quantityStep,
                      ...numericInputProps(
                        'unpackedQuantity',
                        unpackedQuantity,
                        setUnpackedQuantity,
                        // roundToStep returns the value untouched when the step is
                        // <= 0, so an unset consume amount rounds nothing.
                        (n) => roundToStep(n, consumeAmount),
                      ),
                    }}
                  />
                  <Button
                    type="button"
                    variant="neutral-outline"
                    disabled={
                      readOnly ||
                      (targetUnit === 'package'
                        ? unpackedQuantity < 1
                        : targetUnit === 'measurement'
                          ? !amountPerPackage ||
                            unpackedQuantity < Number(amountPerPackage)
                          : true)
                    }
                    onClick={() => {
                      const next = computePack(
                        {
                          targetUnit,
                          consumeAmount,
                          ...(amountPerPackage
                            ? { amountPerPackage: Number(amountPerPackage) }
                            : {}),
                        },
                        { packedQuantity, unpackedQuantity },
                      )
                      setPackedQuantity(next.packedQuantity)
                      setUnpackedQuantity(next.unpackedQuantity)
                    }}
                  >
                    <Package />
                    {t('items.form.pack')}
                  </Button>
                </div>
                <p className="text-xs text-foreground-muted">
                  {t('items.form.unpackedQuantity.hint')}
                </p>
              </div>
            )}

            {/* The due date is the one expiration field that is genuinely
              per-location — "when THIS one expires". The mode that gates it is
              global and edited on the Info tab. */}
            {consumable && expirationMode === 'date' && (
              <div>
                <Label htmlFor="expirationDueDate">
                  {t('common.expiresOn')}
                </Label>
                <Input
                  id="expirationDueDate"
                  type="date"
                  value={dueDate}
                  readOnly={readOnly}
                  onChange={(e) => setDueDate(e.target.value)}
                />
                <p className="text-xs text-foreground-muted">
                  {t('common.expiresOnHint', { location: stockLocation })}
                </p>
              </div>
            )}

            <StockProgressRow
              // Matches the `size="default"` on this tab's four QuantitySteppers,
              // so the Clear/Fill arrows are the same h-8 square as the `+`/`−`
              // buttons above and below them.
              size="default"
              quantityLabel={progressQuantityLabel}
              unitLabel={progressUnitLabel}
              current={currentStockQuantity}
              // In the bar's unit: whole pieces for a non-consumable item.
              target={preview.target}
              status={stockStatus}
              // The form's own value. The Stock tab does not show the switch,
              // so here it is the saved value; with both sections it follows
              // the switch before Save.
              consumable={consumable}
              targetUnit={targetUnit}
              packed={displayPackedQuantity}
              unpacked={unpackedQuantity}
              {...(measurementUnit ? { measurementUnit } : {})}
              {...(amountPerPackage
                ? { amountPerPackage: Number(amountPerPackage) }
                : {})}
              // From live form state, so the tick moves before the form is
              // saved (whole pieces for a non-consumable item).
              refillThreshold={preview.refillThreshold}
              onClear={() => {
                setPackedQuantity(0)
                setUnpackedQuantity(0)
              }}
              onFill={() => {
                setPackedQuantity(fillToFullState.packedQuantity)
                setUnpackedQuantity(fillToFullState.unpackedQuantity)
              }}
              clearDisabled={readOnly || isPending || isStockAtZero}
              fillDisabled={readOnly || isPending || isStockAtFull}
              clearLabel={t('common.clear')}
              fillLabel={t('common.fillToFull')}
            />

            <div>
              <Label htmlFor="targetQuantity">
                {t('items.form.targetQuantity.label')}{' '}
                <UnitInline unit={stockUnit} />
              </Label>
              <QuantityStepper
                value={targetQuantity}
                onStep={setTargetQuantity}
                step={targetStepperStep}
                round={normalizeTarget}
                decreaseLabel={t('items.form.targetQuantity.decrease')}
                increaseLabel={t('items.form.targetQuantity.increase')}
                disabled={isPending}
                readOnly={readOnly}
                size="default"
                inputProps={{
                  id: 'targetQuantity',
                  step: targetStepValue,
                  ...numericInputProps(
                    'targetQuantity',
                    targetQuantity,
                    setTargetQuantity,
                    consumable ? undefined : normalizeTarget,
                  ),
                }}
              />
              <p className="text-xs text-foreground-muted">
                {t('items.form.targetQuantity.hint')}
              </p>
            </div>

            <div>
              <Label htmlFor="refillThreshold">
                {t('items.form.refillThreshold.label')}{' '}
                <UnitInline unit={stockUnit} />
              </Label>
              <QuantityStepper
                value={refillThreshold}
                onStep={setRefillThreshold}
                step={refillStepperStep}
                round={normalizeRefill}
                decreaseLabel={t('items.form.refillThreshold.decrease')}
                increaseLabel={t('items.form.refillThreshold.increase')}
                disabled={isPending}
                readOnly={readOnly}
                size="default"
                inputProps={{
                  id: 'refillThreshold',
                  step: refillStepValue,
                  ...numericInputProps(
                    'refillThreshold',
                    refillThreshold,
                    setRefillThreshold,
                    consumable ? undefined : normalizeRefill,
                  ),
                }}
              />
              <p className="text-xs text-foreground-muted">
                {t('items.form.refillThreshold.hint')}
              </p>
            </div>

            {/* The "Active here" switch, below Refill since 2026-12-04, the
              same control and place as in the quick edit dialog
              (`ActiveHereSwitch`). Off: the item shows as inactive at this
              location. Target and Refill stay editable and keep their values
              (owner answer 2). A location viewer sees it disabled. */}
            <ActiveHereSwitch
              id="isActive"
              locationName={stockLocation}
              checked={isActive}
              onCheckedChange={setIsActive}
              disabled={readOnly}
              showHint
            />
          </div>
        )}

        {!readOnly && submitSlot === undefined && (
          <div className="space-y-2">
            <Button
              type="submit"
              disabled={isSubmitDisabled}
              isLoading={!!isPending || formLock.locked}
              className="w-full"
            >
              {submitLabel ?? t('common.save')}
            </Button>
          </div>
        )}
        {/* In the top bar: an icon with a name below lg, the text from lg up
          (the top bar rule since 2026-12-05, design
          docs/features/items/2026-12-05-bulk-select-all-checkbox-design.md;
          until then a visible label). `Check`, like Done on the cart and
          cooking pages. The icon size has the back button's height (h-8). */}
        {!readOnly &&
          submitSlot &&
          createPortal(
            <Button
              type="submit"
              form={formId}
              disabled={isSubmitDisabled}
              isLoading={!!isPending || formLock.locked}
              size="icon"
              className="shrink-0 lg:w-auto lg:px-3"
              icon={<Check />}
              aria-label={submitLabel ?? t('common.save')}
            >
              <span className="hidden lg:inline">
                {submitLabel ?? t('common.save')}
              </span>
            </Button>,
            submitSlot,
          )}
      </form>
    </FormLockProvider>
  )
}
