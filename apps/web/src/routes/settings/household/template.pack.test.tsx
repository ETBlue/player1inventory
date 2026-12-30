// Settings › General › Add from template: the emergency packs (plan PR T4;
// emergency supplies addendum 4.3). The real route tree, local data (Dexie).
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, createLocation, getLocations } from '@/db/operations'
import { packItems } from '@/lib/emergencyPack'
import { loadTemplate } from '@/lib/templateLoader'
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

      // Back on the overview, the row names the pack, its people and its
      // ticked rows; the stock box stays for the Items view picks, off
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(
        await screen.findByRole('button', { name: /^Emergency packs/ }),
      ).toHaveTextContent(/Go bag, 2 people, \d+ items/)
      expect(
        screen.getByRole('checkbox', { name: /Also stock them at/ }),
      ).not.toBeChecked()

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

  it(
    'user sees the preview count only the rows the writer adds, at a reused location that is not the active one',
    APP_TEST_TIMEOUT,
    async () => {
      // Given a location "Go bag" (not the active one) that already stocks
      // the household's flashlight; the active location is My Home
      const bag = await createLocation('Go bag')
      await createItem({ names: { en: 'Flashlight' }, tagIds: [] }, bag.id)
      const template = await loadTemplate()
      const rows = packItems(template.templateItems, {
        pack: 'go-bag',
        care: [],
      })
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // When the user starts the go bag: it reuses "Go bag" by name
      await user.click(
        await screen.findByRole(
          'button',
          { name: /^Emergency packs/ },
          APP_LOAD_WAIT,
        ),
      )
      await user.click(await screen.findByRole('button', { name: 'Go bag' }))
      await user.click(screen.getByRole('button', { name: 'Next' }))
      await screen.findByText('Stocked at Go bag')
      await user.click(screen.getByRole('button', { name: 'Back' }))
      const preview = await screen.findByRole('button', { name: /preview/i })
      await waitFor(() => expect(preview).toBeEnabled())
      await user.click(preview)

      // Then the pack line counts every row but the flashlight, which is
      // stocked there already, and no line says the flashlight is added
      expect(await screen.findByTestId('preview-pack-stock')).toHaveTextContent(
        `${rows.length - 1} items will be stocked at Go bag, with nothing on hand.`,
      )
      expect(
        screen.queryByText(/the household has will be stocked at Go bag too/),
      ).toBeNull()
    },
  )

  it(
    'user can untick a pack row and add a normal pick: each goes to its own place',
    APP_TEST_TIMEOUT,
    async () => {
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // Given the go bag with the whistle unticked
      await user.click(
        await screen.findByRole(
          'button',
          { name: /^Emergency packs/ },
          APP_LOAD_WAIT,
        ),
      )
      await user.click(await screen.findByRole('button', { name: 'Go bag' }))
      await user.click(screen.getByRole('button', { name: 'Next' }))
      await user.click(
        await screen.findByRole('button', { name: /Items in the pack/ }),
      )
      await user.click(
        await screen.findByRole('checkbox', { name: 'Remove Whistle' }),
      )
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(
        await screen.findByRole('button', { name: /Items in the pack/ }),
      ).toHaveTextContent(/^Items in the pack\d+ of \d+ items$/)
      await user.click(screen.getByRole('button', { name: 'Back' }))

      // And rice picked in Items, with the stock box on (My Home)
      await user.click(
        await screen.findByRole('button', { name: /^\d+ items/ }),
      )
      await user.click(
        await screen.findByRole('checkbox', { name: 'Add Rice' }),
      )
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await user.click(
        await screen.findByRole('checkbox', { name: /Also stock them at/ }),
      )

      // When the user adds
      await user.click(screen.getByRole('button', { name: /preview/i }))
      await user.click(await screen.findByRole('button', { name: 'Add' }))
      await screen.findByRole(
        'heading',
        { name: 'Added from the template' },
        APP_LOAD_WAIT,
      )

      // Then rice is at My Home only, the whistle is not stocked anywhere
      // (and not even made), and the water is at the go bag only
      const bag = (await getLocations()).find((l) => l.name === 'Go bag')
      expect(bag).toBeDefined()
      const items = await db.items.toArray()
      const idOf = (en: string) => items.find((i) => i.names?.en === en)?.id
      const placesOf = async (en: string) =>
        (await db.itemStocks.toArray())
          .filter((row) => row.itemId === idOf(en))
          .map((row) => row.locationId)
      expect(await placesOf('Rice')).toEqual([DEFAULT_LOCATION_ID])
      expect(idOf('Whistle')).toBeUndefined()
      expect(await placesOf('Bottled Water (Small)')).toEqual([bag?.id])
    },
  )

  it(
    'user can add a go bag as a new sub-location of Car, and it gets the warnings',
    APP_TEST_TIMEOUT,
    async () => {
      // Given a location "Car" next to My Home (local mode: always allowed)
      const car = await createLocation('Car')
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // When the user starts the go bag and picks "A new sub-location"
      await user.click(
        await screen.findByRole(
          'button',
          { name: /^Emergency packs/ },
          APP_LOAD_WAIT,
        ),
      )
      await user.click(await screen.findByRole('button', { name: 'Go bag' }))
      await user.click(
        await screen.findByRole('button', { name: 'A new sub-location' }),
      )
      // The parent starts at the active location, My Home; the user picks Car
      const parent = screen.getByRole('combobox', { name: 'Parent location' })
      expect(parent).toHaveTextContent('My Home')
      await user.click(parent)
      await user.click(await screen.findByRole('option', { name: /^Car/ }))
      await user.click(screen.getByRole('button', { name: 'Next' }))

      // Then the pack box names the sub-location and its parent
      const summary = await screen.findByRole('region', { name: 'Go bag' })
      expect(
        within(summary).getByText(
          'Stocked at a new sub-location, Go bag, inside Car',
        ),
      ).toBeInTheDocument()

      // And the preview says so, and that the warnings go on
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await user.click(screen.getByRole('button', { name: /preview/i }))
      expect(
        await screen.findByTestId('preview-new-location'),
      ).toHaveTextContent(
        'A new sub-location, Go bag, will be created inside Car.',
      )
      expect(
        screen.getByTestId('preview-new-location-warnings'),
      ).toBeInTheDocument()

      // When the user presses Add
      await user.click(screen.getByRole('button', { name: 'Add' }))
      await screen.findByRole(
        'heading',
        { name: 'Added from the template' },
        APP_LOAD_WAIT,
      )

      // Then "Go bag" is inside Car, its three switches are on with 180
      // days, and the pack stock is at the go bag, none at Car
      const bag = (await getLocations()).find((l) => l.name === 'Go bag')
      expect(bag).toMatchObject({
        parentId: car.id,
        warnExpiring: true,
        warnNotChecked: true,
        notCheckedDays: 180,
        warnLowStock: true,
      })
      expect(
        await db.itemStocks
          .where('locationId')
          .equals(bag?.id ?? '')
          .count(),
      ).toBeGreaterThan(10)
      expect(
        await db.itemStocks.where('locationId').equals(car.id).count(),
      ).toBe(0)
    },
  )
})
