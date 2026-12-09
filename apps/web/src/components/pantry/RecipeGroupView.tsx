import { Link, useNavigate } from '@tanstack/react-router'
import { ChefHat, Lock, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { NoteMark } from '@/components/notes/NoteMark'
import { GroupByToggle } from '@/components/shared/GroupByToggle'
import { GroupCard } from '@/components/shared/GroupCard'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { Toolbar } from '@/components/shared/Toolbar'
import { ViewToggle } from '@/components/shared/ViewToggle'
import { Button } from '@/components/ui/button'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useNotedTargets, useNotesPanel } from '@/hooks/useNotesPanel'
import {
  type PantryGroupEntry,
  UNSORTED_GROUP_ID,
  usePantryRecipeGroups,
} from '@/hooks/usePantryGroups'
import { useListScrollRestoration } from '@/hooks/useScrollRestoration'
import {
  getGroupPackTotals,
  isEmptyStock,
  isInactive,
  isLowStock,
} from '@/lib/quantityUtils'
import { setPantryView, setStoredGroupBy } from '@/lib/viewPreference'
import { noteTargetOfGroup, type Recipe } from '@/types'

export function RecipeGroupView() {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  const displayName = useDisplayName()
  const navigate = useNavigate()
  const { isLoading, entries, getItems } = usePantryRecipeGroups()
  // The location note (notes design 10.3): the button in the toolbar, the
  // panel under it. A card shows the note mark when its recipe has a note at
  // THIS location (T17), the "none" card too (L3).
  const notes = useNotesPanel([
    {
      target: { kind: 'location' },
      heading: <NoteHeading target={{ kind: 'location' }} />,
    },
  ])
  const hasNote = useNotedTargets()
  const markFor = (groupId: string) =>
    hasNote(noteTargetOfGroup('recipe', groupId)) ? <NoteMark /> : undefined
  // Keeps the list where it was when a recipe view's Back (or the
  // browser Back) brings the person here again. The container mounts only
  // after loading, so the restore waits for `!isLoading`.
  const scrollRef = useListScrollRestoration('pantry-group:recipe', !isLoading)

  const getItemCount = (recipeId: string) => getItems(recipeId).length

  const getOutOfStockCount = (recipeId: string) =>
    getItems(recipeId).filter(isEmptyStock).length

  const getLowStockCount = (recipeId: string) =>
    getItems(recipeId).filter(isLowStock).length

  const getActiveCount = (recipeId: string) =>
    getItems(recipeId).filter((i) => !isInactive(i)).length

  const getPackTotals = (recipeId: string) =>
    getGroupPackTotals(getItems(recipeId))

  // The list order lives in `usePantryRecipeGroups` (`hooks/usePantryGroups.ts`):
  // the ones stocked here first, then the others, each half in the order of
  // the list it reads; the unsorted card at the end of its half. The
  // recipe view's switcher reads the same entries, so the two orders cannot drift.
  const stockedHalf = entries.filter((e) => e.stockedHere)
  const unstockedHalf = entries.filter((e) => !e.stockedHere)

  const renderRecipeCard = (recipe: Recipe) => {
    const totals = getPackTotals(recipe.id)
    return (
      <GroupCard
        key={recipe.id}
        mark={markFor(recipe.id)}
        name={displayName(recipe)}
        icon={<ChefHat className="h-4 w-4 text-foreground-muted" />}
        itemCount={getItemCount(recipe.id)}
        outOfStockCount={getOutOfStockCount(recipe.id)}
        lowStockCount={getLowStockCount(recipe.id)}
        activeCount={getActiveCount(recipe.id)}
        totalPackedQuantity={totals.totalPacked}
        totalTargetInPacks={totals.totalTarget}
        totalRefillInPacks={totals.totalRefill}
        onClick={() =>
          navigate({
            to: '/',
            search: { groupBy: 'recipe', id: recipe.id },
          })
        }
      />
    )
  }

  const renderUnsortedCard = () => {
    const totals = getPackTotals(UNSORTED_GROUP_ID)
    return (
      <GroupCard
        icon={<Lock className="h-4 w-4 text-foreground-muted" />}
        name={t('pantry.group.noRecipe')}
        itemCount={getItemCount(UNSORTED_GROUP_ID)}
        mark={markFor(UNSORTED_GROUP_ID)}
        outOfStockCount={getOutOfStockCount(UNSORTED_GROUP_ID)}
        lowStockCount={getLowStockCount(UNSORTED_GROUP_ID)}
        activeCount={getActiveCount(UNSORTED_GROUP_ID)}
        totalPackedQuantity={totals.totalPacked}
        totalTargetInPacks={totals.totalTarget}
        totalRefillInPacks={totals.totalRefill}
        onClick={() =>
          navigate({
            to: '/',
            search: { groupBy: 'recipe', id: UNSORTED_GROUP_ID },
          })
        }
      />
    )
  }

  // One half of the list: its rows, then the unsorted card when it is in
  // this half (`orderPantryGroups` puts it after the rows of its half)
  const renderHalf = (half: PantryGroupEntry<Recipe>[]) => (
    <>
      {half.flatMap((e) => (e.row ? [renderRecipeCard(e.row)] : []))}
      {half.some((e) => e.row === null) && renderUnsortedCard()}
    </>
  )

  if (isLoading) {
    return (
      <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
        <div>
          <Toolbar>
            <LocationSwitcher className="lg:hidden" />
            <ViewToggle current="group" onChange={() => {}} />
            <GroupByToggle current="recipe" onChange={() => {}} />
            <div className="flex-1" />
            <Button
              size="icon"
              className="lg:w-auto lg:px-3"
              aria-label={t('settings.recipes.manage')}
              disabled
              asChild
            >
              <span>
                <Settings />
                <span className="hidden lg:inline">
                  {t('settings.recipes.manage')}
                </span>
              </span>
            </Button>
          </Toolbar>
        </div>
        <LoadingSpinner />
      </div>
    )
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <div>
        <Toolbar>
          <LocationSwitcher className="lg:hidden" />
          <ViewToggle
            current="group"
            onChange={(view) => {
              if (view === 'list') {
                setPantryView('list')
                navigate({ to: '/', search: {} })
              }
            }}
          />
          <GroupByToggle
            current="recipe"
            onChange={(g) => {
              setStoredGroupBy(g)
              navigate({ to: '/', search: { groupBy: g } })
            }}
          />
          <div className="flex-1" />
          {notes.button}
          <Button
            size="icon"
            variant="neutral-ghost"
            className="lg:w-auto lg:px-3"
            asChild
          >
            <Link
              to="/settings/household/recipes"
              aria-label={t('settings.recipes.manage')}
            >
              <Settings />
              <span className="hidden lg:inline">
                {t('settings.recipes.manage')}
              </span>
            </Link>
          </Button>
        </Toolbar>
        {notes.panel}
      </div>
      <div
        ref={scrollRef}
        data-testid="pantry-group-scroll"
        className="overflow-y-auto flex flex-col gap-px"
      >
        {renderHalf(stockedHalf)}
        {unstockedHalf.length > 0 && (
          <ListSectionDivider>
            {t('common.notStockedHere', {
              count: unstockedHalf.length,
              location: locationName,
            })}
          </ListSectionDivider>
        )}
        {renderHalf(unstockedHalf)}
      </div>
    </div>
  )
}
