import { useTranslation } from 'react-i18next'
import { CautionLine } from '@/components/reference/CautionLine'
import { EffectLinkList } from '@/components/reference/EffectLinkList'
import type { ReferencePageKind } from '@/components/reference/ReferenceListPage'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useEffects, useNutrients } from '@/hooks/useNutrients'
import { allLinks } from '@/lib/referencePages'

/**
 * The second tab of a nutrient or effect page (catalog templates design
 * 10.9), read only in this PR: a nutrient's effect links, or an effect's
 * two lists "Nutrients that lower it" and "Nutrients that raise it". Each
 * link shows its direction, evidence level, origin, wording and sources,
 * under the caution line (design 10.12).
 */
export function ReferenceLinksTab({
  kind,
  refId,
}: {
  kind: ReferencePageKind
  refId: string
}) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const nutrients = useNutrients()
  const effects = useEffects()
  const names = new Map<string, string>()
  for (const row of [...(nutrients.data ?? []), ...(effects.data ?? [])]) {
    names.set(row.ref, displayName(row))
  }
  const nameOf = (ref: string) => names.get(ref) ?? ref
  const links = allLinks(nutrients.data ?? [])

  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto space-y-4">
        <CautionLine />
        {kind === 'nutrient' ? (
          <EffectLinkList
            links={links.filter((link) => link.nutrientRef === refId)}
            show="effect"
            nameOf={nameOf}
            emptyText={t('settings.nutrients.noEffects')}
          />
        ) : (
          (['lowers', 'raises'] as const).map((direction) => (
            <section key={direction} className="space-y-2">
              <h2 className="text-sm font-medium">
                {t(`settings.effects.${direction}Heading`)}
              </h2>
              <EffectLinkList
                links={links.filter(
                  (link) =>
                    link.effectRef === refId && link.direction === direction,
                )}
                show="nutrient"
                nameOf={nameOf}
                emptyText={t('settings.effects.noneLinked')}
              />
            </section>
          ))
        )}
      </div>
    </div>
  )
}
