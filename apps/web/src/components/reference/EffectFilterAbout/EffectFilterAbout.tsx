import { useTranslation } from 'react-i18next'
import { EvidenceLegend } from '@/components/reference/EvidenceIcon'
import { cn } from '@/lib/utils'

/**
 * What the effect filter of the item lists does, its colour groups, the
 * items with links in both directions and the evidence icons. On
 * Settings › Effects only, folded: the item lists show no explaining text
 * (owner review of PR #707, round 2). Design guide
 * `patterns/nutrients-and-effects.mdx`, *The effect filter*.
 */
export function EffectFilterAbout({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <details
      data-effect-filter-about
      className={cn('group rounded-sm border border-accessory', className)}
    >
      <summary className="cursor-pointer select-none px-2 py-1 text-sm text-foreground-muted">
        {t('effects.about.heading')}
      </summary>
      <div className="space-y-2 px-2 pb-2 pt-1 text-sm">
        <p>{t('effects.about.filter')}</p>
        <p>{t('effects.about.groups')}</p>
        <p>{t('effects.about.bothWays')}</p>
        <p>{t('effects.about.evidence')}</p>
        <EvidenceLegend />
      </div>
    </details>
  )
}
