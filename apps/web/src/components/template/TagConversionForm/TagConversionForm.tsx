import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type { TagConversionAction } from '@/lib/referenceWrites'
import { type ConversionDraft, isBuiltInRef } from '@/lib/tagConversion'

/** One tag of the step, with its shown name. */
export interface ConversionTagRow {
  tagId: string
  /** The shown name of the tag */
  label: string
  itemCount: number
  /** The nutrient the tag matches, or `null`: the default of "Convert" */
  matchRef: string | null
}

/** One nutrient the person can pick, with its shown name. */
export interface NutrientOption {
  ref: string
  /** The shown name of the nutrient */
  label: string
}

interface TagConversionFormProps {
  tags: readonly ConversionTagRow[]
  /** One draft per tag, in the same order */
  drafts: readonly ConversionDraft[]
  onDraftsChange: (drafts: ConversionDraft[]) => void
  nutrients: readonly NutrientOption[]
  onBack: () => void
  onPreview: () => void
}

const NAMES_BUILT_IN = 'builtIn'
const NAMES_MINE = 'mine'

/** Is the draft ready to preview? A "Convert" row needs a nutrient. */
function draftReady(draft: ConversionDraft): boolean {
  return draft.action !== 'convert' || draft.nutrientRef !== null
}

/**
 * The conversion step of "Add from template" (catalog templates design
 * 10.8 steps 2 and 3): one row per tag of the composition type, with what
 * it becomes, the nutrient, and its names ("Use the built-in names" or
 * "Keep my name"). One switch at the top sets the names of every row.
 * Every row's choice is a dropdown (design guide, *Forms › A choice of 2
 * or 3 options*: a choice in every row of a list). Nothing is written here;
 * Preview opens the preview.
 */
export function TagConversionForm({
  tags,
  drafts,
  onDraftsChange,
  nutrients,
  onBack,
  onPreview,
}: TagConversionFormProps) {
  const { t } = useTranslation()
  const id = useId()
  const byId = new Map(drafts.map((d) => [d.tagId, d]))
  const update = (tagId: string, change: Partial<ConversionDraft>) =>
    onDraftsChange(
      drafts.map((d) => (d.tagId === tagId ? { ...d, ...change } : d)),
    )

  // The switch is on while no built-in row keeps its own name
  const builtInRows = drafts.filter(
    (d) => d.action === 'convert' && isBuiltInRef(d.nutrientRef),
  )
  const allBuiltIn = builtInRows.every((d) => !d.keepName)
  const setAllNames = (useBuiltIn: boolean) =>
    onDraftsChange(drafts.map((d) => ({ ...d, keepName: !useBuiltIn })))

  const hasWork = drafts.some((d) => d.action !== 'keep')
  const ready = drafts.every(draftReady)

  return (
    <div className="min-h-[100cqh] flex flex-col items-center p-6 gap-4">
      <h2 className="text-xl">{t('addFromTemplate.convert.formTitle')}</h2>
      <p className="w-full max-w-md text-sm text-foreground-muted">
        {t('addFromTemplate.convert.formIntro')}
      </p>
      <div className="w-full max-w-md flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-all`}>
          {t('addFromTemplate.convert.builtInNamesForAll')}
        </Label>
        <Switch
          id={`${id}-all`}
          checked={allBuiltIn}
          disabled={builtInRows.length === 0}
          onCheckedChange={setAllNames}
        />
      </div>
      <ul className="w-full max-w-md border-t border-accessory">
        {tags.map((tag) => {
          const draft = byId.get(tag.tagId)
          if (!draft) return null
          return (
            <li
              key={tag.tagId}
              className="border-b border-accessory py-3 space-y-2"
              data-testid={`conversion-row-${tag.tagId}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium capitalize">{tag.label}</span>
                <span className="text-xs text-foreground-muted shrink-0">
                  {t('addFromTemplate.convert.itemCount', {
                    count: tag.itemCount,
                  })}
                </span>
              </div>
              <ActionSelect
                tag={tag}
                value={draft.action}
                onChange={(action) =>
                  update(tag.tagId, {
                    action,
                    nutrientRef:
                      action === 'convert'
                        ? (draft.nutrientRef ?? tag.matchRef)
                        : null,
                  })
                }
              />
              {draft.action === 'convert' && (
                <Select
                  value={draft.nutrientRef ?? ''}
                  onValueChange={(ref) =>
                    update(tag.tagId, { nutrientRef: ref })
                  }
                >
                  <SelectTrigger
                    aria-label={t('addFromTemplate.convert.nutrientLabel', {
                      tag: tag.label,
                    })}
                    className="capitalize"
                  >
                    <SelectValue
                      placeholder={t(
                        'addFromTemplate.convert.nutrientPlaceholder',
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {nutrients.map((n) => (
                      <SelectItem
                        key={n.ref}
                        value={n.ref}
                        className="capitalize"
                      >
                        {n.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {draft.action === 'convert' &&
                isBuiltInRef(draft.nutrientRef) && (
                  <Select
                    value={draft.keepName ? NAMES_MINE : NAMES_BUILT_IN}
                    onValueChange={(value) =>
                      update(tag.tagId, { keepName: value === NAMES_MINE })
                    }
                  >
                    <SelectTrigger
                      aria-label={t('addFromTemplate.convert.namesLabel', {
                        tag: tag.label,
                      })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NAMES_BUILT_IN}>
                        {t('addFromTemplate.convert.useBuiltInNames')}
                      </SelectItem>
                      <SelectItem value={NAMES_MINE}>
                        {t('addFromTemplate.convert.keepMyName')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
            </li>
          )
        })}
      </ul>
      <div className="w-full max-w-md flex gap-6">
        <Button
          type="button"
          variant="neutral-outline"
          className="flex-1"
          onClick={onBack}
        >
          <ArrowLeft />
          {t('onboarding.templateOverview.back')}
        </Button>
        <Button
          type="button"
          variant="primary"
          className="flex-1"
          disabled={!hasWork || !ready}
          onClick={onPreview}
        >
          {t('addFromTemplate.convert.preview')}
          <ArrowRight />
        </Button>
      </div>
      {!hasWork && (
        <p className="w-full max-w-md text-sm text-foreground-muted text-center">
          {t('addFromTemplate.convert.nothingToDo')}
        </p>
      )}
    </div>
  )
}

function ActionSelect({
  tag,
  value,
  onChange,
}: {
  tag: ConversionTagRow
  value: TagConversionAction
  onChange: (action: TagConversionAction) => void
}) {
  const { t } = useTranslation()
  // "Delete" is offered only for a tag with no items (design 10.8 step 2)
  const actions: TagConversionAction[] =
    tag.itemCount === 0
      ? ['convert', 'own', 'keep', 'delete']
      : ['convert', 'own', 'keep']
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as TagConversionAction)}
    >
      <SelectTrigger
        aria-label={t('addFromTemplate.convert.actionLabel', {
          tag: tag.label,
        })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {actions.map((action) => (
          <SelectItem key={action} value={action}>
            {t(`addFromTemplate.convert.action.${action}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
