import { createFileRoute, Outlet, useRouter } from '@tanstack/react-router'
import { ChefHat, Info, ListTodo, StickyNote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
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
        // Row 1: back, the switcher and the Info tab's Save (design guide,
        // *Patterns › Forms*, *Save in the top bar*; issue #540). The Info
        // form portals Save into this element; the Items tab leaves it
        // empty. `contents`, so an empty slot adds no flex gap.
        toolbarEnd={<div ref={setSaveSlot} className="contents" />}
        // Row 2: the tabs, the same row as the item page (design guide,
        // *Patterns › Detail Page Top Bar*). Until 2026-12-07 they were
        // icon links at the end of row 1.
        tabs={
          <DetailTabs label={t('settings.recipes.tabsLabel')}>
            <DetailTab
              to="/settings/household/recipes/$id"
              params={{ id }}
              activeOptions={{ exact: true }}
              icon={Info}
              label={t('settings.recipes.tabs.info')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/recipes/${id}`)
              }
            />
            <DetailTab
              to="/settings/household/recipes/$id/items"
              params={{ id }}
              icon={ListTodo}
              label={t('settings.recipes.tabs.items')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/recipes/${id}/items`)
              }
            />
            {/* The recipe's note at every location (notes descriptions
                plan PR A). A note saves on its own. */}
            <DetailTab
              to="/settings/household/recipes/$id/notes"
              params={{ id }}
              icon={StickyNote}
              label={t('settings.recipes.tabs.notes')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/recipes/${id}/notes`)
              }
            />
          </DetailTabs>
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
