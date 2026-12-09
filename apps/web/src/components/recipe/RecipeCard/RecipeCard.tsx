import { Link } from '@tanstack/react-router'
import { ChefHat, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { Card, CardMetadata, CardTitle } from '@/components/ui/card'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { Recipe } from '@/types'

interface RecipeCardProps {
  recipe: Recipe
  itemCount?: number
  /**
   * Left out for a household member, who may not delete recipes (households
   * H5 task F.5). The card then has no Delete button.
   */
  /** Return the delete's promise, so `DeleteButton` can show a failure */
  onDelete?: () => void | Promise<void>
  /**
   * Added at the end of the delete confirm's text. The page passes
   * `<NotesDeletedToo target={…} />`, which says the notes go too when the
   * delete removes any (notes design 10.6, gap G7). It mounts only while the
   * confirm is open.
   */
  deleteNote?: ReactNode
}

export function RecipeCard({
  recipe,
  itemCount,
  onDelete,
  deleteNote,
}: RecipeCardProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const name = displayName(recipe)
  return (
    <Card className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-4 py-1">
      <ChefHat className="h-4 w-4 text-foreground-muted" />
      {/* The name, then the description as a muted second line (notes
          plan PR 6, design D7) */}
      <div className="min-w-0">
        <CardTitle className="truncate">
          <Link
            to="/settings/household/recipes/$id"
            params={{ id: recipe.id }}
            className="font-medium hover:underline capitalize"
          >
            {name}
          </Link>
        </CardTitle>
        <DescriptionLine text={recipe.description} />
      </div>
      {itemCount !== undefined && (
        <CardMetadata>
          {t('settings.recipes.itemCount', { count: itemCount })}
        </CardMetadata>
      )}
      {onDelete && (
        <DeleteButton
          trigger={<Trash2 className="h-4 w-4" />}
          buttonVariant="destructive-ghost"
          buttonSize="icon"
          buttonAriaLabel={t('settings.recipes.deleteAriaLabel', {
            name,
          })}
          dialogTitle={t('settings.recipes.deleteTitle')}
          dialogDescription={
            <>
              {(itemCount ?? 0) > 0
                ? t('settings.recipes.deleteWithItems', {
                    name,
                    count: itemCount ?? 0,
                  })
                : t('settings.recipes.deleteNoItems', { name })}
              {deleteNote}
            </>
          }
          onDelete={onDelete}
        />
      )}
    </Card>
  )
}
