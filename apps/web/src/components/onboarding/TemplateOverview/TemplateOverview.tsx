import { ArrowLeft, Blocks, Check, ChevronRight, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface TemplateOverviewProps {
  selectedItemCount: number
  selectedVendorCount: number
  totalItemCount: number
  totalVendorCount: number
  onEditItems: () => void
  onEditVendors: () => void
  onBack: () => void
  onConfirm: () => void
  isLoading?: boolean
  error?: Error | null
  /** The page title. Onboarding: "Build your pantry". */
  title?: string
  /** The confirm button's text. Onboarding: "Confirm". */
  confirmLabel?: string
  /** Turns the confirm button off (the stock box still waits, for example) */
  confirmDisabled?: boolean
  /** Shown under the two rows: the stock box (plan PR T2) */
  children?: ReactNode
  /**
   * A third row, "Nutrients" ("Add from template" only, plan PR N3b): the
   * open suggestions and how many are decided. Decided rows alone are
   * something to add, so Confirm turns on.
   */
  nutrientRow?: { total: number; decided: number; onEdit: () => void }
}

export function TemplateOverview({
  selectedItemCount,
  selectedVendorCount,
  totalItemCount,
  totalVendorCount,
  onEditItems,
  onEditVendors,
  onBack,
  onConfirm,
  isLoading = false,
  error = null,
  title,
  confirmLabel,
  confirmDisabled = false,
  children,
  nutrientRow,
}: TemplateOverviewProps) {
  const { t } = useTranslation()

  const isConfirmDisabled =
    confirmDisabled ||
    (selectedItemCount === 0 &&
      selectedVendorCount === 0 &&
      (nutrientRow?.decided ?? 0) === 0)

  return (
    <div className="min-h-[100cqh] flex flex-col items-center justify-center p-6 gap-6">
      {/* Heading */}
      <div className="text-center">
        <h2 className="text-xl flex gap-2 items-center">
          <Blocks />
          {title ?? t('onboarding.templateOverview.title')}
        </h2>
      </div>

      {/* Selection rows */}
      <div className="w-full max-w-sm">
        {/* Items row */}
        <Button
          type="button"
          variant="neutral-outline"
          size="lg"
          onClick={onEditItems}
          className="w-full justify-between py-4 h-auto
          rounded-bl-none rounded-br-none
          bg-background-elevated"
        >
          <span>
            <span className="font-bold">{totalItemCount}</span>{' '}
            {t('onboarding.templateOverview.items')}
          </span>
          <span className="flex-1" />
          <span className="flex items-center gap-2 text-foreground-muted">
            <span>
              {selectedItemCount} {t('onboarding.templateOverview.selected')}
            </span>
            <ChevronRight className="shrink-0" />
          </span>
        </Button>

        {/* Vendors row */}
        <Button
          type="button"
          variant="neutral-outline"
          size="lg"
          onClick={onEditVendors}
          className={cn(
            'w-full justify-between py-4 h-auto rounded-tl-none rounded-tr-none -mt-px bg-background-elevated',
            nutrientRow && 'rounded-bl-none rounded-br-none',
          )}
        >
          <span>
            <span className="font-bold">{totalVendorCount}</span>{' '}
            {t('onboarding.templateOverview.vendors')}
          </span>
          <span className="flex-1" />
          <span className="flex items-center gap-2 text-foreground-muted">
            <span>
              {selectedVendorCount} {t('onboarding.templateOverview.selected')}
            </span>
            <ChevronRight className="shrink-0" />
          </span>
        </Button>

        {/* Nutrients row ("Add from template" only) */}
        {nutrientRow && (
          <Button
            type="button"
            variant="neutral-outline"
            size="lg"
            onClick={nutrientRow.onEdit}
            className="w-full justify-between py-4 h-auto
            rounded-tl-none rounded-tr-none -mt-px
            bg-background-elevated"
          >
            <span>
              <span className="font-bold">{nutrientRow.total}</span>{' '}
              {t('addFromTemplate.nutrients.overviewRow')}
            </span>
            <span className="flex-1" />
            <span className="flex items-center gap-2 text-foreground-muted">
              <span>
                {nutrientRow.decided}{' '}
                {t('addFromTemplate.nutrients.overviewDecided')}
              </span>
              <ChevronRight className="shrink-0" />
            </span>
          </Button>
        )}
      </div>

      {children !== undefined && (
        <div className="w-full max-w-sm">{children}</div>
      )}

      {/* Action buttons */}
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
        <Button
          type="button"
          variant="primary"
          className="flex-1"
          onClick={onConfirm}
          disabled={isConfirmDisabled || isLoading}
        >
          {isLoading ? (
            <Loader2 className="animate-spin [transform-box:fill-box]" />
          ) : (
            <Check />
          )}
          {confirmLabel ?? t('onboarding.templateOverview.confirm')}
        </Button>
      </div>
      {error && (
        <p className="text-sm text-importance-destructive-foreground text-center">
          {t('onboarding.templateOverview.importError')}
        </p>
      )}
    </div>
  )
}
