import { useTranslation } from 'react-i18next'
import { CautionLine } from '@/components/reference/CautionLine'
import { BOTH_WAYS_HEADING_ID } from '@/components/reference/EffectBothWaysSection'
import {
  EvidenceIcon,
  EvidenceLegend,
} from '@/components/reference/EvidenceIcon'
import { InfoBubble } from '@/components/shared/InfoBubble'
import { Button } from '@/components/ui/button'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useEffects } from '@/hooks/useNutrients'
import { type EffectAxisPick, formatList } from '@/lib/effectFilter'
import { cn } from '@/lib/utils'
import { EVIDENCE_LEVELS, type EvidenceLevel } from '@/types'

interface EffectFilterSummaryProps {
  picks: readonly EffectAxisPick[]
  /** The main list per strongest level, before the level button narrows it. */
  levelCounts: Record<EvidenceLevel, number>
  bothWaysCount: number
  strongestLevel: EvidenceLevel | undefined
  onStrongestChange: (level: EvidenceLevel | undefined) => void
  isLoading?: boolean
  disabled?: boolean
}

/**
 * The line under an active effect filter (catalog templates design 10.11.2
 * and 10.11.3; design guide `patterns/nutrients-and-effects.mdx`, *The
 * effect filter*): the picks and how many items the main list has, the
 * count per strongest level (an icon and a number, each a button that
 * narrows the main list), the "Both ways" count as a button that moves the
 * focus to the section heading, and an info bubble that explains the
 * numbers and holds the icon legend (owner review of PR #707). Then the
 * caution line, which stays visible (design 10.12).
 */
export function EffectFilterSummary({
  picks,
  levelCounts,
  bothWaysCount,
  strongestLevel,
  onStrongestChange,
  isLoading = false,
  disabled = false,
}: EffectFilterSummaryProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { data: effects = [] } = useEffects()
  const language = useAppLanguage()
  const nameOf = (ref: string) => {
    const row = effects.find((e) => e.ref === ref)
    return row ? displayName(row) : ref
  }
  const total = EVIDENCE_LEVELS.reduce(
    (sum, level) => sum + levelCounts[level],
    0,
  )

  return (
    <div
      className={cn(
        'px-3 pb-2 space-y-1 text-xs text-foreground-muted',
        disabled ? 'opacity-disabled pointer-events-none' : '',
      )}
      data-effect-summary
    >
      {isLoading ? (
        <p aria-live="polite">{t('effects.summary.loading')}</p>
      ) : (
        <p className="flex flex-wrap items-center gap-x-1" aria-live="polite">
          <span aria-hidden="true">
            {t('effects.summary.picked', {
              effects: formatList(
                picks.map(
                  (p) =>
                    `${nameOf(p.effectRef)} ${p.direction === 'lowers' ? '↓' : '↑'}`,
                ),
                language,
                'disjunction',
              ),
              count: total,
            })}
          </span>
          <span className="sr-only">
            {t('effects.summary.picked', {
              effects: formatList(
                picks.map((p) =>
                  t('itemFilters.effects.choice', {
                    effect: nameOf(p.effectRef),
                    direction: t(`effects.direction.${p.direction}`),
                  }),
                ),
                language,
                'disjunction',
                '; ',
              ),
              count: total,
            })}
          </span>
          <span>{t('effects.summary.strongest')}</span>
          {EVIDENCE_LEVELS.map((level) => (
            <Button
              key={level}
              type="button"
              size="xs"
              variant={strongestLevel === level ? 'neutral' : 'neutral-ghost'}
              aria-pressed={strongestLevel === level}
              aria-label={t('effects.summary.levelButton', {
                level: t(`effects.evidence.${level}`),
                count: levelCounts[level],
              })}
              className="h-6 gap-1 px-1.5"
              onClick={() =>
                onStrongestChange(strongestLevel === level ? undefined : level)
              }
            >
              <EvidenceIcon evidence={level} label={false} />
              {levelCounts[level]}
            </Button>
          ))}
          {bothWaysCount > 0 && (
            <Button
              type="button"
              size="xs"
              variant="neutral-link"
              className="h-6 px-1"
              onClick={() =>
                document.getElementById(BOTH_WAYS_HEADING_ID)?.focus()
              }
            >
              {t('effects.summary.bothWays', { count: bothWaysCount })}
            </Button>
          )}
          <InfoBubble label={t('effects.summary.aboutLabel')}>
            <p>{t('effects.summary.about')}</p>
            <EvidenceLegend />
          </InfoBubble>
        </p>
      )}
      <CautionLine className="text-xs" />
    </div>
  )
}
