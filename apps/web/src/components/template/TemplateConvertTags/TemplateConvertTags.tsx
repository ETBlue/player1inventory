import { ArrowRightLeft } from 'lucide-react'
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

export interface TagTypeOption {
  id: string
  /** The shown name of the tag type */
  label: string
}

interface TemplateConvertTagsProps {
  /** Every tag type of the household. The section is hidden when empty. */
  typeOptions: readonly TagTypeOption[]
  /**
   * The type that holds the composition tags: the one named "Composition" or
   * 成分, else `undefined` until the person picks one (design 10.8 step 1)
   */
  typeId: string | undefined
  onTypeChange: (typeId: string) => void
  /** The number of tags of the type */
  tagCount: number
  /** How many of them match a nutrient */
  matchCount: number
  onReview: () => void
}

/**
 * "Add from template", the conversion section (catalog templates design
 * 10.8): the household's composition tag type, how many of its tags match
 * a nutrient, and "Review tags", which opens the conversion step. Nothing is
 * written here. Run it again and it counts only the tags that are left.
 */
export function TemplateConvertTags({
  typeOptions,
  typeId,
  onTypeChange,
  tagCount,
  matchCount,
  onReview,
}: TemplateConvertTagsProps) {
  const { t } = useTranslation()
  const id = useId()
  if (typeOptions.length === 0) return null
  let status: string
  if (typeId === undefined) status = t('addFromTemplate.convert.noType')
  else if (tagCount === 0) status = t('addFromTemplate.convert.noTags')
  else if (matchCount === 0) status = t('addFromTemplate.convert.noMatch')
  else status = t('addFromTemplate.convert.matched', { count: matchCount })
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="mt-4 border-t border-accessory pt-4 space-y-2"
    >
      <h2 id={`${id}-heading`} className="font-medium">
        {t('addFromTemplate.convert.heading')}
      </h2>
      <div className="space-y-1">
        <Label htmlFor={`${id}-type`}>
          {t('addFromTemplate.convert.typeLabel')}
        </Label>
        <Select value={typeId ?? ''} onValueChange={onTypeChange}>
          <SelectTrigger id={`${id}-type`} className="capitalize">
            <SelectValue
              placeholder={t('addFromTemplate.convert.typePlaceholder')}
            />
          </SelectTrigger>
          <SelectContent>
            {typeOptions.map((option) => (
              <SelectItem
                key={option.id}
                value={option.id}
                className="capitalize"
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-sm text-foreground-muted">{status}</p>
      <Button
        type="button"
        variant="neutral-outline"
        size="sm"
        disabled={typeId === undefined || tagCount === 0}
        onClick={onReview}
      >
        <ArrowRightLeft aria-hidden="true" />
        {t('addFromTemplate.convert.review')}
      </Button>
    </section>
  )
}
