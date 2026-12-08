import { Link } from '@tanstack/react-router'
import { Store, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { Card, CardMetadata, CardTitle } from '@/components/ui/card'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { Vendor } from '@/types'

interface VendorCardProps {
  vendor: Vendor
  itemCount?: number
  /**
   * Left out for a household member, who may not delete vendors (households
   * H5 task F.5). The card then has no Delete button.
   */
  /** Return the delete's promise, so `DeleteButton` can show a failure */
  onDelete?: () => void | Promise<void>
  /**
   * A note at some location is about this vendor: the confirm says the notes
   * go too (notes design 10.6).
   */
  hasNotes?: boolean
}

export function VendorCard({
  vendor,
  itemCount,
  onDelete,
  hasNotes = false,
}: VendorCardProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const name = displayName(vendor)

  return (
    <Card className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-4 py-1">
      <Store className="h-4 w-4 text-foreground-muted" />
      {/* The name, then the description as a muted second line (notes
          plan PR 6, design D7) */}
      <div className="min-w-0">
        <CardTitle>
          <Link
            to="/settings/household/vendors/$id"
            params={{ id: vendor.id }}
            className="font-medium hover:underline"
          >
            {name}
          </Link>
        </CardTitle>
        <DescriptionLine text={vendor.description} />
      </div>
      {itemCount !== undefined && (
        <CardMetadata>
          {t('settings.vendors.itemCount', { count: itemCount })}
        </CardMetadata>
      )}
      {onDelete && (
        <DeleteButton
          trigger={<Trash2 className="h-4 w-4" />}
          buttonVariant="destructive-ghost"
          buttonSize="icon"
          buttonAriaLabel={t('settings.vendors.deleteAriaLabel', {
            name,
          })}
          dialogTitle={t('settings.vendors.deleteTitle')}
          dialogDescription={`${
            (itemCount ?? 0) > 0
              ? t('settings.vendors.deleteWithItems', {
                  name,
                  count: itemCount ?? 0,
                })
              : t('settings.vendors.deleteNoItems', { name })
          }${hasNotes ? ` ${t('notes.deletedToo')}` : ''}`}
          onDelete={onDelete}
        />
      )}
    </Card>
  )
}
