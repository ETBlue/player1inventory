import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  hasVendorKinds,
  isOtherLink,
  type LinkFieldEntity,
} from '@/lib/linkField'
import {
  isLinkUrl,
  type Link,
  linkLabel,
  normalizeText,
  sourceLinkInfo,
} from '@/types'

interface LinkListProps {
  links: readonly Link[]
  /** The vendor or item the links belong to, as the page shows it. */
  name: string
  /** `vendor` (default): the label is the vendor kind. `item`: the source. */
  entity?: LinkFieldEntity
  /**
   * Built-in source links (the nutrient and effect pages): a link with no
   * title of its own shows what it is about (`sourceLinkInfo`), in the app
   * language. A person's links never get one.
   */
  builtInTitles?: boolean
  className?: string
}

/**
 * A short read-only list of links (notes descriptions design, P3; plan PR
 * B, task B.1). Each link is its title as a real link that opens in a new
 * tab, then the source in small text (`LinkAddress`). A read-only link never
 * shows its address as text: a person sees an address only where they can
 * edit it (owner review of PR #664, round 2).
 *
 * The title is the link's own title; else, with `builtInTitles`, what a
 * built-in source is about; else the kind ("Online shop"). A link of a kind
 * this app does not know shows "Other site". An empty list renders nothing.
 */
export function LinkList({
  links,
  name,
  entity = 'vendor',
  builtInTitles = false,
  className,
}: LinkListProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  if (links.length === 0) return null
  return (
    <ul
      aria-label={t('notes.about.linksOf', { name })}
      className={className ?? 'space-y-2'}
      data-link-list
    >
      {links.map((link, index) => {
        const title = normalizeText(link.title)
        const builtIn = builtInTitles ? sourceLinkInfo(link.url) : undefined
        const label =
          title !== null
            ? title
            : builtIn !== undefined
              ? builtIn.title[language]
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
            <LinkAddress url={link.url} title={label} />
          </li>
        )
      })}
    </ul>
  )
}

/**
 * One read-only link: its title as a real link (underlined, with a small
 * ExternalLink icon) that opens in a new tab, and a screen-reader-only
 * "(opens in a new tab)". The address itself is not shown (owner review of
 * PR #664, round 2): a person sees an address only where they can edit it.
 * A line break in a title is a space here. With no title, the link text is
 * the address.
 *
 * Under it, one line of small text says where the link comes from: the page
 * title of a built-in source (`sourceLinkInfo`), else the source name
 * ("PubMed") or the host. The line is left out when it repeats the title.
 *
 * An address that is not `https://` (a hand-edited row) cannot be opened:
 * the title, then the address as plain text, so the person can see what is
 * wrong. No `capitalize`.
 *
 * Used by `LinkList`, `LinksField` (read only, and its "Other links") and
 * `NutrientFacts`.
 */
export function LinkAddress({
  url,
  title,
}: {
  url: string
  /** What the link is about. Empty or missing: the address is the text. */
  title?: string | undefined
}) {
  const { t } = useTranslation()
  const href = url.trim()
  const text = normalizeText(title)?.replace(/\s+/g, ' ') ?? null
  if (!isLinkUrl(href)) {
    return (
      <span className="block text-sm" data-link-plain>
        {text !== null && <span className="block font-medium">{text}</span>}
        <span className="break-all">{url}</span>
      </span>
    )
  }
  const source = sourceLinkInfo(href)?.source ?? linkLabel({ url: href })
  return (
    <span className="block min-w-0">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm font-medium text-foreground-default underline underline-offset-2 break-words"
        data-link-address
      >
        {text ?? <span className="break-all">{href}</span>}
        <ExternalLink
          aria-hidden="true"
          className="ml-1 inline size-3.5 align-[-0.125em]"
        />
        {/* A text node, not a space inside the span: a screen reader and the
            accessible name keep it, so the name reads "… (opens in a new tab)" */}{' '}
        <span className="sr-only">{t('links.opensNewTab')}</span>
      </a>
      {source !== text && (
        <span
          className="block break-words text-xs text-foreground-muted"
          data-link-source
        >
          {source}
        </span>
      )}
    </span>
  )
}
