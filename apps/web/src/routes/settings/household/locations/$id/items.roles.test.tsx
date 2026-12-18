import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, createLocation } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT } from '@/test/appLoad'
import { asLocationRole, resetRole } from '@/test/rolePermissions'
import { DEFAULT_LOCATION_ID } from '@/types'

// The location Items tab by location role (design
// docs/features/locations/2026-12-18-location-items-tab-design.md, section 5,
// *Read-only views by role*). The page reads local data; only
// `usePermissions` answers as in cloud (`test/rolePermissions.ts`). The page
// is My Home (`'local'`), where `asLocationRole` sets the role. The Beach
// Cabin has no role.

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

beforeEach(async () => {
  localStorage.setItem('data-mode', 'local')
  localStorage.setItem('e2e-skip-onboarding', 'true')
  sessionStorage.clear()
  await db.locations.clear()
  const now = new Date()
  await db.locations.put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  })
})

afterEach(async () => {
  cleanup()
  resetRole()
  vi.restoreAllMocks()
  localStorage.clear()
  await db.delete()
  await db.open()
})

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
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

// Milk: stocked at My Home. Rice: stocked only at the cabin.
async function seed() {
  const cabin = await createLocation('Beach Cabin')
  await createItem({ name: 'Milk', tagIds: [] })
  await createItem({ name: 'Rice', tagIds: [] }, cabin.id)
  const rice = (await db.items.toArray()).find((i) => i.name === 'Rice')
  if (rice) {
    await db.itemStocks
      .where('[itemId+locationId]')
      .equals([rice.id, DEFAULT_LOCATION_ID])
      .delete()
  }
  return { cabin }
}

const ITEMS = `/settings/household/locations/${DEFAULT_LOCATION_ID}/items`

describe('location Items tab by role', () => {
  it('location participant cannot untick a saved item, and may add one', async () => {
    // Given a participant of My Home, where Milk is stocked
    asLocationRole('participant')
    await seed()
    renderAt(ITEMS)

    // Then the saved Milk tick is on and disabled, with the note
    const milk = await screen.findByLabelText('Remove Milk', {}, APP_LOAD_WAIT)
    expect(milk).toBeChecked()
    expect(milk).toBeDisabled()
    expect(
      screen.getByText(
        'Only an organizer of My Home can remove an item from it.',
      ),
    ).toBeInTheDocument()

    // And Rice can be ticked, and unticked again (their own tick)
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Add Rice'))
    expect(screen.getByLabelText('Remove Rice')).toBeEnabled()
    expect(
      within(screen.getByRole('main')).getByRole('button', { name: 'Save' }),
    ).toBeEnabled()
  })

  it('location viewer sees the ticks disabled and no Save', async () => {
    asLocationRole('viewer')
    await seed()
    renderAt(ITEMS)

    const milk = await screen.findByLabelText('Remove Milk', {}, APP_LOAD_WAIT)
    expect(milk).toBeChecked()
    expect(milk).toBeDisabled()
    expect(screen.getByLabelText('Add Rice')).toBeDisabled()
    expect(
      screen.getByText(
        'Only a participant or organizer of My Home can change its items.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Select all shown')).toBeNull()
    expect(
      within(screen.getByRole('main')).queryByRole('button', { name: 'Save' }),
    ).toBeNull()
  })

  it('household manager with no role at a location gets no Items tab', async () => {
    // Given a household manager with no role at the cabin
    asLocationRole('organizer')
    const { cabin } = await seed()

    // When they open the cabin's Items URL
    const router = renderAt(`/settings/household/locations/${cabin.id}/items`)

    // Then they land on the Info tab, and the page has no tabs row
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/locations/${cabin.id}`,
      ),
    )
    expect(
      screen.queryByRole('navigation', { name: 'Location sections' }),
    ).toBeNull()
  })

  it('location organizer can untick a saved item', async () => {
    asLocationRole('organizer')
    await seed()
    renderAt(ITEMS)
    const milk = await screen.findByLabelText('Remove Milk', {}, APP_LOAD_WAIT)
    expect(milk).toBeEnabled()
    expect(
      screen.getByRole('navigation', { name: 'Location sections' }),
    ).toBeInTheDocument()
  })
})
