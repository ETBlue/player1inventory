import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
 * 5.1; plan task L2.4). Each link is two rows (owner request after PR L2,
 * plan PR L2b):
 *
 * 1. The kind, and Delete on the right. Delete has the trash icon, because a
 *    save then removes the link (design guide *Components › Button*, *Delete
 *    or close*).
 *    - **item**: the source name ("Wikidata", "PubMed", else the host), read
 *      from the address (`linkLabel`); nobody picks a kind. "New link" until
 *      the address is a full `https://` address.
 *    - **vendor**: a dropdown of the 3 kinds (Website, Online shop, Store
 *      list). Not a group of 3 buttons: a tap on the wrong button changed the
 *      kind, and nobody saw it. A read-only field shows the kind as text.
 * 2. The address, and an "Open … in a new tab" icon link on the right. The
 *    icon shows only for an address with no error; an empty slot keeps the
 *    address as wide as in the other rows.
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
    <fieldset className={cn('space-y-3', className)}>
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
        const opens = isLinkUrl(url) && !error
        // Where the link goes: the source for an item ("Wikidata"), the host
        // for a vendor (its kind is already in row 1)
        const target = entity === 'item' ? linkLabel(link) : linkLabel({ url })
        return (
          <div
            // The place in the list is the row's identity: the inputs are
            // controlled, so a removed row takes its text with it
            key={index}
            className="space-y-1"
            data-link-row
          >
            {/* Row 1: the kind, and Delete on the right */}
            <div className="flex min-h-8 items-center gap-1">
              {entity === 'vendor' && !readOnly ? (
                <Select
                  value={link.kind ?? ''}
                  onValueChange={(kind) => update(index, { kind })}
                >
                  <SelectTrigger
                    aria-label={t('links.kindOf', { n })}
                    className="w-auto min-w-36"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VENDOR_LINK_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {t(`links.kinds.${kind}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span
                  className="min-w-0 truncate text-sm text-foreground-muted"
                  data-link-kind
                >
                  {entity === 'vendor'
                    ? t(`links.kinds.${link.kind}`)
                    : isLinkUrl(url)
                      ? linkLabel(link)
                      : t('links.newLink')}
                </span>
              )}
              {!readOnly && (
                <Button
                  type="button"
                  size="icon"
                  variant="destructive-ghost"
                  className="ml-auto"
                  aria-label={t('links.remove', { n })}
                  onClick={() => remove(index)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            {/* Row 2: the address, and Open in a new tab on the right */}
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
              {opens ? (
                <Button asChild size="icon" variant="neutral-ghost">
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('links.open', { name: target })}
                    className="shrink-0"
                  >
                    <ExternalLink aria-hidden="true" />
                  </a>
                </Button>
              ) : (
                // Keeps the address as wide as in a row that opens
                <span className="h-8 w-8 shrink-0" aria-hidden="true" />
              )}
            </div>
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
                <li key={index} className="space-y-1" data-link-row>
                  {/* Row 1: the kind as stored, and Delete on the right */}
                  <div className="flex min-h-8 items-center gap-1">
                    <span
                      className="min-w-0 truncate text-sm text-foreground-muted"
                      data-link-kind
                    >
                      {link.kind ?? ''}
                    </span>
                    {!readOnly && (
                      <Button
                        type="button"
                        size="icon"
                        variant="destructive-ghost"
                        className="ml-auto"
                        aria-label={t('links.removeOther', { name: label })}
                        onClick={() => remove(index)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                  {/* Row 2: the address (not editable), and Open on the right */}
                  <div className="flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {link.url}
                    </span>
                    {opens && (
                      <Button asChild size="icon" variant="neutral-ghost">
                        <a
                          href={link.url.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('links.open', { name: label })}
                          className="shrink-0"
                        >
                          <ExternalLink aria-hidden="true" />
                        </a>
                      </Button>
                    )}
                  </div>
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
