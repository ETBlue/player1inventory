import {
  createFileRoute,
  Link,
  Outlet,
  useRouter,
} from '@tanstack/react-router'
import { ChefHat, Info, ListTodo } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { RecipeLayoutProvider, useRecipeLayout } from '@/hooks/useRecipeLayout'
import { useRecipes } from '@/hooks/useRecipes'
import { sortRowsByName } from '@/lib/catalogNameRows'
import { rowSwitcherGroups } from '@/lib/entitySwitcherGroups'

export const Route = createFileRoute('/settings/household/recipes/$id')({
  component: RecipeDetailLayout,
})

function RecipeDetailLayoutInner() {
  const { id } = Route.useParams()
  const router = useRouter()
  const { data: recipes = [] } = useRecipes()
  const recipe = recipes.find((r) => r.id === id)
  const { isDirty, saveControl, setSaveSlot } = useRecipeLayout()
  const { goBack } = useAppNavigation('/settings/household/recipes')
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()

  const guard = useDetailLeaveGuard({ isDirty, goBack })

  // The title is an entity switcher (design
  // docs/global/navigation/2026-12-05-entity-switcher-design.md): the other
  // recipes of Settings › Recipes, in that list's order. A pick
  // keeps the tab (Info or Items) and replaces the history entry.
  const tabSuffix = router.state.location.pathname
    .slice(`/settings/household/recipes/${id}`.length)
    .replace(/\/$/, '')
  const switchTo = (nextId: string) =>
    guard.switchTo(`/settings/household/recipes/${nextId}${tabSuffix}`)

  if (!recipe) {
    return <div className="p-4">{t('settings.recipes.notFound')}</div>
  }

  return (
    <>
      <LayoutInnerPages
        title={
          <EntitySwitcher
            kind="recipe"
            currentId={id}
            currentLabel={displayName(recipe)}
            groups={rowSwitcherGroups(
              sortRowsByName(recipes, language),
              displayName,
            )}
            onSelect={switchTo}
            nameClassName="capitalize"
          />
        }
        icon={<ChefHat className="h-4 w-4 text-foreground-muted" />}
        onBack={guard.back}
        toolbarEnd={
          <>
            {/* The Info tab's Save (design guide, *Patterns › Forms*,
                *Save in the top bar*; issue #540). The Info form portals
                it into this element; the other tabs leave it empty.
                Before the tab links, so the tabs do not move when the
                person switches tab. `contents`, so an empty slot adds no
                flex gap. */}
            <div ref={setSaveSlot} className="contents" />
            <div className="flex items-center -my-2">
              <Link
                to="/settings/household/recipes/$id"
                params={{ id }}
                activeOptions={{ exact: true }}
                aria-label={t('settings.recipes.tabs.info')}
                className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                activeProps={{ className: 'border-foreground-muted' }}
                onClick={(e) =>
                  guard.onTabClick(e, `/settings/household/recipes/${id}`)
                }
              >
                <Info className="h-4 w-4" />
              </Link>
              <Link
                to="/settings/household/recipes/$id/items"
                params={{ id }}
                aria-label={t('settings.recipes.tabs.items')}
                className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                activeProps={{ className: 'border-foreground-muted' }}
                onClick={(e) =>
                  guard.onTabClick(e, `/settings/household/recipes/${id}/items`)
                }
              >
                <ListTodo className="h-4 w-4" />
              </Link>
            </div>
          </>
        }
      >
        <Outlet key={router.state.location.pathname} />
      </LayoutInnerPages>

      {/* Cancel · Discard · Save (design 2026-11-25). Save runs the Info
          form's own save and goes where the user pressed only when it
          worked. */}
      <UnsavedChangesDialog
        open={guard.dialogOpen}
        onCancel={guard.cancel}
        onLeave={guard.confirm}
        saveControl={saveControl}
      />
    </>
  )
}

function RecipeDetailLayout() {
  const { id } = Route.useParams()
  return (
    // Keyed by the id: a switch to another row starts with a clean form
    // and a clean unsaved-changes state
    <RecipeLayoutProvider key={id}>
      <RecipeDetailLayoutInner />
    </RecipeLayoutProvider>
  )
}
