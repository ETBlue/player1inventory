import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { DialogSaveButton } from '@/components/shared/DialogSaveButton'
import {
  type FormLock,
  FormLockProvider,
  useFormLock,
} from '@/components/shared/FormLock'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { ColorSelect } from '@/components/tag/ColorSelect'
import {
  useNameTemplateFill,
  useTemplateSuggestions,
} from '@/components/template/TemplateSuggestions'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { useNameProposalFills } from '@/hooks/useNameProposalFills'
import { useNameProposals } from '@/hooks/useNameProposals'
import { rowNames } from '@/lib/catalogNameRows'
import { hasAnyName, type NameSave, nameSave, sameNames } from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import type { LocalizedNames, TagType } from '@/types'
import { normaliseNames, TagColor } from '@/types'

interface TagTypeInfoFormProps {
  /** undefined = create mode; defined = edit mode */
  tagType?: TagType
  /** `description` is in `data` only when it changed (edit mode only) */
  /**
   * May return a promise. When it rejects, the save failed: the caller has
   * shown the message, and the form puts the description back as an unsaved
   * change, so Save is on again (review of #569). The form swallows the
   * rejection.
   */
  onSave: (
    data: NameSave & { color: TagColor; description?: string },
  ) => void | Promise<void>
  isPending?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  /**
   * Show the tag type template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * A pick fills the name (template fill form, task F.6): in edit mode
   * "Was: …" shows under it; in create mode the fold turns on and opens,
   * so both names show (T12).
   */
  templateSuggestions?: boolean
  /**
   * The dialog footer Save goes into (the dialog button rule, design guide
   * *Components › Dialog*). The dialog draws Cancel on the left and this
   * slot after it, so Save is on the right. `null` while the footer mounts.
   * Left out (stories, tests): a full-width Save at the end of the form.
   * Both tag type dialogs pass it: New Tag Type and Edit Tag Type.
   */
  footerSlot?: HTMLElement | null
  /**
   * For a household member (design guide, *Read only, never hidden*,
   * 2026-12-09): every field read only and the note that says who can
   * change it. No Save: the dialog shows a lone Done in its footer. Edit
   * mode only.
   */
  readOnly?: boolean
  /**
   * The lock of the dialog around this form, so its close button, Escape and
   * Cancel lock with the fields. Left out: the form owns its lock.
   */
  lock?: FormLock
  /**
   * Called after the whole save worked: the caller's `onSave` AND the picked
   * name suggestion (`applyNames`). A dialog closes here, so a failed
   * `applyNames` keeps it open with the text. It runs inside the lock.
   */
  onSaved?: () => void
}

export function TagTypeInfoForm({
  tagType,
  onSave,
  isPending,
  onDirtyChange,
  templateSuggestions = false,
  footerSlot,
  readOnly = false,
  lock: lockProp,
  onSaved,
}: TagTypeInfoFormProps) {
  const { t } = useTranslation()
  // The footer Save is outside the <form>; the `form` attribute ties it back
  const formId = useId()

  const ownLock = useFormLock()
  const lock = lockProp ?? ownLock
  const language = useAppLanguage()
  // The whole name map (catalog names, plan task F.2). In edit mode the
  // app-language field and the "Other languages" fold both edit it. In
  // create mode there is no fold, so the typed name is stored under the
  // app language (owner decision 2026-12-01), not guessed from the text.
  // A template pick turns the fold on (template fill form, T12).
  const [stored] = useState<LocalizedNames>(() =>
    tagType ? rowNames(tagType) : {},
  )
  const [names, setNames] = useState<LocalizedNames>(stored)
  // A template pick fills the name and opens the fold (template fill form,
  // task F.6). The "Was" line names the stored map (design T1); create mode
  // stores `{}`, so it shows none (T2).
  const fill = useNameTemplateFill({
    names,
    setNames,
    saved: stored,
    createForm: tagType === undefined,
  })
  // The AI and template proposals of the tag type's empty languages
  // (catalog templates plan PR M2c). Edit mode only, not read only
  const proposalRow = useMemo(
    () => (tagType ? { id: tagType.id, names: stored } : undefined),
    [tagType, stored],
  )
  const nameProposals = useNameProposals({
    kind: 'tagType',
    row: proposalRow,
    enabled: !readOnly && tagType !== undefined,
  })
  // A picked AI suggestion is saved through `applyNames` (plan PR M2c)
  const proposalFills = useNameProposalFills({
    kind: 'tagType',
    targetId: tagType?.id,
  })
  const nameSuggestions = useTemplateSuggestions({
    kind: 'tagType',
    value: names,
    onChange: setNames,
    onPick: templateSuggestions && !readOnly ? fill.onPick : undefined,
    enabled: !readOnly,
    proposals: nameProposals.names,
    textClassName: 'capitalize',
    onProposalPick: proposalFills.onPick('names'),
  })
  const [color, setColor] = useState<TagColor>(tagType?.color ?? TagColor.blue)

  // Required only when no language has a name (decision D5)
  const nameError = hasAnyName(names) ? undefined : t('validation.required')

  // Dirty tracking:
  // Edit mode: changed from original tagType values
  // Create mode: name filled in or non-default color selected
  // The description (notes plan PR 6, design D6): edit mode only. A tag
  // type is described in this dialog; a new one gets its description here
  // after it is made.
  const description = useDescriptionDraft(tagType?.description)
  const isDirty = tagType
    ? !sameNames(names, stored) ||
      color !== tagType.color ||
      description.changed
    : hasAnyName(names) || color !== TagColor.blue
  const blocked = !!nameError || description.tooLong

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const save = async (): Promise<boolean> => {
    const descriptionSave = description.beginSave()
    const plan = proposalFills.plan({ names: normaliseNames(names) })
    try {
      await onSave({
        ...nameSave(plan.maps.names, language),
        color,
        ...descriptionSave.patch,
      })
    } catch {
      // A failed save: the description is unsaved again
      descriptionSave.revert()
      return false
    }
    try {
      // A picked AI suggestion is written by `applyNames`, after the
      // dialog's own write, which left that language out (plan PR M2c).
      // The dialog is still open: a failure is a toast and it stays open
      await proposalFills.apply(plan.fills)
    } catch (err) {
      showSaveError(err, { catalog: true })
      return false
    }
    return true
  }

  // The form lock: on from the press of Save until the save settles (design
  // guide, *Patterns › Forms*, *While a save runs*). `isPending` turns on
  // one task late and stays only as an extra guard.
  const saveOff = blocked || !isDirty || !!isPending || lock.locked

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (readOnly || saveOff) return
    void lock.run(async () => {
      if (await save()) onSaved?.()
    })
  }

  return (
    <FormLockProvider lock={lock}>
      <form id={formId} className="space-y-4 max-w-2xl" onSubmit={handleSubmit}>
        {readOnly && <ReadOnlyNote text={t('settings.catalogReadOnlyItem')} />}
        <LocalizedNameField
          id="tag-type-name"
          label={t('settings.tags.tagType.nameLabel')}
          value={names}
          // `onChange`, the combobox props and the template list
          {...nameSuggestions}
          // Create mode shows the app-language field only (D3), until a pick
          // turns the fold on (T12)
          fold={tagType !== undefined || fill.picked}
          foldOpen={fill.foldOpen}
          onFoldOpenChange={fill.onFoldOpenChange}
          description={fill.description}
          autoFocus={readOnly ? false : 'whenIdle'}
          readOnly={readOnly}
          // The other name wins over this placeholder (D5)
          placeholder={t('settings.tags.tagType.namePlaceholder')}
          inputClassName="capitalize"
          error={nameError}
        />

        <div className="space-y-2">
          <Label htmlFor="tag-type-color">
            {t('settings.tags.tagType.colorLabel')}
          </Label>
          <ColorSelect
            id="tag-type-color"
            value={color}
            onChange={setColor}
            disabled={readOnly}
          />
        </div>

        {tagType && (
          <DescriptionField
            id="tag-type-description"
            value={description.value}
            onChange={description.setValue}
            readOnly={readOnly}
            // The note at the top of the form says who can change it
            readOnlyHint={false}
          />
        )}

        {readOnly ? null : footerSlot !== undefined ? (
          // Save in the dialog footer, on the right of the dialog's Cancel.
          // `type="submit"` for this form, so Save and Enter in a field both
          // run `handleSubmit`. A read-only form has no Save (the dialog
          // shows a lone Done)
          <DialogSaveButton
            footerSlot={footerSlot}
            form={formId}
            disabled={saveOff}
            isLoading={lock.locked}
          />
        ) : (
          <Button
            type="submit"
            className="w-full"
            disabled={saveOff}
            isLoading={lock.locked}
          >
            {t('common.save')}
          </Button>
        )}
      </form>
    </FormLockProvider>
  )
}
