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
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import {
  useNameTemplateFill,
  useTemplateSuggestions,
} from '@/components/template/TemplateSuggestions'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useNameProposalFills } from '@/hooks/useNameProposalFills'
import { useNameProposals } from '@/hooks/useNameProposals'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { rowNames, sortRowsByName } from '@/lib/catalogNameRows'
import { hasAnyName, type NameSave, nameSave, sameNames } from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import {
  type LocalizedNames,
  normaliseNames,
  type Tag,
  type TagType,
} from '@/types'

// Sentinel value used in the Select to represent "no parent" (top-level).
// Must not be empty string — Radix UI Select disallows empty string as SelectItem value.
const NO_PARENT = '__none__'

interface TagInfoFormProps {
  tag: Tag
  tagTypes: TagType[]
  parentOptions: Array<Tag & { depth: number }>
  /**
   * May return a promise. When it rejects, the save failed: the form puts
   * its "saved" baseline back, so the edit counts as unsaved again and Save
   * is enabled. The form swallows the rejection; the caller shows the
   * message (see docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
   */
  onSave: (
    data: NameSave & {
      typeId: string
      parentId?: string
      // Only when it changed (notes plan PR 6)
      description?: string
    },
  ) => void | Promise<void>
  isPending?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  /**
   * Called after a save from this form's own Save button worked. The detail
   * page passes `goBack`. Not called for a save from the unsaved-changes
   * dialog: that dialog goes where the user pressed instead.
   */
  onSaved?: () => void
  /**
   * Hands the detail page's layout a "save now" for its unsaved-changes
   * dialog (design 2026-11-25). `canSave` is the same rule as Save's
   * `disabled`; `save` runs the same code as Save and answers whether it
   * worked. `null` when the form unmounts.
   */
  onSaveControlChange?: RegisterSaveControl
  /** When true, the type Select is disabled — used in dialogs where the type is pre-set. */
  typeReadonly?: boolean
  /**
   * `false` hides the "Other languages" fold. The Add Tag dialog passes it:
   * a create shows the app-language field only, so the typed name is stored
   * under the app language (catalog names, plan task F.2; decision D3).
   */
  fold?: boolean
  /**
   * For a household member (households H5 task F.5): the inputs are
   * `readOnly` (the text can still be selected), selects are disabled, and
   * there is no Save button.
   */
  readOnly?: boolean
  /**
   * Show the tag template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * Off on a read-only form. A pick fills the name (template fill form,
   * task F.6): the edit page shows "Was: …" under it, and with
   * `fold={false}` the fold turns on and opens, so both names show (T12).
   */
  templateSuggestions?: boolean
  /**
   * Where Save goes (design guide, *Patterns › Forms*, *Save in the top
   * bar*; issue #540).
   *
   * - Left out: a full-width Save at the end of the form (stories, tests),
   *   unless `footerSlot` is given.
   * - An element: the detail page's top bar slot. Save is portalled there
   *   (`TopBarSaveButton`), and the form has no Save of its own.
   * - `null`: the top bar has not mounted yet, so no Save shows.
   */
  saveSlot?: HTMLElement | null
  /**
   * The dialog footer Save goes into (the Add Tag dialog; design guide,
   * *Components › Dialog*): the dialog draws Cancel on the left and this
   * slot after it, so Save is on the right, with its text. `null` while the
   * footer mounts. Do not pass it together with `saveSlot`.
   */
  footerSlot?: HTMLElement | null
  /**
   * The lock of the dialog around this form, so its close button, Escape and
   * Cancel lock with the fields. Left out on a page: the form owns its lock.
   */
  lock?: FormLock
  /**
   * Show the Description field (notes plan PR 6, design D6). The tag's
   * detail page passes it; the Add Tag dialog does not (a description is
   * edited on the detail page only).
   */
  showDescription?: boolean
}

export function TagInfoForm({
  tag,
  tagTypes,
  parentOptions,
  onSave,
  isPending,
  onDirtyChange,
  onSaved,
  onSaveControlChange,
  typeReadonly,
  fold = true,
  readOnly = false,
  templateSuggestions = false,
  saveSlot,
  footerSlot,
  showDescription = false,
  lock: lockProp,
}: TagInfoFormProps) {
  const { t } = useTranslation()
  const formId = useId()
  const displayName = useDisplayName()
  const language = useAppLanguage()

  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2)
  const [names, setNames] = useState<LocalizedNames>(() => rowNames(tag))
  const [typeId, setTypeId] = useState(tag.typeId)
  // Represent "no parent" with sentinel; convert undefined/missing parentId to NO_PARENT
  const [parentId, setParentId] = useState<string>(tag.parentId ?? NO_PARENT)

  // Track the "committed" baseline — starts from the incoming tag prop but updates on save
  // so isDirty can collapse to false immediately after onSave() is called.
  const [committedNames, setCommittedNames] = useState<LocalizedNames>(() =>
    rowNames(tag),
  )
  // The type and parent baselines move on a save too: the detail page stays
  // after Save (issue #540), so a saved type must not count as unsaved.
  const [committedTypeId, setCommittedTypeId] = useState(tag.typeId)

  // A template pick fills the name and opens the fold (template fill form,
  // task F.6). The "Was" line names the committed (saved) map (design T1).
  // The Add Tag dialog (`fold={false}`) is a create form: its saved map is
  // the blank tag, so it shows no line (T2).
  const fill = useNameTemplateFill({
    names,
    setNames,
    saved: committedNames,
    createForm: !fold,
  })
  // The AI and template proposals of the tag's empty languages, from the
  // SAVED map (catalog templates plan PR M2c). Not in the Add Tag dialog
  // (`fold={false}`: a new tag has no name yet) or for a household member
  const proposalRow = useMemo(
    () => ({ id: tag.id, names: committedNames }),
    [tag.id, committedNames],
  )
  const nameProposals = useNameProposals({
    kind: 'tag',
    row: proposalRow,
    enabled: !readOnly && fold,
  })
  // A picked AI suggestion is saved through `applyNames` (plan PR M2c)
  const proposalFills = useNameProposalFills({ kind: 'tag', targetId: tag.id })
  const nameSuggestions = useTemplateSuggestions({
    kind: 'tag',
    value: names,
    onChange: setNames,
    onPick: templateSuggestions ? fill.onPick : undefined,
    enabled: !readOnly,
    proposals: nameProposals.names,
    textClassName: 'capitalize',
    onProposalPick: proposalFills.onPick('names'),
  })
  const [committedParentId, setCommittedParentId] = useState<string>(
    tag.parentId ?? NO_PARENT,
  )

  // The description: saved with the name, part of the dirty check, Save off
  // over 1000 characters. Without `showDescription` it never changes.
  const description = useDescriptionDraft(tag.description)
  const isDirty =
    // Every language counts, so a change in the fold alone is unsaved too
    !sameNames(names, committedNames) ||
    typeId !== committedTypeId ||
    parentId !== committedParentId ||
    description.changed

  // Required only when no language has a name (decision D5)
  const nameError = hasAnyName(names) ? undefined : t('validation.required')

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  // The form lock: on from the press of Save until the save settles (design
  // guide, *Patterns › Forms*, *While a save runs*). `isPending` alone turns
  // on one task late
  // (docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md).
  // A dialog passes the lock it put around its `Dialog`.
  const ownLock = useFormLock()
  const lock = lockProp ?? ownLock
  const busy = !!isPending || lock.locked
  const canSave =
    !readOnly && !nameError && !description.tooLong && isDirty && !busy

  // The one save, for Save and for the unsaved-changes dialog. Answers
  // whether it worked (`false` also for a press the lock refused).
  // `afterSave` (the form's own Save) runs inside the lock, after the whole
  // save, and only for a good one (design guide, forms: "While a save runs").
  const submit = async (afterSave?: () => void): Promise<boolean> => {
    if (!canSave) return false
    return (
      (await lock.run(async () => {
        const ok = await save()
        if (ok) afterSave?.()
        return ok
      })) ?? false
    )
  }

  const save = async (): Promise<boolean> => {
    const trimmed = normaliseNames(names)
    const plan = proposalFills.plan({ names: trimmed })
    const resolvedParentId = parentId === NO_PARENT ? undefined : parentId
    const previousNames = committedNames
    const previousTypeId = committedTypeId
    const previousParentId = committedParentId
    const descriptionSave = description.beginSave()
    const result = onSave({
      ...nameSave(plan.maps.names, language),
      ...descriptionSave.patch,
      typeId,
      ...(resolvedParentId !== undefined ? { parentId: resolvedParentId } : {}),
    })
    // Advance the committed baseline so isDirty → false → onDirtyChange(false)
    setNames(trimmed)
    setCommittedNames(trimmed)
    setCommittedTypeId(typeId)
    setCommittedParentId(parentId)
    try {
      await result
    } catch {
      // A failed save: put the baseline back, so the edit is unsaved again
      setCommittedNames(previousNames)
      setCommittedTypeId(previousTypeId)
      setCommittedParentId(previousParentId)
      descriptionSave.revert()
      return false
    }
    try {
      // A picked AI suggestion is written by `applyNames`, as Approve on
      // the Missing names page writes it (plan PR M2c). It runs after the
      // page's own write, which left that language out. A failure puts the
      // name baseline back, so the name is unsaved again
      await proposalFills.apply(plan.fills)
      // The fill ends here, also when the Save kept the name (design T4)
      fill.forget()
      return true
    } catch (err) {
      showSaveError(err, { catalog: true })
      setCommittedNames(plan.maps.names)
      return false
    }
  }

  useRegisterSaveControl(onSaveControlChange, canSave, submit)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void submit(onSaved)
  }

  return (
    <FormLockProvider lock={lock}>
      <form id={formId} className="space-y-4 max-w-2xl" onSubmit={handleSubmit}>
        <LocalizedNameField
          id="tag-name"
          label={t('settings.tags.tag.nameLabel')}
          value={names}
          // A create form turns the fold on after a pick (T12)
          fold={fold || fill.picked}
          foldOpen={fill.foldOpen}
          onFoldOpenChange={fill.onFoldOpenChange}
          description={fill.description}
          autoFocus={readOnly ? false : 'whenIdle'}
          readOnly={readOnly}
          inputClassName="capitalize"
          error={nameError}
          // `onChange`, the combobox props and the template list
          {...nameSuggestions}
        />

        <div className="space-y-2">
          <Label htmlFor="tag-type">{t('settings.tags.tag.typeLabel')}</Label>
          <Select
            value={typeId}
            onValueChange={(newTypeId) => {
              setTypeId(newTypeId)
              // Changing type invalidates the current parent (different type's tags),
              // so reset to no parent
              setParentId(NO_PARENT)
            }}
            disabled={readOnly || (typeReadonly ?? false)}
          >
            <SelectTrigger id="tag-type" className="capitalize">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortRowsByName(tagTypes, language).map((type) => (
                <SelectItem
                  key={type.id}
                  value={type.id}
                  className="capitalize"
                >
                  {displayName(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="tag-parent">
            {t('settings.tags.tag.parentLabel')}
          </Label>
          <Select
            value={parentId}
            onValueChange={setParentId}
            disabled={readOnly}
          >
            <SelectTrigger id="tag-parent" className="capitalize">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PARENT}>
                {t('settings.tags.tag.parentNone')}
              </SelectItem>
              {parentOptions.map((option) => (
                <SelectItem
                  key={option.id}
                  value={option.id}
                  className="capitalize"
                  style={{ marginLeft: `${option.depth}rem` }}
                >
                  {displayName(option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {showDescription && (
          <DescriptionField
            id="tag-description"
            value={description.value}
            onChange={description.setValue}
            readOnly={readOnly}
            // The page's read-only note says who can change it
            readOnlyHint={false}
          />
        )}

        {!readOnly && saveSlot !== undefined && (
          <TopBarSaveButton
            saveSlot={saveSlot}
            // `type="submit"` for this form: Save and Enter both run
            // `handleSubmit`. Enter needs a submit button tied to the form,
            // and this form has more than one text field (the fold)
            form={formId}
            disabled={!canSave}
            isLoading={lock.locked}
          />
        )}
        {!readOnly && saveSlot === undefined && footerSlot !== undefined && (
          <DialogSaveButton
            footerSlot={footerSlot}
            // `type="submit"` for this form: Save and Enter both run
            // `handleSubmit`
            form={formId}
            disabled={!canSave}
            isLoading={lock.locked}
          />
        )}
        {!readOnly && saveSlot === undefined && footerSlot === undefined && (
          <Button
            type="submit"
            className="w-full"
            disabled={!canSave}
            isLoading={lock.locked}
          >
            {t('common.save')}
          </Button>
        )}
      </form>
    </FormLockProvider>
  )
}
