import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SourceList } from '@/components/reference/SourceList'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LinksField } from '@/components/shared/LinksField'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { Button } from '@/components/ui/button'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import { useDisplayName } from '@/hooks/useDisplayName'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { linksForSave, linksHaveError, sameLinks } from '@/lib/linkField'
import { hasAnyName, sameNames } from '@/lib/nameField'
import {
  type EffectDirection,
  type Link,
  type LocalizedNames,
  normaliseNames,
} from '@/types'

export interface ReferenceInfoSave {
  names: LocalizedNames
  /** Only when the person changed the text. */
  description?: string
  links: Link[]
  /** An effect only: its good direction; `null` for none. */
  goodDirection?: EffectDirection | null
}

interface ReferenceInfoFormProps {
  /** The `id` prefix of the fields: `nutrient` or `effect`. */
  idPrefix: string
  names: LocalizedNames
  /** The text in the app language (`descriptionText`). */
  description: string
  links: readonly Link[]
  /**
   * An effect only: its good direction (server PR #708). Left out for a
   * nutrient, which has none.
   */
  goodDirection?: EffectDirection | null
  /**
   * Offer "None". A household version cannot remove a built-in good
   * direction (the server keeps the built-in value), so it is off there.
   */
  allowNoGoodDirection?: boolean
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
  goodDirection: storedGood,
  allowNoGoodDirection = true,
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
  const hasGood = storedGood !== undefined
  const [good, setGood] = useState<EffectDirection | null>(storedGood ?? null)
  const [savedGood, setSavedGood] = useState<EffectDirection | null>(
    storedGood ?? null,
  )

  const isDirty =
    !sameNames(names, savedNames) ||
    !sameLinks(links, savedLinks) ||
    description.changed ||
    good !== savedGood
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
    const previous = { names: savedNames, links: savedLinks, good: savedGood }
    const descriptionSave = description.beginSave()
    const result = onSave({
      names: trimmed,
      links: cleanLinks,
      ...descriptionSave.patch,
      ...(hasGood && { goodDirection: good }),
    })
    setNames(trimmed)
    setSavedNames(trimmed)
    setLinks(cleanLinks)
    setSavedLinks(cleanLinks)
    setSavedGood(good)
    try {
      await result
      return true
    } catch {
      setSavedNames(previous.names)
      setSavedLinks(previous.links)
      setSavedGood(previous.good)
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
          autoFocus={readOnly ? false : 'whenIdle'}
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
        {hasGood && (
          <GoodDirectionField
            id={`${idPrefix}-good-direction`}
            value={good}
            onChange={setGood}
            readOnly={readOnly}
            allowNone={allowNoGoodDirection}
          />
        )}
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

/**
 * The good direction of an effect: Lowers, Raises and (for an own effect)
 * None, as a group of buttons (design guide `patterns/forms.mdx`, *A choice
 * of 2 or 3 options*). Part of the form's draft: the top bar Save writes it.
 */
function GoodDirectionField({
  id,
  value,
  onChange,
  readOnly,
  allowNone,
}: {
  id: string
  value: EffectDirection | null
  onChange: (value: EffectDirection | null) => void
  readOnly: boolean
  allowNone: boolean
}) {
  const { t } = useTranslation()
  const options: (EffectDirection | null)[] = allowNone
    ? ['lowers', 'raises', null]
    : ['lowers', 'raises']
  if (readOnly) {
    return (
      <div className="space-y-1">
        <h3 className="text-sm font-medium leading-none">
          {t('reference.goodDirection.label')}
        </h3>
        <p className="text-sm" data-good-direction={value ?? 'none'}>
          {t(`reference.goodDirection.value.${value ?? 'none'}`)}
        </p>
      </div>
    )
  }
  return (
    <fieldset className="space-y-1" aria-describedby={`${id}-hint`}>
      <legend className="mb-1 text-sm font-medium leading-none">
        {t('reference.goodDirection.label')}
      </legend>
      <div className="flex max-w-sm">
        {options.map((option, index) => {
          const pressed = value === option
          return (
            <Button
              key={option ?? 'none'}
              type="button"
              size="sm"
              aria-pressed={pressed}
              variant={pressed ? 'neutral' : 'neutral-outline'}
              onClick={() => onChange(option)}
              className={`flex-1 ${
                index === 0
                  ? 'rounded-r-none'
                  : index === options.length - 1
                    ? 'rounded-l-none -ml-px'
                    : 'rounded-none -ml-px'
              }`}
            >
              {option === null
                ? t('reference.goodDirection.none')
                : t(`reference.goodDirection.${option}`)}
            </Button>
          )
        })}
      </div>
      <p id={`${id}-hint`} className="text-xs text-foreground-muted">
        {t('reference.goodDirection.hint')}
      </p>
    </fieldset>
  )
}
