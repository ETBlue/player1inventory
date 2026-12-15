import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { TagTypeInfoForm } from '@/components/tag/TagTypeInfoForm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import type { NameSave } from '@/lib/nameField'
import type { TagColor, TagType } from '@/types'

interface EditTagTypeDialogProps {
  tagType: TagType | null
  /** `names` is the whole map; the form edited the app language only */
  /** `description` only when it changed (notes plan PR 6) */
  onSave: (
    data: NameSave & { color: TagColor; description?: string },
  ) => void | Promise<void>
  onClose: () => void
  isPending?: boolean
  /**
   * Show the tag type template list under the name (catalog names task
   * P.2). The caller passes `usePermissions().canEditCatalog`.
   */
  templateSuggestions?: boolean
  /**
   * For a household member (design guide, *Read only, never hidden*,
   * 2026-12-09): the title "Tag Type", every field read only and only Done.
   */
  readOnly?: boolean
}

export function EditTagTypeDialog({
  tagType,
  onSave,
  onClose,
  isPending,
  templateSuggestions = false,
  readOnly = false,
}: EditTagTypeDialogProps) {
  const { t } = useTranslation()
  // The footer element the form's Save goes into (design guide,
  // *Components › Dialog*: Cancel left, Save right, in the footer)
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null)
  // The lock goes around the `Dialog`: Escape, the close button and Cancel
  // lock with the fields (design guide, *Patterns › Forms*)
  const lock = useFormLock()

  return (
    <FormLockProvider lock={lock}>
      <Dialog open={!!tagType} onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t(
                readOnly
                  ? 'settings.tags.tagType.viewTitle'
                  : 'settings.tags.tagType.editTitle',
              )}
            </DialogTitle>
          </DialogHeader>
          <DialogMain>
            {tagType && (
              <TagTypeInfoForm
                tagType={tagType}
                // A good save closes the dialog, like every other dialog (owner,
                // form lock design D1). A refused save throws, so the dialog
                // stays open with the text.
                onSave={async (data) => {
                  await onSave(data)
                  onClose()
                }}
                lock={lock}
                templateSuggestions={templateSuggestions}
                // Save goes into the footer, after Cancel (the dialog button
                // rule). Until notes plan PR 6 Save was a full-width button
                // above a footer that held Cancel; PR 6 put both at the end of
                // the form; since 2026-12-09 they are in the footer, like the
                // other two tag dialogs
                // Read only: no Save, so no slot (a lone Done below)
                {...(!readOnly && { footerSlot })}
                readOnly={readOnly}
                {...(isPending !== undefined && { isPending })}
              />
            )}
          </DialogMain>
          {readOnly ? (
            // Nothing to save: a lone Done, filled, on the right (design
            // guide, *Components › Dialog*). Not "Close": the dialog's ✕ has
            // that name already
            <DialogFooter className="justify-end">
              <Button type="button" onClick={onClose}>
                {t('common.done')}
              </Button>
            </DialogFooter>
          ) : (
            <DialogFooter>
              <Button type="button" variant="neutral-outline" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <div ref={setFooterSlot} className="contents" />
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
