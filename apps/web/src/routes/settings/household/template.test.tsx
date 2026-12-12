// Settings › General › Add from template (catalog templates plan PR T2,
// task T2.2). The real route tree, local data (Dexie). The member cases set
// the cloud role through `rolePermissions`.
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
import { createItem, createVendor, getVendors } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import {
  asHouseholdManager,
  asHouseholdMember,
  resetRole,
} from '@/test/rolePermissions'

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
  // Something in the catalog, so the onboarding redirect stays away
  localStorage.setItem('onboarding-dismissed', 'true')
})

afterEach(() => {
  resetRole()
  localStorage.clear()
})

describe('Add from template page', () => {
  it(
    'user can give the template links to an existing store with none, and add an item to the catalog only',
    APP_TEST_TIMEOUT,
    async () => {
      // Given the household's own "PX Mart" with no links, and Milk
      const px = await createVendor({ names: { en: 'PX Mart' } })
      await createItem({ names: { en: 'Milk' }, tagIds: [] }, 'local', {
        catalogOnly: true,
      })
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // The stock box is off by default (owner answer Q5)
      expect(
        await screen.findByRole(
          'checkbox',
          { name: /Also stock them at/ },
          APP_LOAD_WAIT,
        ),
      ).not.toBeChecked()

      // PX Mart starts ticked: the household has it
      await user.click(screen.getByRole('button', { name: /sample vendors/i }))
      expect(
        await screen.findByRole('checkbox', { name: 'Remove PX Mart' }),
      ).toBeChecked()
      await user.click(screen.getByRole('button', { name: 'Back' }))

      // Milk shows "Already added" and cannot be picked; rice can
      await user.click(screen.getByRole('button', { name: /sample items/i }))
      expect(
        await screen.findByRole('checkbox', { name: 'Add Milk' }),
      ).toBeDisabled()
      await user.click(screen.getByRole('checkbox', { name: 'Add Rice' }))
      await user.click(screen.getByRole('button', { name: 'Back' }))

      // The preview says PX Mart gets the template links, and nothing is
      // stocked
      await user.click(screen.getByRole('button', { name: /preview/i }))
      const links = await screen.findByTestId('preview-vendor-links')
      expect(within(links).getByText('PX Mart')).toBeInTheDocument()
      expect(screen.getByText(/No item will be stocked/)).toBeInTheDocument()
      expect(await db.items.count()).toBe(1)

      // When the user presses Add
      await user.click(screen.getByRole('button', { name: 'Add' }))

      // Then the summary shows, PX Mart has the links, rice has no stock
      expect(
        await screen.findByRole(
          'heading',
          { name: 'Added from the template' },
          APP_LOAD_WAIT,
        ),
      ).toBeInTheDocument()
      const stored = (await getVendors()).find((v) => v.id === px.id)
      expect(stored?.links?.length).toBeGreaterThan(0)
      expect(await db.items.count()).toBe(2)
      expect(await db.itemStocks.count()).toBe(0)
      await waitFor(async () => expect(await db.vendors.count()).toBe(1))
    },
  )

  it(
    'household member sees that only an owner or manager can add from the template',
    APP_TEST_TIMEOUT,
    async () => {
      asHouseholdMember()
      renderAt('/settings/household/template')
      expect(
        await screen.findByText(
          'Only a household owner or manager can add items from the template.',
          undefined,
          APP_LOAD_WAIT,
        ),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /preview/i }),
      ).not.toBeInTheDocument()
    },
  )
})

describe('the Add from template card on General', () => {
  it('household manager sees the card', APP_TEST_TIMEOUT, async () => {
    asHouseholdManager()
    renderAt('/settings/household')
    expect(
      await screen.findByRole(
        'link',
        { name: 'Add from template' },
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
  })

  it('household member does not see the card', APP_TEST_TIMEOUT, async () => {
    asHouseholdMember()
    renderAt('/settings/household')
    expect(
      await screen.findByText('Download my data', undefined, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Add from template' }),
    ).not.toBeInTheDocument()
  })
})
