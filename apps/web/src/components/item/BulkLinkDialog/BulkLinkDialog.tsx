import { type RefObject, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BulkLinkChecklist,
  type BulkLinkRow,
} from '@/components/item/BulkLinkChecklist'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  type BulkLinkChoice,
  type BulkLinkState,
  nextLinkChoice,
} from '@/lib/bulkItemEdit'

/** One row of the child dialog: its start across the picked items */
export interface BulkLinkDialogRow {
  id: string
  /** The shown name, already built with `useDisplayName()(row)` */
  label: string
  depth?: number
  start: BulkLinkState
}

export interface BulkLinkDialogGroup {
  id: string
  /** A tag type's shown name. Left out: no heading (vendors) */
  heading?: string | undefined
  rows: readonly BulkLinkDialogRow[]
}

export interface BulkLinkDialogProps {
  open: boolean
  /** "Edit tags" / "Edit vendors" */
  title: string
  groups: readonly BulkLinkDialogGroup[]
  /** The picks kept so far (the parent's). The dialog starts from them */
  choices: Readonly<Record<string, BulkLinkChoice>>
  /** Done: the picks of this dialog replace the parent's */
  onDone: (choices: Record<string, BulkLinkChoice>) => void
  /** Cancel, ✕, Escape or a click outside: the picks made here are dropped */
  onCancel: () => void
  /** `false` for vendor names (root `CLAUDE.md`, Name Display Convention) */
  capitalize?: boolean
  /**
   * The button that opened the dialog. On close the focus goes back to it
   * (Radix would return it to the element focused when the dialog opened,
   * which is the same button, but only if that element still exists)
   */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined
}

/**
 * The child dialog of bulk edit for tags or vendors (issue #715, owner
 * review round 1 of PR #755): the tick list in its own dialog, so a long
 * list does not make the bulk edit dialog too tall. The list scrolls inside
 * the dialog; the dialog height is capped like every dialog of the app.
 *
 * It keeps its own copy of the picks. Done hands them to the parent; Cancel
 * drops them. Nothing is saved here: the parent's Update and Apply save.
 * Design guide: *Patterns › Forms*, *A tick list for many items at once*.
 */
export function BulkLinkDialog({
  open,
  title,
  groups,
  choices,
  onDone,
  onCancel,
  capitalize = true,
  returnFocusTo,
}: BulkLinkDialogProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Record<string, BulkLinkChoice>>({
    ...choices,
  })
  // Start from the parent's picks each time the dialog OPENS
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setDraft({ ...choices })
  }

  const starts = new Map(
    groups.flatMap((group) => group.rows.map((row) => [row.id, row.start])),
  )
  function toggle(id: string) {
    const start = starts.get(id)
    if (!start) return
    setDraft((current) => {
      const next = { ...current }
      const choice = nextLinkChoice(start, current[id])
      if (choice === undefined) delete next[id]
      else next[id] = choice
      return next
    })
  }
  const shown = (row: BulkLinkDialogRow): BulkLinkRow => {
    const choice = draft[row.id]
    return {
      id: row.id,
      label: row.label,
      depth: row.depth ?? 0,
      checked:
        choice === 'add'
          ? true
          : choice === 'remove'
            ? false
            : row.start === 'some'
              ? 'indeterminate'
              : row.start === 'all',
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        className="flex flex-col max-h-[calc(100%-2rem)]"
        onCloseAutoFocus={(e) => {
          if (!returnFocusTo?.current?.isConnected) return
          e.preventDefault()
          returnFocusTo.current.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogMain className="m-0 px-4 py-3 overflow-y-auto min-h-0 flex-1 space-y-3">
          <DialogDescription className="text-xs text-foreground-muted">
            {t('pantry.bulkEdit.linksHint')}
          </DialogDescription>
          {groups.map((group) => (
            <BulkLinkChecklist
              key={group.id}
              heading={group.heading}
              rows={group.rows.map(shown)}
              onToggle={toggle}
              capitalize={capitalize}
            />
          ))}
        </DialogMain>
        <DialogFooter>
          <Button type="button" variant="neutral-outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={() => onDone(draft)}>
            {t('common.done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
