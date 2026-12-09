import { ChevronRight } from 'lucide-react'
import type React from 'react'
import { Fragment, useId } from 'react'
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
  /**
   * A mark after the name, such as `NoteMark` when the group has a note at
   * this location (notes design 10.3). It is part of the button's
   * description, so a screen reader says it after the counts.
   */
  mark?: React.ReactNode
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
  mark,
}: GroupCardProps) {
  const { t } = useTranslation()
  const { defaultPackageUnit } = useUnitName()
  // Ids for the button's accessible name and description. The name is the
  // group name only, so a search by name (tests, E2E `getGroupCard`) still
  // finds the card. The totals and the counts are the description, so a
  // screen reader says them after the name. An `aria-label` here would hide
  // them: it replaces the whole name, and the content is not read.
  const baseId = useId()
  const nameId = `${baseId}-name`
  const totalsId = `${baseId}-totals`
  const countsId = `${baseId}-counts`
  const markId = `${baseId}-mark`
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
        aria-labelledby={nameId}
        aria-describedby={
          mark ? `${totalsId} ${countsId} ${markId}` : `${totalsId} ${countsId}`
        }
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
          <CardTitle id={nameId} className={`flex-1 truncate ${nameClassName}`}>
            {name}
          </CardTitle>
          {mark && (
            <span id={markId} className="self-center">
              {mark}
            </span>
          )}
          {/* The unit is a trailing bare word in the same muted metadata
              span, not a separate `opacity-75` pill — the pill failed WCAG AA
              contrast (see
              docs/global/bugs/2026-08-29-bug-unit-badge-contrast.md). Group
              totals are genuinely pack-counted, so the unit is the default
              package unit, translated ("pack" / 包), rather than any item's
              own unit. */}
          <CardMetadata
            id={totalsId}
          >{`${displayPacked} / ${displayTarget} ${defaultPackageUnit}`}</CardMetadata>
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
        <div id={countsId} className="flex items-center gap-1 flex-wrap">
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
                {/* The space is for the button's description: without it a
                    screen reader joins the parts ("active1 empty"). A
                    whitespace node in a flex row adds no visible space. The
                    dot is only visual. */}{' '}
                <span
                  aria-hidden="true"
                  className="text-xs text-foreground-muted"
                >
                  ·
                </span>{' '}
                <span className={item.className}>{item.label}</span>
              </Fragment>
            ))}
        </div>
      </CardContent>
      <ChevronRight className="h-4 w-4 shrink-0 text-foreground-muted" />
    </Card>
  )
}
