// Settings › General › Add from template: the emergency packs (plan PR T4;
// emergency supplies addendum 4.3). The real route tree, local data (Dexie).
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, getLocations } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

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
}

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.vendors.clear()
  await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
  localStorage.setItem('onboarding-dismissed', 'true')
})

afterEach(() => {
  localStorage.clear()
})

describe('Add from template page: emergency packs', () => {
  it(
    'user can add a go bag into a new location, and its stock lands there only',
    APP_TEST_TIMEOUT,
    async () => {
      // Given the household has a flashlight, stocked at My Home
      const flashlight = await createItem(
        { names: { en: 'Flashlight' }, tagIds: [] },
        DEFAULT_LOCATION_ID,
      )
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // The overview is a menu: the packs are in their own view
      const packsRow = await screen.findByRole(
        'button',
        { name: /^Emergency packs/ },
        APP_LOAD_WAIT,
      )
      expect(packsRow).toHaveTextContent('Not used')
      expect(screen.queryByRole('button', { name: 'Go bag' })).toBeNull()

      // When the user opens Emergency packs and starts from the go bag, for 2
      await user.click(packsRow)
      await user.click(await screen.findByRole('button', { name: 'Go bag' }))
      expect(await screen.findByLabelText('Name of the location')).toHaveValue(
        'Go bag',
      )
      const people = screen.getByLabelText('Number of people')
      await user.clear(people)
      await user.type(people, '2')
      await user.click(screen.getByRole('button', { name: 'Next' }))

      // Then the Emergency packs view shows the pack box
      const summary = await screen.findByRole('region', { name: 'Go bag' })
      expect(
        within(summary).getByText('Stocked at a new location, Go bag'),
      ).toBeInTheDocument()

      // Back on the overview, the row names the pack, and there is no stock box
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(
        await screen.findByRole('button', { name: /^Emergency packs/ }),
      ).toHaveTextContent('Go bag, 2 people')
      expect(
        screen.queryByRole('checkbox', { name: /Also stock them at/ }),
      ).toBeNull()

      // The preview names the new location and the water target
      await user.click(screen.getByRole('button', { name: /preview/i }))
      expect(
        await screen.findByTestId('preview-new-location'),
      ).toHaveTextContent('A new location, Go bag, will be created.')
      expect(
        within(screen.getByTestId('preview-pack-targets')).getByText(
          '2,400 mL (4 bottle)',
        ),
      ).toBeInTheDocument()
      expect(await getLocations()).toHaveLength(1)

      // When the user presses Add
      await user.click(screen.getByRole('button', { name: 'Add' }))
      expect(
        await screen.findByRole(
          'heading',
          { name: 'Added from the template' },
          APP_LOAD_WAIT,
        ),
      ).toBeInTheDocument()

      // Then "Go bag" exists, and every new stock row is there
      const bag = (await getLocations()).find((l) => l.name === 'Go bag')
      expect(bag).toBeDefined()
      const homeRows = await db.itemStocks
        .where('locationId')
        .equals(DEFAULT_LOCATION_ID)
        .toArray()
      expect(homeRows.map((row) => row.itemId)).toEqual([flashlight.id])
      const bagRows = await db.itemStocks
        .where('locationId')
        .equals(bag?.id ?? '')
        .toArray()
      expect(bagRows.map((row) => row.itemId)).toContain(flashlight.id)
      expect(bagRows.length).toBeGreaterThan(10)
      expect(screen.getByText(/items stocked at Go bag$/)).toBeInTheDocument()
    },
  )

  it(
    'user can put the home stockpile at the active location by name',
    APP_TEST_TIMEOUT,
    async () => {
      renderAt('/settings/household/template')
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole(
          'button',
          { name: /^Emergency packs/ },
          APP_LOAD_WAIT,
        ),
      )
      await user.click(
        await screen.findByRole('button', { name: 'Home stockpile' }),
      )
      await user.click(await screen.findByRole('button', { name: 'My Home' }))
      await user.click(screen.getByRole('button', { name: 'Next' }))
      const summary = await screen.findByRole('region', {
        name: 'Home stockpile',
      })
      expect(
        within(summary).getByText('Stocked at My Home'),
      ).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await user.click(screen.getByRole('button', { name: /preview/i }))
      expect(await screen.findByText(/Targets at My Home/)).toBeInTheDocument()
      expect(screen.queryByTestId('preview-new-location')).toBeNull()
    },
  )
})
