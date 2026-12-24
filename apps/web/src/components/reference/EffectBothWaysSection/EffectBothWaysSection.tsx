import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { InfoBubble } from '@/components/shared/InfoBubble'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useEffects } from '@/hooks/useNutrients'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { formatList, nameInSentence } from '@/lib/effectFilter'

/** The id of the section heading: the "Both ways" link of the count line moves focus to it. */
export const BOTH_WAYS_HEADING_ID = 'effect-both-ways-heading'

/**
 * The "Both ways" section at the end of an item list (catalog templates
 * design 10.11.2; design guide `patterns/nutrients-and-effects.mdx`, *The
 * effect filter*): the items that have a nutrient on each side of a picked
 * effect. A real heading, so a screen reader can jump to it, and an intro
 * that says the app does not weigh one side against the other, in an info
 * bubble next to the heading (owner review of PR #707). Renders nothing
 * when `count` is 0.
 */
export function EffectBothWaysSection({
  count,
  children,
}: {
  count: number
  children: ReactNode
}) {
  if (count === 0) return null
  return (
    <section aria-labelledby={BOTH_WAYS_HEADING_ID} data-both-ways-section>
      <EffectBothWaysHeader count={count} />
      <div className="space-y-px">{children}</div>
    </section>
  )
}

/**
 * The heading and the intro of the "Both ways" section alone, for a list
 * that renders its rows in its own buckets (the Settings Items tabs).
 */
export function EffectBothWaysHeader({ count }: { count: number }) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const { effectPicks, minEvidence } = useUrlSearchAndFilters()
  const { data: effects = [] } = useEffects()
  if (count === 0) return null

  const names: string[] = []
  for (const pick of effectPicks) {
    const row = effects.find((e) => e.ref === pick.effectRef)
    const name = nameInSentence(
      row ? displayName(row) : pick.effectRef,
      language,
    )
    if (!names.includes(name)) names.push(name)
  }
  const effect = formatList(names, language, 'disjunction')
  const directions = new Set(effectPicks.map((p) => p.direction))
  const headingKey =
    directions.size > 1
      ? 'effects.bothWays.headingMixed'
      : directions.has('raises')
        ? 'effects.bothWays.headingUp'
        : 'effects.bothWays.heading'

  return (
    <div
      className="bg-background-surface px-3 py-2 flex items-center gap-1"
      data-both-ways-header
    >
      <h2
        id={BOTH_WAYS_HEADING_ID}
        tabIndex={-1}
        className="text-sm font-medium text-foreground focus-visible:outline-2"
      >
        {t(headingKey, { count, effect })}
      </h2>
      <InfoBubble label={t('effects.bothWays.aboutLabel')}>
        <p>
          {t('effects.bothWays.intro', { effect })}
          {minEvidence && (
            <>
              {' '}
              {t('effects.bothWays.introLevel', {
                level: t(`effects.evidence.${minEvidence}`),
              })}
            </>
          )}
        </p>
      </InfoBubble>
    </div>
  )
}
