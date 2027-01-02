import { Link } from '@tanstack/react-router'
import { Blocks } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { usePermissions } from '@/hooks/usePermissions'

/**
 * The "Add from template" card on Settings › General (catalog templates
 * design 7.1). It opens `/settings/household/template`. Cloud: only a
 * household `owner` or `manager` sees it (the bulk imports ask `manager`);
 * nothing shows while the role loads. Local: always.
 */
export function AddFromTemplateCard() {
  const { t } = useTranslation()
  const { canEditCatalog } = usePermissions()
  if (!canEditCatalog) return null
  return (
    <Card className="space-y-2 px-4">
      <CardHeader className="flex items-center gap-4">
        <Blocks className="h-5 w-5 text-foreground-muted shrink-0" />
        <div>
          <CardTitle>{t('addFromTemplate.cardTitle')}</CardTitle>
          <CardDescription>
            {t('addFromTemplate.cardDescription')}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="ml-9 grid grid-cols-1">
        <Button variant="neutral-outline" asChild>
          <Link to="/settings/household/template">
            {t('addFromTemplate.cardButton')}
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}
