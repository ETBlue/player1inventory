import { useTranslation } from 'react-i18next'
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
  onSave: (data: NameSave & { color: TagColor }) => void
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
              {...(isPending !== undefined && { isPending })}
            />
          )}
        </DialogMain>
        <DialogFooter>
          <Button variant="neutral-outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
