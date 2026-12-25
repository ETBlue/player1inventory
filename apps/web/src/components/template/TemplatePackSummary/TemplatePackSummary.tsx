import { Backpack, Pencil, Warehouse, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { EmergencyPack } from '@/data/template/types'

interface TemplatePackSummaryProps {
  pack: EmergencyPack
  people: number
  /** Home stockpile only */
  days?: number | undefined
  /** Where the items go, and whether the pack creates that location */
  location: { name: string; isNew: boolean }
  onChange: () => void
  onStop: () => void
}

/**
 * The pack box on the overview of "Add from template", in the place of the
 * stock box (emergency supplies addendum 4.3: a pack always stocks at its
 * location). It names the location; it never says "here".
 */
export function TemplatePackSummary({
  pack,
  people,
  days,
  location,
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
        {location.isNew
          ? t('addFromTemplate.pack.summaryNew', { location: location.name })
          : t('addFromTemplate.pack.summaryAt', { location: location.name })}
      </p>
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
