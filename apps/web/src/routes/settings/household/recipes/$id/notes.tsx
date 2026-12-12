import { createFileRoute } from '@tanstack/react-router'
import { TargetNotesList } from '@/components/notes/TargetNotesList'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useRecipes } from '@/hooks/useRecipes'

export const Route = createFileRoute('/settings/household/recipes/$id/notes')({
  component: RecipeNotesTab,
})

/**
 * The recipe's Notes tab (notes descriptions plan PR A, task A.3): the note
 * about this recipe at every location the person has a role at. A note saves
 * on its own, so the tab has no top-bar Save.
 */
function RecipeNotesTab() {
  const displayName = useDisplayName()
  const { id } = Route.useParams()
  const { data: recipes = [] } = useRecipes()
  const recipe = recipes.find((r) => r.id === id)
  if (!recipe) return null
  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto">
        <TargetNotesList
          target={{ kind: 'recipe', id }}
          name={displayName(recipe)}
        />
      </div>
    </div>
  )
}
