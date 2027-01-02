import { type ReactNode, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LinksField } from '@/components/shared/LinksField'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import {
  useNameTemplateFill,
  useTemplateSuggestions,
} from '@/components/template/TemplateSuggestions'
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
import { linksForSave, linksHaveError, sameLinks } from '@/lib/linkField'
import { hasAnyName, type NameSave, nameSave, sameNames } from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import {
  type Link,
  type LocalizedNames,
  normaliseNames,
  type Vendor,
} from '@/types'

interface VendorInfoFormProps {
  vendor: Vendor
  /**
   * May return a promise. When it rejects, the save failed: the form stays
   * dirty and the caller has shown the message.
   */
  /**
   * `description` is in `data` only when it changed (notes plan PR 6), so a
   * rename alone keeps the stored text. `links` too (catalog templates plan
   * PR L2): only when they changed, trimmed, empty rows dropped, every kind
   * kept.
   */
  onSave: (
    data: NameSave & { description?: string; links?: Link[] },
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
  /**
   * For a household member (households H5 task F.5): the inputs are
   * `readOnly` (the text can still be selected), selects are disabled, and
   * there is no Save button.
   */
  readOnly?: boolean
  /**
   * Show the vendor template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * Off on a read-only form. A pick fills the name, and "Was: …" under it
   * names the saved name (template fill form, task F.6).
   */
  templateSuggestions?: boolean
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
  /**
   * Shown right above the Links field, not part of the form's data: the
   * Info tab puts the "suggested links wait for review" line here (vendor
   * links plan PR V2b).
   */
  aboveLinks?: ReactNode
}

export function VendorInfoForm({
  vendor,
  onSave,
  isPending,
  onDirtyChange,
  onSaved,
  onSaveControlChange,
  readOnly = false,
  templateSuggestions = false,
  saveSlot,
  aboveLinks,
}: VendorInfoFormProps) {
  const { t } = useTranslation()
  const formId = useId()
  const language = useAppLanguage()
  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2)
  const [names, setNames] = useState<LocalizedNames>(() => rowNames(vendor))
  // The saved map: the old value of the "Was" line (design T1), and what
  // "unsaved" compares with. It moves on a save, not when the vendor is read
  // again: the detail page stays after Save (issue #540), and until the
  // list is read again the `vendor` prop still holds the old name.
  const [saved, setSaved] = useState<LocalizedNames>(() => rowNames(vendor))
  // A template pick fills the name and opens the fold (template fill form,
  // task F.6; design T6, T12)
  const fill = useNameTemplateFill({
    names,
    setNames,
    saved,
    createForm: false,
  })
  // The AI and template proposals of the vendor's empty languages, from
  // the SAVED map (catalog templates plan PR M2c). Not for a member
  const proposalRow = useMemo(
    () => ({ id: vendor.id, names: saved }),
    [vendor.id, saved],
  )
  const nameProposals = useNameProposals({
    kind: 'vendor',
    row: proposalRow,
    enabled: !readOnly,
  })
  // A picked AI suggestion is saved through `applyNames` (plan PR M2c)
  const proposalFills = useNameProposalFills({
    kind: 'vendor',
    targetId: vendor.id,
  })
  const nameSuggestions = useTemplateSuggestions({
    kind: 'vendor',
    value: names,
    onChange: setNames,
    onPick: templateSuggestions ? fill.onPick : undefined,
    enabled: !readOnly,
    // A vendor name keeps its casing (the Name Display Convention)
    proposals: nameProposals.names,
    onProposalPick: proposalFills.onPick('names'),
  })

  // Every language counts, so a change in the fold alone is unsaved too
  // The description (notes plan PR 6): saved with the name, part of the
  // dirty check, Save off over 1000 characters
  const description = useDescriptionDraft(vendor.description)
  // The links (catalog templates plan task L2.4): the draft and the saved
  // list, which moves on a save like `saved`
  const [links, setLinks] = useState<Link[]>(() => vendor.links ?? [])
  const [savedLinks, setSavedLinks] = useState<Link[]>(() => vendor.links ?? [])
  // While the draft holds no change, it follows the stored list (a live
  // update, the network answer after a stale cache row), like the
  // description draft
  const storedLinks = vendor.links ?? []
  const [lastStoredLinks, setLastStoredLinks] = useState<Link[]>(storedLinks)
  if (!sameLinks(storedLinks, lastStoredLinks)) {
    setLastStoredLinks(storedLinks)
    if (sameLinks(links, savedLinks)) {
      setLinks(storedLinks)
      setSavedLinks(storedLinks)
    }
  }
  const linksChanged = !sameLinks(links, savedLinks)
  const linksError = linksHaveError(links)
  const isDirty =
    !sameNames(names, saved) || description.changed || linksChanged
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
    !readOnly &&
    !nameError &&
    !description.tooLong &&
    !linksError &&
    isDirty &&
    !busy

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
    const previous = saved
    const descriptionSave = description.beginSave()
    const previousLinks = savedLinks
    const linksToSave = linksForSave(links, 'vendor')
    const result = onSave({
      ...nameSave(plan.maps.names, language),
      ...descriptionSave.patch,
      ...(linksChanged ? { links: linksToSave } : {}),
    })
    // Move the baseline at once, so isDirty → false → onDirtyChange(false)
    setNames(trimmed)
    setSaved(trimmed)
    setLinks(linksToSave)
    setSavedLinks(linksToSave)
    try {
      await result
    } catch {
      // A failed save: put the baseline back, so the edit is unsaved again
      setSaved(previous)
      setSavedLinks(previousLinks)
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
      setSaved(plan.maps.names)
      return false
    }
  }

  useRegisterSaveControl(onSaveControlChange, canSave, submit)

  return (
    <FormLockProvider lock={lock}>
      <form
        id={formId}
        className="space-y-4 max-w-2xl"
        onSubmit={(e) => {
          e.preventDefault()
          void submit(onSaved)
        }}
      >
        {/* No `capitalize`: vendor names keep their own casing */}
        <LocalizedNameField
          id="vendor-name"
          label={t('common.nameLabel')}
          value={names}
          autoFocus={readOnly ? false : 'whenIdle'}
          readOnly={readOnly}
          error={nameError}
          description={fill.description}
          foldOpen={fill.foldOpen}
          onFoldOpenChange={fill.onFoldOpenChange}
          // `onChange`, the combobox props and the template list
          {...nameSuggestions}
        />
        <DescriptionField
          id="vendor-description"
          value={description.value}
          onChange={description.setValue}
          readOnly={readOnly}
          // The page's read-only note says who can change it
          readOnlyHint={false}
        />
        {/* "2 suggested links wait for review." (vendor links plan PR V2b) */}
        {aboveLinks}
        {/* Each link with its kind: website, online shop or store list */}
        <LinksField
          id="vendor-links"
          entity="vendor"
          value={links}
          onChange={setLinks}
          readOnly={readOnly}
        />
        {!readOnly && saveSlot !== undefined && (
          <TopBarSaveButton
            saveSlot={saveSlot}
            // `type="submit"` for this form: Save and Enter both run
            // the submit handler. Enter needs a submit button tied to the form,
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
