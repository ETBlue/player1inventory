import { CircleCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'

/** What one finished add wrote */
export interface TemplateAddResult {
  items: number
  vendors: number
  vendorLinks: number
  /**
   * How many stock rows were written, and where: one line per place (the
   * normal picks, an emergency pack; plan PR T4)
   */
  stocked?: { count: number; location: string }[] | undefined
}

interface TemplateProgressProps {
  done: number
  total: number
  /** Set when the add has finished: the summary replaces the bar */
  result?: TemplateAddResult | undefined
  onGoToPantry?: () => void
  onGoToStores?: () => void
}

/**
 * Step 5 of "Add from template" (catalog templates design 7.2): a progress
 * bar while the writes run, then a summary with links. The summary heading
 * takes the focus, so a screen reader hears that the add has finished.
 */
export function TemplateProgress({
  done,
  total,
  result,
  onGoToPantry,
  onGoToStores,
}: TemplateProgressProps) {
  const { t } = useTranslation()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (result) headingRef.current?.focus()
  }, [result])

  if (!result) {
    const value = total === 0 ? 0 : Math.round((done / total) * 100)
    return (
      <div className="min-h-[100cqh] flex flex-col items-center justify-center p-6 gap-4">
        <h2 className="text-xl">{t('addFromTemplate.progressLabel')}</h2>
        <div className="w-full max-w-sm space-y-2">
          <Progress
            value={value}
            aria-label={t('addFromTemplate.progressLabel')}
          />
          <p className="text-sm text-foreground-muted text-center">
            {t('addFromTemplate.progress', { done, total })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[100cqh] flex flex-col items-center justify-center p-6 gap-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-xl flex items-center gap-2 outline-none"
      >
        <CircleCheck className="text-status-ok-foreground" />
        {t('addFromTemplate.doneTitle')}
      </h2>
      <ul className="text-sm text-center space-y-1">
        <li>{t('addFromTemplate.doneItems', { count: result.items })}</li>
        <li>{t('addFromTemplate.doneVendors', { count: result.vendors })}</li>
        {result.vendorLinks > 0 && (
          <li>
            {t('addFromTemplate.doneLinks', { count: result.vendorLinks })}
          </li>
        )}
        {(result.stocked ?? [])
          .filter((place) => place.count > 0)
          .map((place) => (
            <li key={place.location}>
              {t('addFromTemplate.pack.doneStocked', {
                count: place.count,
                location: place.location,
              })}
            </li>
          ))}
      </ul>
      <div className="w-full max-w-sm flex gap-6">
        {onGoToStores && (
          <Button
            type="button"
            variant="neutral-outline"
            className="flex-1"
            onClick={onGoToStores}
          >
            {t('addFromTemplate.goToStores')}
          </Button>
        )}
        {onGoToPantry && (
          <Button
            type="button"
            variant="primary"
            className="flex-1"
            onClick={onGoToPantry}
          >
            {t('addFromTemplate.goToPantry')}
          </Button>
        )}
      </div>
    </div>
  )
}
