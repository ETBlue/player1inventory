import { useNavigate } from '@tanstack/react-router'
import { Check, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { MeasurementFields } from '@/components/item/MeasurementFields'
import { StockSettingsFields } from '@/components/item/StockSettingsFields'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { StoredTagTypeMenu, TagTypeMenu } from '@/components/tag/TagTypeMenu'
import {
  mergePlannedRows,
  type PlannedTagRow,
} from '@/components/tag/TagTypeSection'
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
  useAddItemToLocation,
  useCreateItem,
  useCreateTag,
  useCreateTagType,
  useItems,
  useTags,
  useTagTypes,
} from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useCommittedText } from '@/hooks/useCommittedText'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { useNutrients, useReplaceItemNutrients } from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import {
  type ConsumeValue,
  type FillField,
  type FillMemory,
  matchTemplateTags,
  rememberFill,
  templateFill,
  wasText,
} from '@/lib/applyTemplate'
import {
  compareRowsByName,
  rowNameEquals,
  rowNameIncludes,
  sortRowsByName,
} from '@/lib/catalogNameRows'
import { hasGraphQLErrorCode } from '@/lib/graphqlErrorCode'
import { consumeAmountStep } from '@/lib/itemSettingsChange'
import {
  hasAnyName,
  nameFieldText,
  namesForCreate,
  withNameFieldText,
} from '@/lib/nameField'
import { pressOnEnter } from '@/lib/submitShortcut'
import { useTemplate } from '@/lib/templateLoader'
import { nutrientLimitsOf, templateNutrientRows } from '@/lib/templateNutrients'
import {
  suggest,
  suggestionText,
  type TemplateSuggestion,
} from '@/lib/templateSuggestions'
import {
  type PlanRef,
  runTemplateTagPlan,
  type TemplateTagMade,
  templateTagPlan,
} from '@/lib/templateTagCreate'
import { cn } from '@/lib/utils'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  displayName as nameIn,
  normaliseNames,
  type PantryItem,
} from '@/types'

const NOTHING_MADE: TemplateTagMade = { tagTypes: {}, tags: {} }

/** A "new" tag's id in the tag menus (design section 5) */
const newTagId = (key: string) => `template:${key}`

/** The ids of `list` plus the ids of `more` it does not hold yet */
const union = (list: readonly string[], more: readonly string[]) => [
  ...list,
  ...more.filter((value) => !list.includes(value)),
]

// One row of the dialog's list
type Option =
  | { kind: 'item'; item: PantryItem }
  | { kind: 'create'; name: string }
  | { kind: 'template'; entry: TemplateSuggestion<'item'> }

// An option's identity across lists: its kind, and its id or key
function optionKey(opt: Option): string {
  if (opt.kind === 'item') return `item:${opt.item.id}`
  if (opt.kind === 'template') return `template:${opt.entry.key}`
  return 'create'
}

/**
 * Where the new item must end up, when Add Item opens from a search Create
 * on another page (search Create design,
 * `docs/features/items/2026-12-04-search-create-add-item-design.md`). With a
 * context the dialog creates only: an existing item in the list is shown,
 * but cannot be picked (D7).
 */
export interface NewItemDialogContext {
  /** No stock row: `useCreateItem({ catalogOnly: true })` (D3) */
  catalogOnly?: boolean | undefined
  /** Tags shown checked and fixed in the tag menus, sent in the create (D1) */
  tagIds?: readonly string[] | undefined
  /** Vendors sent in the create; Add Item has no vendor field (D1) */
  vendorIds?: readonly string[] | undefined
  /** The Consumable switch is fixed to this value (D6) */
  consumable?: boolean | undefined
  /** Why the switch is fixed, under its hint */
  consumableNote?: string | undefined
  /** One line under the title: where the item goes ("…this recipe: X") */
  note?: { text: string; target: string; targetClassName?: string } | undefined
}

interface NewItemDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialName?: string
  /**
   * Called with the resulting item after a successful add/create. When omitted,
   * the dialog navigates to the item detail page (create path) or simply closes
   * (add-existing path). Callers that need to post-process (e.g. assign a tag)
   * pass this and handle navigation themselves.
   */
  onSuccess?: (item: PantryItem) => void
  /** The page the dialog was opened from; see `NewItemDialogContext` */
  context?: NewItemDialogContext | undefined
}

const NO_IDS: readonly string[] = []

// The "Add" dialog is a searchable combobox over all items the user can access.
// Typing filters the global catalog by name. Selecting an item already in the
// catalog stocks it in the active location (copy-on-add); when nothing matches,
// a "Create" option creates a brand-new global item stocked here.
export function NewItemDialog({
  open,
  onOpenChange,
  initialName = '',
  onSuccess,
  context,
}: NewItemDialogProps) {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const navigate = useNavigate()
  // Mode-agnostic since PR 2 Task 9b. The dialog used to be create-only in
  // cloud, on two premises that are both false now: cloud items DO carry a
  // `stockId` (the `PantryData` join sets one — hooks/useItems.ts) and
  // `useAddItemToLocation` is dual-mode, sending `addItemToLocation` in cloud
  // rather than writing Dexie. Nothing below branches on the data mode.
  const { activeLocation } = useActiveLocation()
  // With a context the dialog only creates (D7)
  const createOnly = context !== undefined
  const lockedTagIds = context?.tagIds ?? NO_IDS
  const contextVendorIds = context?.vendorIds ?? NO_IDS
  // The page fixed the Consumable switch (D6)
  const fixedConsumable = context?.consumable
  const createItem = useCreateItem(
    context?.catalogOnly ? { catalogOnly: true } : undefined,
  )
  const addItemToLocation = useAddItemToLocation()
  // The full accessible catalog: every global Item joined with active-location
  // stock. `stockId` is undefined when the item is not stocked here yet.
  const { data: allItems = [] } = useItems()

  const { unit: unitName, defaultPackageUnit } = useUnitName()
  // The tag lists, for the Tags section and the template tags (design T24,
  // T25). Read on every open, like the Tags tab.
  const tagsQuery = useTags()
  const tagTypesQuery = useTagTypes()
  // A list that failed: no tag is offered (an empty list would wrongly
  // mark every template tag as missing, T24)
  const tagsFailed = tagsQuery.isError || tagTypesQuery.isError
  const tags = useMemo(
    () => (tagsFailed ? [] : (tagsQuery.data ?? [])),
    [tagsFailed, tagsQuery.data],
  )
  const tagTypes = useMemo(
    () => (tagsFailed ? [] : (tagTypesQuery.data ?? [])),
    [tagsFailed, tagTypesQuery.data],
  )
  // Both lists are here: only then can a template key be matched
  const tagsReady =
    !tagsFailed &&
    tagsQuery.data !== undefined &&
    tagTypesQuery.data !== undefined

  // ── Item info ──
  // The search text, which is also the app-language name
  const [name, setName] = useState(initialName)
  // The whole name map after a template pick (design T6, T23). `{}` before
  // a pick: then the field has no fold and the typed text is the name (D3).
  const [names, setNames] = useState<LocalizedNames>({})
  const [picked, setPicked] = useState(false)
  // The picked template item: Create adds its nutrients with the item, as a
  // whole (owner change 2026-12-17, `lib/templateNutrients.ts`)
  const [pickedTemplate, setPickedTemplate] = useState<
    TemplateSuggestion<'item'>['template'] | undefined
  >()
  const nutrients = useNutrients()
  const { replaceItemNutrients } = useReplaceItemNutrients()
  // The name fold, opened by a pick (B6, T12)
  const [nameFoldOpen, setNameFoldOpen] = useState(false)

  // ── Stock Settings (design B2, T15): the create defaults ──
  // The switch the person sets. A page's fixed value wins at every use
  // (decision D6), read on each render: the page can change it while the
  // dialog stays open (a shelf's rule after a live refetch, or another shelf
  // of the same view), and the state above was seeded only once.
  const [chosenConsumable, setConsumable] = useState(true)
  const consumable = fixedConsumable ?? chosenConsumable
  const [packageUnitNames, setPackageUnitNames] = useState<LocalizedNames>({})
  const [consumeAmount, setConsumeAmount] = useState(1)
  // The typed text of the consume amount while it is not a number yet
  // ('', '1.', '-'). The same draft rule as `ItemForm`'s `numericInputProps`.
  const [consumeDraft, setConsumeDraft] = useState<
    { text: string; value: number } | undefined
  >(undefined)
  const [targetUnit, setTargetUnit] = useState<'package' | 'measurement'>(
    'package',
  )
  const [measurementUnitNames, setMeasurementUnitNames] =
    useState<LocalizedNames>({})
  // The text of the amount input, `''` for none
  const [amountPerPackage, setAmountPerPackage] = useState('')

  // ── Tags (design B3, T19, T25) ──
  // Stored tags the person (or a template) turned on
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([])
  // Template tag KEYS, not matches: the match is worked out on every render
  // from the current tag lists (T25). `offered`: every key a pick offered;
  // `selected`: the ones that are on.
  const [offeredTagKeys, setOfferedTagKeys] = useState<string[]>([])
  const [selectedTagKeys, setSelectedTagKeys] = useState<string[]>([])

  // The old value of each field a pick set, for the "Was" lines (T1, T5)
  const [fillMemory, setFillMemory] = useState<FillMemory>({})

  // ── The create of new template tags (design T16, T17) ──
  const createTag = useCreateTag()
  const createTagType = useCreateTagType()
  // The rows an earlier Create made (key → id), kept for the next Create:
  // after a failure, Create again makes only what is still missing (T16)
  const [made, setMade] = useState<TemplateTagMade>(NOTHING_MADE)
  // A tag create failed: the alert text, until the next Create
  const [tagsCreateError, setTagsCreateError] = useState<string | undefined>(
    undefined,
  )
  // The form lock (design guide, *Patterns › Forms*, *While a save runs*).
  // From the press of Create, or the pick of an item, until the save
  // settles, every field is read only, every button and tag menu is off,
  // and Escape and the close button do nothing. The lock holds a ref, so
  // two presses before React renders again still run one save (T17).
  const lock = useFormLock()
  const noteId = useId()
  const tagsLoadingId = useId()
  // Index of the keyboard-highlighted option in the combined options list.
  const [activeIndex, setActiveIndex] = useState(0)
  // The message for a failed save, shown inline like `ShelfFilterPicksDialog`
  // does. The dialog stays open, so the person can try again.
  const [saveError, setSaveError] = useState<string | undefined>(undefined)

  const listboxId = useId()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  // The name as typed, for Create
  const trimmed = name.trim()
  // The name as the list reads it: it waits while an IME composes, so the
  // matches, the exact match, the Create row and the template rows never
  // follow half-composed symbols (ㄋㄧㄡ; design guide *Patterns › Search*)
  const { committed: committedName, compositionProps } = useCommittedText(name)
  const query = committedName.trim()
  const lower = query.toLowerCase()

  // Items whose name contains the query, sorted: stockable (not yet stocked
  // here) first, then already-stocked (shown disabled). Without a query, show
  // every accessible item so the user can browse the catalog.
  const matches = useMemo(() => {
    const filtered = lower
      ? allItems.filter((i) => rowNameIncludes(i, lower))
      : allItems
    return [...filtered].sort((a, b) => {
      const aStocked = !!a.stockId
      const bStocked = !!b.stockId
      if (aStocked !== bStocked) return aStocked ? 1 : -1
      return compareRowsByName(a, b, language)
    })
  }, [allItems, lower, language])

  const exactMatchItem = useMemo(
    () => allItems.find((i) => rowNameEquals(i, lower)),
    [allItems, lower],
  )
  const hasExactMatch = !!exactMatchItem

  // The "Create" option is offered only when there's a query with no exact name
  // collision in the catalog.
  // Creating a new item is a catalog write: not for a household member
  // (households H5 task F.5). Picking an existing item stocks it here, which
  // is a location right, so that stays.
  const { canEditCatalog, roleKnown } = usePermissions()
  const showCreate = canEditCatalog && query.length > 0 && !hasExactMatch
  // Where Create would have shown, a household member is told why it is not
  // there (households H5). Only once the role is known: it may be an owner.
  const showCreateReadOnly =
    roleKnown && !canEditCatalog && query.length > 0 && !hasExactMatch

  // Item templates whose names contain the text (catalog names task P.2,
  // design *Template suggestions*). They join this dialog's own list, after
  // the Create row, in a "Suggested names" group: the name field already
  // has a list, so a second popover would cover it. So there is never a
  // second popover next to the package unit list. Shown only with the
  // Create row: it needs `canEditCatalog` (not for a household member) and
  // a name no item has. A template with the name of an item the household
  // already has is left out: that item is in the list above.
  // The item templates load on demand (`lib/templateLoader.ts`): this starts
  // the load and renders the list again once they are in
  const template = useTemplate()
  const templateRows = useMemo(
    () =>
      showCreate && template
        ? suggest('item', query).filter(
            (entry) =>
              !allItems.some((item) =>
                NAME_LANGUAGES.some((lang) =>
                  rowNameEquals(item, entry.names[lang]),
                ),
              ),
          )
        : [],
    [showCreate, query, allItems, template],
  )
  // The sections feed Create only (design T14): an editor sees them while
  // Create is possible or before anything is typed. A household member
  // never does. `canEditCatalog` is false while the role loads.
  const showSections = canEditCatalog && !hasExactMatch

  // The consume amount with its unit, the way "Was: 1 pack" shows it (T8)
  const consumeValue = (): ConsumeValue => ({
    amount: consumeAmount,
    targetUnit,
    unitNames:
      targetUnit === 'measurement' ? measurementUnitNames : packageUnitNames,
  })
  // The value of each field a pick can set, in `wasText`'s shapes
  const fillValues = (): Record<FillField, unknown> => ({
    names: picked ? names : withNameFieldText({}, language, name),
    packageUnitNames,
    measurementUnitNames,
    amountPerPackage,
    consumeAmount: consumeValue(),
  })

  // A template pick (template fill form task F.9; design B5, B6, T6, T9,
  // T19, T28): every field the template sets is set, also over a value the
  // person typed. The unit group is set as a whole, so a unit the template
  // lacks empties; with Consumable off only the names and the package unit
  // (T9). Nothing is written to the household. The old values are the
  // values the fields held before the first pick that set them (T1, T5).
  const fillFromTemplate = (entry: TemplateSuggestion<'item'>) => {
    const fill = templateFill(entry, { consumable })
    const fields: FillField[] = ['names']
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
      setAmountPerPackage(
        fill.amountPerPackage === null ? '' : String(fill.amountPerPackage),
      )
    }
    if (fill.consumeAmount !== undefined) {
      fields.push('consumeAmount')
      setConsumeAmount(fill.consumeAmount)
      setConsumeDraft(undefined)
    }
    if (fill.targetUnit !== undefined) setTargetUnit(fill.targetUnit)
    setFillMemory((m) => rememberFill(m, fields, fillValues()))
    // Open the name fold when the other names change (B6, T12)
    const held = normaliseNames(picked ? names : {})
    if (
      NAME_LANGUAGES.some(
        (lang) => lang !== language && fill.names[lang] !== held[lang],
      )
    ) {
      setNameFoldOpen(true)
    }
    setPicked(true)
    setPickedTemplate(entry.template)
    setNames(fill.names)
    setName(nameFieldText(fill.names, language))
    // A pick only ADDS tags: its own keys turn on, and every tag that is on
    // stays on (T19, B10)
    setOfferedTagKeys((keys) => union(keys, fill.tagKeys))
    setSelectedTagKeys((keys) => union(keys, fill.tagKeys))
    setSaveError(undefined)
  }

  // The "Was: …" text of a field, or `undefined` for no line. A create
  // form: never under the name (T2), never for a create default (T3).
  const nowValues = fillValues()
  const was = (field: FillField): string | undefined => {
    if (!(field in fillMemory)) return undefined
    const text = wasText(field, fillMemory[field], nowValues[field], {
      language,
      createForm: true,
      unitLabel: (unitNames) => unitName(unitNames) || defaultPackageUnit,
    })
    return text === undefined
      ? undefined
      : t('common.templateFill.was', { value: text })
  }

  // The template keys, matched to the household's tags on EVERY render, so
  // a tag list that arrives after the pick is used (T25). Nothing matches
  // while the lists load or after they failed (T24).
  const keyMatches = tagsReady
    ? matchTemplateTags(union(offeredTagKeys, selectedTagKeys), tags, tagTypes)
    : []
  const matchedKeys = keyMatches.flatMap((match) =>
    match.tagId !== undefined ? [match.key] : [],
  )
  // The stored tags that are on: the page's fixed tags (D1; always added
  // here, and their menu items are disabled, so no press turns them off),
  // the ones turned on by hand, and the ones a selected template key matches
  const shownTagIds = union(
    union(lockedTagIds, selectedTagIds),
    keyMatches.flatMap((match) =>
      match.tagId !== undefined && selectedTagKeys.includes(match.key)
        ? [match.tagId]
        : [],
    ),
  )
  const toggleTag = (tagId: string) => {
    if (shownTagIds.includes(tagId)) {
      setSelectedTagIds((ids) => ids.filter((id) => id !== tagId))
      // A template key that matches this tag turns off with it
      const keys = keyMatches
        .filter((match) => match.tagId === tagId)
        .map((match) => match.key)
      setSelectedTagKeys((selected) =>
        selected.filter((key) => !keys.includes(key)),
      )
    } else {
      setSelectedTagIds((ids) => union(ids, [tagId]))
    }
  }
  const sortedTagTypes = sortRowsByName(tagTypes, language)

  // The template tags the household lacks, as "new" tags in the tag menus
  // (B3, B14, T20, T25).
  // Worked out on every render from the CURRENT lists, so a tag the
  // household gets after the pick is used, not created. A planned parent
  // that no template listed is shown, off.
  const displayPlan = templateTagPlan(
    tagsReady ? offeredTagKeys.filter((key) => !matchedKeys.includes(key)) : [],
    tags,
    tagTypes,
  )
  // What Create adds: the selected missing keys, the parents only they need
  // (`chosen: false`), and the new types (B4)
  const selectedMissingKeys = tagsReady
    ? selectedTagKeys.filter((key) => !matchedKeys.includes(key))
    : []
  const createPlan = templateTagPlan(selectedMissingKeys, tags, tagTypes)
  const createsTags =
    createPlan.tags.length > 0 || createPlan.tagTypes.length > 0
  const refId = (ref: PlanRef) => ('id' in ref ? ref.id : newTagId(ref.key))
  const plannedRow = (tag: (typeof displayPlan.tags)[number]) => ({
    id: newTagId(tag.key),
    names: tag.names,
    parentId: tag.parent ? refId(tag.parent) : undefined,
  })
  // The "new" tags under a stored tag type, or under a new type's key
  const plannedRowsOf = (type: PlanRef): PlannedTagRow[] =>
    displayPlan.tags
      .filter((tag) =>
        'id' in type
          ? 'id' in tag.type && tag.type.id === type.id
          : 'key' in tag.type && tag.type.key === type.key,
      )
      .map(plannedRow)
  // The tags that are on: the stored tags, and the selected "new" ones
  const shownIds = [...shownTagIds, ...selectedTagKeys.map(newTagId)]
  const toggleBadge = (id: string) => {
    // A menu left open while a save runs changes nothing
    if (lock.locked) return
    if (!id.startsWith('template:')) {
      toggleTag(id)
      return
    }
    // A "new" tag turns its key on or off; off means it is not created
    const key = id.slice('template:'.length)
    setSelectedTagKeys((keys) =>
      keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key],
    )
  }
  // The names of the rows Create adds, in the app language
  const nameList = (rows: readonly { names: LocalizedNames }[]) =>
    rows
      .map((row) => displayName(row))
      .join(t('common.templateFill.nameSeparator'))
  const noteChosen = createPlan.tags.filter((tag) => tag.chosen)
  const noteParents = createPlan.tags.filter((tag) => !tag.chosen)

  // A template offered tags, but the tag lists are still loading: no key
  // can be matched yet, so a Create now would leave the template tags out.
  // Create waits, and a line says why (template fill form task F.12).
  const waitingForTags = offeredTagKeys.length > 0 && !tagsReady && !tagsFailed

  // No tag type and nothing new: no Tags section (T27). A failed list
  // shows the section with its note (T24), and so do lists still loading
  // after a pick.
  const showTagsSection =
    tagsFailed ||
    waitingForTags ||
    sortedTagTypes.length > 0 ||
    displayPlan.tagTypes.length > 0

  // The checks of `ItemForm`, for the fields this dialog has. A measurement
  // unit and an amount per package are needed only while the item is
  // tracked in a measurement unit.
  const measured = consumable && targetUnit === 'measurement'
  const measurementUnitError =
    measured && !unitName(measurementUnitNames)
      ? t('items.form.measurementUnit.error')
      : undefined
  const amountPerPackageNumber = Number(amountPerPackage)
  const hasAmountPerPackage =
    amountPerPackage.trim() !== '' &&
    Number.isFinite(amountPerPackageNumber) &&
    amountPerPackageNumber > 0
  const amountPerPackageError =
    measured && !hasAmountPerPackage
      ? t('items.form.amountPerPackage.error')
      : undefined
  const consumeAmountError =
    consumable && !(consumeAmount > 0)
      ? t('validation.positiveNumber')
      : undefined
  const fieldsInvalid =
    !!measurementUnitError || !!amountPerPackageError || !!consumeAmountError

  // Consumable off: tracked in packages, like `ItemForm` (a new item has no
  // stock to convert)
  const handleConsumableChange = (checked: boolean) => {
    if (!checked) setTargetUnit('package')
    setConsumable(checked)
  }

  // `value` / `onChange` / `onBlur` of the consume amount input: the draft
  // rule of `ItemForm`'s `numericInputProps`, for this one field. A draft
  // describes one number; when the number moved, the number wins.
  const consumeText =
    consumeDraft && consumeDraft.value === consumeAmount
      ? consumeDraft.text
      : String(consumeAmount)
  const consumeAmountInputProps = {
    value: consumeText,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value
      const parsed = Number(raw)
      const isNumber = raw.trim() !== '' && Number.isFinite(parsed)
      // '', '-' and '.' are not numbers yet: keep the text on screen
      setConsumeDraft({ text: raw, value: isNumber ? parsed : consumeAmount })
      if (isNumber) setConsumeAmount(parsed)
    },
    onBlur: () => {
      setConsumeDraft(undefined)
      const parsed = Number(consumeText)
      const resolved =
        consumeText.trim() !== '' && Number.isFinite(parsed) ? parsed : 0
      if (resolved !== consumeAmount) setConsumeAmount(resolved)
    },
  }

  // When the query exactly matches an item already stocked in the active
  // location, the sole matching option renders disabled and no Create
  // option is offered — Enter is a dead key with no visible explanation.
  // The plan's original remedy ("skip non-selectable options") provably
  // can't fix this case: there is no other option to skip to. Per explicit
  // user ruling (2026-08-16, PR D review 3.3 / Important 3), show inline
  // feedback naming the item and location instead of inventing another fix.
  //
  // Gated on `activeLocation` as well: `useLocations()` resolves asynchronously,
  // and without it the sentence renders as "Milk is already in ." while the
  // list is in flight. The sibling dialog in items/$id/stock.tsx guards the
  // same way (PR D review m-5).
  const alreadyStockedExactMatch =
    !createOnly && query.length > 0 && exactMatchItem?.stockId && activeLocation
      ? exactMatchItem
      : undefined

  // Flattened option list for keyboard navigation: the matching items, then
  // the create row (if present), then the template rows.
  const options = useMemo<Option[]>(() => {
    const opts: Option[] = matches.map((item) => ({ kind: 'item', item }))
    if (showCreate) opts.push({ kind: 'create', name: query })
    for (const entry of templateRows) opts.push({ kind: 'template', entry })
    return opts
  }, [matches, showCreate, query, templateRows])

  // Selectable options exclude items already stocked in the active location —
  // in both modes, since `stockId` now means the same thing in both.
  // With a context no existing item can be picked (D7): a pick would stock
  // it here and skip the page's own write.
  const isSelectable = useCallback(
    (opt: Option) => opt.kind !== 'item' || (!createOnly && !opt.item.stockId),
    [createOnly],
  )

  // Keep the highlight on the SAME option whenever the option set changes,
  // by its identity, not its place. Typing one more letter can drop an item
  // above the Create row, and a template row then takes the Create row's old
  // place: keeping the place would make Enter fill the form from a template by
  // surprise (review of catalog names task P.2). When the highlighted option
  // is gone, the first selectable option is highlighted. Without that, a
  // disabled (already-stocked) option sorted first could sit at index 0 with
  // no selectable option ever highlighted, making Enter (and the missing
  // Create button) a dead key even when a Create option is available further
  // down the list (PR D review 3.3).
  const prevOptionsRef = useRef<Option[]>(options)
  useEffect(() => {
    const prevOptions = prevOptionsRef.current
    prevOptionsRef.current = options
    setActiveIndex((prev) => {
      if (options.length === 0) return 0
      const prevOpt = prevOptions[prev]
      if (prevOpt) {
        const key = optionKey(prevOpt)
        const same = options.findIndex((opt) => optionKey(opt) === key)
        const sameOpt = options[same]
        if (sameOpt && isSelectable(sameOpt)) return same
      }
      const firstSelectable = options.findIndex((opt) => isSelectable(opt))
      return firstSelectable === -1
        ? Math.min(prev, options.length - 1)
        : firstSelectable
    })
  }, [options, isSelectable])

  const resetForm = () => {
    setName(initialName)
    setNames({})
    setPicked(false)
    setPickedTemplate(undefined)
    setNameFoldOpen(false)
    setConsumable(true)
    setPackageUnitNames({})
    setConsumeAmount(1)
    setConsumeDraft(undefined)
    setTargetUnit('package')
    setMeasurementUnitNames({})
    setAmountPerPackage('')
    setSelectedTagIds([])
    setOfferedTagKeys([])
    setSelectedTagKeys([])
    setFillMemory({})
    setMade(NOTHING_MADE)
    setTagsCreateError(undefined)
    setActiveIndex(0)
    setSaveError(undefined)
  }

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  // Create (design section 7): the new tag types, then the parent tags,
  // then the chosen tags, then the item. A tag create that fails stops
  // BEFORE the item (T16, owner answer B9); the rows made so far are kept in
  // `made`, so Create again makes only what is still missing.
  // The Create button, which Enter in a Stock Settings field presses
  const createButtonRef = useRef<HTMLButtonElement>(null)

  // A second press or Enter while the lock runs is refused. The close, the
  // navigation and `onSuccess` run inside the lock, in `createWithTags`. A
  // failure is caught there, so the run never rejects.
  const handleCreate = () => {
    if (!trimmed || fieldsInvalid || waitingForTags) return
    return lock.run(async () => {
      setSaveError(undefined)
      setTagsCreateError(undefined)
      await createWithTags()
    })
  }

  const createWithTags = async () => {
    let madeNow = made
    if (createsTags) {
      const result = await runTemplateTagPlan(
        createPlan,
        {
          createTagType: (input) => createTagType.mutateAsync(input),
          createTag: (input) => createTag.mutateAsync(input),
        },
        made,
      )
      madeNow = result.made
      setMade(result.made)
      if (result.error !== undefined) {
        // Every value stays; only the alert is new. A refusal by role gets
        // the read-only text, the same as `showSaveError(…, { catalog })`:
        // pressing Create again would not help then.
        setTagsCreateError(
          hasGraphQLErrorCode(result.error, 'FORBIDDEN')
            ? t('settings.catalogReadOnlyItem')
            : t('items.addDialog.tagsCreateFailed'),
        )
        return
      }
    }
    // The stored tags that are on, plus the made rows of the SELECTED keys
    // (not a parent made only because a chosen tag needs it, T20)
    const tagIds = union(
      shownTagIds,
      selectedMissingKeys.flatMap((key) => {
        const id = madeNow.tags[key]
        return id === undefined ? [] : [id]
      }),
    )
    const measurementUnitSet = consumable && hasAnyName(measurementUnitNames)
    let item: Awaited<ReturnType<typeof createItem.mutateAsync>>
    try {
      item = await createItem.mutateAsync({
        name: trimmed,
        // Before a pick: the typed text under the app language (D3). After
        // a pick: the whole map, the other language kept (T23).
        names: namesForCreate(trimmed, language, picked ? names : {}),
        tagIds,
        // The page's vendor (cart, vendor Items tab), D1
        vendorIds: [...contextVendorIds],
        // The Stock Settings section (T15). A non-consumable item counts
        // whole packages, so it is always tracked in packages.
        consumable,
        targetUnit: consumable ? targetUnit : 'package',
        consumeAmount,
        ...(measurementUnitSet
          ? {
              measurementUnit: nameIn(
                normaliseNames(measurementUnitNames),
                language,
              ),
              measurementUnitNames: normaliseNames(measurementUnitNames),
            }
          : {}),
        ...(consumable && hasAmountPerPackage
          ? { amountPerPackage: amountPerPackageNumber }
          : {}),
        targetQuantity: 0,
        refillThreshold: 0,
        packedQuantity: 0,
        unpackedQuantity: 0,
        ...(hasAnyName(packageUnitNames)
          ? {
              packageUnit: nameIn(normaliseNames(packageUnitNames), language),
              packageUnitNames: normaliseNames(packageUnitNames),
            }
          : {}),
      })
    } catch {
      // A failed save: say so and keep the dialog open with every value,
      // and `made`. (Offline, `offlineWriteLink` also shows its own toast.)
      setSaveError(t('items.addDialog.createFailed', { name: trimmed }))
      return
    }
    if (!item) return
    // The picked template item's nutrients. A failure keeps the item; the
    // item then shows under "Add nutrients" in "Add from template"
    const nutrientRows = templateNutrientRows(
      pickedTemplate,
      nutrientLimitsOf(nutrients.data),
    )
    if (nutrientRows.length > 0) {
      await replaceItemNutrients([
        {
          itemId: (item as PantryItem).id,
          rows: nutrientRows,
          dropsRows: false,
        },
      ]).catch(() => {
        toast.error(t('addFromTemplate.nutrientsFailed'))
      })
    }
    handleClose()
    if (onSuccess) {
      onSuccess(item as PantryItem)
    } else {
      navigate({ to: '/items/$id', params: { id: (item as PantryItem).id } })
    }
  }

  // Copy-on-add. No-op-safe: if the item is already stocked here, the
  // operation returns the existing row without resetting quantities.
  // Both modes: Dexie writes the row locally, `addItemToLocation` does the
  // same copy-on-add server-side in cloud (hooks/useItems.ts).
  // It runs through the form lock, like Create; a failure is caught here.
  const handleSelectExisting = (item: PantryItem) =>
    lock.run(async () => {
      setSaveError(undefined)
      let stock: Awaited<ReturnType<typeof addItemToLocation.mutateAsync>>
      try {
        // The resolved ItemStock carries the real, freshly copied stock fields.
        // Merge those in rather than spreading the stale pre-add `item` (whose
        // stock fields reflect the zeroed pre-add join when it wasn't
        // previously stocked at the active location) — otherwise callers like
        // the recipe items dialog read defaults (e.g. consumeAmount: 1) instead
        // of the item's real copied values (PR D review 3.5).
        stock = await addItemToLocation.mutateAsync({ itemId: item.id })
      } catch {
        // A failed save: say so and keep the dialog open.
        setSaveError(
          t('items.detail.locationPager.addFailed', {
            name: displayName(item),
            location: activeLocation?.name ?? '',
          }),
        )
        return
      }
      handleClose()
      if (onSuccess) {
        const {
          id,
          itemId: _itemId,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          locationId,
          ...stockFields
        } = stock
        onSuccess({
          ...item,
          ...stockFields,
          stockId: id,
          locationId,
        })
      }
      // No navigation by default — the item now appears in the pantry list.
    })

  const handleSelectOption = (opt: Option) => {
    // While a save runs, no pick, no template fill and no second save
    if (!isSelectable(opt) || lock.locked) return
    if (opt.kind === 'template') {
      fillFromTemplate(opt.entry)
      return
    }
    if (opt.kind === 'create') {
      void handleCreate()
    } else {
      void handleSelectExisting(opt.item)
    }
  }

  // Steps the highlight in `direction`, skipping non-selectable (disabled)
  // options so the keyboard highlight never gets stuck on one — see the
  // options-change effect above for the same guarantee on initial highlight.
  const findNextSelectable = (from: number, direction: 1 | -1): number => {
    let idx = from
    for (let i = 0; i < options.length; i++) {
      idx = (idx + direction + options.length) % options.length
      const opt = options[idx]
      if (opt && isSelectable(opt)) return idx
    }
    return from
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // An IME (Zhuyin, Pinyin) is composing: its Enter picks a character, it
    // must not create the item or pick an option
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (options.length === 0) return
      setActiveIndex((prev) => findNextSelectable(prev, 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (options.length === 0) return
      setActiveIndex((prev) => findNextSelectable(prev, -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const opt = options[activeIndex]
      if (opt) handleSelectOption(opt)
      else if (showCreate) void handleCreate()
    }
  }

  // Sync name + reset highlight when the dialog (re)opens with a new seed name.
  useEffect(() => {
    setName(initialName)
    setActiveIndex(0)
  }, [initialName])

  const activeOptionId =
    options.length > 0 ? `${listboxId}-opt-${activeIndex}` : undefined

  return (
    <FormLockProvider lock={lock}>
      <Dialog
        open={open}
        onOpenChange={(v) => !v && !lock.locked && handleClose()}
      >
        {/* A height limit in `%` and its own scroll, so Create stays on screen
          on a phone (design T21). A fixed element's `%` height is a share of
          the viewport; a viewport unit is not allowed outside `Layout`
          (`lib/pageHeightRule.test.ts`). The footer is outside the scroll. */}
        <DialogContent className="flex flex-col max-h-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>{t('items.addDialog.title')}</DialogTitle>
            {/* Where the item will go (search Create design, D1). The name
              keeps its own casing class: a tag or recipe name is shown in
              title case, a vendor or shelf name as stored. */}
            {context?.note && (
              <DialogDescription>
                {context.note.text}{' '}
                <span className={context.note.targetClassName}>
                  {context.note.target}
                </span>
              </DialogDescription>
            )}
          </DialogHeader>
          {/* Enter in a Stock Settings field presses Create (design guide,
            *Patterns › Forms*, *Enter submits the form*). The name field
            handles its own Enter (it picks a match or creates), so its Enter
            never reaches this handler. */}
          <DialogMain
            className="m-0 px-4 py-3 space-y-4 overflow-y-auto min-h-0 flex-1"
            onKeyDown={pressOnEnter(createButtonRef)}
          >
            {/* Every section of this dialog writes the `Item`, so each
              heading says it applies to every location (owner request
              2026-12-06; design guide *Forms › Section headings*). */}
            {showSections && (
              // The first heading of the dialog: no line above it
              <SectionHeading lineAbove={false} className="pt-2">
                {t('common.headingEveryLocation', {
                  heading: t('items.addDialog.infoHeading'),
                })}
              </SectionHeading>
            )}
            <div className="space-y-2">
              {/* Before a pick: the app-language field only, no fold (catalog
                names, plan task F.2; decision D3). After a pick: the whole
                map, with the fold open (B6, T12); editing the name keeps the
                other language (T23). No "Was" line: the text before a pick
                is a search (T2). Not required: the field is a search too,
                and an empty search shows the whole catalog. The list of
                matches sits in the `suggestions` slot, right under it. */}
              <LocalizedNameField
                id={inputId}
                ref={inputRef}
                label={t('common.nameLabel')}
                value={picked ? names : withNameFieldText({}, language, name)}
                onChange={(next) => {
                  if (picked) setNames(next)
                  setName(nameFieldText(next, language))
                  setSaveError(undefined)
                }}
                required={false}
                fold={picked}
                foldOpen={nameFoldOpen}
                onFoldOpenChange={setNameFoldOpen}
                autoFocus
                inputClassName="capitalize"
                placeholder={t('items.addDialog.searchPlaceholder')}
                onKeyDown={handleKeyDown}
                inputProps={{
                  role: 'combobox',
                  'aria-expanded': options.length > 0,
                  'aria-controls': listboxId,
                  'aria-autocomplete': 'list',
                  ...compositionProps,
                  ...(activeOptionId
                    ? { 'aria-activedescendant': activeOptionId }
                    : {}),
                }}
                suggestions={
                  /* Listbox of matches. Focus stays on the combobox input above;
                options are virtually highlighted via aria-activedescendant, and
                all keyboard interaction is handled by the input's onKeyDown. */
                  <div
                    id={listboxId}
                    role="listbox"
                    aria-label={t('items.addDialog.title')}
                    className="max-h-64 overflow-y-auto rounded-sm border border-accessory divide-y divide-accessory-default"
                  >
                    {options.length === 0 && (
                      <div className="px-3 py-2 text-sm text-foreground-muted">
                        {t('items.addDialog.noResults')}
                      </div>
                    )}
                    {options.map((opt, index) => {
                      // Template rows are drawn in their own group below
                      if (opt.kind === 'template') return null
                      // While a save runs every row looks and acts disabled,
                      // like a stocked row (design guide, *Patterns › Forms*,
                      // *While a save runs*)
                      const id = `${listboxId}-opt-${index}`
                      const active = index === activeIndex
                      if (opt.kind === 'create') {
                        return (
                          // biome-ignore lint/a11y/useFocusableInteractive: virtual focus via aria-activedescendant on the combobox input
                          // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the combobox input's onKeyDown
                          <div
                            key="__create__"
                            id={id}
                            role="option"
                            aria-selected={active}
                            aria-disabled={lock.locked}
                            className={cn(
                              'flex items-center gap-2 px-3 py-2 text-sm',
                              lock.locked
                                ? 'text-foreground-muted cursor-not-allowed'
                                : 'cursor-pointer text-importance-primary-foreground',
                              active &&
                                !lock.locked &&
                                'bg-background-elevated',
                            )}
                            onMouseEnter={() => {
                              if (isSelectable(opt) && !lock.locked)
                                setActiveIndex(index)
                            }}
                            onClick={() => handleSelectOption(opt)}
                          >
                            <Plus className="h-4 w-4 shrink-0" />
                            <span className="truncate">
                              {t('items.addDialog.createOption', {
                                name: opt.name,
                              })}
                            </span>
                          </div>
                        )
                      }
                      // With a context an existing item cannot be picked (D7)
                      const stocked = createOnly || !!opt.item.stockId
                      const off = stocked || lock.locked
                      return (
                        // biome-ignore lint/a11y/useFocusableInteractive: virtual focus via aria-activedescendant on the combobox input
                        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the combobox input's onKeyDown
                        <div
                          key={opt.item.id}
                          id={id}
                          role="option"
                          aria-selected={active}
                          aria-disabled={off}
                          className={cn(
                            'flex items-center justify-between gap-2 px-3 py-2 text-sm capitalize',
                            off
                              ? 'text-foreground-muted cursor-not-allowed'
                              : 'cursor-pointer',
                            active && !off && 'bg-background-elevated',
                          )}
                          onMouseEnter={() => {
                            if (isSelectable(opt) && !lock.locked)
                              setActiveIndex(index)
                          }}
                          onClick={() => handleSelectOption(opt)}
                        >
                          <span className="truncate">
                            {displayName(opt.item)}
                          </span>
                          {stocked && (
                            <span className="flex items-center gap-1 text-xs normal-case shrink-0">
                              <Check className="h-3 w-3" />
                              {createOnly
                                ? t('items.addDialog.alreadyInCatalog')
                                : t('items.addDialog.alreadyStocked', {
                                    location: locationName,
                                  })}
                            </span>
                          )}
                        </div>
                      )
                    })}
                    {templateRows.length > 0 && (
                      // biome-ignore lint/a11y/useSemanticElements: an ARIA group of options inside a listbox; a fieldset is not allowed there
                      <div
                        role="group"
                        aria-label={t('common.templateSuggestions')}
                        className="divide-y divide-accessory-default"
                      >
                        <div
                          aria-hidden="true"
                          className="px-3 py-1 text-xs text-foreground-muted"
                        >
                          {t('common.templateSuggestions')}
                        </div>
                        {options.map((opt, index) => {
                          if (opt.kind !== 'template') return null
                          const active = index === activeIndex
                          return (
                            // biome-ignore lint/a11y/useFocusableInteractive: virtual focus via aria-activedescendant on the combobox input
                            // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the combobox input's onKeyDown
                            <div
                              key={`template-${opt.entry.key}`}
                              id={`${listboxId}-opt-${index}`}
                              role="option"
                              aria-selected={active}
                              aria-disabled={lock.locked}
                              className={cn(
                                'px-3 py-2 text-sm capitalize',
                                lock.locked
                                  ? 'text-foreground-muted cursor-not-allowed'
                                  : 'cursor-pointer',
                                active &&
                                  !lock.locked &&
                                  'bg-background-elevated',
                              )}
                              onMouseEnter={() => {
                                if (!lock.locked) setActiveIndex(index)
                              }}
                              onClick={() => handleSelectOption(opt)}
                            >
                              {suggestionText(opt.entry.names, language)}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                }
              />
              {showCreateReadOnly && (
                <p className="text-sm text-foreground-muted">
                  {t('items.createReadOnly')}
                </p>
              )}
              {createOnly && hasExactMatch && (
                <p className="text-sm text-foreground-muted">
                  {t('items.addDialog.alreadyExists')}
                </p>
              )}
              {alreadyStockedExactMatch && (
                <p className="text-sm text-foreground-muted">
                  {t('items.addDialog.alreadyStockedHere', {
                    name: displayName(alreadyStockedExactMatch),
                    location: activeLocation?.name ?? '',
                  })}
                </p>
              )}
            </div>
            {showSections && (
              <>
                <SectionHeading>
                  {t('common.headingEveryLocation', {
                    heading: t('items.form.stockSettingsHeading'),
                  })}
                </SectionHeading>
                {/* The Info tab's fields (B2), each with its fold (T26) */}
                <StockSettingsFields
                  ids={{
                    consumable: 'new-item-consumable',
                    packageUnit: 'new-item-package-unit',
                    consumeAmount: 'new-item-consume-amount',
                  }}
                  consumable={consumable}
                  onConsumableChange={handleConsumableChange}
                  packageUnitNames={packageUnitNames}
                  onPackageUnitNamesChange={setPackageUnitNames}
                  consumeAmount={consumeAmount}
                  consumeAmountStep={consumeAmountStep({
                    targetUnit,
                    amountPerPackage,
                  })}
                  onConsumeAmountStep={(next) => {
                    setConsumeAmount(next)
                    setConsumeDraft(undefined)
                  }}
                  consumeAmountInputProps={consumeAmountInputProps}
                  consumeAmountUnit={
                    targetUnit === 'measurement'
                      ? unitName(measurementUnitNames) || defaultPackageUnit
                      : unitName(packageUnitNames) || defaultPackageUnit
                  }
                  consumeAmountError={consumeAmountError}
                  readOnly={false}
                  consumableDisabled={fixedConsumable !== undefined}
                  consumableNote={context?.consumableNote}
                  was={{
                    packageUnit: was('packageUnitNames'),
                    consumeAmount: was('consumeAmount'),
                  }}
                />
                {/* Hidden for a non-consumable item, like on the Info tab */}
                {consumable && (
                  <MeasurementFields
                    ids={{
                      targetUnit: 'new-item-target-unit',
                      measurementUnit: 'new-item-measurement-unit',
                      amountPerPackage: 'new-item-amount-per-package',
                    }}
                    targetUnit={targetUnit}
                    // A plain setter: a new item has no stock to convert
                    onTargetUnitChange={(checked) =>
                      setTargetUnit(checked ? 'measurement' : 'package')
                    }
                    measurementUnitNames={measurementUnitNames}
                    onMeasurementUnitNamesChange={setMeasurementUnitNames}
                    amountPerPackage={amountPerPackage}
                    onAmountPerPackageChange={setAmountPerPackage}
                    measurementUnitError={measurementUnitError}
                    amountPerPackageError={amountPerPackageError}
                    readOnly={false}
                    was={{
                      measurementUnit: was('measurementUnitNames'),
                      amountPerPackage: was('amountPerPackage'),
                    }}
                  />
                )}
                {showTagsSection && (
                  <>
                    <SectionHeading>
                      {t('common.headingEveryLocation', {
                        heading: t('items.addDialog.tagsHeading'),
                      })}
                    </SectionHeading>
                    {tagsFailed ? (
                      <p className="text-sm text-foreground-muted">
                        {t('items.addDialog.tagsLoadFailed')}
                      </p>
                    ) : waitingForTags ? (
                      <p
                        id={tagsLoadingId}
                        className="text-sm text-foreground-muted"
                      >
                        {t('items.addDialog.tagsLoading')}
                      </p>
                    ) : (
                      <>
                        {/* One dropdown menu per tag type (design B14), so
                          the dialog stays short. The item Tags tab keeps
                          its badges. */}
                        <div className="space-y-2">
                          {sortedTagTypes.map((tagType) => (
                            <StoredTagTypeMenu
                              key={tagType.id}
                              tagType={tagType}
                              plannedRows={plannedRowsOf({ id: tagType.id })}
                              shownIds={shownIds}
                              onToggle={toggleBadge}
                              describedBy={createsTags ? noteId : undefined}
                              lockedIds={lockedTagIds}
                            />
                          ))}
                          {/* A tag type the household lacks: a new row,
                            drawn from the plan (it has no id to read tags
                            with) */}
                          {displayPlan.tagTypes.map((type) => (
                            <TagTypeMenu
                              key={newTagId(type.key)}
                              heading={{ names: type.names, isNew: true }}
                              rows={mergePlannedRows(
                                [],
                                plannedRowsOf({ key: type.key }),
                              )}
                              shownIds={shownIds}
                              onToggle={toggleBadge}
                              describedBy={createsTags ? noteId : undefined}
                            />
                          ))}
                        </div>
                        {/* What Create adds (B4). Not a live region: it
                          changes on every toggle, and each "new" menu item
                          names it in `aria-describedby` (section 9). */}
                        {createsTags && (
                          <p
                            id={noteId}
                            className="text-sm text-foreground-muted"
                          >
                            {t('items.addDialog.newRowsNote')}
                            {noteChosen.length > 0 && (
                              <span className="block">
                                {t('items.addDialog.newTags', {
                                  count: noteChosen.length,
                                  names: nameList(noteChosen),
                                })}
                              </span>
                            )}
                            {noteParents.length > 0 && (
                              <span className="block">
                                {t('items.addDialog.newParentTags', {
                                  count: noteParents.length,
                                  names: nameList(noteParents),
                                })}
                              </span>
                            )}
                            {createPlan.tagTypes.length > 0 && (
                              <span className="block">
                                {t('items.addDialog.newTagTypes', {
                                  count: createPlan.tagTypes.length,
                                  names: nameList(createPlan.tagTypes),
                                })}
                              </span>
                            )}
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </DialogMain>
          {/* Outside the scrolling body, right above the buttons, so a failed
            save is seen also when the body is scrolled (design T21) */}
          {(tagsCreateError ?? saveError) && (
            <p
              role="alert"
              className="mx-4 mt-3 text-sm text-status-error-foreground"
            >
              {tagsCreateError ?? saveError}
            </p>
          )}
          <DialogFooter>
            <Button variant="neutral-outline" onClick={handleClose}>
              {t('common.cancel')}
            </Button>
            {showCreate && (
              <Button
                ref={createButtonRef}
                onClick={handleCreate}
                disabled={
                  !trimmed || lock.locked || fieldsInvalid || waitingForTags
                }
                aria-describedby={waitingForTags ? tagsLoadingId : undefined}
                isLoading={lock.locked}
              >
                {t('items.addDialog.createButton', { name: trimmed })}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
