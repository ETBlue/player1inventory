import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { Button } from '@/components/ui/button'
import type { ShoppingKind } from '@/data/template/types'
import { useDisplayName } from '@/hooks/useDisplayName'
import {
  type HouseholdCatalog,
  isEmptyPlan,
  type TemplatePlan,
} from '@/lib/addFromTemplate'
import type { LocalizedNames } from '@/types'

interface TemplatePreviewProps {
  plan: TemplatePlan
  /** The household rows the plan was made from (names of matched rows) */
  household: HouseholdCatalog
  /** The stock location's name, when the plan stocks the items */
  stockLocationName?: string | undefined
  onBack: () => void
  onAdd: () => void
  isAdding?: boolean
  error?: boolean
  /**
   * The nutrient choices of the Nutrients step (plan PR N3b), written after
   * the plan. Any choice is something to add, so Add stays on.
   */
  nutrients?: { accepted: number; declined: number } | undefined
}

const SHOPPING_ORDER: ShoppingKind[] = [
  'food',
  'personal-care',
  'household',
  'ready-meal',
  'bread',
]

/**
 * Step 4 of "Add from template" (catalog templates design 7.2): what Add
 * will write, from the plan itself, so the preview and the write cannot
 * differ. Nothing is written before Add.
 */
export function TemplatePreview({
  plan,
  household,
  stockLocationName,
  onBack,
  onAdd,
  isAdding = false,
  error = false,
  nutrients,
}: TemplatePreviewProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const nameOf = (names: LocalizedNames) => displayName({ names })

  // Names of every tag type and store id the plan can name
  const typeNames = new Map<string, string>()
  for (const type of household.tagTypes)
    typeNames.set(type.id, displayName(type))
  for (const type of plan.tagTypes) typeNames.set(type.id, nameOf(type.names))
  const vendorNames = new Map<string, string>()
  for (const vendor of household.vendors) {
    vendorNames.set(vendor.id, displayName(vendor))
  }
  for (const vendor of plan.vendors) {
    vendorNames.set(vendor.id, nameOf(vendor.names))
  }

  const storesByKind = SHOPPING_ORDER.flatMap((kind) => {
    const items = plan.items.filter((item) => item.shopping === kind)
    if (items.length === 0) return []
    const ids = [...new Set(items.flatMap((item) => item.vendorIds))]
    return [{ kind, names: ids.map((id) => vendorNames.get(id) ?? id) }]
  })
  const nutrientChoices =
    (nutrients?.accepted ?? 0) + (nutrients?.declined ?? 0)
  const empty = isEmptyPlan(plan) && nutrientChoices === 0

  return (
    <div className="min-h-[100cqh] flex flex-col items-center p-6 gap-4">
      <h2 className="text-xl">{t('addFromTemplate.previewTitle')}</h2>
      <div className="w-full max-w-sm space-y-3 text-sm">
        {empty ? (
          <p>{t('addFromTemplate.previewNothing')}</p>
        ) : isEmptyPlan(plan) ? null : (
          <p className="font-medium">
            {t('addFromTemplate.itemsNew', { count: plan.items.length })}
          </p>
        )}
        {plan.skippedItemKeys.length > 0 && (
          <p className="text-foreground-muted">
            {t('addFromTemplate.itemsSkipped', {
              count: plan.skippedItemKeys.length,
            })}
          </p>
        )}
        {plan.items.length > 0 && (
          <p data-preview-stock>
            {plan.stocks.length > 0 && stockLocationName !== undefined
              ? t('addFromTemplate.stockLine', {
                  count: plan.stocks.length,
                  location: stockLocationName,
                })
              : t('addFromTemplate.catalogOnly')}
          </p>
        )}

        <PreviewList
          heading={t('addFromTemplate.tagsNew')}
          names={plan.tags.map((tag) =>
            t('addFromTemplate.tagOfType', {
              tag: nameOf(tag.names),
              type: typeNames.get(tag.typeId) ?? '',
            }),
          )}
          className="capitalize"
        />
        <PreviewList
          heading={t('addFromTemplate.tagsMatched')}
          names={plan.matchedTags.map((match) => nameOf(match.names))}
          className="capitalize"
        />
        <PreviewList
          heading={t('addFromTemplate.vendorsNew')}
          names={plan.vendors.map((vendor) => nameOf(vendor.names))}
        />
        <PreviewList
          heading={t('addFromTemplate.vendorsMatched')}
          names={plan.matchedVendors.map((match) => nameOf(match.names))}
        />
        <PreviewList
          heading={t('addFromTemplate.vendorLinks')}
          names={plan.vendorLinks.map((update) => nameOf(update.names))}
          testId="preview-vendor-links"
        />
        {storesByKind.length > 0 && (
          <section>
            <SectionHeading className="mb-1">
              {t('addFromTemplate.storesByKind')}
            </SectionHeading>
            <ul className="space-y-1">
              {storesByKind.map(({ kind, names }) => (
                <li key={kind}>
                  <span className="font-medium">
                    {t(`addFromTemplate.shopping.${kind}`)}
                  </span>
                  {': '}
                  {names.length > 0
                    ? names.join(t('common.templateFill.nameSeparator'))
                    : t('addFromTemplate.noStore')}
                </li>
              ))}
            </ul>
          </section>
        )}
        {nutrients && nutrientChoices > 0 && (
          <p data-preview-nutrients>
            {t('addFromTemplate.nutrients.previewLine', nutrients)}
          </p>
        )}
        {plan.severalMatches.map((names) => (
          <p key={nameOf(names)} className="text-foreground-muted">
            {t('addFromTemplate.severalMatches', { name: nameOf(names) })}
          </p>
        ))}
      </div>

      <div className="w-full max-w-sm flex gap-6">
        <Button
          type="button"
          variant="neutral-outline"
          className="flex-1"
          onClick={onBack}
          disabled={isAdding}
        >
          <ArrowLeft />
          {t('onboarding.templateOverview.back')}
        </Button>
        <Button
          type="button"
          variant="primary"
          className="flex-1"
          onClick={onAdd}
          disabled={empty || isAdding}
        >
          {isAdding ? <Loader2 className="animate-spin" /> : <Check />}
          {t('addFromTemplate.add')}
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="w-full max-w-sm text-sm text-importance-destructive-foreground text-center"
        >
          {t('addFromTemplate.error')}
        </p>
      )}
    </div>
  )
}

function PreviewList({
  heading,
  names,
  className,
  testId,
}: {
  heading: ReactNode
  names: string[]
  className?: string
  testId?: string
}) {
  if (names.length === 0) return null
  return (
    <section data-testid={testId}>
      <SectionHeading className="mb-1">
        {heading} ({names.length})
      </SectionHeading>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {names.map((name, index) => (
          // Two rows may share a name; the index keeps the keys apart
          // biome-ignore lint/suspicious/noArrayIndexKey: names repeat
          <li key={`${name}-${index}`} className={className}>
            {name}
          </li>
        ))}
      </ul>
    </section>
  )
}
