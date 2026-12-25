import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

interface TemplateSectionViewProps {
  /** The view's heading, the same words as its row on the overview */
  title: string
  /** An icon before the heading */
  icon?: ReactNode
  children: ReactNode
  /** Back to the overview */
  onBack: () => void
}

/**
 * One view of Settings › Add from template that opens from a row of the
 * overview: Emergency packs or Nutrients (owner decision 2026-12-25). A
 * heading, the view's sections, and Back to the overview, laid out like the
 * pack settings.
 */
export function TemplateSectionView({
  title,
  icon,
  children,
  onBack,
}: TemplateSectionViewProps) {
  const { t } = useTranslation()
  return (
    <div className="min-h-[100cqh] flex flex-col items-center p-6 gap-4">
      <h2 className="text-xl flex gap-2 items-center">
        {icon}
        {title}
      </h2>
      <div className="w-full max-w-sm">{children}</div>
      <div className="w-full max-w-sm flex gap-6">
        <Button
          type="button"
          variant="neutral-outline"
          className="flex-1"
          onClick={onBack}
        >
          <ArrowLeft />
          {t('onboarding.templateOverview.back')}
        </Button>
        <span className="flex-1" />
      </div>
    </div>
  )
}
