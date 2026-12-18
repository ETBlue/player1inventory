import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SourceList } from '@/components/reference/SourceList'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LinksField } from '@/components/shared/LinksField'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import { useDisplayName } from '@/hooks/useDisplayName'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { linksForSave, linksHaveError, sameLinks } from '@/lib/linkField'
import { hasAnyName, sameNames } from '@/lib/nameField'
import { type Link, type LocalizedNames, normaliseNames } from '@/types'

export interface ReferenceInfoSave {
  names: LocalizedNames
  /** Only when the person changed the text. */
  description?: string
  links: Link[]
}

interface ReferenceInfoFormProps {
  /** The `id` prefix of the fields: `nutrient` or `effect`. */
  idPrefix: string
  names: LocalizedNames
  /** The text in the app language (`descriptionText`). */
  description: string
  links: readonly Link[]
  /**
   * May return a promise. When it rejects, the save failed: the form puts
   * its baseline back, so the edit is unsaved again. The caller shows the
   * message.
   */
  onSave: (data: ReferenceInfoSave) => void | Promise<void>
  isPending?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  onSaveControlChange?: RegisterSaveControl
  /** A built-in row, or a household member: nothing can be changed. */
  readOnly?: boolean
  /** The detail page's top bar slot for Save (`TopBarSaveButton`). */
  saveSlot?: HTMLElement | null
}

/**
 * The Info fields of a nutrient or an effect (catalog templates design
 * 10.9): names (EN, TW), description, source links. The same form edits an
 * own row and a household version, and shows a built-in row read only.
 * Save goes to the top bar, like the tag and recipe Info tabs.
 */
export function ReferenceInfoForm({
  idPrefix,
  names: storedNames,
  description: storedDescription,
  links: storedLinks,
  onSave,
  isPending,
  onDirtyChange,
  onSaveControlChange,
  readOnly = false,
  saveSlot,
}: ReferenceInfoFormProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const formId = useId()
  const [names, setNames] = useState<LocalizedNames>(storedNames)
  const [savedNames, setSavedNames] = useState<LocalizedNames>(storedNames)
  const [links, setLinks] = useState<Link[]>([...storedLinks])
  const [savedLinks, setSavedLinks] = useState<Link[]>([...storedLinks])
  const description = useDescriptionDraft(storedDescription)

  const isDirty =
    !sameNames(names, savedNames) ||
    !sameLinks(links, savedLinks) ||
    description.changed
  const nameError = hasAnyName(names) ? undefined : t('validation.required')

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const lock = useFormLock()
  const busy = !!isPending || lock.locked
  const canSave =
    !readOnly &&
    !nameError &&
    !description.tooLong &&
    !linksHaveError(links) &&
    isDirty &&
    !busy

  const save = async (): Promise<boolean> => {
    const trimmed = normaliseNames(names)
    const cleanLinks = linksForSave(links, 'item')
    const previous = { names: savedNames, links: savedLinks }
    const descriptionSave = description.beginSave()
    const result = onSave({
      names: trimmed,
      links: cleanLinks,
      ...descriptionSave.patch,
    })
    setNames(trimmed)
    setSavedNames(trimmed)
    setLinks(cleanLinks)
    setSavedLinks(cleanLinks)
    try {
      await result
      return true
    } catch {
      setSavedNames(previous.names)
      setSavedLinks(previous.links)
      descriptionSave.revert()
      return false
    }
  }

  const submit = async (): Promise<boolean> => {
    if (!canSave) return false
    return (await lock.run(save)) ?? false
  }

  useRegisterSaveControl(onSaveControlChange, canSave, submit)

  return (
    <FormLockProvider lock={lock}>
      <form
        id={formId}
        className="space-y-4 max-w-2xl"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <LocalizedNameField
          id={`${idPrefix}-name`}
          label={t('common.nameLabel')}
          value={names}
          onChange={setNames}
          autoFocus={!readOnly}
          readOnly={readOnly}
          inputClassName="capitalize"
          error={nameError}
        />
        <DescriptionField
          id={`${idPrefix}-description`}
          value={description.value}
          onChange={description.setValue}
          readOnly={readOnly}
          readOnlyHint={false}
        />
        {readOnly ? (
          // Read only, the links are sources: folded, like every source
          // list (`SourceList`, owner review of #664, round 2)
          <section aria-labelledby={`${idPrefix}-links`} className="space-y-1">
            <h3
              id={`${idPrefix}-links`}
              className="text-sm font-medium leading-none"
            >
              {t('links.label')}
            </h3>
            {links.length === 0 ? (
              <p className="text-sm text-foreground-muted">{t('links.none')}</p>
            ) : (
              <SourceList links={links} name={displayName({ names })} />
            )}
          </section>
        ) : (
          <LinksField
            id={`${idPrefix}-links`}
            entity="item"
            value={links}
            onChange={setLinks}
          />
        )}
        {!readOnly && saveSlot !== undefined && (
          <TopBarSaveButton
            saveSlot={saveSlot}
            form={formId}
            disabled={!canSave}
            isLoading={lock.locked}
          />
        )}
      </form>
    </FormLockProvider>
  )
}
