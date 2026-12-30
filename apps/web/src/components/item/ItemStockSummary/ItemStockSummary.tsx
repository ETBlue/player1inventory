import type React from 'react'
import { useTranslation } from 'react-i18next'
import { ItemCountBar } from '@/components/item/ItemCountBar'
import { ItemProgressBar } from '@/components/item/ItemProgressBar'
import { CardTitle } from '@/components/ui/card'
import { useDisplayName, useUnitName } from '@/hooks/useDisplayName'
import { rowUnitNames } from '@/lib/catalogNameRows'
import {
  getCurrentQuantity,
  getPieceCounts,
  getStockStatus,
  isInactive,
} from '@/lib/quantityUtils'
import type { PantryItem } from '@/types'
import { isConsumable } from '@/types'

export interface ItemStockSummaryProps {
  // The joined per-location row, so the numbers and the bar are the active
  // location's.
  item: PantryItem
  // false: only the name. No quantity text, no bar, no "Inactive" word.
  // `ItemCard` passes false on the Settings assignment tabs.
  showStock?: boolean
  // With `showStock={false}`: the unit alone, where the "x / y unit" text
  // would be, in the same look (the recipe Items tab)
  showUnit?: boolean
  // Shown in place of the item's name, for example the name with the search
  // match marked.
  name?: React.ReactNode
  // `h3` in `ItemCard`, where each card is a heading in the list. `span`
  // where a heading would be wrong, for example inside a dialog's
  // description (`CartAmountDialog`).
  nameAs?: 'h3' | 'span'
}

/**
 * The item name, the "x / y unit" text and the stock bar, as `ItemCard`
 * shows them. `ItemCard` and `CartAmountDialog` both render this, so the
 * two cannot show different numbers or bars.
 *
 * It returns two siblings (the name row and the bar) with no wrapper, so
 * the card's DOM is the same as before this was taken out of it. The
 * caller gives the wrapper.
 */
export function ItemStockSummary({
  item,
  showStock = true,
  showUnit = false,
  name,
  nameAs = 'h3',
}: ItemStockSummaryProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { unit, packageUnit, amountUnit } = useUnitName()
  // The units in the app language (catalog names, plan task D.5). With no
  // package unit: the translated default ("pack" / 包).
  const shownPackageUnit = packageUnit(item)
  const shownMeasurementUnit = unit(rowUnitNames(item, 'measurementUnit'))
  const currentQuantity = getCurrentQuantity(item)
  // Convert packed quantity to measurement units for display when tracking in measurement
  const displayPacked =
    item.targetUnit === 'measurement' && item.amountPerPackage
      ? item.packedQuantity * item.amountPerPackage
      : item.packedQuantity

  // The same unit the recipe Items tab shows next to an amount
  const unitLabel = amountUnit(item)

  // A non-consumable item (cups, slippers) counts whole pieces in the package
  // unit: one square per piece (`ItemCountBar`), no opened packs, no expiry.
  // `getPieceCounts` is the one rule, shared with the stock row
  // (`getStockPreview`): packed packages only, and the target and threshold
  // in whole pieces.
  const consumable = isConsumable(item)
  const pieces = getPieceCounts(item, item)
  // A non-consumable item's status is read from pieces too, so opened stock
  // left in an old row does not count.
  const status = consumable
    ? getStockStatus(currentQuantity, item.refillThreshold)
    : getStockStatus(pieces.inStock, pieces.refillThreshold)
  const progressStatus = isInactive(item) ? 'inactive' : status

  // "Inactive" is the "Active here" switch, a per-location fact. With stock
  // hidden the name must not say "Inactive" either.
  const showsInactive = showStock && isInactive(item)

  const NameTag = nameAs

  return (
    <>
      <CardTitle className="flex gap-1 items-baseline justify-between mb-1">
        <NameTag className="truncate capitalize">
          {showsInactive && (
            <span className="sr-only">{`${t('items.card.inactive')} `}</span>
          )}
          {name ?? displayName(item)}
        </NameTag>
        <div className="flex-1" />
        {showStock && (
          // The unit is a trailing bare word inside the quantity's own
          // span (no parentheses, no pill) so it inherits
          // `text-foreground-muted` at FULL opacity. It used to be a
          // separate bordered `UnitBadge` at `opacity-75`, which
          // composited to 4.44:1 on the card surface and failed WCAG AA
          // — see docs/global/bugs/2026-08-29-bug-unit-badge-contrast.md.
          <span className="text-xs font-normal text-foreground-muted whitespace-nowrap">
            {!consumable
              ? `${pieces.inStock} / ${pieces.wanted} ${shownPackageUnit}`
              : item.unpackedQuantity > 0
                ? `${displayPacked} (+${item.unpackedQuantity}) / ${item.targetQuantity} ${unitLabel}`
                : `${currentQuantity} / ${item.targetQuantity} ${unitLabel}`}
          </span>
        )}
        {!showStock && showUnit && (
          <span className="text-xs font-normal text-foreground-muted whitespace-nowrap">
            {unitLabel}
          </span>
        )}
      </CardTitle>
      {showStock && !consumable && (
        <ItemCountBar
          current={pieces.inStock}
          target={pieces.wanted}
          status={progressStatus}
          refillThreshold={pieces.refillThreshold}
        />
      )}
      {showStock && consumable && (
        <ItemProgressBar
          current={currentQuantity}
          target={item.targetQuantity}
          status={progressStatus}
          targetUnit={item.targetUnit}
          packed={displayPacked}
          unpacked={item.unpackedQuantity}
          {...(shownMeasurementUnit
            ? { measurementUnit: shownMeasurementUnit }
            : {})}
          {...(item.amountPerPackage
            ? { amountPerPackage: item.amountPerPackage }
            : {})}
          // `item` is the joined per-location row, so this is the
          // active location's threshold.
          refillThreshold={item.refillThreshold}
        />
      )}
    </>
  )
}
