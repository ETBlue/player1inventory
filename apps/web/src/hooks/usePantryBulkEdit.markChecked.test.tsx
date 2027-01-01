import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, getItemStock } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// Mark as checked (sub-locations plan PR W3, task W3.2; design N10), local
// mode, through the real Pantry list route. The roles of cloud mode are in
// `usePantryBulkEdit.markChecked.roles.test.tsx`.

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([db.items.clear(), db.itemStocks.clear()])
  await db.locations.update(DEFAULT_LOCATION_ID, {
    warnNotChecked: false,
    notCheckedDays: 180,
  })
  sessionStorage.clear()
  localStorage.setItem('e2e-skip-onboarding', 'true')
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  localStorage.removeItem('e2e-skip-onboarding')
})

function renderPantry() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

const makeItem = (name: string) =>
  createItem(
    {
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
    },
    DEFAULT_LOCATION_ID,
  )

/** Milk and Bread, never checked; the Pantry open, Select mode on, Milk picked */
async function pickMilk() {
  const milk = await makeItem('Milk')
  const bread = await makeItem('Bread')
  await db.itemStocks.toCollection().modify((row) => {
    delete row.lastCheckedAt
  })
  const user = userEvent.setup()
  renderPantry()
  await user.click(
    await screen.findByRole('button', { name: 'Select' }, APP_LOAD_WAIT),
  )
  await user.click(screen.getByText('Milk'))
  return { user, milk, bread }
}

describe('Mark as checked in the Pantry', APP_TEST_TIMEOUT, () => {
  it('user can mark the picked items as checked when "Not checked" is on', async () => {
    // Given My Home with the "Not checked" warning on
    await db.locations.update(DEFAULT_LOCATION_ID, { warnNotChecked: true })
    const { user, milk, bread } = await pickMilk()

    // When the user marks the picked item as checked
    await user.click(
      await screen.findByRole('button', { name: 'Mark as checked' }),
    )

    // Then Milk's row is checked, Bread's is not, and Select mode ends
    await waitFor(async () =>
      expect(
        (await getItemStock(milk.id, DEFAULT_LOCATION_ID))?.lastCheckedAt,
      ).toBeInstanceOf(Date),
    )
    expect(
      (await getItemStock(bread.id, DEFAULT_LOCATION_ID))?.lastCheckedAt,
    ).toBeUndefined()
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'Selected items' }),
      ).toBeNull(),
    )
  })

  it('user sees no Mark as checked when the warning is off', async () => {
    // Given My Home with the "Not checked" warning off
    await pickMilk()

    // Then the bar shows Edit but no Mark as checked
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Mark as checked' }),
    ).not.toBeInTheDocument()
  })
})
