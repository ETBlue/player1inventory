import { useTranslation } from 'react-i18next'
import {
  DirectionMark,
  EvidenceBadge,
  OriginBadges,
} from '@/components/reference/ReferenceBadges'
import { LinkList } from '@/components/shared/LinkList'
import { Badge } from '@/components/ui/badge'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { descriptionText } from '@/lib/referencePages'
import type { NutrientEffectView } from '@/lib/referenceView'

interface EffectLinkListProps {
  links: readonly NutrientEffectView[]
  /** Which end each row names: the effect (a nutrient's page) or the nutrient (an effect's page). */
  show: 'effect' | 'nutrient'
  /** The shown name of a nutrient or effect ref. */
  nameOf: (ref: string) => string
  /** The text when the list is empty. */
  emptyText: string
}

/**
 * Nutrient → effect links, read only (catalog templates design 10.9): the
 * other end, the direction, the evidence level, the origin, the wording and
 * the sources. A link a household version hides, or a retired link, stays
 * in the list with its mark.
 */
export function EffectLinkList({
  links,
  show,
  nameOf,
  emptyText,
}: EffectLinkListProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  if (links.length === 0) {
    return <p className="text-sm text-foreground-muted">{emptyText}</p>
  }
  return (
    <ul className="space-y-3" data-effect-link-list>
      {links.map((link) => {
        const name = nameOf(
          show === 'effect' ? link.effectRef : link.nutrientRef,
        )
        const wording = descriptionText(link.description, language)
        return (
          <li
            key={link.ref}
            className="rounded-md border border-accessory p-3 space-y-1"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium capitalize">{name}</span>
              <DirectionMark direction={link.direction} />
              <EvidenceBadge evidence={link.evidence} />
              <OriginBadges
                origin={link.origin}
                builtInChanged={link.builtInChangedSince}
              />
              {link.hidden && (
                <Badge variant="neutral-outline" className="normal-case">
                  {t('reference.hiddenLink')}
                </Badge>
              )}
              {link.retired && (
                <Badge variant="neutral-outline" className="normal-case">
                  {t('reference.retiredLink')}
                </Badge>
              )}
            </div>
            {wording !== '' && (
              <p className="text-sm text-foreground-muted">{wording}</p>
            )}
            {link.links.length === 0 ? (
              <p className="text-sm text-foreground-muted">
                {t('reference.noSource')}
              </p>
            ) : (
              <LinkList
                links={link.links}
                name={name}
                entity="item"
                builtInTitles
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}
