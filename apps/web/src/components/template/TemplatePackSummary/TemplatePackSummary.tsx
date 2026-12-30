import { Backpack, ChevronRight, Pencil, Warehouse, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { EmergencyPack } from '@/data/template/types'

interface TemplatePackSummaryProps {
  pack: EmergencyPack
  people: number
  /** Home stockpile only */
  days?: number | undefined
  /**
   * Where the items go, and whether the pack creates that location; with
   * `parentName` a new sub-location inside it (sub-locations plan W4.1)
   */
  location: { name: string; isNew: boolean; parentName?: string | undefined }
  /** The ticked pack rows, and all of them (owner decision 2026-12-25) */
  pickedCount: number
  totalCount: number
  /** Opens the pick list of the pack's rows */
  onEditItems: () => void
  onChange: () => void
  onStop: () => void
}

/**
 * The pack box in the Emergency packs view of "Add from template"
 * (emergency supplies addendum 4.3: a pack always stocks at its location).
 * It names the location; it never says "here". Its row opens the pick list
 * of the pack's rows, like the Items row of the overview.
 */
export function TemplatePackSummary({
  pack,
  people,
  days,
  location,
  pickedCount,
  totalCount,
  onEditItems,
  onChange,
  onStop,
}: TemplatePackSummaryProps) {
  const { t } = useTranslation()
  const Icon = pack === 'go-bag' ? Backpack : Warehouse
  const facts = [
    t('addFromTemplate.pack.summaryPeople', { count: people }),
    ...(pack === 'home-stockpile' && days !== undefined
      ? [t('addFromTemplate.pack.summaryDays', { count: days })]
      : []),
  ]
  return (
    <section
      aria-labelledby="template-pack-summary"
      className="rounded-md border border-accessory p-3 space-y-2"
    >
      <h2
        id="template-pack-summary"
        className="font-medium flex items-center gap-2"
      >
        <Icon aria-hidden="true" className="h-4 w-4" />
        {t(`addFromTemplate.pack.names.${pack}`)}
      </h2>
      <p className="text-sm">{facts.join(' · ')}</p>
      <p className="text-sm">
        {location.isNew && location.parentName !== undefined
          ? t('addFromTemplate.pack.summaryInside', {
              location: location.name,
              parent: location.parentName,
            })
          : location.isNew
            ? t('addFromTemplate.pack.summaryNew', { location: location.name })
            : t('addFromTemplate.pack.summaryAt', { location: location.name })}
      </p>
      <Button
        type="button"
        variant="neutral-outline"
        onClick={onEditItems}
        className="w-full justify-between h-auto py-2 bg-background-elevated"
      >
        <span>{t('addFromTemplate.pack.itemsRow')}</span>
        <span className="flex items-center gap-2 text-foreground-muted">
          {t('addFromTemplate.pack.itemsPicked', {
            count: pickedCount,
            total: totalCount,
          })}
          <ChevronRight className="shrink-0" />
        </span>
      </Button>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="neutral-outline"
          size="sm"
          onClick={onChange}
        >
          <Pencil aria-hidden="true" />
          {t('addFromTemplate.pack.change')}
        </Button>
        <Button
          type="button"
          variant="neutral-ghost"
          size="sm"
          onClick={onStop}
        >
          <X aria-hidden="true" />
          {t('addFromTemplate.pack.stop')}
        </Button>
      </div>
    </section>
  )
}
