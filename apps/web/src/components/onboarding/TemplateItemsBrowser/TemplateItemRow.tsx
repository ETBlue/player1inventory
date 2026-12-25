import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { Tag, TagType } from '@/types'

interface TemplateItemRowProps {
  name: string
  tags: Tag[]
  tagTypes: TagType[]
  isChecked: boolean
  onToggle: () => void
  /**
   * The household has this item already ("Add from template", design 7.2
   * step 1): it shows "Already added" and cannot be picked.
   */
  isAdded?: boolean
  /**
   * The household has this item, and it can still be picked: an emergency
   * pack stocks the household's own items at the pack location (plan PR T4).
   * It shows "In the household", as a store does.
   */
  inHousehold?: boolean
}

export function TemplateItemRow({
  name,
  tags,
  tagTypes,
  isChecked,
  onToggle,
  isAdded = false,
  inHousehold = false,
}: TemplateItemRowProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  return (
    <div className={isChecked ? 'bg-background-surface' : ''}>
      <Card className="ml-10 space-y-1 px-3 py-2">
        <Checkbox
          checked={isChecked && !isAdded}
          disabled={isAdded}
          onCheckedChange={onToggle}
          aria-label={
            isChecked
              ? t('common.removeName', { name })
              : t('common.addName', { name })
          }
          className="absolute -ml-10 mt-[2px]"
        />
        <CardHeader className="truncate capitalize">{name}</CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {isAdded && (
            <Badge variant="neutral-outline" className="normal-case">
              {t('addFromTemplate.alreadyAdded')}
            </Badge>
          )}
          {inHousehold && !isAdded && (
            <Badge variant="neutral-outline" className="normal-case">
              {t('addFromTemplate.inHousehold')}
            </Badge>
          )}
          {tags.map((tag) => {
            const tagType = tagTypes.find((tt) => tt.id === tag.typeId)
            if (!tagType) return null
            return (
              <Badge key={tag.id} variant={`${tagType.color}-inverse`}>
                {displayName(tag)}
              </Badge>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}
