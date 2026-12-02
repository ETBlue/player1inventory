import { useNavigate } from '@tanstack/react-router'
import { Check, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplyItemTemplateDialog } from '@/components/item/ApplyTemplateDialog'
import { useUnitSuggestions } from '@/components/item/UnitSuggestions'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAddItemToLocation, useCreateItem, useItems } from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import type { ApplyCurrent, TemplateTagMatch } from '@/lib/applyTemplate'
import {
  compareRowsByName,
  rowNameEquals,
  rowNameIncludes,
} from '@/lib/catalogNameRows'
import {
  fieldNames,
  hasAnyName,
  nameFieldText,
  namesFromField,
  withNameFieldText,
} from '@/lib/nameField'
import {
  suggest,
  suggestionText,
  type TemplateSuggestion,
} from '@/lib/templateSuggestions'
import { cn } from '@/lib/utils'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  displayName as nameIn,
  normaliseNames,
  type PantryItem,
} from '@/types'

// What an applied template gave beyond the name and the package unit
// (catalog names task P.3)
interface AppliedTemplateValues {
  tagIds: string[]
  /** The applied tags' names, to list them under the fields */
  tagNames: Required<LocalizedNames>[]
  measurementUnitNames: LocalizedNames
  amountPerPackage: number | undefined
  consumeAmount: number
  targetUnit: 'package' | 'measurement'
}

// The create defaults: nothing applied
const NOTHING_APPLIED: AppliedTemplateValues = {
  tagIds: [],
  tagNames: [],
  measurementUnitNames: {},
  amountPerPackage: undefined,
  consumeAmount: 1,
  targetUnit: 'package',
}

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
}

// The "Add" dialog is a searchable combobox over all items the user can access.
// Typing filters the global catalog by name. Selecting an item already in the
// catalog stocks it in the active location (copy-on-add); when nothing matches,
// a "Create" option creates a brand-new global item stocked here.
export function NewItemDialog({
  open,
  onOpenChange,
  initialName = '',
  onSuccess,
}: NewItemDialogProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const navigate = useNavigate()
  // Mode-agnostic since PR 2 Task 9b. The dialog used to be create-only in
  // cloud, on two premises that are both false now: cloud items DO carry a
  // `stockId` (the `PantryData` join sets one — hooks/useItems.ts) and
  // `useAddItemToLocation` is dual-mode, sending `addItemToLocation` in cloud
  // rather than writing Dexie. Nothing below branches on the data mode.
  const { activeLocation } = useActiveLocation()
  const createItem = useCreateItem()
  const addItemToLocation = useAddItemToLocation()
  // The full accessible catalog: every global Item joined with active-location
  // stock. `stockId` is undefined when the item is not stocked here yet.
  const { data: allItems = [] } = useItems()

  const [name, setName] = useState(initialName)
  // The package unit as a map: typing sets the app language, a unit
  // suggestion sets both languages (catalog names, plan task F.3)
  const [packageUnitNames, setPackageUnitNames] = useState<LocalizedNames>({})
  const packageUnitSuggestions = useUnitSuggestions({
    value: packageUnitNames,
    onChange: setPackageUnitNames,
    // The field has no fold, so typing keeps only the app language
    fold: false,
  })
  // What an applied template gave (catalog names task P.3). The dialog has
  // fields for the name and the package unit only; the rest is kept here,
  // listed under the fields, and passed to the create. The defaults are the
  // create's own: consume 1 package, no measurement unit, no tags.
  const [appliedNames, setAppliedNames] = useState<LocalizedNames>({})
  const [applied, setApplied] = useState<AppliedTemplateValues>(NOTHING_APPLIED)
  // Index of the keyboard-highlighted option in the combined options list.
  const [activeIndex, setActiveIndex] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  // The message for a failed save, shown inline like `ShelfFilterPicksDialog`
  // does. The dialog stays open, so the person can try again.
  const [saveError, setSaveError] = useState<string | undefined>(undefined)

  const listboxId = useId()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const trimmed = name.trim()
  const lower = trimmed.toLowerCase()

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
  const showCreate = canEditCatalog && trimmed.length > 0 && !hasExactMatch
  // Where Create would have shown, a household member is told why it is not
  // there (households H5). Only once the role is known: it may be an owner.
  const showCreateReadOnly =
    roleKnown && !canEditCatalog && trimmed.length > 0 && !hasExactMatch

  // Item templates whose names contain the text (catalog names task P.2,
  // design *Template suggestions*). They join this dialog's own list, after
  // the Create row, in a "Suggested names" group: the name field already
  // has a list, so a second popover would cover it. So there is never a
  // second popover next to the package unit list. Shown only with the
  // Create row: it needs `canEditCatalog` (not for a household member) and
  // a name no item has. A template with the name of an item the household
  // already has is left out: that item is in the list above.
  const templateRows = useMemo(
    () =>
      showCreate
        ? suggest('item', trimmed).filter(
            (entry) =>
              !allItems.some((item) =>
                NAME_LANGUAGES.some((lang) =>
                  rowNameEquals(item, entry.names[lang]),
                ),
              ),
          )
        : [],
    [showCreate, trimmed, allItems],
  )
  // The picked template. A pick does not change the name and does not
  // create the item: it opens the apply dialog (catalog names task P.3).
  const [pickedTemplate, setPickedTemplate] =
    useState<TemplateSuggestion<'item'> | null>(null)
  // What the apply dialog compares the template with: the typed name, the
  // package unit field and what an earlier Apply gave
  const templateCurrent: ApplyCurrent = {
    names: fieldNames(name, language, appliedNames),
    tagIds: applied.tagIds,
    settings: {
      packageUnitNames,
      measurementUnitNames: applied.measurementUnitNames,
      amountPerPackage: applied.amountPerPackage,
      consumeAmount: applied.consumeAmount,
      targetUnit: applied.targetUnit,
    },
  }
  const applyTemplate = (
    next: ApplyCurrent,
    tagMatches: readonly TemplateTagMatch[],
  ) => {
    setName(nameFieldText(next.names, language))
    setAppliedNames(next.names)
    if (next.settings) {
      const tagIds = [...(next.tagIds ?? [])]
      setPackageUnitNames(next.settings.packageUnitNames)
      setApplied({
        tagIds,
        tagNames: tagMatches
          .filter((match) => match.tagId && tagIds.includes(match.tagId))
          .map((match) => match.names),
        measurementUnitNames: next.settings.measurementUnitNames,
        amountPerPackage: next.settings.amountPerPackage,
        consumeAmount: next.settings.consumeAmount,
        targetUnit: next.settings.targetUnit,
      })
    }
    setPickedTemplate(null)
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
    trimmed.length > 0 && exactMatchItem?.stockId && activeLocation
      ? exactMatchItem
      : undefined

  // Flattened option list for keyboard navigation: the matching items, then
  // the create row (if present), then the template rows.
  const options = useMemo<Option[]>(() => {
    const opts: Option[] = matches.map((item) => ({ kind: 'item', item }))
    if (showCreate) opts.push({ kind: 'create', name: trimmed })
    for (const entry of templateRows) opts.push({ kind: 'template', entry })
    return opts
  }, [matches, showCreate, trimmed, templateRows])

  // Selectable options exclude items already stocked in the active location —
  // in both modes, since `stockId` now means the same thing in both.
  const isSelectable = useCallback(
    (opt: Option) => opt.kind !== 'item' || !opt.item.stockId,
    [],
  )

  // Keep the highlight on the SAME option whenever the option set changes,
  // by its identity, not its place. Typing one more letter can drop an item
  // above the Create row, and a template row then takes the Create row's old
  // place: keeping the place would make Enter open the apply dialog by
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
    setPackageUnitNames({})
    setAppliedNames({})
    setApplied(NOTHING_APPLIED)
    setPickedTemplate(null)
    setActiveIndex(0)
    setSaveError(undefined)
  }

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  const handleCreate = async () => {
    if (!trimmed || submitting) return
    setSubmitting(true)
    setSaveError(undefined)
    let item: Awaited<ReturnType<typeof createItem.mutateAsync>>
    try {
      item = await createItem.mutateAsync({
        name: trimmed,
        // The name and the unit are stored under the app language, not
        // guessed from the text (catalog names, plan task F.2). An applied
        // template adds its other language (task P.3).
        names: namesFromField(trimmed, language, appliedNames),
        tagIds: applied.tagIds,
        vendorIds: [],
        // The create defaults, or what an applied template gave (P.3).
        // No `consumeAmount` unless a template gave one: the item then gets
        // the shared create default of 1.
        targetUnit: applied.targetUnit,
        ...(applied.consumeAmount !== NOTHING_APPLIED.consumeAmount
          ? { consumeAmount: applied.consumeAmount }
          : {}),
        ...(hasAnyName(applied.measurementUnitNames)
          ? {
              measurementUnit: nameIn(
                normaliseNames(applied.measurementUnitNames),
                language,
              ),
              measurementUnitNames: normaliseNames(
                applied.measurementUnitNames,
              ),
            }
          : {}),
        ...(applied.amountPerPackage !== undefined
          ? { amountPerPackage: applied.amountPerPackage }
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
      // A failed save: say so and keep the dialog open with the name typed.
      // (Offline, `offlineWriteLink` also shows its own toast.)
      setSaveError(t('items.addDialog.createFailed', { name: trimmed }))
      return
    } finally {
      setSubmitting(false)
    }
    if (!item) return
    handleClose()
    if (onSuccess) {
      onSuccess(item as PantryItem)
    } else {
      navigate({ to: '/items/$id', params: { id: (item as PantryItem).id } })
    }
  }

  const handleSelectExisting = async (item: PantryItem) => {
    // Copy-on-add. No-op-safe: if the item is already stocked here, the
    // operation returns the existing row without resetting quantities.
    // Both modes: Dexie writes the row locally, `addItemToLocation` does the
    // same copy-on-add server-side in cloud (hooks/useItems.ts).
    if (submitting) return
    setSubmitting(true)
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
    } finally {
      setSubmitting(false)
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
  }

  const handleSelectOption = (opt: Option) => {
    if (!isSelectable(opt)) return
    if (opt.kind === 'template') {
      setPickedTemplate(opt.entry)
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

  // The applied values this dialog has no field for, listed under the
  // fields so the person sees what the create will hold (task P.3)
  const shownUnit = (names: LocalizedNames) =>
    nameIn(normaliseNames(names), language)
  const labelled = (label: string, value: string) =>
    t('common.templateApply.line', { label, value })
  const appliedParts: string[] = []
  if (hasAnyName(applied.measurementUnitNames)) {
    appliedParts.push(
      labelled(
        t('items.form.measurementUnit.label'),
        shownUnit(applied.measurementUnitNames),
      ),
    )
  }
  if (applied.amountPerPackage !== undefined) {
    appliedParts.push(
      labelled(
        t('items.form.amountPerPackage.label'),
        String(applied.amountPerPackage),
      ),
    )
  }
  if (
    applied.consumeAmount !== NOTHING_APPLIED.consumeAmount ||
    applied.targetUnit !== NOTHING_APPLIED.targetUnit
  ) {
    const unit =
      applied.targetUnit === 'measurement'
        ? shownUnit(applied.measurementUnitNames)
        : shownUnit(packageUnitNames) || t('common.defaultPackageUnit')
    appliedParts.push(
      labelled(
        t('items.form.consumeAmount.label'),
        `${applied.consumeAmount} ${unit}`,
      ),
    )
  }
  if (applied.tagNames.length > 0) {
    appliedParts.push(
      labelled(
        t('common.templateApply.tagsHeading'),
        applied.tagNames
          .map((names) => nameIn(names, language))
          .join(t('common.templateApply.nameSeparator')),
      ),
    )
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('items.addDialog.title')}</DialogTitle>
        </DialogHeader>
        <DialogMain className="space-y-4">
          <div className="space-y-2">
            {/* The app-language field only, no fold (catalog names, plan
                task F.2; decision D3). Not required: the field is a search
                too, and an empty search shows the whole catalog. The list of
                matches sits in the `suggestions` slot, right under it. */}
            <LocalizedNameField
              id={inputId}
              ref={inputRef}
              label={t('common.nameLabel')}
              value={withNameFieldText({}, language, name)}
              onChange={(next) => {
                setName(nameFieldText(next, language))
                setSaveError(undefined)
              }}
              required={false}
              fold={false}
              autoFocus
              inputClassName="capitalize"
              placeholder={t('items.addDialog.searchPlaceholder')}
              onKeyDown={handleKeyDown}
              inputProps={{
                role: 'combobox',
                'aria-expanded': options.length > 0,
                'aria-controls': listboxId,
                'aria-autocomplete': 'list',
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
                          className={cn(
                            'flex items-center gap-2 px-3 py-2 text-sm cursor-pointer text-importance-primary-foreground',
                            active && 'bg-background-elevated',
                          )}
                          onMouseEnter={() => {
                            if (isSelectable(opt)) setActiveIndex(index)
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
                    const stocked = !!opt.item.stockId
                    return (
                      // biome-ignore lint/a11y/useFocusableInteractive: virtual focus via aria-activedescendant on the combobox input
                      // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the combobox input's onKeyDown
                      <div
                        key={opt.item.id}
                        id={id}
                        role="option"
                        aria-selected={active}
                        aria-disabled={stocked}
                        className={cn(
                          'flex items-center justify-between gap-2 px-3 py-2 text-sm capitalize',
                          stocked
                            ? 'text-foreground-muted cursor-not-allowed'
                            : 'cursor-pointer',
                          active && !stocked && 'bg-background-elevated',
                        )}
                        onMouseEnter={() => {
                          if (isSelectable(opt)) setActiveIndex(index)
                        }}
                        onClick={() => handleSelectOption(opt)}
                      >
                        <span className="truncate">
                          {displayName(opt.item)}
                        </span>
                        {stocked && (
                          <span className="flex items-center gap-1 text-xs normal-case shrink-0">
                            <Check className="h-3 w-3" />
                            {t('items.addDialog.alreadyStocked')}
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
                            className={cn(
                              'px-3 py-2 text-sm cursor-pointer capitalize',
                              active && 'bg-background-elevated',
                            )}
                            onMouseEnter={() => setActiveIndex(index)}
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
            {alreadyStockedExactMatch && (
              <p className="text-sm text-foreground-muted">
                {t('items.addDialog.alreadyStockedHere', {
                  name: displayName(alreadyStockedExactMatch),
                  location: activeLocation?.name ?? '',
                })}
              </p>
            )}
          </div>
          {saveError && (
            <p role="alert" className="text-sm text-status-error-foreground">
              {saveError}
            </p>
          )}
          {showCreate && (
            // The app-language field, no fold (a create dialog, D3), with
            // unit suggestions. A pick still stores both languages.
            <LocalizedNameField
              id="new-item-package-unit"
              label={t('items.addDialog.packageUnitLabel')}
              value={packageUnitNames}
              required={false}
              fold={false}
              placeholder={t('items.addDialog.packageUnitPlaceholder')}
              {...packageUnitSuggestions}
            />
          )}
          {showCreate && appliedParts.length > 0 && (
            <p className="text-sm text-foreground-muted">
              {t('common.templateApply.appliedSummary', {
                list: appliedParts.join(
                  t('common.templateApply.listSeparator'),
                ),
              })}
            </p>
          )}
        </DialogMain>
        <DialogFooter>
          <Button variant="neutral-outline" onClick={handleClose}>
            {t('common.cancel')}
          </Button>
          {showCreate && (
            <Button
              onClick={handleCreate}
              disabled={!trimmed || submitting}
              isLoading={submitting}
            >
              {t('items.addDialog.createButton', { name: trimmed })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
      {/* Mounted only while a template is picked: it reads the tag lists */}
      {pickedTemplate && (
        <ApplyItemTemplateDialog
          entry={pickedTemplate}
          current={templateCurrent}
          onApply={applyTemplate}
          onCancel={() => setPickedTemplate(null)}
          returnFocusRef={inputRef}
        />
      )}
    </Dialog>
  )
}
