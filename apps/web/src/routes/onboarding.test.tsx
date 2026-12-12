// Onboarding with "Add from template" (catalog templates plan PR T2, task
// T2.3; design 7.3.1). The real route tree, local data (Dexie). The member
// case sets the cloud role through `rolePermissions` (the page keeps
// reading local data).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { asHouseholdMember, resetRole } from '@/test/rolePermissions'
import { DEFAULT_LOCATION_ID } from '@/types'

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

function renderOnboarding() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/onboarding'] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.vendors.clear()
})

afterEach(() => {
  resetRole()
  localStorage.clear()
})

async function pickMilkAndOpenOverview() {
  const user = userEvent.setup()
  await user.click(
    await screen.findByRole(
      'button',
      { name: 'Choose from a template...' },
      APP_LOAD_WAIT,
    ),
  )
  await user.click(screen.getByRole('button', { name: /sample items/i }))
  await user.click(
    await screen.findByRole('checkbox', { name: 'Add Milk' }, APP_LOAD_WAIT),
  )
  await user.click(screen.getByRole('button', { name: 'Back' }))
  return user
}

describe('onboarding with the stock box', () => {
  it(
    'user sees the stock box on by default, naming the location, and gets the item stocked there',
    APP_TEST_TIMEOUT,
    async () => {
      const router = renderOnboarding()
      const user = await pickMilkAndOpenOverview()

      // The box names the active location ("My Home" in a new database)
      const box = await screen.findByRole(
        'checkbox',
        { name: /Also stock them at/ },
        APP_LOAD_WAIT,
      )
      expect(box).toBeChecked()

      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      await waitFor(
        () => expect(router.state.location.pathname).toBe('/'),
        APP_LOAD_WAIT,
      )
      const rows = await db.itemStocks.toArray()
      expect(rows.map((row) => row.locationId)).toEqual([DEFAULT_LOCATION_ID])
    },
  )

  it(
    'user can turn the box off and get the item in the catalog only',
    APP_TEST_TIMEOUT,
    async () => {
      const router = renderOnboarding()
      const user = await pickMilkAndOpenOverview()
      await user.click(
        await screen.findByRole(
          'checkbox',
          { name: /Also stock them at/ },
          APP_LOAD_WAIT,
        ),
      )
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      await waitFor(
        () => expect(router.state.location.pathname).toBe('/'),
        APP_LOAD_WAIT,
      )
      expect(await db.items.count()).toBe(1)
      expect(await db.itemStocks.count()).toBe(0)
    },
  )
})

describe('onboarding for a household member', () => {
  it(
    'household member sees that only an owner or manager can add from the template, and Continue writes nothing',
    APP_TEST_TIMEOUT,
    async () => {
      // Given a cloud household member
      asHouseholdMember()
      const router = renderOnboarding()
      const user = userEvent.setup()

      // Then the template steps are skipped, with the reason
      expect(
        await screen.findByText(
          'Only a household owner or manager can add items from the template.',
          undefined,
          APP_LOAD_WAIT,
        ),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Choose from a template...' }),
      ).not.toBeInTheDocument()

      // When they press Continue
      await user.click(screen.getByRole('button', { name: 'Continue' }))

      // Then onboarding ends and nothing was written
      await waitFor(() => expect(router.state.location.pathname).toBe('/'))
      expect(localStorage.getItem('onboarding-dismissed')).toBe('true')
      expect(await db.items.count()).toBe(0)
      expect(await db.vendors.count()).toBe(0)
    },
  )
})
