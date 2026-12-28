import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { Button } from '@/components/ui/button'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { useNameProposalFills } from '@/hooks/useNameProposalFills'
import { useNameProposals } from '@/hooks/useNameProposals'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { rowNames } from '@/lib/catalogNameRows'
import {
  hasAnyName,
  type NameSave,
  nameSave,
  sameNames,
  withNameFieldText,
} from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import { type LocalizedNames, normaliseNames, type Recipe } from '@/types'

interface RecipeInfoFormProps {
  recipe: Recipe
  /** Optional override for the initial displayed value (e.g. prefill from ?name= URL param).
   *  When provided, the form starts dirty if it differs from the recipe's
   *  name in the app language. */
  initialValue?: string
  /**
   * May return a promise. When it rejects, the save failed: the form puts
   * its "saved" baseline back, so the edit counts as unsaved again and Save
   * is enabled. The form swallows the rejection; the caller shows the
   * message (see docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
   */
  /**
   * `description` is in `data` only when it changed (notes plan PR 6), so a
   * rename alone keeps the stored text.
   */
  onSave: (data: NameSave & { description?: string }) => void | Promise<void>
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
  /**
   * For a household member (households H5 task F.5): the inputs are
   * `readOnly` (the text can still be selected), selects are disabled, and
   * there is no Save button.
   */
  readOnly?: boolean
  /**
   * Where Save goes (design guide, *Patterns › Forms*, *Save in the top
   * bar*; issue #540).
   *
   * - Left out: a full-width Save at the end of the form (dialogs).
   * - An element: the detail page's top bar slot. Save is portalled there
   *   (`TopBarSaveButton`), and the form has no Save of its own.
   * - `null`: the top bar has not mounted yet, so no Save shows.
   */
  saveSlot?: HTMLElement | null
}

export function RecipeInfoForm({
  recipe,
  initialValue,
  onSave,
  isPending,
  onDirtyChange,
  onSaved,
  onSaveControlChange,
  readOnly = false,
  saveSlot,
}: RecipeInfoFormProps) {
  const { t } = useTranslation()
  const formId = useId()
  const language = useAppLanguage()
  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2). `initialValue` fills
  // the app-language name only.
  const [names, setNames] = useState<LocalizedNames>(() =>
    initialValue === undefined
      ? rowNames(recipe)
      : withNameFieldText(rowNames(recipe), language, initialValue),
  )

  // Track the committed baseline so isDirty collapses to false immediately after save
  const [committedNames, setCommittedNames] = useState<LocalizedNames>(() =>
    rowNames(recipe),
  )
  // The AI proposals of the recipe's empty languages, from the SAVED map
  // (catalog templates plan PR M2c; the template has no recipes). Not for a
  // household member
  const proposalRow = useMemo(
    () => ({ id: recipe.id, names: committedNames }),
    [recipe.id, committedNames],
  )
  const nameProposals = useNameProposals({
    kind: 'recipe',
    row: proposalRow,
    enabled: !readOnly,
  })
  // A picked AI suggestion is saved through `applyNames` (plan PR M2c)
  const proposalFills = useNameProposalFills({
    kind: 'recipe',
    targetId: recipe.id,
  })

  // Every language counts, so a change in the fold alone is unsaved too
  // The description (notes plan PR 6): saved with the name, part of the
  // dirty check, Save off over 1000 characters
  const description = useDescriptionDraft(recipe.description)
  const isDirty = !sameNames(names, committedNames) || description.changed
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
  const lock = useFormLock()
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
    const previousNames = committedNames
    const descriptionSave = description.beginSave()
    const result = onSave({
      ...nameSave(plan.maps.names, language),
      ...descriptionSave.patch,
    })
    // Advance the committed baseline so isDirty → false → onDirtyChange(false)
    setNames(trimmed)
    setCommittedNames(trimmed)
    try {
      await result
    } catch {
      // A failed save: put the baseline back, so the edit is unsaved again
      setCommittedNames(previousNames)
      descriptionSave.revert()
      return false
    }
    try {
      // A picked AI suggestion is written by `applyNames`, as Approve on
      // the Missing names page writes it (plan PR M2c). It runs after the
      // page's own write, which left that language out. A failure puts the
      // name baseline back, so the name is unsaved again
      await proposalFills.apply(plan.fills)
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
          id="recipe-name"
          label={t('common.nameLabel')}
          value={names}
          onChange={setNames}
          autoFocus={readOnly ? false : 'whenIdle'}
          readOnly={readOnly}
          inputClassName="capitalize"
          error={nameError}
          proposals={nameProposals.names}
          onProposalPick={proposalFills.onPick('names')}
        />
        <DescriptionField
          id="recipe-description"
          value={description.value}
          onChange={description.setValue}
          readOnly={readOnly}
          // The page's read-only note says who can change it
          readOnlyHint={false}
        />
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
        {!readOnly && saveSlot === undefined && (
          <Button
            type="submit"
            disabled={!canSave}
            isLoading={lock.locked}
            className="w-full"
          >
            {t('common.save')}
          </Button>
        )}
      </form>
    </FormLockProvider>
  )
}
