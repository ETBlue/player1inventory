// The second dialog of a template pick (catalog names, plan task P.4;
// design *Tags that do not exist yet*).
//
// The person chose template tags this household does not have yet, and
// pressed Apply in the apply dialog. This dialog lists what would be
// created and asks to confirm:
//
// - the chosen tags,
// - and, under "Also created", the parent tags and tag types the chosen
//   tags need (`templateTagPlan` in `lib/templateTagCreate.ts` decides them).
//
// **Create tags** calls `onConfirm`; the caller creates them and closes the
// dialog. **Leave them out** (and Escape) calls `onCancel`: the caller
// leaves the missing tags out and applies the rest. This component only
// draws the plan; it writes nothing.
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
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
import { useAppLanguage } from '@/hooks/useDisplayName'
import type { TemplateTagPlan } from '@/lib/templateTagCreate'
import { displayName as nameIn } from '@/types'

export interface CreateTemplateTagsDialogProps {
  /** What would be created. `null`: the dialog is closed. */
  plan: TemplateTagPlan | null
  /** The creates are running: both buttons wait */
  pending?: boolean
  onConfirm: () => void
  /** Leave them out, or Escape */
  onCancel: () => void
  /**
   * Where the focus goes when the dialog closes (the name input the pick
   * came from). The dialog has no Radix trigger, so without it the focus
   * would land on the page body.
   */
  returnFocusRef?: RefObject<HTMLElement | null> | undefined
}

export function CreateTemplateTagsDialog({
  plan,
  pending = false,
  onConfirm,
  onCancel,
  returnFocusRef,
}: CreateTemplateTagsDialogProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()

  const chosen = plan?.tags.filter((tag) => tag.chosen) ?? []
  const also = [
    ...(plan?.tags ?? [])
      .filter((tag) => !tag.chosen)
      .map((tag) => ({
        key: `tag-${tag.key}`,
        text: t('common.templateTags.parentTag', {
          name: nameIn(tag.names, language),
        }),
      })),
    ...(plan?.tagTypes ?? []).map((type) => ({
      key: `type-${type.key}`,
      text: t('common.templateTags.tagType', {
        name: nameIn(type.names, language),
      }),
    })),
  ]

  return (
    <Dialog
      open={plan !== null}
      onOpenChange={(open) => !open && !pending && onCancel()}
    >
      <DialogContent
        onCloseAutoFocus={(e) => {
          // Back to the name input (the same fix as the apply dialog and the
          // quick edit confirm, a25efaa8)
          const target = returnFocusRef?.current
          if (!target?.isConnected) return
          e.preventDefault()
          target.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('common.templateTags.title')}</DialogTitle>
        </DialogHeader>
        <DialogMain className="space-y-4">
          <DialogDescription>
            {t('common.templateTags.description')}
          </DialogDescription>
          <section className="space-y-1">
            <h3 className="text-sm font-medium">
              {t('common.templateTags.tagsHeading')}
            </h3>
            <ul className="list-disc pl-5 text-sm">
              {chosen.map((tag) => (
                <li key={tag.key} className="capitalize">
                  {nameIn(tag.names, language)}
                </li>
              ))}
            </ul>
          </section>
          {also.length > 0 && (
            <section className="space-y-1">
              <h3 className="text-sm font-medium">
                {t('common.templateTags.alsoHeading')}
              </h3>
              <ul className="list-disc pl-5 text-sm text-foreground-muted">
                {also.map((row) => (
                  <li key={row.key}>{row.text}</li>
                ))}
              </ul>
            </section>
          )}
        </DialogMain>
        <DialogFooter>
          {/* `type="button"`: a caller may render this inside its `<form>`
              (in the React tree), so it must never submit one */}
          <Button
            type="button"
            variant="neutral-outline"
            onClick={onCancel}
            disabled={pending}
          >
            {t('common.templateTags.cancel')}
          </Button>
          <Button type="button" onClick={onConfirm} isLoading={pending}>
            {t('common.templateTags.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
