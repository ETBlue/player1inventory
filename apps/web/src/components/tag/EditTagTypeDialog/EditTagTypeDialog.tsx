import { useTranslation } from 'react-i18next'
import { TagTypeInfoForm } from '@/components/tag/TagTypeInfoForm'
import {
  Dialog,
  DialogContent,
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
}

export function EditTagTypeDialog({
  tagType,
  onSave,
  onClose,
  isPending,
  templateSuggestions = false,
}: EditTagTypeDialogProps) {
  const { t } = useTranslation()

  return (
    <Dialog open={!!tagType} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('settings.tags.tagType.editTitle')}</DialogTitle>
        </DialogHeader>
        <DialogMain>
          {tagType && (
            <TagTypeInfoForm
              tagType={tagType}
              onSave={onSave}
              templateSuggestions={templateSuggestions}
              // Cancel and Save end the form, Cancel left and Save right
              // (the dialog button rule; notes plan PR 6). Until then Save
              // was a full-width button above a footer that held Cancel.
              onCancel={onClose}
              {...(isPending !== undefined && { isPending })}
            />
          )}
        </DialogMain>
      </DialogContent>
    </Dialog>
  )
}
