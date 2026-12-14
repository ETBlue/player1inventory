import { ExternalLink } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import {
  hasVendorKinds,
  isOtherLink,
  type LinkFieldEntity,
} from '@/lib/linkField'
import { isLinkUrl, type Link, linkLabel, normalizeText } from '@/types'

interface LinkListProps {
  links: readonly Link[]
  /** The vendor or item the links belong to, as the page shows it. */
  name: string
  /** `vendor` (default): the label is the vendor kind. `item`: the source. */
  entity?: LinkFieldEntity
  className?: string
}

/**
 * A short read-only list of links (notes descriptions design, P3; plan PR
 * B, task B.1). Each link is two lines: the custom title, else the kind
 * ("Online shop"), and then the address as a real link that opens in a new
 * tab (`LinkAddress`). A link of a kind this app does not know shows "Other
 * site". An empty list renders nothing.
 *
 * `LinksField` keeps its own two-row read-only layout inside a form. Both use
 * `LinkAddress`, so a link opens the same way in both places.
 */
export function LinkList({
  links,
  name,
  entity = 'vendor',
  className,
}: LinkListProps) {
  const { t } = useTranslation()
  const baseId = useId()
  if (links.length === 0) return null
  return (
    <ul
      aria-label={t('notes.about.linksOf', { name })}
      className={className ?? 'space-y-1'}
      data-link-list
    >
      {links.map((link, index) => {
        const labelId = `${baseId}-${index}`
        const title = normalizeText(link.title)
        // A line break in a stored title is a space here
        const label =
          title !== null
            ? title.replace(/\s+/g, ' ')
            : isOtherLink(link, entity)
              ? t('links.kinds.other')
              : hasVendorKinds(entity)
                ? t(`links.kinds.${link.kind}`)
                : linkLabel(link)
        return (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: the list is read only and never reordered, and two links may share an address in hand-edited data
            key={index}
            className="min-w-0"
            data-link-row
          >
            <span
              id={labelId}
              className="block text-xs text-foreground-muted"
              data-link-label
            >
              {label}
            </span>
            <LinkAddress url={link.url} describedBy={labelId} />
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The address of a read-only link. An `https://` address is a real link that
 * opens in a new tab; the ExternalLink icon and a screen-reader-only "(opens
 * in a new tab)" say so. Anything else (a hand-edited row) is plain text. A
 * long address wraps (`break-all`), so a phone never scrolls sideways. No
 * `capitalize`.
 *
 * Used by `LinksField` (read only, and its "Other links") and by `LinkList`.
 */
export function LinkAddress({
  url,
  describedBy,
}: {
  url: string
  /** The id of the text that names the link: read after the address. */
  describedBy?: string
}) {
  const { t } = useTranslation()
  const href = url.trim()
  if (!isLinkUrl(href)) {
    return <span className="text-sm break-all">{url}</span>
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-describedby={describedBy}
      className="text-sm text-foreground-default underline underline-offset-2 break-all"
      data-link-address
    >
      {href}
      <ExternalLink
        aria-hidden="true"
        className="ml-1 inline size-3.5 align-[-0.125em]"
      />
      {/* A text node, not a space inside the span: a screen reader and the
          accessible name keep it, so the name reads "… (opens in a new tab)" */}{' '}
      <span className="sr-only">{t('links.opensNewTab')}</span>
    </a>
  )
}
