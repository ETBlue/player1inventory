// Add from template and item nutrients (owner change of 2026-12-17): a
// picked template item gets its nutrients with it; an item the household
// has gets them only through "Add nutrients". The real route tree, local
// data (Dexie).
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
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

const rows = async () =>
  (await db.itemNutrients.toArray())
    .map((r) => [r.nutrientRef, r.level, r.amount])
    .sort()

const RICE_ROWS = [
  ['b:dietary-fibre', 'contains', 3.6],
  ['b:protein', 'contains', 7.54],
]

describe('Add from template: item nutrients', () => {
  it(
    'user picks Brown Rice, and it gets its template nutrients with it',
    APP_TEST_TIMEOUT,
    async () => {
      // Given an empty catalog but Milk (so no onboarding)
      await createItem({ names: { en: 'Milk' }, tagIds: [] }, 'local', {
        catalogOnly: true,
      })
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // When the user picks Brown Rice and adds it
      await user.click(
        await screen.findByRole(
          'button',
          { name: /^\d+ items/i },
          APP_LOAD_WAIT,
        ),
      )
      await user.click(
        await screen.findByRole('checkbox', { name: 'Add Brown Rice' }),
      )
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await user.click(screen.getByRole('button', { name: /preview/i }))
      await user.click(await screen.findByRole('button', { name: 'Add' }))
      await screen.findByRole(
        'heading',
        { name: 'Added from the template' },
        APP_LOAD_WAIT,
      )

      // Then the new item has the template nutrients, as a whole
      await waitFor(async () => expect(await rows()).toEqual(RICE_ROWS))
      const rice = (await db.items.toArray()).find(
        (item) => item.names?.en === 'Brown Rice',
      )
      expect(
        new Set((await db.itemNutrients.toArray()).map((r) => r.itemId)),
      ).toEqual(new Set([rice?.id]))
    },
  )

  it(
    'user sees the items that can get nutrients; nothing is written until Add nutrients',
    APP_TEST_TIMEOUT,
    async () => {
      // Given the household's Brown Rice with no nutrient, and Hand Soap
      const rice = await createItem(
        { names: { en: 'Brown Rice' }, tagIds: [] },
        'local',
        { catalogOnly: true },
      )
      await createItem({ names: { en: 'Hand Soap' }, tagIds: [] }, 'local', {
        catalogOnly: true,
      })
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // The overview row counts them; the section is in the Nutrients view
      const row = await screen.findByRole(
        'button',
        { name: /^Nutrients/ },
        APP_LOAD_WAIT,
      )
      expect(row).toHaveTextContent('1 item can get nutrients')
      await user.click(row)

      // The section lists Brown Rice only
      const section = await screen.findByRole(
        'region',
        { name: 'Nutrients for items you have' },
        APP_LOAD_WAIT,
      )
      expect(within(section).getByText('Brown Rice')).toBeInTheDocument()
      expect(within(section).queryByText('Hand Soap')).toBeNull()
      // Nothing is written before the press
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(await db.itemNutrients.count()).toBe(0)

      // When the user presses Add nutrients
      await user.click(
        within(section).getByRole('button', { name: 'Add nutrients' }),
      )

      // Then Brown Rice has its template nutrients, and the section goes
      await waitFor(async () => expect(await rows()).toEqual(RICE_ROWS))
      expect(
        (await db.itemNutrients.toArray()).every((r) => r.itemId === rice.id),
      ).toBe(true)
      await waitFor(() =>
        expect(
          screen.queryByRole('region', {
            name: 'Nutrients for items you have',
          }),
        ).toBeNull(),
      )
    },
  )
})
