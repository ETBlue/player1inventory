import { Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'

interface TemplateVendorRowProps {
  name: string
  isChecked: boolean
  onToggle: () => void
  /** How many links the template has for this store (design 7.2 step 2) */
  linkCount?: number
  /** The household has a store that matches this one */
  inHousehold?: boolean
}

export function TemplateVendorRow({
  name,
  isChecked,
  onToggle,
  linkCount,
  inHousehold = false,
}: TemplateVendorRowProps) {
  const { t } = useTranslation()
  return (
    <div className={isChecked ? 'bg-background-surface' : ''}>
      <Card className="ml-10 px-3 py-2">
        <Checkbox
          checked={isChecked}
          onCheckedChange={onToggle}
          aria-label={
            isChecked
              ? t('common.removeName', { name })
              : t('common.addName', { name })
          }
          className="absolute -ml-10 mt-[2px]"
        />
        <CardHeader className="flex items-center gap-2">
          <Store className="h-4 w-4" />
          {name}
        </CardHeader>
        {(inHousehold || (linkCount ?? 0) > 0) && (
          <CardContent className="flex flex-wrap items-center gap-2 mt-1">
            {inHousehold && (
              <Badge variant="neutral-outline" className="normal-case">
                {t('addFromTemplate.inHousehold')}
              </Badge>
            )}
            {(linkCount ?? 0) > 0 && (
              <span className="text-xs text-foreground-muted">
                {t('addFromTemplate.links', { count: linkCount ?? 0 })}
              </span>
            )}
          </CardContent>
        )}
      </Card>
    </div>
  )
}
