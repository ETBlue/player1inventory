import { ChevronRight } from 'lucide-react'
import type React from 'react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemProgressBar } from '@/components/item/ItemProgressBar'
import {
  Card,
  CardContent,
  CardMetadata,
  CardTitle,
} from '@/components/ui/card'
import { useUnitName } from '@/hooks/useDisplayName'
import { getStockStatus } from '@/lib/quantityUtils'

interface GroupCardProps {
  name: string
  icon?: React.ReactNode
  itemCount: number
  onClick: () => void
  filterSummary?: string
  outOfStockCount?: number
  lowStockCount?: number
  activeCount?: number
  totalPackedQuantity?: number
  totalTargetInPacks?: number
  totalRefillInPacks?: number
  nameClassName?: string
}

export function GroupCard({
  name,
  icon,
  itemCount,
  onClick,
  filterSummary,
  outOfStockCount,
  lowStockCount,
  activeCount,
  totalPackedQuantity = 0,
  totalTargetInPacks = 0,
  totalRefillInPacks = 0,
  nameClassName = 'capitalize',
}: GroupCardProps) {
  const { t } = useTranslation()
  const { defaultPackageUnit } = useUnitName()
  const displayActiveCount = activeCount ?? itemCount
  // The group is grey ("inactive") only when NO item of it is active here.
  // A group of active items with no target (target 0) keeps its status
  // colour. It used to be grey whenever the summed target was 0, which was
  // the same thing while target 0 meant "inactive"; since the "Active here"
  // switch, it is not.
  const progressStatus =
    displayActiveCount === 0
      ? 'inactive'
      : getStockStatus(totalPackedQuantity, totalRefillInPacks)

  const displayPacked = parseFloat(totalPackedQuantity.toFixed(1))
  const displayTarget = parseFloat(totalTargetInPacks.toFixed(1))

  return (
    <Card className="flex items-center gap-4">
      {icon}
      <CardContent
        role="button"
        tabIndex={0}
        aria-label={name}
        className="flex-1 p-0 min-w-0 space-y-1 cursor-pointer"
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onClick()
          }
        }}
      >
        {/* Row 1: name + quantity label */}
        <div className="flex gap-1 items-baseline">
          <CardTitle className={`flex-1 truncate ${nameClassName}`}>
            {name}
          </CardTitle>
          {/* The unit is a trailing bare word in the same muted metadata
              span, not a separate `opacity-75` pill — the pill failed WCAG AA
              contrast (see
              docs/global/bugs/2026-08-29-bug-unit-badge-contrast.md). Group
              totals are genuinely pack-counted, so the unit is the default
              package unit, translated ("pack" / 包), rather than any item's
              own unit. */}
          <CardMetadata>{`${displayPacked} / ${displayTarget} ${defaultPackageUnit}`}</CardMetadata>
        </div>
        {/* Row 2: progress bar */}
        <ItemProgressBar
          current={totalPackedQuantity}
          target={totalTargetInPacks}
          status={progressStatus}
          targetUnit="package"
          packed={totalPackedQuantity}
          unpacked={0}
        />
        {/* Row 3: counts and badges */}
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-xs text-foreground-muted">
            {t('pantry.shelfCard.activeCount', {
              active: displayActiveCount,
              total: itemCount,
            })}
          </span>
          {[
            outOfStockCount != null && outOfStockCount > 0
              ? {
                  key: 'out-of-stock',
                  className: 'text-status-error-foreground text-xs',
                  label: t('cooking.recipe.emptyCount', {
                    count: outOfStockCount,
                  }),
                }
              : null,
            lowStockCount != null && lowStockCount > 0
              ? {
                  key: 'low-stock',
                  className: 'text-status-warning-foreground text-xs',
                  label: t('pantry.shelfCard.lowStock', {
                    count: lowStockCount,
                  }),
                }
              : null,
            filterSummary
              ? {
                  key: 'filter-summary',
                  className: 'text-xs text-foreground-muted truncate',
                  label: filterSummary,
                }
              : null,
          ]
            .filter((item): item is NonNullable<typeof item> => item !== null)
            .map((item) => (
              <Fragment key={item.key}>
                <span className="text-xs text-foreground-muted">·</span>
                <span className={item.className}>{item.label}</span>
              </Fragment>
            ))}
        </div>
      </CardContent>
      <ChevronRight className="h-4 w-4 shrink-0 text-foreground-muted" />
    </Card>
  )
}
