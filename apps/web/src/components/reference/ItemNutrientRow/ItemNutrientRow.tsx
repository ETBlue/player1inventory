import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { SourceList } from '@/components/reference/SourceList'
import { Badge } from '@/components/ui/badge'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { ItemNutrientView, NutrientView } from '@/lib/referenceView'

/** "3.6 g per 100 g", or `null` when the row has no amount. */
export function amountText(
  row: Pick<ItemNutrientView, 'amount' | 'unit' | 'basis'>,
  t: TFunction,
): string | null {
  if (row.amount === null || row.unit === null || row.basis === null) {
    return null
  }
  return t(row.basis === '100mL' ? 'reference.per100mL' : 'reference.per100g', {
    value: row.amount,
    unit: row.unit,
  })
}

interface ItemNutrientRowProps {
  row: ItemNutrientView
  /** The household's view of the nutrient; `undefined` when it no longer resolves. */
  nutrient: NutrientView | undefined
}

/**
 * One nutrient of an item, read only (the Nutrients section of the item
 * Info tab; owner change 2026-12-17): the name, the level as a badge, the
 * amount when known, and the sources (folded) or "No source".
 */
export function ItemNutrientRow({ row, nutrient }: ItemNutrientRowProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const name = nutrient ? displayName(nutrient) : row.nutrientRef
  const amount = amountText(row, t)
  return (
    <li className="space-y-1" data-item-nutrient={row.nutrientRef}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium capitalize">{name}</span>
        <Badge variant="neutral-outline" className="normal-case">
          {t(`itemNutrients.level.${row.level}`)}
        </Badge>
        {amount && <span className="text-sm">{amount}</span>}
      </div>
      {row.links.length === 0 ? (
        <p className="text-sm text-foreground-muted">
          {t('reference.noSource')}
        </p>
      ) : (
        <SourceList links={row.links} name={name} />
      )}
    </li>
  )
}
