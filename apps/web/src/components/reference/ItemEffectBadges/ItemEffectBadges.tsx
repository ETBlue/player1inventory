import { ArrowDown, ArrowUp } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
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
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import type { ItemEffectEntry } from '@/hooks/useEffectFilter'
import { useEffects, useNutrients } from '@/hooks/useNutrients'
import {
  type EffectBadge,
  effectBadgesOf,
  formatList,
  type NutrientSide,
  nutrientSidesOf,
} from '@/lib/effectFilter'
import type { NutrientEffectView } from '@/lib/referenceView'
import type { Link } from '@/types'

/**
 * What an active effect filter adds to an item card (catalog templates
 * design 10.11.2 and 10.11.3; design guide `patterns/nutrients-and-effects.mdx`,
 * *The effect filter*): a badge per effect and direction with its strongest
 * level as a word, whose popover lists each nutrient behind it with its level
 * and sources. A "Both ways" card also gets the line "Lowers: … Raises: …"
 * and both badges; the one against the pick is filled AND says its
 * direction in words. Not the warning colour of design 10.11.2: the
 * `warning-inverse` badge measures 4.47:1 at 12 px in light mode, under the
 * 4.5:1 of WCAG AA (axe, `a11y.spec.ts`), and the filled `warning` 3.23:1.
 */
export function ItemEffectBadges({ entry }: { entry: ItemEffectEntry }) {
  const { t } = useTranslation()
  const language = useAppLanguage()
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
  const nameOf = (ref: string) => names.get(ref) ?? ref
  const badges = effectBadgesOf(entry.match, entry.group)

  const sideText = (side: NutrientSide) =>
    side.origin === 'builtIn'
      ? t('effects.bothWays.nutrient', {
          nutrient: nameOf(side.nutrientRef),
          level: t(`effects.evidence.${side.evidence}`),
        })
      : t('effects.bothWays.nutrientOrigin', {
          nutrient: nameOf(side.nutrientRef),
          level: t(`effects.evidence.${side.evidence}`),
          origin: t(`nutrients.origin.${side.origin}`),
        })

  return (
    <div className="mt-1 space-y-1" data-effect-badges>
      {entry.group === 'bothWays' &&
        entry.match.matches.map((m) => {
          const lowering = formatList(
            nutrientSidesOf(m.lowers).map(sideText),
            language,
          )
          const raising = formatList(
            nutrientSidesOf(m.raises).map(sideText),
            language,
          )
          return (
            <p
              key={`${m.effectRef}:${m.direction}`}
              className="text-sm text-foreground-muted"
              data-both-ways-line
            >
              {entry.match.matches.length > 1
                ? t('effects.bothWays.explainNamed', {
                    effect: nameOf(m.effectRef),
                    lowering,
                    raising,
                  })
                : t('effects.bothWays.explain', { lowering, raising })}
            </p>
          )
        })}
      <div className="flex flex-wrap gap-1">
        {badges.map((badge) => (
          <EffectBadgePopover
            key={`${badge.effectRef}:${badge.direction}`}
            badge={badge}
            effectName={nameOf(badge.effectRef)}
            nameOf={nameOf}
            sourcesOf={(side) => {
              const links: Link[] = []
              for (const ref of side.linkRefs) {
                for (const source of linkByRef.get(ref)?.links ?? []) {
                  if (!links.some((l) => l.url === source.url))
                    links.push(source)
                }
              }
              return links
            }}
          />
        ))}
      </div>
    </div>
  )
}

function EffectBadgePopover({
  badge,
  effectName,
  nameOf,
  sourcesOf,
}: {
  badge: EffectBadge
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
            variant={badge.against ? 'neutral' : 'neutral-outline'}
            className="gap-1 text-xs normal-case cursor-pointer"
          >
            <span className="capitalize">{effectName}</span>
            <Arrow aria-hidden="true" className="h-3 w-3" />
            <span aria-hidden="true">·</span>
            {t(`effects.levelName.${badge.evidence}`)}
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
