import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { ConversionPreviewRow } from '@/lib/tagConversion'

/** One preview row, with its names already shown in the app language. */
export interface ConversionPreviewLine {
  tagId: string
  tagName: string
  itemCount: number
  action: ConversionPreviewRow['action']
  /** The nutrient it becomes; `null` for an own nutrient, keep and delete */
  nutrientName: string | null
  /** The name the nutrient will show; `null` for keep and delete */
  shownName: string | null
  /** The nutrient's parent, when it has one */
  parentName: string | null
}

interface TagConversionPreviewProps {
  lines: readonly ConversionPreviewLine[]
  onBack: () => void
  onConfirm: () => void
  isConverting?: boolean
  /** The last Confirm failed: nothing was written */
  error?: boolean
}

/**
 * The preview of the tag conversion (catalog templates design 10.8 step 4):
 * one row per tag, with its names, its item count, the action, the
 * nutrient it becomes, the name it will show and the parent. Nothing is
 * written before Confirm; Confirm writes everything in ONE call (cloud) or
 * one transaction (local).
 */
export function TagConversionPreview({
  lines,
  onBack,
  onConfirm,
  isConverting = false,
  error = false,
}: TagConversionPreviewProps) {
  const { t } = useTranslation()
  const hasWork = lines.some((line) => line.action !== 'keep')
  return (
    <div className="min-h-[100cqh] flex flex-col items-center p-6 gap-4">
      <h2 className="text-xl">{t('addFromTemplate.convert.previewTitle')}</h2>
      <p className="w-full max-w-md text-sm text-foreground-muted">
        {t('addFromTemplate.convert.previewIntro')}
      </p>
      <ul className="w-full max-w-md border-t border-accessory">
        {lines.map((line) => (
          <li
            key={line.tagId}
            className="border-b border-accessory py-3 space-y-1 text-sm"
            data-testid={`conversion-preview-${line.tagId}`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium capitalize">{line.tagName}</span>
              <span className="text-xs text-foreground-muted shrink-0">
                {t('addFromTemplate.convert.itemCount', {
                  count: line.itemCount,
                })}
              </span>
            </div>
            <p>{t(`addFromTemplate.convert.action.${line.action}`)}</p>
            {line.shownName !== null && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-foreground-muted">
                  {t('addFromTemplate.convert.becomes')}
                </dt>
                <dd className="capitalize">
                  {line.nutrientName ??
                    t('addFromTemplate.convert.newNutrient')}
                </dd>
                <dt className="text-foreground-muted">
                  {t('addFromTemplate.convert.showsAs')}
                </dt>
                <dd className="capitalize">{line.shownName}</dd>
                {line.parentName !== null && (
                  <>
                    <dt className="text-foreground-muted">
                      {t('addFromTemplate.convert.parent')}
                    </dt>
                    <dd className="capitalize">{line.parentName}</dd>
                  </>
                )}
              </dl>
            )}
          </li>
        ))}
      </ul>
      {!hasWork && (
        <p className="w-full max-w-md text-sm">
          {t('addFromTemplate.convert.nothingToDo')}
        </p>
      )}
      <div className="w-full max-w-md flex gap-6">
        <Button
          type="button"
          variant="neutral-outline"
          className="flex-1"
          onClick={onBack}
          disabled={isConverting}
        >
          <ArrowLeft />
          {t('onboarding.templateOverview.back')}
        </Button>
        <Button
          type="button"
          variant="primary"
          className="flex-1"
          onClick={onConfirm}
          disabled={!hasWork || isConverting}
        >
          {isConverting ? (
            <Loader2 className="animate-spin [transform-box:fill-box]" />
          ) : (
            <Check />
          )}
          {t('addFromTemplate.convert.confirm')}
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="w-full max-w-md text-sm text-importance-destructive-foreground text-center"
        >
          {t('addFromTemplate.convert.failed')}
        </p>
      )}
    </div>
  )
}
