import { createFileRoute } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NotesDeletedToo } from '@/components/notes/NotesDeletedToo'
import { RecipeInfoForm } from '@/components/recipe/RecipeInfoForm'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDisplayName } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipeLayout } from '@/hooks/useRecipeLayout'
import {
  useDeleteRecipe,
  useRecipes,
  useUpdateRecipe,
} from '@/hooks/useRecipes'
import { showSaveError } from '@/lib/saveError'

export const Route = createFileRoute('/settings/household/recipes/$id/')({
  component: RecipeInfoTab,
})

function RecipeInfoTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { id } = Route.useParams()
  const { data: recipes = [] } = useRecipes()
  const recipe = recipes.find((r) => r.id === id)
  const updateRecipe = useUpdateRecipe()
  const { registerDirtyState, registerSaveControl, saveSlot } =
    useRecipeLayout()
  const { goBack } = useAppNavigation()
  const deleteRecipe = useDeleteRecipe()
  // A household member sees this page read only (households H5 task F.5)
  const {
    canEditCatalog,
    roleKnown,
    isLoading: rolesLoading,
  } = usePermissions()

  const handleDelete = async () => {
    if (!recipe) return
    await deleteRecipe.mutateAsync(id)
    goBack()
  }

  if (!recipe) return null
  // Wait for the household role before the form mounts. The name field has
  // `autoFocus={readOnly ? false : 'whenIdle'}`, and React focuses only on mount: a form mounted
  // read-only while the role loads would never take the focus for an owner.
  // When the role cannot be read at all, `isLoading` is false and the form
  // shows read-only (the safe default), with no note (`roleKnown` is false).
  if (rolesLoading) return null

  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto">
        {roleKnown && !canEditCatalog && (
          <ReadOnlyNote
            className="px-0"
            text={t('settings.catalogReadOnlyItem')}
          />
        )}
        <RecipeInfoForm
          recipe={recipe}
          onSave={(data) =>
            updateRecipe
              // The whole names map: the form edited one language of it
              .mutateAsync({
                id: recipe.id,
                updates: data,
                newNames: data.names,
              })
              // A failed save shows a toast and keeps the page, so the
              // person can try again. Before, it was an unhandled rejection
              // with nothing on screen. The error is passed on so the form
              // marks the edit as unsaved again; the form catches it.
              .then(
                () => {},
                (err: unknown) => {
                  showSaveError(err)
                  throw err
                },
              )
          }
          // Save is in the top bar, and the page stays after it (design
          // guide, *Save in the top bar*; issue #540). Before, Save was at
          // the end of the form and went back. The unsaved-changes dialog's
          // Save still goes where the user pressed (design 2026-11-25).
          saveSlot={saveSlot}
          onSaveControlChange={registerSaveControl}
          isPending={updateRecipe.isPending}
          onDirtyChange={registerDirtyState}
          readOnly={!canEditCatalog}
        />
        {canEditCatalog && (
          <div className="max-w-2xl mx-auto">
            <DeleteButton
              trigger={
                <>
                  <Trash2 />
                  {t('common.delete')}
                </>
              }
              buttonClassName="w-full mt-4"
              dialogTitle={t('settings.recipes.deleteTitle')}
              dialogDescription={
                <>
                  {recipe.items.length > 0
                    ? t('settings.recipes.deleteWithItems', {
                        name: displayName(recipe),
                        count: recipe.items.length,
                      })
                    : t('settings.recipes.deleteNoItems', {
                        name: displayName(recipe),
                      })}
                  {/* Notes about this recipe go with it (notes design 10.6, G7) */}
                  <NotesDeletedToo target={{ kind: 'recipe', id: recipe.id }} />
                </>
              }
              onDelete={handleDelete}
            />
          </div>
        )}
      </div>
    </div>
  )
}
