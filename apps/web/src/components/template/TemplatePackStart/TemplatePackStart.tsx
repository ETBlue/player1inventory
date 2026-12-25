import { Backpack, Warehouse } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { EmergencyPack } from '@/data/template/types'

interface TemplatePackStartProps {
  onPick: (pack: EmergencyPack) => void
}

/**
 * "Add from template": start from an emergency pack (emergency supplies
 * addendum 4.3, step 1; plan PR T4). Picking a pack opens its settings.
 * "Pick items yourself" is the rest of the page, as before. Settings only,
 * not onboarding (Q38).
 */
export function TemplatePackStart({ onPick }: TemplatePackStartProps) {
  const { t } = useTranslation()
  return (
    <section
      aria-labelledby="template-pack-start"
      className="mt-4 border-t border-accessory pt-4 space-y-2"
    >
      <h2 id="template-pack-start" className="font-medium">
        {t('addFromTemplate.pack.heading')}
      </h2>
      <p className="text-sm text-foreground-muted">
        {t('addFromTemplate.pack.intro')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="neutral-outline"
          size="sm"
          onClick={() => onPick('go-bag')}
        >
          <Backpack aria-hidden="true" />
          {t('addFromTemplate.pack.names.go-bag')}
        </Button>
        <Button
          type="button"
          variant="neutral-outline"
          size="sm"
          onClick={() => onPick('home-stockpile')}
        >
          <Warehouse aria-hidden="true" />
          {t('addFromTemplate.pack.names.home-stockpile')}
        </Button>
      </div>
    </section>
  )
}
