import { ExternalLink, Plus, X } from 'lucide-react'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  isOtherLink,
  type LinkFieldEntity,
  linkRowError,
} from '@/lib/linkField'
import { cn } from '@/lib/utils'
import {
  isLinkUrl,
  LINKS_MAX,
  type Link,
  linkLabel,
  VENDOR_LINK_KINDS,
} from '@/types'

interface LinksFieldProps {
  /** The id of the field's legend; each URL input gets `${id}-<n>`. */
  id: string
  /** `item`: the kind is read from the address. `vendor`: the person picks one. */
  entity: LinkFieldEntity
  value: readonly Link[]
  onChange: (links: Link[]) => void
  /** The links can be read and opened, not changed (a household member). */
  readOnly?: boolean | undefined
  className?: string
}

/**
 * The links of an item or a vendor (catalog templates design 2026-12-10,
 * 5.1; plan task L2.4). One row per link, in order:
 *
 * - **item**: the address. The source name under it ("Wikidata", "PubMed",
 *   else the host) comes from the address (`linkLabel`); nobody types a kind.
 * - **vendor**: the kind, as a group of 3 buttons (Website, Online shop,
 *   Store list; design guide *A choice of 2 or 3 options*), then the address.
 *
 * A link whose kind this app does not know (a newer app added it) is listed
 * under **Other links**: it opens, it can be removed, it cannot be edited,
 * and a save keeps it as it is (design 5.1.2, rule 4).
 *
 * The field checks each row as it is typed (`linkRowError`): not an
 * `https://` address, or the same address twice. The page turns its Save off
 * while `linksHaveError(value)` is true. An empty row is dropped on save.
 * Enter in an address submits the form around it, like any text input.
 */
export function LinksField({
  id,
  entity,
  value,
  onChange,
  readOnly = false,
  className,
}: LinksFieldProps) {
  const { t } = useTranslation()
  const baseId = useId()
  const addRef = useRef<HTMLButtonElement>(null)
  const inputRefs = useRef(new Map<number, HTMLInputElement>())
  const full = value.length >= LINKS_MAX

  // The rows the form edits and the "Other links", each with its place in
  // `value`, so a change keeps the order of the whole list.
  const rows = value
    .map((link, index) => ({ link, index }))
    .filter(({ link }) => !isOtherLink(link, entity))
  const others = value
    .map((link, index) => ({ link, index }))
    .filter(({ link }) => isOtherLink(link, entity))

  const update = (index: number, patch: Partial<Link>) =>
    onChange(
      value.map((link, i) => (i === index ? { ...link, ...patch } : link)),
    )

  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index))
    // The row and its button are gone: the focus goes to Add link
    requestAnimationFrame(() => addRef.current?.focus())
  }

  const add = () => {
    const next = value.length
    onChange([
      ...value,
      entity === 'vendor' ? { url: '', kind: 'website' } : { url: '' },
    ])
    requestAnimationFrame(() => inputRefs.current.get(next)?.focus())
  }

  // Numbered among the rows shown, so the names read "Link 1", "Link 2"
  return (
    <fieldset className={cn('space-y-2', className)}>
      <legend id={id} className="text-sm font-medium leading-none mb-2">
        {t('links.label')}
      </legend>

      {rows.length === 0 && (
        <p className="text-sm text-foreground-muted">{t('links.none')}</p>
      )}

      {rows.map(({ link, index }, position) => {
        const n = position + 1
        const inputId = `${id}-${n}`
        const error = linkRowError(value, index)
        const url = link.url.trim()
        return (
          <div
            // The place in the list is the row's identity: the inputs are
            // controlled, so a removed row takes its text with it
            key={index}
            className="space-y-1"
          >
            {entity === 'vendor' && (
              <fieldset className="flex items-center">
                <legend className="sr-only">{t('links.kindOf', { n })}</legend>
                {VENDOR_LINK_KINDS.map((kind, k) => {
                  const first = k === 0
                  const last = k === VENDOR_LINK_KINDS.length - 1
                  const chosen = link.kind === kind
                  return (
                    <Button
                      key={kind}
                      type="button"
                      size="sm"
                      aria-pressed={chosen}
                      variant={chosen ? 'neutral' : 'neutral-outline'}
                      disabled={readOnly && !chosen}
                      onClick={() => {
                        if (!readOnly) update(index, { kind })
                      }}
                      className={cn(
                        'flex-1 px-2',
                        first && 'rounded-tr-none rounded-br-none',
                        last && 'rounded-tl-none rounded-bl-none',
                        !first && !last && 'rounded-none -ml-px -mr-px',
                      )}
                    >
                      {t(`links.kinds.${kind}`)}
                    </Button>
                  )
                })}
              </fieldset>
            )}
            <div className="flex items-start gap-1">
              <Input
                id={inputId}
                ref={(node) => {
                  if (node) inputRefs.current.set(index, node)
                  else inputRefs.current.delete(index)
                }}
                type="url"
                inputMode="url"
                autoComplete="off"
                readOnly={readOnly}
                aria-label={t('links.address', { n })}
                aria-invalid={error ? true : undefined}
                value={link.url}
                placeholder={readOnly ? undefined : 'https://'}
                onChange={(e) => update(index, { url: e.target.value })}
                error={error ? t(`links.error.${error}`) : undefined}
              />
              {!readOnly && (
                <Button
                  type="button"
                  size="icon"
                  variant="neutral-ghost"
                  aria-label={t('links.remove', { n })}
                  onClick={() => remove(index)}
                >
                  <X />
                </Button>
              )}
            </div>
            {isLinkUrl(url) && !error && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-foreground-muted underline underline-offset-2"
              >
                {entity === 'item'
                  ? t('links.open', { name: linkLabel(link) })
                  : t('links.open', { name: linkLabel({ url }) })}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )
      })}

      {others.length > 0 && (
        <div className="space-y-1 pt-2">
          <p
            id={`${baseId}-other`}
            className="text-sm font-medium text-foreground-muted"
          >
            {t('links.other')}
          </p>
          <p className="text-xs text-foreground-muted">
            {t('links.otherHint')}
          </p>
          <ul aria-labelledby={`${baseId}-other`} className="space-y-1">
            {others.map(({ link, index }) => {
              const label = linkLabel(link)
              // Only an https:// address opens: a stored row could hold
              // anything (hand-edited data)
              const opens = isLinkUrl(link.url.trim())
              return (
                <li key={index} className="flex items-center gap-1">
                  {opens ? (
                    <a
                      href={link.url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 items-center gap-1 text-sm underline underline-offset-2"
                    >
                      <span className="truncate">{label}</span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  ) : (
                    <span className="min-w-0 truncate text-sm">{label}</span>
                  )}
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="neutral-ghost"
                      aria-label={t('links.removeOther', { name: label })}
                      onClick={() => remove(index)}
                    >
                      <X />
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {!readOnly && (
        <div className="space-y-1">
          <Button
            ref={addRef}
            type="button"
            size="sm"
            variant="neutral-outline"
            disabled={full}
            onClick={add}
          >
            <Plus />
            {t('links.add')}
          </Button>
          {full && (
            <p className="text-xs text-foreground-muted">
              {t('links.max', { max: LINKS_MAX })}
            </p>
          )}
        </div>
      )}
    </fieldset>
  )
}
