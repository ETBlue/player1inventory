import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/**
 * The caution line (catalog templates design 10.12, `effects.caution`):
 * in the Nutrients section of the item Info tab and on the
 * Effects pages, never on an item list (owner review of PR #707, round 2).
 * The text never says "cures", "treats" or "prevents".
 */
export function CautionLine({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <p
      data-caution-line
      className={cn(
        'flex items-start gap-2 text-sm text-foreground-muted',
        className,
      )}
    >
      <Info aria-hidden="true" className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{t('effects.caution')}</span>
    </p>
  )
}
