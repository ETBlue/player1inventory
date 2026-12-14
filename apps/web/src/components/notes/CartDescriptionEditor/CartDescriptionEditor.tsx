import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  DescriptionField,
  descriptionTooLong,
} from '@/components/shared/DescriptionField'
import { LinksField } from '@/components/shared/LinksField'
import { Button } from '@/components/ui/button'
import { linksForSave, linksHaveError, sameLinks } from '@/lib/linkField'
import { type Link, normalizeText } from '@/types'

/** What a save sends: only the fields the person changed. */
export interface CartDescriptionPatch {
  /** Blank clears the stored text. */
  description?: string
  /** `[]` clears the stored links. */
  links?: Link[]
}

export interface CartDescriptionEditorProps {
  /** The vendor's name as the page shows it (`useDisplayName()`). */
  vendor: string
  /** The location's name, as stored. */
  location: string
  /** The stored text when the editor opens. A later change is not read. */
  initialDescription?: string | undefined
  /** The stored links when the editor opens. A later change is not read. */
  initialLinks?: readonly Link[] | undefined
  /**
   * Writes the changed fields. Resolves with `true` when they were saved; the
   * editor then calls `onClose`, unless the person typed more meanwhile. On
   * `false` the draft stays (the parent has shown the error).
   */
  onSave: (patch: CartDescriptionPatch) => Promise<boolean>
  /** Cancel, or Save with nothing changed, or a save that worked. */
  onClose: () => void
  /**
   * Called when the draft starts or stops being different from the text and
   * links it started from, and with `false` when the editor closes.
   */
  onDirtyChange?: (dirty: boolean) => void
}

interface CartDraft {
  description: string
  links: Link[]
}

// Both compare the values as they are stored, so a space at the end or an empty
// link row is not a change.
const descriptionDiffers = (draft: string, base: string) =>
  normalizeText(draft) !== normalizeText(base)

// A broken link IS a change: `linksForSave` drops it, and the person must not
// lose it without being asked.
const linksDiffer = (draft: readonly Link[], base: readonly Link[]) =>
  !sameLinks(draft, base) &&
  (linksHaveError(draft) ||
    !sameLinks(linksForSave(draft, 'cart'), linksForSave(base, 'cart')))

/**
 * The editor of one cart's description and links (one vendor at one
 * location), on the vendor's Notes tab (cart description design 6.3).
 *
 * - The draft starts from the values at the moment the editor opens. New
 *   props do not reset it, so a live update cannot drop what a person types.
 * - Save sends only what changed. Nothing changed: it closes with no write.
 * - The fields stay editable while a save runs. If the person changed the draft
 *   meanwhile, the editor stays open after the save, and the next save sends
 *   only what changed since.
 * - Save is off over 1000 characters or with a broken link, like the vendor
 *   Info tab. Enter in a link and Ctrl+Enter or ⌘+Enter in the text save too.
 * - The form, Save and Cancel are named by the heading, so two open editors
 *   can be told apart.
 */
export function CartDescriptionEditor({
  vendor,
  location,
  initialDescription,
  initialLinks,
  onSave,
  onClose,
  onDirtyChange,
}: CartDescriptionEditorProps) {
  const { t } = useTranslation()
  const id = useId()
  const headingId = `${id}-heading`
  const fieldId = `${id}-description`
  // What the draft is compared with: the values at the start, then what the
  // last save sent. New props never change it: see above
  const [start, setStart] = useState<CartDraft>(() => ({
    description: initialDescription ?? '',
    links: [...(initialLinks ?? [])],
  }))
  const [description, setDescription] = useState(start.description)
  const [links, setLinks] = useState<Link[]>(start.links)
  const [saving, setSaving] = useState(false)

  const linksError = linksHaveError(links)
  const descriptionChanged = descriptionDiffers(description, start.description)
  const linksChanged = linksDiffer(links, start.links)
  const dirty = descriptionChanged || linksChanged
  const canSave = !saving && !linksError && !descriptionTooLong(description)

  // The draft of the last render. A running save reads it when it ends
  const draftRef = useRef<CartDraft>(start)
  draftRef.current = { description, links }

  const onDirtyChangeRef = useRef(onDirtyChange)
  onDirtyChangeRef.current = onDirtyChange
  useEffect(() => {
    onDirtyChangeRef.current?.(dirty)
  }, [dirty])
  // The editor closes: nothing to lose
  useEffect(() => () => onDirtyChangeRef.current?.(false), [])

  // The person pressed Edit or Add: the text field is what they asked for
  useEffect(() => {
    document.getElementById(fieldId)?.focus()
  }, [fieldId])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    if (!dirty) {
      onClose()
      return
    }
    const sent: CartDraft = { description, links }
    setSaving(true)
    try {
      const saved = await onSave({
        ...(descriptionChanged && { description }),
        ...(linksChanged && { links: linksForSave(links, 'cart') }),
      })
      if (!saved) return
      // The fields stay editable while the save runs: keep what was typed since
      const now = draftRef.current
      if (
        descriptionDiffers(now.description, sent.description) ||
        linksDiffer(now.links, sent.links)
      ) {
        setStart(sent)
      } else {
        onClose()
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form aria-labelledby={headingId} className="space-y-3" onSubmit={submit}>
      <h3 id={headingId} className="text-sm font-medium">
        {t('settings.notes.cartDescription', { vendor, location })}
      </h3>
      <DescriptionField
        id={fieldId}
        value={description}
        onChange={setDescription}
      />
      <LinksField
        id={`${id}-links`}
        entity="cart"
        value={links}
        onChange={setLinks}
      />
      <div className="flex justify-end gap-2">
        <Button
          id={`${id}-cancel`}
          type="button"
          variant="neutral-outline"
          aria-labelledby={`${id}-cancel ${headingId}`}
          onClick={onClose}
          disabled={saving}
        >
          {t('common.cancel')}
        </Button>
        <Button
          id={`${id}-save`}
          type="submit"
          aria-labelledby={`${id}-save ${headingId}`}
          disabled={!canSave}
          isLoading={saving}
        >
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
