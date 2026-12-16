import { RotateCcw, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { amountText } from '@/components/reference/NutrientSuggestionRow'
import { SourceList } from '@/components/reference/SourceList'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { ItemNutrientView, NutrientView } from '@/lib/referenceView'

const LEVELS = ['contains', 'high'] as const

interface ItemNutrientRowProps {
  row: ItemNutrientView
  /** The household's view of the nutrient; `undefined` when it no longer resolves. */
  nutrient: NutrientView | undefined
  /** Left out: the level shows as a badge (read only). */
  onLevelChange?: ((level: 'contains' | 'high') => void) | undefined
  onRemove?: (() => void) | undefined
  /** A declined row: Restore shows the suggestion again. */
  onRestore?: (() => void) | undefined
  disabled?: boolean
}

/**
 * One nutrient of an item on the item Nutrients tab (catalog templates
 * design 10.10): the name, the level ("Contains" or "High in", two buttons,
 * design guide *A choice of 2 or 3 options*), the amount when known, the
 * sources (folded) or "No source", and Remove. A declined row shows its
 * amount and source with Restore instead.
 */
export function ItemNutrientRow({
  row,
  nutrient,
  onLevelChange,
  onRemove,
  onRestore,
  disabled = false,
}: ItemNutrientRowProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const name = nutrient ? displayName(nutrient) : row.nutrientRef
  const amount = amountText(row, t)
  const declined = row.level === 'declined'
  return (
    <li
      className="rounded-md border border-accessory p-3 space-y-1"
      data-item-nutrient={row.nutrientRef}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium capitalize flex-1 min-w-0">{name}</span>
        {!declined && !onLevelChange && (
          <Badge variant="neutral-outline" className="normal-case">
            {t(`itemNutrients.level.${row.level}`)}
          </Badge>
        )}
        {onRemove && (
          <Button
            type="button"
            size="icon"
            variant="neutral-ghost"
            aria-label={t('itemNutrients.removeName', { name })}
            disabled={disabled}
            onClick={onRemove}
          >
            <X aria-hidden="true" />
          </Button>
        )}
        {declined && onRestore && (
          <Button
            type="button"
            size="sm"
            variant="neutral-outline"
            aria-label={t('itemNutrients.restoreName', { name })}
            disabled={disabled}
            onClick={onRestore}
          >
            <RotateCcw aria-hidden="true" />
            {t('itemNutrients.restore')}
          </Button>
        )}
      </div>
      {!declined && onLevelChange && (
        <fieldset
          className="flex w-full max-w-xs"
          aria-label={t('itemNutrients.levelName', { name })}
        >
          {LEVELS.map((level, index) => (
            <Button
              key={level}
              type="button"
              size="sm"
              variant={row.level === level ? 'neutral' : 'neutral-outline'}
              aria-pressed={row.level === level}
              disabled={disabled}
              className={
                index === 0
                  ? 'flex-1 rounded-r-none'
                  : 'flex-1 rounded-l-none -ml-px'
              }
              onClick={() => onLevelChange(level)}
            >
              {t(`itemNutrients.level.${level}`)}
            </Button>
          ))}
        </fieldset>
      )}
      {amount && <p className="text-sm">{amount}</p>}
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
