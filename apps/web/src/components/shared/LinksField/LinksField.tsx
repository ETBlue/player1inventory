import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { Fragment, useId, useRef } from 'react'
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
  CUSTOM_LINK_KIND,
  isCustomLink,
  isOtherLink,
  type LinkFieldEntity,
  linkKindChoice,
  linkRowError,
  linkTitleError,
  linkTitleLength,
  withLinkKind,
} from '@/lib/linkField'
import { cn } from '@/lib/utils'
import {
  isLinkUrl,
  LINK_KINDS,
  LINK_TITLE_MAX_LENGTH,
  LINKS_MAX,
  type Link,
  linkLabel,
  normalizeText,
} from '@/types'

// The visible row labels ("Title", "URL") are one narrow column on the
// left, so the controls of both rows start at the same place. The title's
// error and counter line starts there too.
const ROW_LABEL_WIDTH = 'w-10'
const ROW_INDENT = 'pl-12'

// The start of every address: a scheme, the same in every language
const URL_PLACEHOLDER = 'https://'

// The title's counter shows from this length on, so it is seen (and heard: a
// live region) only when the limit of 100 is near (plan PR L2c).
const TITLE_COUNT_FROM = 80

interface LinksFieldProps {
  /** The id of the field's legend; each URL input gets `${id}-<n>`. */
  id: string
  /** `item`: the source kinds (else read from the address). `vendor`: the vendor kinds. */
  entity: LinkFieldEntity
  value: readonly Link[]
  onChange: (links: Link[]) => void
  /** The links can be read and opened, not changed (a household member). */
  readOnly?: boolean | undefined
  className?: string
}

/**
 * The links of an item or a vendor (catalog templates design 2026-12-10,
 * 5.1; plan task L2.4). Every link is exactly two rows (owner request
 * 2026-12-12, plan PR L2d; L2b made the two rows, L2c added a title row
 * above them, L2d puts the title into row 1):
 *
 * 1. The kind dropdown, and Delete on the right. Delete has the trash icon,
 *    because a save then removes the link (design guide *Components ›
 *    Button*, *Delete or close*). The dropdown lists the entity's kinds
 *    (`LINK_KINDS`) and **Custom** last:
 *    - **item**: the source kinds ("Wikidata", "PubMed", …, "Other site").
 *      A link with no stored kind shows the kind read from the address, and
 *      "New link" until the address is a full `https://` address. A pick of
 *      the kind the address gives stores no kind (`withLinkKind`).
 *    - **vendor**: Website, Online shop, Store list. Not a group of buttons:
 *      a tap on the wrong button changed the kind, and nobody saw it.
 *    - **Custom**: a one-line title input shows in row 1, after the
 *      dropdown. A Custom link is a link with a title (`isCustomLink`): no
 *      kind "custom" is stored, so the server is unchanged, and the stored
 *      kind stays (a vendor link needs one). The counter "{n} / 100" shows
 *      from 80; over 100, or blank, an error shows under row 1 and Save is
 *      off (`linkTitleError`). Picking a kind again removes the title.
 * 2. The address, and an "Open … in a new tab" icon link on the right. The
 *    icon shows only for an address with no error; an empty slot keeps the
 *    address as wide as in the other rows. Its name uses the title for a
 *    Custom link, else the source (item) or the host (vendor).
 *
 * A read-only field shows row 1 as text: the title of a Custom link, else
 * the kind's name. A stored title with a line break shows with
 * `whitespace-pre-wrap`; the input keeps it until the person edits it.
 *
 * A link whose kind this app does not know (a newer app added it) is listed
 * under **Other links**: it opens, it can be removed, it cannot be edited,
 * and a save keeps it as it is (design 5.1.2, rule 4). Its row 1 is its
 * title, else the stored kind, as text.
 *
 * The field checks each row as it is typed (`linkRowError`): not an
 * `https://` address, or the same address twice. The page turns its Save off
 * while `linksHaveError(value)` is true. An empty row is dropped on save.
 * Enter in an address or a title submits the form around it.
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
  const titleRefs = useRef(new Map<number, HTMLInputElement>())
  // The row whose dropdown just picked Custom: when the dropdown closes, the
  // focus goes to its title input instead of back to the dropdown
  const focusTitleOf = useRef<number | null>(null)
  const full = value.length >= LINKS_MAX
  const kinds = LINK_KINDS[entity]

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

  const pickKind = (index: number, choice: string) => {
    if (choice === CUSTOM_LINK_KIND) focusTitleOf.current = index
    onChange(
      value.map((link, i) =>
        i === index ? withLinkKind(link, choice, entity) : link,
      ),
    )
  }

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

  // The name of a kind in the dropdown: a vendor kind, "Other site" and
  // "Custom" are translated; a source kind is a proper name ("Wikidata")
  const kindName = (kind: string) => {
    if (kind === CUSTOM_LINK_KIND) return t('links.kinds.custom')
    if (entity === 'vendor' || kind === 'other') return t(`links.kinds.${kind}`)
    return linkLabel({ url: '', kind })
  }

  // Numbered among the rows shown, so the names read "… of link 1", "… of link 2"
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
        const kindId = `${id}-${n}-kind`
        // Row 1's text in read-only mode: it describes the address link
        const nameId = `${id}-${n}-name`
        const error = linkRowError(value, index)
        const url = link.url.trim()
        const opens = isLinkUrl(url) && !error
        const custom = isCustomLink(link)
        const title = normalizeText(link.title)
        // Where the link goes: the title of a Custom link; else the source
        // for an item ("Wikidata"), the host for a vendor (its kind is
        // already in row 1). A line break in a stored title is a space here
        const target =
          custom && title !== null
            ? title.replace(/\s+/g, ' ')
            : entity === 'item'
              ? linkLabel(link)
              : linkLabel({ url })
        const titleId = `${id}-${n}-title`
        const titleCountId = `${titleId}-count`
        const titleErrorId = `${titleId}-error`
        const titleLength = linkTitleLength(link.title)
        const titleError = linkTitleError(link)
        const showCount = custom && titleLength >= TITLE_COUNT_FROM
        return (
          <Fragment
            // The place in the list is the row's identity: the inputs are
            // controlled, so a removed row takes its text with it
            key={index}
          >
            {position > 0 && <LinkSeparator />}
            {readOnly ? (
              <div className="space-y-1" data-link-row>
                {/* Row 1: the title of a Custom link, else the kind */}
                <div
                  className="flex min-h-6 items-center"
                  data-link-line="title"
                >
                  {custom && link.title ? (
                    <LinkTitleText id={nameId} title={link.title} />
                  ) : (
                    <span
                      id={nameId}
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
                </div>
                {/* Row 2: the address, as a link that opens in a new tab */}
                <div data-link-line="url">
                  <LinkAddress url={link.url} describedBy={nameId} />
                </div>
              </div>
            ) : (
              <div className="space-y-1" data-link-row>
                {/* Row 1, "Title": the kind dropdown, the title of a Custom
                    link, and Delete */}
                <div
                  className="flex min-h-8 items-center gap-2"
                  data-link-line="title"
                >
                  <RowLabel htmlFor={kindId} text={t('links.rowTitle')}>
                    {t('links.titleOf', { n })}
                  </RowLabel>
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <Select
                      value={linkKindChoice(link, entity)}
                      onValueChange={(next) => pickKind(index, next)}
                    >
                      <SelectTrigger
                        id={kindId}
                        className="w-auto min-w-28 shrink-0 gap-2"
                        data-link-kind
                      >
                        <SelectValue placeholder={t('links.newLink')} />
                      </SelectTrigger>
                      <SelectContent
                        // The item list has 12 entries, a little over the
                        // default max-h-96: it grows to the room there is,
                        // so it does not scroll when it fits
                        className="max-h-[min(28rem,var(--radix-select-content-available-height))]"
                        onCloseAutoFocus={(e) => {
                          const at = focusTitleOf.current
                          focusTitleOf.current = null
                          if (at === null) return
                          // Custom was picked: the title is typed next
                          e.preventDefault()
                          titleRefs.current.get(at)?.focus()
                        }}
                      >
                        {[...kinds, CUSTOM_LINK_KIND].map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {kindName(kind)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {custom && (
                      <Input
                        id={titleId}
                        ref={(node) => {
                          if (node) titleRefs.current.set(index, node)
                          else titleRefs.current.delete(index)
                        }}
                        autoComplete="off"
                        aria-label={t('links.customTitleOf', { n })}
                        aria-invalid={titleError ? true : undefined}
                        aria-describedby={
                          [
                            titleError ? titleErrorId : null,
                            showCount ? titleCountId : null,
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        className={cn(
                          'min-w-0 flex-1 font-medium',
                          titleError &&
                            'border-importance-destructive-foreground',
                        )}
                        value={link.title}
                        placeholder={t('links.titlePlaceholder')}
                        onChange={(e) =>
                          update(index, { title: e.target.value })
                        }
                      />
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="destructive-ghost"
                      className="ml-auto shrink-0"
                      aria-label={t('links.remove', { n })}
                      onClick={() => remove(index)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                {/* The title's error and counter, only when there is one,
                    under the controls (not under the label) */}
                {custom && (titleError || showCount) && (
                  <div className={cn('flex items-start gap-2', ROW_INDENT)}>
                    {titleError && (
                      <p
                        id={titleErrorId}
                        className="flex-1 text-sm text-importance-destructive-foreground"
                      >
                        {titleError === 'tooLong'
                          ? t('links.error.titleTooLong', {
                              max: LINK_TITLE_MAX_LENGTH,
                            })
                          : t('links.error.titleMissing')}
                      </p>
                    )}
                    {showCount && (
                      <p
                        id={titleCountId}
                        className={cn(
                          'ml-auto shrink-0 text-xs tabular-nums',
                          titleError === 'tooLong'
                            ? 'text-importance-destructive-foreground'
                            : 'text-foreground-muted',
                        )}
                        aria-live="polite"
                      >
                        {t('links.titleCount', {
                          count: titleLength,
                          max: LINK_TITLE_MAX_LENGTH,
                        })}
                      </p>
                    )}
                  </div>
                )}
                {/* Row 2, "URL": the address, and Open in a new tab */}
                <div className="flex items-start gap-2" data-link-line="url">
                  <RowLabel htmlFor={inputId} text={t('links.rowUrl')} input>
                    {t('links.urlOf', { n })}
                  </RowLabel>
                  <div className="flex min-w-0 flex-1 items-start gap-1">
                    <Input
                      id={inputId}
                      ref={(node) => {
                        if (node) inputRefs.current.set(index, node)
                        else inputRefs.current.delete(index)
                      }}
                      type="url"
                      inputMode="url"
                      autoComplete="off"
                      aria-invalid={error ? true : undefined}
                      value={link.url}
                      placeholder={URL_PLACEHOLDER}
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
              </div>
            )}
          </Fragment>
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
            {others.map(({ link, index }, position) => {
              const label = link.title ?? linkLabel(link)
              const nameId = `${baseId}-other-${position}`
              return (
                <li key={index} className="space-y-1" data-link-row>
                  {position > 0 && <LinkSeparator />}
                  {/* Row 1: the title, else the kind as stored, and Delete */}
                  <div
                    className="flex min-h-8 items-center gap-1"
                    data-link-line="title"
                  >
                    {link.title ? (
                      <LinkTitleText id={nameId} title={link.title} />
                    ) : (
                      <span
                        id={nameId}
                        className="min-w-0 truncate text-sm text-foreground-muted"
                        data-link-kind
                      >
                        {link.kind ?? ''}
                      </span>
                    )}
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
                  {/* Row 2: the address (not editable), as a link */}
                  <div data-link-line="url">
                    <LinkAddress url={link.url} describedBy={nameId} />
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

/**
 * A link title shown as text in row 1 (read only, and the "Other links"). A
 * stored line break shows as a line break; the text is escaped by React. No
 * `capitalize`: a person wrote it.
 */
function LinkTitleText({ id, title }: { id?: string; title: string }) {
  return (
    <p
      id={id}
      className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm font-medium"
      data-link-title
    >
      {title}
    </p>
  )
}

/**
 * The visible label of a row ("Title", "URL"), a real `<label>` for its
 * control. The visible word is hidden from screen readers and a fuller name
 * is read instead ("Title of link 1"), so the controls of two links can be
 * told apart. The visible word is part of that name (WCAG 2.5.3).
 */
function RowLabel({
  htmlFor,
  text,
  input = false,
  children,
}: {
  htmlFor: string
  text: string
  /** The row's control is a text box: line the word up with its text. */
  input?: boolean
  children: string
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        ROW_LABEL_WIDTH,
        'shrink-0 text-xs font-medium text-foreground-muted',
        input && 'pt-2',
      )}
    >
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{children}</span>
    </label>
  )
}

/** A thin line between two links (a design token colour). */
function LinkSeparator() {
  return (
    <div
      className="h-px bg-accessory-default"
      aria-hidden="true"
      data-link-separator
    />
  )
}

/**
 * The address of a read-only link, or of an "Other link". An `https://`
 * address is a real link that opens in a new tab; the ExternalLink icon and
 * a screen-reader-only "(opens in a new tab)" say so. Anything else (a
 * hand-edited row) is plain text. A long address wraps (`break-all`), so a
 * phone never scrolls sideways. No `capitalize`.
 */
function LinkAddress({
  url,
  describedBy,
}: {
  url: string
  /** The id of row 1's text (the title or the kind): read after the address. */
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
