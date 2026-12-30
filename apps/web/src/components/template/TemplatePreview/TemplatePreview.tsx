import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { Button } from '@/components/ui/button'
import type {
  EmergencyPack,
  EmergencySourceKey,
  ShoppingKind,
} from '@/data/template/types'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import {
  type HouseholdCatalog,
  isEmptyPlan,
  type PlannedStock,
  SHOPPING_STORE_KINDS,
  type TemplatePlan,
} from '@/lib/addFromTemplate'
import type { PackRule } from '@/lib/emergencyPack'
import type { LocalizedNames } from '@/types'

interface TemplatePreviewProps {
  plan: TemplatePlan
  /** The household rows the plan was made from (names of matched rows) */
  household: HouseholdCatalog
  /** The stock location's name, when the plan stocks the items */
  stockLocationName?: string | undefined
  /** The pack location's name, when the plan has a pack (plan PR T4) */
  packLocationName?: string | undefined
  /** The emergency pack the plan comes from (plan PR T4) */
  pack?: EmergencyPack | undefined
  /** The pack's number of people, for the note of the rows with no amount */
  people?: number | undefined
  /** The names of the emergency sources, for a sourced target */
  sourceNames?:
    | Partial<Record<EmergencySourceKey, { names: LocalizedNames }>>
    | undefined
  onBack: () => void
  onAdd: () => void
  isAdding?: boolean
  error?: boolean
  /** The error line in the place of the plain one (a pack location was made) */
  errorText?: string | undefined
}

// Every item kind, in the order of the kind-to-store table. Read from the
// table, so a new kind (`worship`, owner review of #697) is never left out
// of the store list below.
const SHOPPING_ORDER = Object.keys(SHOPPING_STORE_KINDS) as ShoppingKind[]

/**
 * Step 4 of "Add from template" (catalog templates design 7.2): what Add
 * will write, from the plan itself, so the preview and the write cannot
 * differ. Nothing is written before Add.
 */
export function TemplatePreview({
  plan,
  household,
  stockLocationName,
  packLocationName,
  pack,
  people,
  sourceNames,
  onBack,
  onAdd,
  isAdding = false,
  error = false,
  errorText,
}: TemplatePreviewProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { unit, packageUnit } = useUnitName()
  const language = useAppLanguage()
  const number = (value: number) =>
    value.toLocaleString(language === 'tw' ? 'zh-TW' : 'en')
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
  const empty = isEmptyPlan(plan)
  // Each part counts exactly the rows the writer writes: the normal picks at
  // their location, the pack rows at the pack location (owner review round
  // 3, 2026-12-25)
  const normalStocks = plan.stocks.filter((stock) => !stock.inPack)
  const packStocks = plan.stocks.filter((stock) => stock.inPack)
  const existingStocks = packStocks.filter((stock) => stock.existingItem)
  const stockedItemIds = new Set(plan.stocks.map((stock) => stock.itemId))
  const unstockedNewItems = plan.items.filter(
    (item) => !stockedItemIds.has(item.id),
  )

  // One line per pack row: its name, its target and the rule behind it
  // (addendum 4.3, step 5). From the plan, so the preview is the write.
  const packLine = (stock: PlannedStock) => {
    const target = stock.packTarget
    if (!target) return undefined
    const row = stock.existingItem
      ? household.items.find((item) => item.id === stock.itemId)
      : plan.items.find((item) => item.id === stock.itemId)
    if (!row) return undefined
    const packUnit = packageUnit({
      packageUnitNames: row.packageUnitNames ?? null,
      packageUnit: row.packageUnit ?? null,
    })
    const packs = `${number(target.packages)} ${packUnit}`
    const measured =
      row.targetUnit === 'measurement'
        ? `${number(stock.targetQuantity)} ${unit(row.measurementUnitNames, row.measurementUnit)}`.trim()
        : undefined
    const amountText = (rule: Extract<PackRule, { amount: number }>) =>
      rule.in === 'measurement'
        ? `${number(rule.amount)} ${unit(row.measurementUnitNames, row.measurementUnit)}`.trim()
        : `${number(rule.amount)} ${packUnit}`
    const rule = target.rule
    // A row with no sourced amount shows no rule: the note above its group
    // says it once (owner decision 2026-12-25)
    let ruleText = ''
    if (rule.kind === 'perPerson') {
      ruleText = t('addFromTemplate.pack.rulePerPerson', {
        amount: amountText(rule),
        people: rule.people,
      })
    } else if (rule.kind === 'perPersonPerDay') {
      ruleText = t('addFromTemplate.pack.rulePerPersonPerDay', {
        amount: amountText(rule),
        days: rule.days,
        people: rule.people,
      })
    }
    const sourced = rule.kind === 'perPerson' || rule.kind === 'perPersonPerDay'
    const sources = sourced
      ? target.sources
          .map((key) => sourceNames?.[key])
          .filter((source) => source !== undefined)
          .map((source) => nameOf(source.names))
      : []
    return {
      id: stock.id,
      name: displayName(row),
      target: measured !== undefined ? `${measured} (${packs})` : packs,
      rule: ruleText,
      sources,
      sourced,
    }
  }
  const packLines = plan.stocks
    .map(packLine)
    .filter((line) => line !== undefined)
  const sourcedLines = packLines.filter((line) => line.sourced)
  const ownLines = packLines.filter((line) => !line.sourced)

  return (
    <div className="min-h-[100cqh] flex flex-col items-center p-6 gap-4">
      <h2 className="text-xl">{t('addFromTemplate.previewTitle')}</h2>
      <div className="w-full max-w-sm space-y-3 text-sm">
        {empty ? (
          <p>{t('addFromTemplate.previewNothing')}</p>
        ) : (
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
        {plan.newLocation && (
          <p className="font-medium" data-testid="preview-new-location">
            {plan.newLocation.parentId !== undefined
              ? t('addFromTemplate.pack.newSubLocationLine', {
                  location: plan.newLocation.name,
                  parent: plan.newLocation.parentName ?? '',
                })
              : t('addFromTemplate.pack.newLocationLine', {
                  location: plan.newLocation.name,
                })}
          </p>
        )}
        {/* A location the pack makes turns its warnings on (decision N9) */}
        {plan.newLocation && (
          <p data-testid="preview-new-location-warnings">
            {t('addFromTemplate.pack.warningsLine', {
              location: plan.newLocation.name,
            })}
          </p>
        )}
        {plan.items.length > 0 && plan.stocks.length === 0 && (
          <p data-preview-stock>{t('addFromTemplate.catalogOnly')}</p>
        )}
        {normalStocks.length > 0 && stockLocationName !== undefined && (
          <p data-preview-stock>
            {t('addFromTemplate.stockLine', {
              count: normalStocks.length,
              location: stockLocationName,
            })}
          </p>
        )}
        {packStocks.length > 0 && packLocationName !== undefined && (
          <p data-testid="preview-pack-stock">
            {t('addFromTemplate.stockLine', {
              count: packStocks.length,
              location: packLocationName,
            })}
          </p>
        )}
        {existingStocks.length > 0 && packLocationName !== undefined && (
          <p>
            {t('addFromTemplate.pack.existingStock', {
              count: existingStocks.length,
              location: packLocationName,
            })}
          </p>
        )}
        {plan.stocks.length > 0 && unstockedNewItems.length > 0 && (
          <p>
            {t('addFromTemplate.pack.catalogOnlySome', {
              count: unstockedNewItems.length,
            })}
          </p>
        )}
        {packLines.length > 0 && packLocationName !== undefined && (
          <section data-testid="preview-pack-targets">
            <SectionHeading className="mb-1">
              {t('addFromTemplate.pack.targetsHeading', {
                location: packLocationName,
              })}
            </SectionHeading>
            <p className="text-foreground-muted mb-2">
              {t('addFromTemplate.pack.targetsHint')}
            </p>
            {sourcedLines.length > 0 && (
              <>
                <p id="preview-sourced-amounts" className="font-medium mt-3">
                  {t('addFromTemplate.pack.sourcedGroup')}
                </p>
                <ul
                  aria-labelledby="preview-sourced-amounts"
                  className="space-y-2 mt-1"
                >
                  {sourcedLines.map((line) => (
                    <li key={line.id}>
                      <span className="font-medium capitalize">
                        {line.name}
                      </span>
                      {': '}
                      <span>{line.target}</span>
                      <span className="block text-foreground-muted">
                        {line.rule}
                      </span>
                      {line.sources.length > 0 && (
                        <span className="block text-foreground-muted">
                          {t('addFromTemplate.pack.sources', {
                            sources: line.sources.join(
                              t('common.templateFill.nameSeparator'),
                            ),
                          })}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {ownLines.length > 0 && (
              <div data-testid="preview-own-amounts">
                <p id="preview-own-amounts" className="font-medium mt-3">
                  {t('addFromTemplate.pack.ownGroup')}
                </p>
                <p className="text-foreground-muted">
                  {t(`addFromTemplate.pack.ownGroupNote.${pack ?? 'go-bag'}`, {
                    count: people ?? 1,
                  })}
                </p>
                <ul
                  aria-labelledby="preview-own-amounts"
                  className="space-y-1 mt-1"
                >
                  {ownLines.map((line) => (
                    <li key={line.id}>
                      <span className="font-medium capitalize">
                        {line.name}
                      </span>
                      {': '}
                      <span>{line.target}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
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
          {errorText ?? t('addFromTemplate.error')}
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
