import { ChevronRight, Store } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader, CardMetadata, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface VendorCartCardProps {
  vendorName: string
  isNoVendor?: boolean
  checkedCount: number
  totalQuantity: number
  availableCount: number
  inactiveCount?: number
  /**
   * A mark before the chevron, such as `NoteMark` when the cart has a note at
   * this location (notes design 10.3). Its text joins the card's name.
   */
  mark?: ReactNode
  onClick: () => void
}

export function VendorCartCard({
  vendorName,
  isNoVendor = false,
  checkedCount,
  totalQuantity,
  availableCount,
  inactiveCount = 0,
  mark,
  onClick,
}: VendorCartCardProps) {
  const { t } = useTranslation()
  return (
    <Card
      role="button"
      tabIndex={0}
      className="cursor-pointer grid grid-cols-[auto_1fr_auto] items-center gap-4"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      <Store className="h-4 w-4 text-foreground-muted" />
      <CardHeader>
        <CardTitle className={cn(isNoVendor ? 'normal-case' : 'capitalize')}>
          {vendorName}
        </CardTitle>
        <CardMetadata>
          {[
            t('shopping.cartCard.inVendor', {
              count: availableCount,
            }),
            inactiveCount > 0
              ? t('shopping.cartCard.inactive', {
                  count: inactiveCount,
                })
              : null,
            checkedCount > 0
              ? t('shopping.cartCard.inCart', {
                  count: checkedCount,
                })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </CardMetadata>
      </CardHeader>
      <div className="flex items-center gap-2">
        {mark}
        {totalQuantity > 0 && (
          <Badge variant="neutral-outline">
            {t('shopping.cartCard.packsChecked', {
              count: totalQuantity,
            })}
          </Badge>
        )}
        <ChevronRight className="h-4 w-4" />
      </div>
    </Card>
  )
}
