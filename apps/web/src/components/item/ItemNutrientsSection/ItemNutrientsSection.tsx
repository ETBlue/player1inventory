import { ChevronDown } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CautionLine } from '@/components/reference/CautionLine'
import { DerivedEffectList } from '@/components/reference/DerivedEffectList'
import { ItemNutrientRow } from '@/components/reference/ItemNutrientRow'
import { Button } from '@/components/ui/button'
import { useDisplayName } from '@/hooks/useDisplayName'
import { derivedEffectLines } from '@/lib/itemEffects'
import type {
  EffectView,
  ItemNutrientView,
  NutrientView,
} from '@/lib/referenceView'
import { cn } from '@/lib/utils'

interface ItemNutrientsSectionProps {
  /** The item's stored rows. A declined row (from before 2026-12-17) is not shown. */
  rows: readonly ItemNutrientView[]
  nutrients: readonly NutrientView[]
  effects: readonly EffectView[]
}

/**
 * The item's nutrients on its Info tab, read only and folded by default
 * (owner change 2026-12-17; design guide `patterns/nutrients-and-effects.mdx`,
 * *The Nutrients section of an item*): each nutrient with its level, amount
 * and folded sources, then the caution line and the derived effects. Not
 * shown at all when the item has no nutrient. Nobody edits them here: they
 * come from the template, as a whole.
 */
export function ItemNutrientsSection({
  rows,
  nutrients,
  effects,
}: ItemNutrientsSectionProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const shown = useMemo(
    () =>
      rows
        .filter((row) => row.level !== 'declined')
        .sort((a, b) => a.nutrientRef.localeCompare(b.nutrientRef)),
    [rows],
  )
  const byRef = useMemo(
    () =>
      new Map<string, NutrientView | EffectView>([
        ...nutrients.map((n) => [n.ref, n] as const),
        ...effects.map((e) => [e.ref, e] as const),
      ]),
    [nutrients, effects],
  )
  if (shown.length === 0) return null
  const nameOf = (ref: string) => {
    const row = byRef.get(ref)
    return row ? displayName(row) : ref
  }
  const lines = derivedEffectLines(shown, nutrients)
  return (
    <section
      aria-label={t('itemNutrients.heading')}
      className="space-y-3"
      data-item-nutrients
    >
      <Button
        type="button"
        variant="neutral-link"
        size="sm"
        className="px-0 font-medium"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
      >
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 transition-transform', !open && '-rotate-90')}
        />
        {t('itemNutrients.toggle', { count: shown.length })}
      </Button>
      <div id={panelId} hidden={!open} className="space-y-4">
        <p className="text-sm text-foreground-muted">
          {t('itemNutrients.fromTemplate')}
        </p>
        <ul className="space-y-3">
          {shown.map((row) => (
            <ItemNutrientRow
              key={row.nutrientRef}
              row={row}
              nutrient={nutrients.find((n) => n.ref === row.nutrientRef)}
            />
          ))}
        </ul>
        <div className="space-y-2 border-t border-accessory pt-3">
          <h3 className="font-medium">{t('itemNutrients.effectsHeading')}</h3>
          <CautionLine />
          <DerivedEffectList lines={lines} nameOf={nameOf} />
        </div>
      </div>
    </section>
  )
}
