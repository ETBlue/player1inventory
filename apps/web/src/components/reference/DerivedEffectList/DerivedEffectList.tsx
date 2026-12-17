import { useTranslation } from 'react-i18next'
import {
  DirectionMark,
  EvidenceBadge,
} from '@/components/reference/ReferenceBadges'
import { SourceList } from '@/components/reference/SourceList'
import type { DerivedEffectLine } from '@/lib/itemEffects'

interface DerivedEffectListProps {
  lines: readonly DerivedEffectLine[]
  /** The shown name of a nutrient or effect ref. */
  nameOf: (ref: string) => string
}

/**
 * The derived effects of one item (catalog templates design 10.10): one
 * line per effect and direction, for example "Blood lipids ↓ lowers
 * (Dietary fibre)", with the strongest evidence level and the sources of
 * the counted links (folded). Read only: the lines are computed
 * (`derivedEffectLines`).
 */
export function DerivedEffectList({ lines, nameOf }: DerivedEffectListProps) {
  const { t } = useTranslation()
  if (lines.length === 0) {
    return (
      <p className="text-sm text-foreground-muted">
        {t('itemNutrients.effectsEmpty')}
      </p>
    )
  }
  return (
    <ul className="space-y-3" data-derived-effects>
      {lines.map((line) => {
        const name = nameOf(line.effectRef)
        return (
          <li key={`${line.effectRef}:${line.direction}`} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium capitalize">{name}</span>
              <DirectionMark direction={line.direction} />
              <EvidenceBadge evidence={line.evidence} />
              <span className="text-sm text-foreground-muted capitalize">
                (
                {line.viaRefs
                  .map(nameOf)
                  .join(t('common.templateFill.nameSeparator'))}
                )
              </span>
            </div>
            <SourceList links={line.sources} name={name} />
          </li>
        )
      })}
    </ul>
  )
}
