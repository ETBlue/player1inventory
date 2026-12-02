// The apply dialog (catalog names, plan task P.3; design *The apply dialog*,
// decisions D15 and D26).
//
// A person picked a template entry from a name field's suggestion list
// (`TemplateSuggestions`, or `NewItemDialog`'s own list). This dialog shows
// what would change, row by row, and the person chooses. Nothing is applied
// without that choice.
//
// - Names: one row per language, "current → template".
// - Items only: the template tags, ONE unit group (package unit,
//   measurement unit, amount per package) and the consume amount. The
//   caller decides which of these exist by what it puts in `current`
//   (`settings`, `tagIds`).
// - A row that already has the template value says "already set" and has no
//   checkbox.
// - A template tag the household does not have yet has a checkbox labelled
//   "(not in this household yet)". Apply hands the chosen ones to the caller
//   apart from the new values (task P.4).
//
// The rule (which rows exist, which start checked, the link between the
// consume row and the unit group, what Apply writes) is the pure
// `lib/applyTemplate.ts`. This component only draws it.
//
// **Apply** hands the new values to `onApply`; the caller writes them into
// its form (a create dialog: part of the create; an edit form: unsaved
// changes). **Cancel** (and Escape) calls `onCancel` and changes nothing.
import { type RefObject, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  type ApplyChoices,
  type ApplyCurrent,
  applyChoices,
  type ConsumeRow,
  chosenMissingTags,
  defaultChoices,
  type TagRow,
  type TemplateRows,
  type TemplateTagMatch,
  templateRows,
  type UnitLine,
  unitNames,
  withConsumeChoice,
  withUnitsChoice,
} from '@/lib/applyTemplate'
import {
  suggestionText,
  type TemplateSuggestion,
} from '@/lib/templateSuggestions'
import { type LocalizedNames, displayName as nameIn } from '@/types'

export interface ApplyTemplateDialogProps {
  /** The picked entry. `null`: the dialog is closed. */
  entry: TemplateSuggestion | null
  /** What the form holds now */
  current: ApplyCurrent
  /**
   * Items only: the household tag each template tag matches
   * (`matchTemplateTags`). Used only when `current.tagIds` is given.
   */
  tagMatches?: readonly TemplateTagMatch[] | undefined
  /**
   * Apply: the new values for the form. The caller closes the dialog.
   * `missingTags`: the chosen template tags the household does not have
   * yet (plan task P.4); they are NOT in `next.tagIds`.
   */
  onApply: (next: ApplyCurrent, missingTags: TagRow[]) => void
  /** Cancel or Escape. Nothing changes. */
  onCancel: () => void
  /**
   * Where the focus goes when the dialog closes: the name input the pick
   * came from. The dialog has no Radix trigger, so without it the focus
   * would land on the page body.
   */
  returnFocusRef?: RefObject<HTMLElement | null> | undefined
  /**
   * Items only: the household tags could not be read. No tag row is
   * offered, and one line says why.
   */
  tagsUnavailable?: boolean | undefined
}

export function ApplyTemplateDialog({
  entry,
  current,
  tagMatches,
  onApply,
  onCancel,
  returnFocusRef,
  tagsUnavailable = false,
}: ApplyTemplateDialogProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const idPrefix = useId()

  // The choices start from `defaultChoices` each time the dialog OPENS,
  // also on a second pick of the same entry (`suggest` returns the same
  // object every time, so "a new entry" is not enough). State set during
  // render, so no frame shows the old choices.
  const [openedFor, setOpenedFor] = useState<TemplateSuggestion | null>(null)
  // The last entry shown: drawn while the dialog closes
  const [shownEntry, setShownEntry] = useState<TemplateSuggestion | null>(null)
  const [choices, setChoices] = useState<ApplyChoices | null>(null)
  if (entry !== openedFor) {
    setOpenedFor(entry)
    if (entry !== null) {
      setShownEntry(entry)
      setChoices(defaultChoices(current, entry, tagMatches))
    }
  }
  // While the dialog closes, it keeps drawing the last entry
  const drawn = entry ?? shownEntry
  const rows: TemplateRows | null = drawn
    ? templateRows(current, drawn, tagMatches)
    : null

  const handleApply = () => {
    if (!entry || !choices) return
    onApply(
      applyChoices(current, entry, choices, tagMatches),
      chosenMissingTags(current, entry, choices, tagMatches),
    )
  }

  const unitText = (names: LocalizedNames | undefined) => {
    const shown = nameIn(names ?? {}, language)
    return shown === '' ? t('common.templateApply.empty') : shown
  }
  const change = (from: string, to: string) =>
    t('common.templateApply.change', { from, to })

  // "Label: value", with the colon of the app language
  const labelled = (label: string, value: string) =>
    t('common.templateApply.line', { label, value })

  const lineText = (line: UnitLine) => {
    if (line.field === 'amountPerPackage') {
      return labelled(
        t('items.form.amountPerPackage.label'),
        change(
          line.currentAmount !== undefined && line.currentAmount > 0
            ? String(line.currentAmount)
            : t('common.templateApply.empty'),
          String(line.templateAmount),
        ),
      )
    }
    const label =
      line.field === 'packageUnit'
        ? t('items.form.packageUnit.label')
        : t('items.form.measurementUnit.label')
    return labelled(
      label,
      change(
        unitText(line.currentNames),
        line.templateNames ? suggestionText(line.templateNames, language) : '',
      ),
    )
  }

  // The unit an amount is counted in, for the consume row
  const consumeText = (consume: ConsumeRow) => {
    if (!drawn || drawn.kind !== 'item' || !current.settings) return ''
    const settings = current.settings
    const fallback = t('common.defaultPackageUnit')
    const currentUnit =
      consume.current.targetUnit === 'measurement'
        ? nameIn(settings.measurementUnitNames, language)
        : nameIn(settings.packageUnitNames, language)
    const template = drawn.template
    const templateKey =
      consume.template.targetUnit === 'measurement'
        ? template.measurementUnit
        : template.packageUnit
    const templateUnit = templateKey
      ? nameIn(unitNames(templateKey), language)
      : fallback
    return change(
      `${consume.current.amount} ${currentUnit || fallback}`,
      `${consume.template.amount} ${templateUnit}`,
    )
  }

  const alreadySet = (value: string) =>
    t('common.templateApply.alreadySet', { value })

  return (
    <Dialog open={entry !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          // Back to the name input (the same fix as the quick edit
          // confirm, a25efaa8). When it is gone, Radix's own close focus runs.
          const target = returnFocusRef?.current
          if (!target?.isConnected) return
          e.preventDefault()
          target.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t('common.templateApply.title', {
              name: drawn ? suggestionText(drawn.names, language) : '',
            })}
          </DialogTitle>
        </DialogHeader>
        <DialogMain className="space-y-4">
          <DialogDescription>
            {t('common.templateApply.description')}
          </DialogDescription>

          {rows && choices && (
            <>
              <section className="space-y-2">
                <h3 className="text-sm font-medium">
                  {t('common.templateApply.namesHeading')}
                </h3>
                {rows.names.map((row) => {
                  const label = t('common.nameInLanguage', {
                    label: t('common.templateApply.namesHeading'),
                    language: t(`common.nameLanguages.${row.lang}`),
                  })
                  if (row.status === 'same') {
                    return (
                      <p
                        key={row.lang}
                        className="text-sm text-foreground-muted"
                      >
                        {labelled(label, alreadySet(row.current))}
                      </p>
                    )
                  }
                  const id = `${idPrefix}-name-${row.lang}`
                  return (
                    <ChoiceRow
                      key={row.lang}
                      id={id}
                      label={label}
                      checked={!!choices.names[row.lang]}
                      onCheckedChange={(checked) =>
                        setChoices({
                          ...choices,
                          names: { ...choices.names, [row.lang]: checked },
                        })
                      }
                      lines={[
                        change(
                          row.current || t('common.templateApply.empty'),
                          row.template,
                        ),
                      ]}
                    />
                  )
                })}
              </section>

              {tagsUnavailable && current.tagIds !== undefined && (
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">
                    {t('common.templateApply.tagsHeading')}
                  </h3>
                  <p className="text-sm text-foreground-muted">
                    {t('common.templateApply.tagsLoadFailed')}
                  </p>
                </section>
              )}

              {!tagsUnavailable && rows.tags.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">
                    {t('common.templateApply.tagsHeading')}
                  </h3>
                  {rows.tags.map((row) => {
                    const name = nameIn(row.names, language)
                    if (row.status === 'same') {
                      return (
                        <p
                          key={row.key}
                          className="text-sm text-foreground-muted capitalize"
                        >
                          {t('common.templateApply.alreadyAdded', { name })}
                        </p>
                      )
                    }
                    // A tag the household does not have yet (plan task
                    // P.4) gets a checkbox too, labelled "(not in this
                    // household yet)". `applyChoices` leaves it out; the
                    // caller gets it in `onApply`'s second argument and asks
                    // to create it (`CreateTemplateTagsDialog`).
                    return (
                      <ChoiceRow
                        key={row.key}
                        id={`${idPrefix}-tag-${row.key}`}
                        label={
                          row.status === 'missing'
                            ? t('common.templateApply.missingTag', { name })
                            : name
                        }
                        labelClassName="capitalize"
                        checked={!!choices.tags[row.key]}
                        onCheckedChange={(checked) =>
                          setChoices({
                            ...choices,
                            tags: { ...choices.tags, [row.key]: checked },
                          })
                        }
                      />
                    )
                  })}
                </section>
              )}

              {rows.units &&
                (rows.units.status === 'same' ? (
                  <div className="space-y-1 text-sm text-foreground-muted">
                    <p>{alreadySet(t('common.templateApply.unitsLabel'))}</p>
                  </div>
                ) : (
                  <ChoiceRow
                    id={`${idPrefix}-units`}
                    label={t('common.templateApply.unitsLabel')}
                    checked={choices.units}
                    onCheckedChange={(checked) =>
                      setChoices(withUnitsChoice(choices, rows, checked))
                    }
                    lines={[
                      ...rows.units.lines.map(lineText),
                      ...(rows.consume?.linked
                        ? [t('common.templateApply.unitsLinkedNote')]
                        : []),
                    ]}
                  />
                ))}

              {rows.consume &&
                (rows.consume.status === 'same' ? (
                  <p className="text-sm text-foreground-muted">
                    {alreadySet(t('items.form.consumeAmount.label'))}
                  </p>
                ) : (
                  <ChoiceRow
                    id={`${idPrefix}-consume`}
                    label={t('items.form.consumeAmount.label')}
                    checked={choices.consume}
                    onCheckedChange={(checked) =>
                      setChoices(withConsumeChoice(choices, rows, checked))
                    }
                    lines={[
                      consumeText(rows.consume),
                      ...(rows.consume.linked
                        ? [t('common.templateApply.linkedNote')]
                        : []),
                    ]}
                  />
                ))}
            </>
          )}
        </DialogMain>
        <DialogFooter>
          {/* `type="button"`: the forms render this dialog inside their
              `<form>` (in the React tree), so it must never submit one */}
          <Button type="button" variant="neutral-outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={handleApply}>
            {t('common.templateApply.apply')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface ChoiceRowProps {
  id: string
  label: string
  labelClassName?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** Lines under the label; the checkbox names them as its description */
  lines?: string[]
}

function ChoiceRow({
  id,
  label,
  labelClassName,
  checked,
  onCheckedChange,
  lines = [],
}: ChoiceRowProps) {
  const describedBy = lines.length > 0 ? `${id}-lines` : undefined
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        {...(describedBy ? { 'aria-describedby': describedBy } : {})}
      />
      <div className="space-y-0.5">
        <Label
          htmlFor={id}
          className={`font-normal cursor-pointer ${labelClassName ?? ''}`}
        >
          {label}
        </Label>
        {lines.length > 0 && (
          <div id={describedBy} className="text-sm text-foreground-muted">
            {lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
