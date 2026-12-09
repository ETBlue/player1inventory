import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import type {
  ConversionEditErrors,
  ConversionEditField,
  ConversionEdits,
  ItemSettingsPlan,
  StockConversion,
} from '@/lib/itemSettingsChange'
import type { TrackedQuantities } from '@/lib/quantityUtils'

// What else a change to an item's stock settings rewrites, shown before the
// save: the recipes the item leaves, each location's numbers and the recipe
// amounts that change. The item Info tab's converted amounts dialog uses it,
// and so will the quick edit dialog's confirm (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.2). The markup was moved here from `routes/items/$id/index.tsx`, with one
// change: the location cell no longer has `capitalize`. A location name is
// shown as stored ("my Garage"), the root CLAUDE.md's Name Display
// Convention. A recipe name keeps `capitalize`, like every recipe name.
//
// Two parts, because a dialog may hold only ONE description element: Radix
// points the dialog's `aria-describedby` at it, so a second would duplicate
// the id. `ItemSettingsChangeLines` renders spans that go INSIDE the caller's
// `AlertDialogDescription`; `ItemSettingsChangeTables` goes after it.

export interface ItemSettingsChangeLinesProps {
  plan: ItemSettingsPlan
  // The consume amount before and after the change, for the recipe line.
  fromConsumeAmount: number
  toConsumeAmount: number
  // The unit the item is counted in after the change, for the conversion line.
  switchedToUnit: string
}

export function ItemSettingsChangeLines({
  plan,
  fromConsumeAmount,
  toConsumeAmount,
  switchedToUnit,
}: ItemSettingsChangeLinesProps) {
  const { t } = useTranslation()
  const hasConversions = plan.conversions.length > 0
  const hasAdjustments = plan.adjustments.length > 0
  const { toNonConsumable, removedFromRecipes } = plan

  return (
    <>
      {/* Turning Consumable off: the recipe line comes FIRST, then the
          conversion line (owner request 2026-11-26). */}
      {toNonConsumable && removedFromRecipes > 0 && (
        <span className="block">
          {t('items.detail.unitSwitchDialog.removedFromRecipes', {
            count: removedFromRecipes,
          })}
        </span>
      )}
      {hasConversions && (
        <span
          className={
            toNonConsumable && removedFromRecipes > 0 ? 'mt-2 block' : 'block'
          }
        >
          {toNonConsumable
            ? t('items.detail.unitSwitchDialog.nonConsumableDescription', {
                unit: switchedToUnit,
              })
            : t('items.detail.unitSwitchDialog.description', {
                unit: switchedToUnit,
              })}
        </span>
      )}
      {hasAdjustments && (
        <span className={hasConversions ? 'mt-2 block' : 'block'}>
          {t('items.detail.recipeAdjustDialog.description', {
            from: fromConsumeAmount,
            to: toConsumeAmount,
          })}
        </span>
      )}
    </>
  )
}

// A row shown as text with a note, whatever the edits say. The quick edit
// confirm uses it for the ACTIVE location (shelf design C34): that row is
// written by the dialog's own stock write, so it shows the numbers typed in
// the dialog (`after`), not the plan's.
export interface ReadOnlyConversionRow {
  locationId: string
  after: TrackedQuantities
  note: string
}

export interface ItemSettingsChangeTablesProps {
  plan: Pick<ItemSettingsPlan, 'conversions' | 'adjustments'> &
    Partial<Pick<ItemSettingsPlan, 'toNonConsumable'>>
  // The editable conversion table (shelf design C29, C30). With `edits` and a
  // `toNonConsumable` plan, each row's Target and Refill are number fields.
  // Without `edits` the table is text only, as before. A plain unit switch
  // stays text even with `edits`: it can give decimals in a measurement unit.
  edits?: ConversionEdits
  onEditsChange?: (edits: ConversionEdits) => void
  // From `conversionEditErrors`: the fields to mark invalid.
  errors?: ConversionEditErrors
  // Locations the person may not write (C33, `lockedConversionLocations`).
  // Their rows are text with `common.locationViewOnly`, in any plan.
  lockedLocationIds?: string[]
  // The i18n KEY of the note under a locked row (`CONVERSION_LOCK_NOTE_KEY`).
  // It gets the row's location name as `location`. Default:
  // `common.locationViewOnly` ("You can view My Home, but not change it."). The
  // caller passes another one while the roles load or failed to load
  // (`conversionEditState().lockedReason`).
  lockedNoteKey?: string
  readOnlyRows?: ReadOnlyConversionRow[]
}

export function ItemSettingsChangeTables({
  plan,
  edits,
  onEditsChange,
  errors,
  lockedLocationIds,
  lockedNoteKey,
  readOnlyRows,
}: ItemSettingsChangeTablesProps) {
  const { t } = useTranslation()
  const idPrefix = useId()
  const editable = edits !== undefined && plan.toNonConsumable === true

  const setField = (
    c: StockConversion,
    field: ConversionEditField,
    text: string,
  ) => {
    const current = edits?.[c.locationId] ?? {
      targetQuantity: String(c.after.targetQuantity),
      refillThreshold: String(c.after.refillThreshold),
    }
    onEditsChange?.({
      ...edits,
      [c.locationId]: { ...current, [field]: text },
    })
  }

  const renderField = (
    c: StockConversion,
    index: number,
    field: ConversionEditField,
  ) => {
    const inputId = `${idPrefix}-${index}-${field}`
    const errorId = `${inputId}-error`
    const invalid = errors?.[c.locationId]?.[field] !== undefined
    const text = edits?.[c.locationId]?.[field] ?? String(c.after[field])
    // The error goes UNDER the field (C29), in a block that may wrap, so on
    // a 390 px phone the table does not scroll sideways for it.
    return (
      <div>
        <div className="flex items-center gap-1 whitespace-nowrap">
          <span>{c.before[field]} →</span>
          <div className="w-16">
            <Input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              className="h-7 text-right"
              value={text}
              onChange={(e) => setField(c, field, e.target.value)}
              aria-label={t(
                field === 'targetQuantity'
                  ? 'items.detail.unitSwitchDialog.targetField'
                  : 'items.detail.unitSwitchDialog.refillField',
                { location: c.locationName },
              )}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
            />
          </div>
        </div>
        {invalid && (
          <p
            id={errorId}
            className="mt-1 whitespace-normal text-xs text-importance-destructive-foreground"
          >
            {t('items.detail.unitSwitchDialog.wholeNumberError')}
          </p>
        )}
      </div>
    )
  }

  return (
    <>
      {/* Grouped one row per location: three fields × N locations listed
          field-by-field would be an unreadable wall, and the location is
          the thing the user needs to recognise. */}
      {plan.conversions.length > 0 && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-foreground-muted">
                <th className="pb-1 pr-2">
                  {t('items.detail.unitSwitchDialog.locationHeader')}
                </th>
                <th className="pb-1 pr-2">
                  {t('items.detail.unitSwitchDialog.unpackedHeader')}
                </th>
                <th className="pb-1 pr-2">
                  {t('items.detail.unitSwitchDialog.targetHeader')}
                </th>
                <th className="pb-1">
                  {t('items.detail.unitSwitchDialog.refillHeader')}
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.conversions.map((c, index) => {
                const locked = lockedLocationIds?.includes(c.locationId)
                const readOnlyRow = readOnlyRows?.find(
                  (r) => r.locationId === c.locationId,
                )
                // A locked row is text, with the plan's values. A read-only
                // row is text, with the values its caller gives.
                const note = locked
                  ? t(lockedNoteKey ?? 'common.locationViewOnly', {
                      location: c.locationName,
                    })
                  : readOnlyRow?.note
                const after =
                  !locked && readOnlyRow ? readOnlyRow.after : c.after
                const asFields = editable && !locked && !readOnlyRow
                return (
                  <tr key={c.locationId} className="align-top">
                    <td className="pr-2">
                      {c.locationName}
                      {note && (
                        <span className="block text-xs text-foreground-muted">
                          {note}
                        </span>
                      )}
                    </td>
                    <td className="pr-2 whitespace-nowrap">
                      {c.before.unpackedQuantity} → {after.unpackedQuantity}
                    </td>
                    <td
                      className={
                        asFields ? 'pr-2 align-top' : 'pr-2 whitespace-nowrap'
                      }
                    >
                      {asFields
                        ? renderField(c, index, 'targetQuantity')
                        : `${c.before.targetQuantity} → ${after.targetQuantity}`}
                    </td>
                    <td
                      className={asFields ? 'align-top' : 'whitespace-nowrap'}
                    >
                      {asFields
                        ? renderField(c, index, 'refillThreshold')
                        : `${c.before.refillThreshold} → ${after.refillThreshold}`}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {plan.adjustments.length > 0 && (
        <table className="w-full text-sm mt-2">
          <thead>
            <tr className="text-left text-foreground-muted">
              <th className="pb-1">
                {t('items.detail.recipeAdjustDialog.recipeHeader')}
              </th>
              <th className="pb-1">
                {t('items.detail.recipeAdjustDialog.currentHeader')}
              </th>
              <th className="pb-1">
                {t('items.detail.recipeAdjustDialog.newHeader')}
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.adjustments.map((adj) => (
              <tr key={adj.recipeId}>
                <td className="capitalize">{adj.recipeName}</td>
                <td>{adj.oldAmount}</td>
                <td>{adj.newAmount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
