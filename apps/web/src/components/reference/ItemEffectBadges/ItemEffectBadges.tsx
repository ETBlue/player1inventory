import { ArrowDown, ArrowUp } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { EvidenceIcon } from '@/components/reference/EvidenceIcon'
import {
  EvidenceBadge,
  OriginBadges,
} from '@/components/reference/ReferenceBadges'
import { SourceList } from '@/components/reference/SourceList'
import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { ItemEffectEntry } from '@/hooks/useEffectFilter'
import { useEffects, useNutrients } from '@/hooks/useNutrients'
import {
  type EffectBadge,
  type EffectTone,
  effectBadgesOf,
  goodDirectionOf,
  type NutrientSide,
  toneOf,
} from '@/lib/effectFilter'
import type { NutrientEffectView } from '@/lib/referenceView'
import type { Link } from '@/types'

/** The badge colour of each tone (owner review of PR #707). Design tokens only. */
export const TONE_VARIANT = {
  healthy: 'ok-inverse',
  unhealthy: 'error-inverse',
  neutral: 'neutral-outline',
} as const satisfies Record<EffectTone, string>

/**
 * What an active effect filter adds to an item card (catalog templates
 * design 10.11.2 and 10.11.3; design guide `patterns/nutrients-and-effects.mdx`,
 * *The effect filter*): a badge per effect and direction, coloured by its
 * tone, with its strongest level as an icon (`EvidenceIcon`). Its popover
 * lists each nutrient behind it with its level and sources.
 *
 * An item with links in both directions shows both badges. Every badge has
 * the colour of its own group in the Effects menu, also the one against the
 * pick (owner review of PR #707, round 2). Its accessible name says its
 * direction and level.
 */
export function ItemEffectBadges({ entry }: { entry: ItemEffectEntry }) {
  const displayName = useDisplayName()
  const { data: nutrients = [] } = useNutrients()
  const { data: effects = [] } = useEffects()
  const names = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of [...nutrients, ...effects]) {
      map.set(row.ref, displayName(row))
    }
    return map
  }, [nutrients, effects, displayName])
  const linkByRef = useMemo(() => {
    const map = new Map<string, NutrientEffectView>()
    for (const n of nutrients)
      for (const link of n.effects) map.set(link.ref, link)
    return map
  }, [nutrients])
  const goodByRef = useMemo(
    () => new Map(effects.map((e) => [e.ref, goodDirectionOf(e)])),
    [effects],
  )
  const nameOf = (ref: string) => names.get(ref) ?? ref
  const badges = effectBadgesOf(entry.match, entry.group)

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1" data-effect-badges>
      {badges.map((badge) => (
        <EffectBadgePopover
          key={`${badge.effectRef}:${badge.direction}`}
          badge={badge}
          tone={toneOf(badge.direction, goodByRef.get(badge.effectRef))}
          effectName={nameOf(badge.effectRef)}
          nameOf={nameOf}
          sourcesOf={(side) => {
            const links: Link[] = []
            for (const ref of side.linkRefs) {
              for (const source of linkByRef.get(ref)?.links ?? []) {
                if (!links.some((l) => l.url === source.url)) links.push(source)
              }
            }
            return links
          }}
        />
      ))}
    </div>
  )
}

function EffectBadgePopover({
  badge,
  tone,
  effectName,
  nameOf,
  sourcesOf,
}: {
  badge: EffectBadge
  tone: EffectTone
  effectName: string
  nameOf: (ref: string) => string
  sourcesOf: (side: NutrientSide) => Link[]
}) {
  const { t } = useTranslation()
  const Arrow = badge.direction === 'lowers' ? ArrowDown : ArrowUp
  const label = t('effects.badge.label', {
    effect: effectName,
    direction: t(`effects.direction.${badge.direction}`),
    level: t(`effects.levelName.${badge.evidence}`),
  })
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-effect-badge={`${badge.effectRef}:${badge.direction}`}
          className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
          // The card body is a link or, in Select mode, a toggle
          onClick={(e) => e.stopPropagation()}
        >
          <Badge
            variant={TONE_VARIANT[tone]}
            data-effect-tone={tone}
            className="gap-1 text-xs normal-case cursor-pointer"
          >
            <span className="capitalize">{effectName}</span>
            <Arrow aria-hidden="true" className="h-3 w-3" />
            <EvidenceIcon evidence={badge.evidence} label={false} />
          </Badge>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[90vw] space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-sm font-medium">{label}</p>
        <ul className="space-y-3">
          {badge.sides.map((side) => (
            <li key={side.nutrientRef} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm capitalize">
                  {nameOf(side.nutrientRef)}
                </span>
                <EvidenceBadge evidence={side.evidence} />
                {side.origin !== 'builtIn' && (
                  <OriginBadges origin={side.origin} />
                )}
              </div>
              <SourceList
                links={sourcesOf(side)}
                name={nameOf(side.nutrientRef)}
              />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
