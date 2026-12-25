import { useTranslation } from 'react-i18next'
import { EvidenceLegend } from '@/components/reference/EvidenceIcon'
import { cn } from '@/lib/utils'

/**
 * The short key to the effect badges: the icon legend, one line on the
 * colours and one on the items with badges in both directions. On
 * Settings › Effects only, open (not folded), under the caution line: the
 * item lists show no explaining text (owner review of PR #707, rounds 2
 * and 4). Design guide `patterns/nutrients-and-effects.mdx`, *The effect
 * filter*.
 */
export function EffectFilterAbout({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <section
      data-effect-filter-about
      aria-labelledby="effect-filter-about-heading"
      className={cn(
        'space-y-2 rounded-sm border border-accessory px-2 py-2 text-sm',
        className,
      )}
    >
      <h2
        id="effect-filter-about-heading"
        className="text-sm font-medium text-foreground-muted"
      >
        {t('effects.about.heading')}
      </h2>
      <EvidenceLegend />
      <p>{t('effects.about.colours')}</p>
      <p>{t('effects.about.bothWays')}</p>
    </section>
  )
}
