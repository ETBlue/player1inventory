import { useTranslation } from 'react-i18next'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

// Maximum target quantity for segmented mode (use continuous mode above this)
const SEGMENTED_MODE_MAX_TARGET = 30

interface ProgressBarProps {
  current: number
  target: number
  status?: 'ok' | 'warning' | 'error' | 'inactive'
  targetUnit?: 'package' | 'measurement'
  packed?: number
  unpacked?: number
  measurementUnit?: string
  amountPerPackage?: number
  /** Refill threshold, in the same unit as `target`. Draws a tick on the bar. */
  refillThreshold?: number
}

// Gap between segments in the segmented bar. Must match `gap-0.5` below.
const SEGMENT_GAP_PX = 2

type BarStatus = NonNullable<ProgressBarProps['status']>

/**
 * Stock bar colors. Packed stock and unpacked stock always get two different
 * colors, for active AND inactive items. The rule and the reasons are in the
 * design guide: *Tokens › Colors*, *Stock bar colors*.
 * A bar with no status is a neutral bar (no status colors).
 */
const PACKED_COLOR: Record<BarStatus, string> = {
  ok: 'bg-status-ok-accessory-emphasized',
  warning: 'bg-status-warning-accessory-emphasized',
  error: 'bg-status-error-accessory-emphasized',
  inactive: 'bg-status-inactive-accessory-emphasized',
}

const UNPACKED_COLOR: Record<BarStatus, string> = {
  ok: 'bg-status-ok-accessory-muted',
  warning: 'bg-status-warning-accessory-muted',
  error: 'bg-status-error-accessory-muted',
  inactive: 'bg-status-inactive-accessory-muted',
}

// The same packed colors for the fill of the `Progress` component. Tailwind
// only finds a class written out in full, so each one is spelled out here.
const PROGRESS_FILL: Record<BarStatus, string> = {
  ok: '[&>div]:bg-status-ok-accessory-emphasized',
  warning: '[&>div]:bg-status-warning-accessory-emphasized',
  error: '[&>div]:bg-status-error-accessory-emphasized',
  inactive: '[&>div]:bg-status-inactive-accessory-emphasized',
}

function packedColorOf(status: ProgressBarProps['status']): string {
  return status ? PACKED_COLOR[status] : 'bg-accessory-emphasized'
}

function unpackedColorOf(status: ProgressBarProps['status']): string {
  return status ? UNPACKED_COLOR[status] : 'bg-accessory-muted'
}

/**
 * Round away floating-point noise from a division, to 6 decimal places.
 * In JavaScript `0.3 / 0.1` is `2.9999999999999996` and `0.6 / 0.1` is
 * `5.999999999999999`. Without rounding, a whole package count looks
 * fractional: the bar draws one segment too few, and the refill tick misses
 * the gap between segments.
 */
function roundPackages(n: number): number {
  return Math.round(n * 1e6) / 1e6
}

/**
 * CSS `left` value for the refill tick. The tick is centred on this point,
 * except at the two ends, where it is aligned to stay inside the bar.
 *
 * `threshold` and `target` must use the same unit as the bar:
 * - segmented: packages, and `target` is the number of segments drawn
 * - continuous: any unit (only the ratio matters)
 *
 * Segmented layout: `n` segments share the width W with `n - 1` gaps of 2px,
 * so one segment is `s = (W - (n - 1) * 2px) / n` wide and segment `k`
 * starts at `k * (s + 2px)`.
 * - A whole threshold `x` (0 < x < n) goes to the centre of the gap after
 *   segment `x`: `x * s + (x - 1) * 2px + 1px`, which simplifies to
 *   `x * (W + 2px) / n - 1px`.
 * - A fractional threshold goes inside segment `k = floor(x)`:
 *   `k * (s + 2px) + (x - k) * s`, which simplifies to `x * s + k * 2px`.
 * - A threshold of 0 (or below) goes to the left edge. The whole-number
 *   formula above would give `-1px` there, the centre of a gap that does not
 *   exist.
 * - A threshold at or above the target goes to the right edge.
 */
export function getRefillMarkerLeft({
  threshold,
  target,
  segmented,
}: {
  threshold: number
  target: number
  segmented: boolean
}): string {
  const x = Math.min(threshold, target)
  if (x >= target) return '100%'
  if (x <= 0) return '0%'
  if (!segmented) return `${(x / target) * 100}%`
  const k = Math.floor(x)
  if (x === k) {
    return `calc(${x} * (100% + ${SEGMENT_GAP_PX}px) / ${target} - ${SEGMENT_GAP_PX / 2}px)`
  }
  return `calc(${x} * (100% - ${(target - 1) * SEGMENT_GAP_PX}px) / ${target} + ${k * SEGMENT_GAP_PX}px)`
}

function RefillMarker({
  threshold,
  target,
  segmented,
}: {
  threshold: number
  target: number
  segmented: boolean
}) {
  const x = Math.min(threshold, target)
  const atEnd = x >= target
  const atStart = !atEnd && x <= 0
  return (
    <div
      data-testid="refill-marker"
      data-threshold={x}
      aria-hidden="true"
      className={cn(
        // The tick is drawn BEHIND the track (see `ItemProgressBar`), so the
        // gap between two segments stays visible. It is a 4px pill with a
        // border, 16px tall on the 8px bar, so 4px shows above and below the
        // bar (owner review of #717). Centred on the 2px gap, it reaches 1px
        // into each segment, which is the segment's border. The border
        // paints over it, so nothing shows through an empty segment.
        'pointer-events-none absolute -top-1 h-4 w-1 rounded-full bg-foreground-muted border border-accessory-default',
        // At either end, keep the tick inside the bar instead of centring
        // it on the edge.
        atEnd
          ? '-translate-x-full'
          : atStart
            ? 'translate-x-0'
            : '-translate-x-1/2',
      )}
      style={{ left: getRefillMarkerLeft({ threshold, target, segmented }) }}
    />
  )
}

function SegmentedProgressBar({
  current,
  target,
  status,
  packed = 0,
  unpacked = 0,
}: ProgressBarProps) {
  const segments = Array.from({ length: target }, (_, i) => {
    const segmentStart = i
    const segmentEnd = i + 1

    // Always show packed and unpacked separately when unpacked > 0
    const showSeparate = unpacked > 0
    let packedFill = 0
    let unpackedFill = 0

    if (showSeparate) {
      // Calculate how much of this segment is filled by packed
      if (packed >= segmentEnd) {
        packedFill = 100
      } else if (packed > segmentStart) {
        packedFill = (packed - segmentStart) * 100
      }

      // Calculate how much is filled by unpacked (starts after packed)
      const unpackedStart = packed
      const unpackedEnd = packed + unpacked
      if (unpackedEnd >= segmentEnd && unpackedStart < segmentEnd) {
        if (unpackedStart >= segmentEnd) {
          unpackedFill = 0
        } else if (unpackedStart > segmentStart) {
          unpackedFill = (segmentEnd - unpackedStart) * 100
        } else {
          unpackedFill = (segmentEnd - segmentStart) * 100 - packedFill
        }
      } else if (unpackedEnd > segmentStart && unpackedStart < segmentEnd) {
        if (unpackedStart > segmentStart) {
          unpackedFill = (unpackedEnd - unpackedStart) * 100
        } else {
          unpackedFill = (unpackedEnd - segmentStart) * 100 - packedFill
        }
      }
    }

    let fillPercentage = 0
    if (!showSeparate) {
      // Use current when not showing separate packed/unpacked
      if (current >= segmentEnd) {
        fillPercentage = 100
      } else if (current > segmentStart) {
        fillPercentage = (current - segmentStart) * 100
      }
    }

    // A part with no unpacked stock is all packed stock.
    const packedColor = packedColorOf(status)

    const unpackedColor = unpackedColorOf(status)

    return (
      <div
        // biome-ignore lint/suspicious/noArrayIndexKey: segments are static presentational elements
        key={i}
        data-segment={i}
        data-fill={fillPercentage}
        data-packed={packedFill}
        data-unpacked={unpackedFill}
        className={cn(
          'h-2 flex-1 rounded-xs relative overflow-hidden',
          'border border-accessory-default',
        )}
      >
        {showSeparate ? (
          <>
            {packedFill > 0 && (
              <div
                className={cn('h-full absolute left-0', packedColor)}
                style={{ width: `${packedFill}%` }}
              />
            )}
            {unpackedFill > 0 && (
              <div
                className={cn('h-full absolute', unpackedColor)}
                style={{
                  left: `${packedFill}%`,
                  width: `${unpackedFill}%`,
                }}
              />
            )}
          </>
        ) : (
          fillPercentage > 0 && (
            <div
              className={cn('h-full', packedColor)}
              style={{ width: `${fillPercentage}%` }}
            />
          )
        )}
      </div>
    )
  })

  return <div className="flex gap-0.5">{segments}</div>
}

function ContinuousProgressBar({
  current,
  target,
  status,
  packed = 0,
  unpacked = 0,
}: ProgressBarProps) {
  const percentage = Math.min((current / target) * 100, 100)

  // Always show layered bars when unpacked > 0
  if (unpacked > 0) {
    const packedPercentage = Math.min((packed / target) * 100, 100)
    const totalPercentage = Math.min(((packed + unpacked) / target) * 100, 100)

    const packedColor = packedColorOf(status)

    const unpackedColor = unpackedColorOf(status)

    return (
      <div className="relative h-2 w-full overflow-hidden rounded-xs border border-accessory-default">
        {/* Packed portion */}
        <div
          className={cn(
            'h-full absolute left-0 transition-all duration-300',
            packedColor,
          )}
          style={{ width: `${packedPercentage}%` }}
        />
        {/* Unpacked portion (layered on top at the end) */}
        <div
          className={cn(
            'h-full absolute transition-all duration-300',
            unpackedColor,
          )}
          style={{
            left: `${packedPercentage}%`,
            width: `${totalPercentage - packedPercentage}%`,
          }}
        />
      </div>
    )
  }

  return (
    <Progress
      value={percentage}
      className={cn(
        'h-2 [&>div]:transition-all [&>div]:duration-300',
        status ? PROGRESS_FILL[status] : '[&>div]:bg-accessory-emphasized',
      )}
    />
  )
}

export function ItemProgressBar({
  current,
  target,
  status,
  targetUnit,
  packed = 0,
  unpacked = 0,
  amountPerPackage,
  refillThreshold,
}: ProgressBarProps) {
  const { t } = useTranslation()

  // Use continuous bar when tracking in measurement units
  // Guard: target=0 means "no target". The item may be active (an active item
  // with no target) or inactive; `status` says which, and colours the bar. A
  // full bar when there is stock, an empty outlined bar when there is none.
  // With unpacked stock the full bar is split like the other bars: packed
  // stock first, then unpacked stock, each in its own color, by their share
  // of the stock. Many inactive items have a target of 0, so without the
  // split their bar would never show unpacked stock.
  if (target === 0) {
    if (current > 0) {
      const stock = packed + unpacked
      const packedShare =
        unpacked > 0 && stock > 0 ? Math.min((packed / stock) * 100, 100) : 100
      return (
        <div className="flex-1">
          <div className="relative h-2 w-full rounded-xs border border-accessory-default overflow-hidden">
            <div
              data-testid="bar-packed"
              className={cn('h-full absolute left-0', packedColorOf(status))}
              style={{ width: `${packedShare}%` }}
            />
            {packedShare < 100 && (
              <div
                data-testid="bar-unpacked"
                className={cn('h-full absolute', unpackedColorOf(status))}
                style={{
                  left: `${packedShare}%`,
                  width: `${100 - packedShare}%`,
                }}
              />
            )}
          </div>
        </div>
      )
    }
    return (
      <div className="flex-1">
        <div className="h-2 w-full rounded-xs border border-accessory-default" />
      </div>
    )
  }

  const hasPackageInfo = amountPerPackage !== undefined && amountPerPackage > 0
  // Only convert measurement totals to package counts when tracking in measurement units.
  // For package-unit items, target is already in packages — no conversion needed.
  // Note: package-unit items without amountPerPackage go segmented using raw target
  // as the package count (e.g. "5 bottles" with no known volume = 5 segments).
  const needsConversion = hasPackageInfo && targetUnit === 'measurement'
  const scale = needsConversion ? amountPerPackage : 1
  const packageTarget = needsConversion ? roundPackages(target / scale) : target
  const useContinuous =
    (targetUnit === 'measurement' && !hasPackageInfo) ||
    packageTarget > SEGMENTED_MODE_MAX_TARGET

  // Segmented bar draws one segment per whole package: Array.from floors a
  // fractional length, so a 6.67-package target draws 6 segments.
  const segmentCount = Math.floor(packageTarget)
  const markerTarget = useContinuous ? target : segmentCount
  const threshold = refillThreshold ?? 0
  // The tick uses the bar's own unit: item units on a continuous bar,
  // packages on a segmented bar.
  const markerThreshold = useContinuous
    ? threshold
    : roundPackages(threshold / scale)
  // A threshold of 0 draws a tick too, at the left end. A missing or
  // negative threshold draws none. A bar with no segments has nothing to mark.
  const showMarker =
    refillThreshold !== undefined && refillThreshold >= 0 && markerTarget > 0

  return (
    <div className="relative flex-1">
      {/* The refill tick comes FIRST, so the track paints over it: a
          positioned element with no z-index paints over an earlier positioned
          sibling. The gap between two segments then stays visible where the
          tick is (owner report, 2026-12-25). Keep the track `relative`. */}
      {showMarker && (
        <RefillMarker
          threshold={markerThreshold}
          target={markerTarget}
          segmented={!useContinuous}
        />
      )}
      <div data-testid="progress-track" className="relative">
        {useContinuous ? (
          <ContinuousProgressBar
            current={current}
            target={target}
            {...(status ? { status } : {})}
            packed={packed}
            unpacked={unpacked}
          />
        ) : (
          <SegmentedProgressBar
            current={current / scale}
            target={packageTarget}
            {...(status ? { status } : {})}
            packed={packed / scale}
            unpacked={unpacked / scale}
          />
        )}
      </div>
      {showMarker && (
        <span className="sr-only">
          {t('common.refillWhenBelow', { value: refillThreshold })}
        </span>
      )}
    </div>
  )
}
