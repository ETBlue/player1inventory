// The item Info tab's Nutrients section (owner change of 2026-12-17): read
// only, folded, and only when the item has nutrients. The real route tree,
// local data (Dexie).
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { setItemNutrients } from '@/db/referenceOperations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { resetRole } from '@/test/rolePermissions'

vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return router
}

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.vendors.clear()
  await db.itemNutrients.clear()
  // Something in the catalog, so the onboarding redirect stays away
  localStorage.setItem('onboarding-dismissed', 'true')
})

afterEach(() => {
  resetRole()
  localStorage.clear()
})

const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'

describe('the item Info tab: Nutrients', () => {
  it(
    'user sees the nutrients folded on a food item, and opens them read only',
    APP_TEST_TIMEOUT,
    async () => {
      // Given Brown Rice with its current template nutrients (so the start
      // sync, `useTemplateNutrientSync`, changes nothing)
      const rice = await createItem(
        { names: { en: 'Brown Rice' }, tagIds: [] },
        'local',
        { catalogOnly: true },
      )
      await setItemNutrients(rice.id, [
        {
          nutrientRef: 'b:dietary-fibre',
          level: 'contains',
          amount: 3.6,
          unit: 'g',
          basis: '100g',
          links: [{ url: FDC }],
        },
        {
          nutrientRef: 'b:protein',
          level: 'contains',
          amount: 7.54,
          unit: 'g',
          basis: '100g',
          links: [{ url: FDC }],
        },
      ])
      renderAt(`/items/${rice.id}`)
      const user = userEvent.setup()

      // The section is folded
      const toggle = await screen.findByRole(
        'button',
        { name: 'Nutrients (2)' },
        APP_LOAD_WAIT,
      )
      expect(toggle).toHaveAttribute('aria-expanded', 'false')

      // When the user opens it, the nutrient and the effects show, and
      // nothing can be edited
      await user.click(toggle)
      const section = screen.getByRole('region', { name: 'Nutrients' })
      expect(within(section).getByText('3.6 g per 100 g')).toBeVisible()
      expect(
        within(section).getByRole('heading', { name: 'Effects (derived)' }),
      ).toBeVisible()
      expect(
        within(section).queryByRole('button', {
          name: /remove|accept|decline/i,
        }),
      ).toBeNull()
    },
  )

  it(
    'user sees no Nutrients section on an item with no nutrient',
    APP_TEST_TIMEOUT,
    async () => {
      const soap = await createItem(
        { names: { en: 'Hand Soap' }, tagIds: [] },
        'local',
        { catalogOnly: true },
      )
      renderAt(`/items/${soap.id}`)
      // The Info form is there first, so the check is not the loading state
      await screen.findByRole('button', { name: 'Delete' }, APP_LOAD_WAIT)
      expect(screen.queryByRole('button', { name: /^Nutrients/ })).toBeNull()
    },
  )
})
