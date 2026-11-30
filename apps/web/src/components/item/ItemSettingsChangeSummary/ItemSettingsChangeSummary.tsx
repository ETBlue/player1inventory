import { useTranslation } from 'react-i18next'
import type { ItemSettingsPlan } from '@/lib/itemSettingsChange'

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

export interface ItemSettingsChangeTablesProps {
  plan: Pick<ItemSettingsPlan, 'conversions' | 'adjustments'>
}

export function ItemSettingsChangeTables({
  plan,
}: ItemSettingsChangeTablesProps) {
  const { t } = useTranslation()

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
              {plan.conversions.map((c) => (
                <tr key={c.locationId}>
                  <td className="pr-2">{c.locationName}</td>
                  <td className="pr-2 whitespace-nowrap">
                    {c.before.unpackedQuantity} → {c.after.unpackedQuantity}
                  </td>
                  <td className="pr-2 whitespace-nowrap">
                    {c.before.targetQuantity} → {c.after.targetQuantity}
                  </td>
                  <td className="whitespace-nowrap">
                    {c.before.refillThreshold} → {c.after.refillThreshold}
                  </td>
                </tr>
              ))}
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
