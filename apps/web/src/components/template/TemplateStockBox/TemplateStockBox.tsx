import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import type { TemplateStockTarget } from '@/hooks/useAddFromTemplate'

interface TemplateStockBoxProps {
  target: TemplateStockTarget
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

/**
 * "Also stock them at <location>" (catalog templates design 7.2 step 3,
 * 7.3.1). The text names the location; it never says "here". Off by default
 * in Settings, on by default in onboarding (the caller decides).
 *
 * - `waiting`: a loading line, no box (cloud, the location list still loads).
 * - `none`: no box; the new items go into the catalog only.
 */
export function TemplateStockBox({
  target,
  checked,
  onCheckedChange,
}: TemplateStockBoxProps) {
  const { t } = useTranslation()
  const id = useId()
  if (target.state === 'waiting') {
    return (
      <output className="block text-sm text-foreground-muted">
        {t('addFromTemplate.stockWaiting')}
      </output>
    )
  }
  if (target.state === 'none') {
    return (
      <p className="text-sm text-foreground-muted">
        {t('addFromTemplate.stockNone')}
      </p>
    )
  }
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        className="mt-px"
      />
      <Label htmlFor={id} className="leading-snug">
        {t('addFromTemplate.stockBox', { location: target.locationName })}
      </Label>
    </div>
  )
}
