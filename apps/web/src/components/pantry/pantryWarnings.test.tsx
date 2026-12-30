import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, createLocation } from '@/db/operations'
import { writeSubLocationView } from '@/lib/subLocationView'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { elementAt } from '@/test/narrow'
import { DEFAULT_LOCATION_ID } from '@/types'

// The warnings section of the Pantry's notes panel (sub-locations plan PR
// W3, owner review of #763), local mode, through the real Pantry route.
//
// Fixture: My Home ("Not checked" on) holds Milk, never checked. Go bag,
// inside My Home ("Low stock" on), holds Water, low. Car, another top
// location ("Low stock" on), holds Flour, low: it must never show.

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.inventoryLogs.clear(),
  ])
  await db.locations.filter((row) => row.id !== DEFAULT_LOCATION_ID).delete()
  await db.locations.update(DEFAULT_LOCATION_ID, {
    warnNotChecked: true,
    notCheckedDays: 180,
  })
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('e2e-skip-onboarding', 'true')
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  localStorage.clear()
})

const stock = (name: string, locationId: string, packedQuantity: number) =>
  createItem(
    {
      name,
      targetUnit: 'package',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
    },
    locationId,
  )

async function seed() {
  const bag = await createLocation('Go bag', { parentId: DEFAULT_LOCATION_ID })
  await db.locations.update(bag.id, { warnLowStock: true })
  const car = await createLocation('Car')
  await db.locations.update(car.id, { warnLowStock: true })
  await stock('Milk', DEFAULT_LOCATION_ID, 3)
  await stock('Water', bag.id, 1)
  await stock('Flour', car.id, 0)
  // Milk was never checked; Water and Flour were checked now
  await db.itemStocks
    .where('locationId')
    .equals(DEFAULT_LOCATION_ID)
    .modify((row) => {
      delete row.lastCheckedAt
    })
  return { bag, car }
}

async function openNotes() {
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
  const user = userEvent.setup()
  await screen.findByText('Milk', {}, APP_LOAD_WAIT)
  await user.click(screen.getByRole('button', { name: /^Notes/ }))
  return screen.findByRole('region', { name: 'Notes' })
}

describe('the warnings in the Pantry notes panel', APP_TEST_TIMEOUT, () => {
  it('user sees the warnings of My Home and its Go bag, each item a link', async () => {
    // Given the fixture, with the default view (sub-locations included)
    await seed()
    const panel = await openNotes()

    // Then the section names My Home
    const section = within(panel).getByRole('region', {
      name: 'Needs attention at My Home',
    })
    // And "Not checked" lists Milk, a link to its item page
    expect(
      await within(section).findByRole('heading', {
        name: 'Not checked for a while (1)',
      }),
    ).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'Milk' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/items\//),
    )
    // And "Low stock" lists Water, naming the Go bag; never Car's Flour
    expect(
      within(section).getByRole('heading', { name: 'Low stock (1)' }),
    ).toBeInTheDocument()
    expect(
      within(section).getByRole('link', { name: 'Water' }).closest('li'),
    ).toHaveTextContent('Water in Go bag')
    expect(within(section).queryByRole('link', { name: 'Flour' })).toBeNull()
    // And the notes button shows the warning dot and says so in its name
    // (owner review of #763 round 3)
    const button = screen.getByRole('button', { name: /^Notes/ })
    expect(button).toHaveAccessibleName(
      expect.stringMatching(/, needs attention$/),
    )
    expect(within(button).getByTestId('warning-dot')).toBeInTheDocument()
  })

  it('user who chose "My Home only" sees no Go bag item', async () => {
    // Given the person shows the sub-locations' warnings off for My Home
    await seed()
    writeSubLocationView(DEFAULT_LOCATION_ID, {
      includeSubLocationWarnings: false,
    })
    const panel = await openNotes()

    // Then only My Home's own warning shows, with no Low stock section
    const section = within(panel).getByRole('region', {
      name: 'Needs attention at My Home',
    })
    expect(
      await within(section).findByRole('link', { name: 'Milk' }),
    ).toBeInTheDocument()
    expect(within(section).queryByRole('link', { name: 'Water' })).toBeNull()
    expect(
      within(section).queryByRole('heading', { name: /^Low stock/ }),
    ).toBeNull()
  })
  it('user sees no warning dot on the notes button when only another location has a warning', async () => {
    // Given Milk is checked and the Go bag's warnings are off for My Home;
    // only Car (not under My Home) still warns
    await seed()
    await db.itemStocks
      .where('locationId')
      .equals(DEFAULT_LOCATION_ID)
      .modify((row) => {
        row.lastCheckedAt = new Date()
      })
    writeSubLocationView(DEFAULT_LOCATION_ID, {
      includeSubLocationWarnings: false,
    })
    const panel = await openNotes()
    // Then the notes panel lists no warnings
    expect(
      within(panel).queryByRole('region', { name: /^Needs attention/ }),
    ).toBeNull()
    // Car's row in the switcher shows its icon, so the counts have loaded
    const user = userEvent.setup()
    await user.keyboard('{Escape}')
    await user.click(
      elementAt(screen.getAllByRole('button', { name: /switch location/i }), 0),
    )
    expect(
      await within(
        await screen.findByRole('menuitem', { name: /^Car/ }),
      ).findByRole('img', { name: /^Needs attention/ }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    // And the notes button has no dot
    const button = screen.getByRole('button', { name: /^Notes/ })
    expect(button).not.toHaveAccessibleName(/needs attention/)
    expect(within(button).queryByTestId('warning-dot')).toBeNull()
  })
})
