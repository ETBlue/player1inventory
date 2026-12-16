import { useTranslation } from 'react-i18next'
import { LinkAddress } from '@/components/shared/LinkList'
import { useAppLanguage } from '@/hooks/useDisplayName'
import type { NutrientView, RetiredView } from '@/lib/referenceView'
import { type NutrientLimit, sourceLinkInfo } from '@/types'

/**
 * The read-only facts of a nutrient under its Info form (catalog templates
 * design 10.9): the parent, the standard ids and the two limits with their
 * sources. A household version cannot change these here.
 */
export function NutrientFacts({
  nutrient,
  parentName,
}: {
  nutrient: NutrientView
  /** The parent's shown name, or `null` for a top-level nutrient. */
  parentName: string | null
}) {
  const { t } = useTranslation()
  const { infoods, fdc } = nutrient.standardIds
  const { contains, high } = nutrient.limits
  return (
    <dl className="space-y-3 text-sm max-w-2xl" data-nutrient-facts>
      {parentName !== null && (
        <Fact label={t('reference.parent')}>
          <span className="capitalize">{parentName}</span>
        </Fact>
      )}
      <Fact label={t('reference.limitContains')}>
        {contains ? <LimitText limit={contains} /> : t('reference.noLimit')}
      </Fact>
      <Fact label={t('reference.limitHigh')}>
        {high ? <LimitText limit={high} /> : t('reference.noLimit')}
      </Fact>
      {(infoods.length > 0 || fdc.length > 0) && (
        <Fact label={t('reference.standardIds')}>
          {infoods.length > 0 && (
            <p>{t('reference.infoods', { ids: infoods.join(', ') })}</p>
          )}
          {fdc.length > 0 && (
            <p>{t('reference.fdc', { ids: fdc.join(', ') })}</p>
          )}
        </Fact>
      )}
    </dl>
  )
}

function Fact({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-xs text-foreground-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** One limit: the numbers per 100 g, 100 mL and 100 kcal, or the rule text; then its source. */
export function LimitText({ limit }: { limit: NutrientLimit }) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  // What the source is about (owner review of PR #664), above its address
  const sourceTitle = limit.source
    ? sourceLinkInfo(limit.source)?.title[language]
    : undefined
  const parts =
    limit.type === 'text'
      ? [limit.text[language]]
      : (['per100g', 'per100mL', 'per100kcal'] as const)
          .filter((basis) => limit[basis] !== undefined)
          .map((basis) =>
            t(`reference.${basis}`, {
              value: limit[basis],
              unit: limit.measure
                ? `${limit.unit} ${limit.measure}`
                : limit.unit,
            }),
          )
  return (
    <span>
      {parts.join(' · ')}
      {limit.proposal && (
        <span className="text-foreground-muted">
          {' '}
          ({t('reference.proposal')})
        </span>
      )}
      {limit.source && (
        <span className="mt-1 block">
          {sourceTitle !== undefined && (
            <span className="block text-sm font-medium">{sourceTitle}</span>
          )}
          <LinkAddress url={limit.source} shown={sourceTitle} />
        </span>
      )}
    </span>
  )
}

/** "The app no longer lists this: <reason>" (design 10.2.1). */
export function RetiredNote({ retired }: { retired: RetiredView }) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  return (
    <p className="text-sm text-status-warning-foreground">
      {t('reference.retired', { reason: retired.reason[language] })}
    </p>
  )
}
