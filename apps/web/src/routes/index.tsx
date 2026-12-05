import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { NoLocationsGate } from '@/components/location/NoLocationsGate'
import { PantryListView } from '@/components/pantry/PantryListView'
import { RecipeDetailView } from '@/components/pantry/RecipeDetailView'
import { RecipeGroupView } from '@/components/pantry/RecipeGroupView'
import { ShelfDetailView } from '@/components/pantry/ShelfDetailView'
import { ShelfGroupView } from '@/components/pantry/ShelfGroupView'
import { VendorDetailView } from '@/components/pantry/VendorDetailView'
import { VendorGroupView } from '@/components/pantry/VendorGroupView'
import { getStoredGroupBy, getStoredPantryView } from '@/lib/viewPreference'

export const Route = createFileRoute('/')({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    groupBy?: 'shelf' | 'vendor' | 'recipe'
    id?: string
  } => ({
    ...(search.groupBy
      ? { groupBy: search.groupBy as 'shelf' | 'vendor' | 'recipe' }
      : {}),
    ...(search.id ? { id: search.id as string } : {}),
  }),
  component: PantryRoute,
})

// Households H5 task F.7: with no location, the page is not rendered at all
// (`NoLocationsGate`), so none of its location-scoped reads run.
function PantryRoute() {
  return (
    <NoLocationsGate>
      <PantryView />
    </NoLocationsGate>
  )
}

function PantryView() {
  const { groupBy, id } = Route.useSearch()
  const navigate = useNavigate()

  useEffect(() => {
    if (!groupBy && getStoredPantryView() === 'group') {
      navigate({ to: '/', search: { groupBy: getStoredGroupBy() } })
    }
  }, [groupBy, navigate])

  // Keyed by the id: the title's switcher moves from one shelf, vendor or
  // recipe to another on this same route, and a new id must start clean
  // (Select mode and its picks, open dialogs). Search and filters live in the
  // URL, which the switch replaces without them.
  if (groupBy === 'shelf' && id)
    return <ShelfDetailView key={id} shelfId={id} />
  if (groupBy === 'vendor' && id)
    return <VendorDetailView key={id} vendorId={id} />
  if (groupBy === 'recipe' && id)
    return <RecipeDetailView key={id} recipeId={id} />
  if (groupBy === 'shelf') return <ShelfGroupView />
  if (groupBy === 'vendor') return <VendorGroupView />
  if (groupBy === 'recipe') return <RecipeGroupView />
  return <PantryListView />
}
