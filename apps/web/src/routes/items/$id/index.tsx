import { createFileRoute } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { ItemFormValues } from '@/components/item/ItemForm'
import { ItemForm } from '@/components/item/ItemForm'
import { ItemNutrientsSection } from '@/components/item/ItemNutrientsSection'
import {
  ItemSettingsChangeLines,
  ItemSettingsChangeTables,
} from '@/components/item/ItemSettingsChangeSummary'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  useApplyUnitSwitch,
  useDeleteItem,
  useItem,
  useUpdateItem,
} from '@/hooks'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { useItemLayout } from '@/hooks/useItemLayout'
import { useItemStocks } from '@/hooks/useItemStocks'
import { useLocations } from '@/hooks/useLocations'
import { useNameProposalFills } from '@/hooks/useNameProposalFills'
import { useNameProposals } from '@/hooks/useNameProposals'
import type { NameFill } from '@/hooks/useNameSuggestions'
import {
  useEffects,
  useItemNutrients,
  useNutrients,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipes } from '@/hooks/useRecipes'
import type { ItemNameMaps } from '@/lib/catalogNameInput'
import { rowNames, rowUnitNames } from '@/lib/catalogNameRows'
import type {
  ConversionEdits,
  ItemSettingsPlan,
} from '@/lib/itemSettingsChange'
import {
  CONVERSION_LOCK_NOTE_KEY,
  conversionEditState,
  conversionsWithEdits,
  editsFromPlan,
  locationRolesStatus,
  planItemSettingsChange,
  recipeUpdatesFor,
  switchedToUnitOf,
} from '@/lib/itemSettingsChange'
import type { Language } from '@/lib/language'
import { linksForSave, sameLinks } from '@/lib/linkField'
import { showSaveError } from '@/lib/saveError'
import type {
  Item,
  Link,
  PantryItem,
  StockConfigFields,
  StockFields,
} from '@/types'
import {
  isConsumable,
  isStockActive,
  displayName as nameIn,
  normaliseNames,
} from '@/types'

export const Route = createFileRoute('/items/$id/')({
  component: ItemInfoTab,
})

function itemToFormValues(item: PantryItem): ItemFormValues {
  return {
    packedQuantity: item.packedQuantity,
    unpackedQuantity: item.unpackedQuantity ?? 0,
    dueDate: item.dueDate
      ? (item.dueDate.toISOString().split('T')[0] ?? '')
      : '',
    estimatedDueDays: item.estimatedDueDays ?? '',
    names: rowNames(item),
    // `links` is always a list: a read fills a missing one
    // (`withItemNames`, `deserializeItem`), `?? []` covers a cache entry
    // from before plan PR L2
    links: item.links ?? [],
    description: item.description ?? '',
    packageUnitNames: rowUnitNames(item, 'packageUnit'),
    measurementUnitNames: rowUnitNames(item, 'measurementUnit'),
    amountPerPackage: item.amountPerPackage ?? '',
    targetUnit: item.targetUnit,
    targetQuantity: item.targetQuantity,
    refillThreshold: item.refillThreshold,
    // The Info tab does not show or save the switch (`buildInfoUpdates`
    // sends no stock field). It is set from the active location only so the
    // form value matches the stored row and never reads as a change.
    isActive: isStockActive(item),
    // 0 means "no step size configured" and is shown as stored — the
    // fabricated 1 made an unconfigured item look set up. New items no longer
    // start at 0 (the default became 1 on 2026-08-24), but an explicit 0, an
    // imported 0 or an item created while that default was live still reaches
    // here. (`??` never fires: `consumeAmount` is a required number on `Item`,
    // backfilled for every pre-v16 row by the v16 upgrade and always set by
    // `createItem`.)
    consumeAmount: item.consumeAmount ?? 0,
    // Read explicit expirationMode; fall back to inference for items created
    // before this field was added (pre-migration existing data).
    expirationMode:
      item.expirationMode ??
      (item.estimatedDueDays != null
        ? 'days from purchase'
        : item.dueDate
          ? 'date'
          : 'disabled'),
    expirationThreshold: item.expirationThreshold ?? '',
    // A missing value means consumable (`isConsumable`).
    consumable: isConsumable(item),
  }
}

// A wider update type that allows explicit `undefined` for optional fields.
// Passing `undefined` tells Dexie (local) to clear those properties and
// tells toUpdateItemInput() (cloud) to send null so the server clears them.
// We need a separate type here because `exactOptionalPropertyTypes: true`
// prevents assigning `undefined` to fields typed as `?: T` on `Partial<Item>`.
type ItemInfoUpdatePayload = Omit<
  Partial<Item>,
  | 'description'
  | 'packageUnit'
  | 'measurementUnit'
  | 'amountPerPackage'
  | 'estimatedDueDays'
  | 'expirationThreshold'
  | 'expirationMode'
> & {
  description?: string | undefined
  packageUnit?: string | undefined
  measurementUnit?: string | undefined
  amountPerPackage?: number | undefined
  estimatedDueDays?: number | undefined
  expirationThreshold?: number | undefined
  expirationMode?: StockConfigFields['expirationMode']
}

// Build the Info-tab update payload: the item's identity plus its GLOBAL stock
// configuration. Per-location state (quantities, targets, this location's due
// date) is persisted separately by the Stock tab and is intentionally absent.
//
// The name and the two units are sent twice (catalog names, plan task D.5):
// the three MAPS go in `newNames` (`infoNameMaps`), and the old single fields
// carry the name and units as shown in `language`. With a map the server
// ignores the old field; a local write uses it as the mirror.
function buildInfoUpdates(
  values: ItemFormValues,
  language: Language,
  savedLinks: readonly Link[],
): ItemInfoUpdatePayload {
  const maps = infoNameMaps(values)
  const packageUnit = nameIn(maps.packageUnitNames, language)
  const measurementUnit = nameIn(maps.measurementUnitNames, language)
  const updates: ItemInfoUpdatePayload = {
    name: nameIn(maps.names, language),
    // `undefined` (the key present) clears the unit, as for the fields below
    packageUnit: packageUnit ? packageUnit : undefined,
    measurementUnit: measurementUnit ? measurementUnit : undefined,
    targetUnit: values.targetUnit,
    consumeAmount: values.consumeAmount,
    expirationMode: values.expirationMode,
    // The measurement and expiration fields below are sent as they are in
    // the form, also when the item is not consumable: hidden values are
    // KEPT, so turning Consumable on again restores them (design, PR 2).
    consumable: values.consumable,
  }

  // Assign undefined (not delete) so toUpdateItemInput() sees the key as
  // present and sends null to the server — intentionally clearing the field
  // when the user leaves it blank.
  // The links only when they changed (catalog templates plan task L2.4), so
  // a save of another field never rewrites them. Trimmed, empty rows dropped,
  // every kind kept (`linksForSave`). `[]` clears them. The server and the
  // local writer write the `wikidataUrl` mirror themselves.
  const links = linksForSave(values.links, 'item')
  if (!sameLinks(links, savedLinks)) updates.links = links
  updates.description = values.description.trim()
    ? values.description
    : undefined
  updates.amountPerPackage = values.amountPerPackage
    ? Number(values.amountPerPackage)
    : undefined
  updates.expirationThreshold = values.expirationThreshold
    ? Number(values.expirationThreshold)
    : undefined
  // "Expires in N days" only exists in that mode; clear it otherwise. The
  // per-location `dueDate` is the Stock tab's to clear.
  updates.estimatedDueDays =
    values.expirationMode === 'days from purchase' && values.estimatedDueDays
      ? Number(values.estimatedDueDays)
      : undefined

  return updates
}

// The three maps of the form, trimmed, for the write hooks' `newNames`. Each
// holds every language: the form changed only the app language, so the
// other language is sent back as it was.
function infoNameMaps(values: ItemFormValues): Required<ItemNameMaps> {
  return {
    names: normaliseNames(values.names),
    packageUnitNames: normaliseNames(values.packageUnitNames),
    measurementUnitNames: normaliseNames(values.measurementUnitNames),
  }
}

// Everything the confirm dialog previews, captured at submit time so what it
// shows is exactly what it will write: the first write invalidates the stock
// queries, and a preview recomputed from those must not shift under the user.
// The plan's fields are explained in `lib/itemSettingsChange.ts`.
//
// `edits` are the new Target and Refill of each location, as typed in the
// dialog (shelf design C29; plan PR E, task E.4). Only a change that turns
// Consumable off has any: a plain unit switch stays text.
type PendingSave = ItemSettingsPlan & {
  values: ItemFormValues
  edits: ConversionEdits
  /** The picked AI names, written by `applyNames` after the save (M2c) */
  fills: NameFill[]
}

function ItemInfoTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { unit: unitName, defaultPackageUnit } = useUnitName()
  const { id } = Route.useParams()
  const { data: item } = useItem(id)
  const updateItem = useUpdateItem()
  // A household member sees the item's catalog fields read only (households
  // H5 task F.5): readOnly fields, no Save and no Delete. The unit-switch
  // dialog is reached only through Save, so it cannot open either.
  const { canEditCatalog, roleKnown, canEditLocation } = usePermissions()
  // The AI and template proposals of the item's empty name and unit
  // languages, in a dropdown under each field (catalog templates plan PR
  // M2c). Not for a household member: the fields are read only
  const nameProposals = useNameProposals({
    kind: 'item',
    row: item,
    enabled: canEditCatalog,
  })
  // A picked AI suggestion is saved through `applyNames`, as Approve on the
  // Missing names page saves it (owner decision 2026-12-13). The item's own
  // write leaves that language out; `applyNames` runs after it
  const proposalFills = useNameProposalFills({ kind: 'item', targetId: id })
  // The form lock (design guide, *Patterns › Forms*, *While a save runs*).
  // It covers the item's own write AND `applyNames` after it, so Save spins
  // until both are done. It starts when the write starts: at Save, or at
  // the converted amounts dialog's Confirm, never when Save only opens that
  // dialog (form lock design, trap T10).
  const lock = useFormLock()
  const deleteItem = useDeleteItem()
  const { registerDirtyState, registerSaveControl, saveSlot } = useItemLayout()
  const { goBack } = useAppNavigation()
  const [savedAt, setSavedAt] = useState(0)

  const { data: allRecipes, isError: recipesFailed } = useRecipes()
  // The atomic unit switch — the item, every location's stock and every
  // affected recipe in one transaction. Dual-mode since PR 3c.
  const applyUnitSwitch = useApplyUnitSwitch()

  // Every location's stock row for this item, plus the locations to name and
  // order them by. Both hooks are dual-mode since PR 2, and since PR 3c so is
  // `useApplyUnitSwitch` — so `planItemSettingsChange` builds the stock
  // conversions in BOTH modes and the dialog lists the same rows either way.
  const { data: stocks, isError: stocksFailed } = useItemStocks(id)
  const { data: locations, isError: locationsFailed } = useLocations()

  // `handleSubmit` decides whether the converted amounts dialog opens from
  // `allRecipes` and `stocks`. While either has not loaded it would count no
  // recipe and no location, skip the dialog and save: the recipe warning is
  // lost, and a unit switch leaves recipe amounts and stock in the old unit
  // (bug 2026-11-26, `docs/features/items/2026-11-26-bug-save-before-recipes-load.md`).
  // So Save stays off until both are here. Keyed on `data`, not `isLoading`:
  // a read that failed with nothing cached has no data and is not loading.
  // `locations` is left out on purpose: it only names and orders the rows
  // of the dialog, and a missing name falls back to the location id.
  const readsMissing = allRecipes === undefined || stocks === undefined
  // A failed read never fills in by itself, so say why Save is off. While
  // the reads are only loading, say nothing.
  const readsFailed = readsMissing && (recipesFailed || stocksFailed)

  const [pending, setPending] = useState<PendingSave | null>(null)
  // While the converted amounts dialog is open, the answer to the save that
  // opened it: `true` once Confirm's write worked, `false` on Cancel or a
  // failed write. The unsaved-changes dialog's Save waits on it (owner's flow,
  // design 2026-11-25): that dialog stays open under this one.
  const pendingAnswerRef = useRef<((saved: boolean) => void) | null>(null)
  const answerPending = (saved: boolean) => {
    const answer = pendingAnswerRef.current
    pendingAnswerRef.current = null
    answer?.(saved)
  }

  if (!item) return null

  const formValues = itemToFormValues(item)

  const persistInfo = async (values: ItemFormValues) => {
    // Cast to Partial<Item> — the wider payload type is compatible at runtime;
    // the cast is needed because exactOptionalPropertyTypes disallows undefined on Partial<Item>.
    await updateItem.mutateAsync({
      id,
      updates: buildInfoUpdates(
        values,
        language,
        formValues.links,
      ) as Partial<Item>,
      newNames: infoNameMaps(values),
    })
  }

  // A save stays on the page (design 2026-11-24, part A). Bumping `savedAt`
  // makes `ItemForm` take the saved values as its new clean state, so Save is
  // disabled again and the tab's dirty guard is not armed. Only Delete leaves.
  const finishSave = () => {
    setSavedAt((n) => n + 1)
    toast.success(t('items.detail.saved'))
  }

  // Caught here because `ItemForm` does not await `onSubmit`: a failed save
  // would otherwise be an unhandled rejection with nothing on screen. The form
  // keeps the typed values and stays dirty, so Save can be pressed again.
  const doSave = async (
    values: ItemFormValues,
    fills: NameFill[],
  ): Promise<boolean> =>
    // A second press while the lock runs is refused: `undefined`, not saved
    (await lock.run(async () => {
      try {
        await persistInfo(values)
      } catch (err) {
        showSaveError(err)
        return false
      }
      if (!(await applyNameFills(fills))) return false
      finishSave()
      return true
    })) ?? false

  // The picked AI names (plan PR M2c). A failure shows one message and the
  // form stays dirty, so Save can be pressed again; the item's other fields
  // were saved and a second save sends them unchanged
  const applyNameFills = async (fills: NameFill[]): Promise<boolean> => {
    if (fills.length === 0) return true
    try {
      await proposalFills.apply(fills)
      return true
    } catch (err) {
      showSaveError(err, { catalog: true })
      return false
    }
  }

  // A recipe's `defaultAmount` is stored in the item's own unit and snapped to
  // its consume amount, so changing either invalidates it. Both are GLOBAL
  // fields and live on this tab since v16 — this is a global → global rewrite.
  // (It used to hang off the Stock tab, where one location's edit rescaled
  // every recipe; that was the defect the field move fixes.)
  //
  // A unit switch invalidates the per-location quantities for the same reason:
  // `unpackedQuantity` / `targetQuantity` / `refillThreshold` are all held in
  // whichever unit the item is tracked in. Since v16 the factor
  // (`amountPerPackage`) is global too, so every location converts by the same
  // factor — which is what makes rewriting all of them well defined rather than
  // arbitrary, and why this shipped only once the field move had landed.
  // `packedQuantity` is deliberately never converted: it counts sealed
  // packages, which are packages in either mode.
  //
  // It answers whether the save worked. The top bar Save ignores the answer;
  // the unsaved-changes dialog's Save leaves the page only on `true`. When the
  // converted amounts dialog opens, the answer waits for it.
  const handleSubmit = async (submitted: ItemFormValues): Promise<boolean> => {
    // A second line of defense: Save is already off (`submitBlocked`).
    if (readsMissing) return false
    // The languages that hold a picked AI suggestion leave the item's own
    // write; `applyNames` writes them after it (plan PR M2c)
    const nameFillPlan = proposalFills.plan({
      names: submitted.names,
      packageUnitNames: submitted.packageUnitNames,
      measurementUnitNames: submitted.measurementUnitNames,
    })
    const values = { ...submitted, ...nameFillPlan.maps }
    const fills = nameFillPlan.fills
    // What else the save rewrites: the recipe amounts, every location's
    // numbers and the recipes the item leaves (`lib/itemSettingsChange.ts`).
    const { adjustments, conversions, toNonConsumable, removedFromRecipes } =
      planItemSettingsChange({
        item,
        next: values,
        recipes: allRecipes,
        stocks,
        locations,
        language,
      })
    // The dialog also opens when only the recipe warning has something to
    // say: an item with no stock to convert must still warn before it leaves
    // its recipes.
    if (
      adjustments.length > 0 ||
      conversions.length > 0 ||
      removedFromRecipes > 0
    ) {
      // A save already waiting (not reachable today: the dialog is modal)
      // is answered "not saved" before a new one starts.
      answerPending(false)
      const plan = {
        adjustments,
        conversions,
        toNonConsumable,
        removedFromRecipes,
      }
      setPending({ ...plan, values, edits: editsFromPlan(plan), fills })
      return new Promise<boolean>((resolve) => {
        pendingAnswerRef.current = resolve
      })
    }

    return doSave(values, fills)
  }

  // Writes the item's own configuration, the per-location rows and the recipe
  // amounts expressed in it — and navigates away only once every write has
  // landed.
  //
  // ONE transaction in BOTH modes since PR 3c: a Dexie transaction locally, a
  // `prisma.$transaction` in cloud behind the `applyUnitSwitch` mutation. They
  // are not independent edits — a failure partway would leave the item on the
  // new unit while some locations and recipes still hold old-unit numbers,
  // mixed units, silently, with nothing surfaced to the user.
  const handleConfirmAdjustments = async () => {
    // The button is off then; this is a second line of defense.
    if (!pending || confirmBlocked) return
    // Taken now, before the first `await`: `AlertDialogAction` closes the
    // dialog right after this handler starts, and that close runs
    // `handleCancelAdjustments`, which would answer `false` first.
    const answer = pendingAnswerRef.current
    pendingAnswerRef.current = null

    // Resolved up front, outside any transaction: the Dexie batch must be
    // handed finished rows (see applyUnitSwitchBatch on why it may not await
    // anything of its own).
    const recipeUpdates = recipeUpdatesFor(pending, allRecipes, id)

    // A failure is caught and shown: this runs straight off the dialog's
    // button. The dialog has already closed (`AlertDialogAction` closes it on
    // click), and nothing was written, because it is one transaction. The form
    // stays dirty, so Save opens the dialog again. The form is locked from
    // here (trap T10), and the answer is given inside the lock.
    const saved = await lock.run(async () => {
      try {
        await applyUnitSwitch.mutateAsync({
          itemId: id,
          updates: buildInfoUpdates(
            pending.values,
            language,
            formValues.links,
          ) as Partial<Item>,
          newNames: infoNameMaps(pending.values),
          // The numbers the person accepted or typed in the dialog (C29).
          stockConversions: conversionsWithEdits(pending, pending.edits).map(
            (conversion) => ({
              locationId: conversion.locationId,
              quantities: conversion.after as Partial<StockFields>,
            }),
          ),
          recipeUpdates,
        })
      } catch (err) {
        showSaveError(err)
        answer?.(false)
        return false
      }

      const fills = pending.fills
      setPending(null)
      if (!(await applyNameFills(fills))) {
        answer?.(false)
        return false
      }
      finishSave()
      answer?.(true)
      return true
    })
    // Refused because a save already runs: not saved
    if (saved === undefined) answer?.(false)
  }

  const handleCancelAdjustments = () => {
    setPending(null)
    answerPending(false)
  }

  const handleDelete = async () => {
    await deleteItem.mutateAsync({
      id: item.id,
      ...(item.vendorIds ? { vendorIds: item.vendorIds } : {}),
      ...(item.tagIds ? { tagIds: item.tagIds } : {}),
    })
    goBack()
  }

  const hasConversions = (pending?.conversions.length ?? 0) > 0
  // A location the person may not write (shelf design C33): its row is
  // read-only, and the dialog's save is off before any write. A field that
  // is not a whole number turns it off too (C29).
  const {
    lockedLocationIds,
    lockedReason,
    errors: editErrors,
    blocked: confirmBlocked,
  } = pending
    ? conversionEditState(pending, pending.edits, canEditLocation, {
        locationRoles: locationRolesStatus({
          data: locations,
          isError: locationsFailed,
        }),
      })
    : { lockedLocationIds: [], lockedReason: null, errors: {}, blocked: false }
  const switchedToUnit = switchedToUnitOf({
    targetUnit: pending?.values.targetUnit ?? 'package',
    shownMeasurementUnit: unitName(pending?.values.measurementUnitNames ?? {}),
    shownPackageUnit: unitName(pending?.values.packageUnitNames ?? {}),
    defaultPackageUnit,
  })

  return (
    <div className="p-4 pb-16 bg-background-elevated min-h-[100cqh]">
      {roleKnown && !canEditCatalog && (
        <ReadOnlyNote
          className="max-w-2xl mx-auto px-0"
          text={t('settings.catalogReadOnlyItem')}
        />
      )}
      {canEditCatalog && readsFailed && (
        <p
          role="alert"
          className="max-w-2xl mx-auto mb-4 text-sm text-status-error-foreground"
        >
          {t('items.detail.readsFailed')}
        </p>
      )}
      <ItemForm
        initialValues={formValues}
        sections={['info']}
        onSubmit={handleSubmit}
        onDirtyChange={registerDirtyState}
        onSaveControlChange={registerSaveControl}
        savedAt={savedAt}
        isPending={updateItem.isPending}
        lock={lock}
        submitBlocked={readsMissing}
        readOnly={!canEditCatalog}
        // Template names while typing, not for a household member (P.2)
        templateSuggestions={canEditCatalog}
        nameProposals={nameProposals}
        onNameProposalPick={proposalFills.onPick}
        submitSlot={saveSlot}
      />

      <AlertDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) handleCancelAdjustments()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {/* Turning Consumable off always uses this title, with or
                  without stock to convert (owner request 2026-11-26). */}
              {pending?.toNonConsumable
                ? t('items.detail.unitSwitchDialog.nonConsumableTitle')
                : hasConversions
                  ? t('items.detail.unitSwitchDialog.title')
                  : t('items.detail.recipeAdjustDialog.title')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          {/* Exactly one description element: Radix points the dialog's
              aria-describedby at it, so a second would duplicate the id.
              `ItemSettingsChangeLines` renders only spans for it. */}
          <AlertDialogDescription>
            {pending && (
              <ItemSettingsChangeLines
                plan={pending}
                fromConsumeAmount={item.consumeAmount}
                toConsumeAmount={pending.values.consumeAmount}
                switchedToUnit={switchedToUnit}
              />
            )}
          </AlertDialogDescription>

          {pending && (
            <ItemSettingsChangeTables
              plan={pending}
              edits={pending.edits}
              onEditsChange={(edits) =>
                setPending((current) =>
                  current ? { ...current, edits } : current,
                )
              }
              errors={editErrors}
              lockedLocationIds={lockedLocationIds}
              {...(lockedReason
                ? { lockedNoteKey: CONVERSION_LOCK_NOTE_KEY[lockedReason] }
                : {})}
            />
          )}

          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleCancelAdjustments}>
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAdjustments}
              disabled={confirmBlocked}
            >
              {t('items.detail.recipeAdjustDialog.updateButton')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ItemInfoNutrients itemId={id} />

      {/* Delete is part of the form: it is off while a save runs
          (design guide, *Patterns › Forms*, *While a save runs*) */}
      {canEditCatalog && (
        <FormLockProvider lock={lock}>
          <div className="max-w-2xl mx-auto">
            <DeleteButton
              trigger={
                <>
                  <Trash2 />
                  {t('common.delete')}
                </>
              }
              buttonClassName="w-full max-w-2xl mt-4"
              dialogTitle={t('items.detail.deleteDialog.title')}
              dialogDescription={t('items.detail.deleteDialog.description', {
                name: displayName(item),
              })}
              onDelete={handleDelete}
            />
          </div>
        </FormLockProvider>
      )}
    </div>
  )
}

/**
 * The item's nutrients, read only and folded, under the form (owner change
 * 2026-12-17). Nothing shows while the reads run or when the item has none.
 */
function ItemInfoNutrients({ itemId }: { itemId: string }) {
  const rows = useItemNutrients(itemId)
  const nutrients = useNutrients()
  const effects = useEffects()
  if (!rows.data || !nutrients.data || !effects.data) return null
  return (
    <div className="max-w-2xl mx-auto mt-6">
      <ItemNutrientsSection
        rows={rows.data}
        nutrients={nutrients.data}
        effects={effects.data}
      />
    </div>
  )
}
