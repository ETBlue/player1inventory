import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

/**
 * The line above the Links field of a vendor's Info tab: "2 suggested links
 * wait for review." with a link to the Suggested links page, filtered to
 * this vendor (vendor links design 4.7; plan PR V2b). Nothing at 0. The
 * form does not change: a person adds a link only on that page.
 *
 * The caller counts the vendor's waiting suggestions
 * (`useLinkSuggestions('pending')`), so this has no data hook.
 */
export function VendorLinkSuggestionsNote({
  vendorId,
  count,
}: {
  vendorId: string
  count: number
}) {
  const { t } = useTranslation()
  if (count === 0) return null
  return (
    <p className="text-sm" data-vendor-link-suggestions>
      {t('linkSuggestions.waiting', { count })}{' '}
      <Link
        to="/settings/household/link-suggestions"
        search={{ vendor: vendorId }}
        className="font-medium underline underline-offset-2"
      >
        {t('linkSuggestions.review')}
      </Link>
    </p>
  )
}
