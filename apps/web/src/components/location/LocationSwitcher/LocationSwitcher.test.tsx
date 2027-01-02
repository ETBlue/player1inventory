import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import {
  ACTIVE_LOCATION_STORAGE_KEY,
  ActiveLocationProvider,
  activeLocationStorageKey,
} from '@/hooks/useActiveLocation'
import { writeSubLocationView } from '@/lib/subLocationView'
import { noopApolloClient } from '@/test/apolloStub'
import { DEFAULT_LOCATION_ID } from '@/types'
import { LocationSwitcher } from './LocationSwitcher'

const now = new Date()

// The active id lives in a PER-MODE slot ('active-location-id:local'), so
// removing the legacy bare key alone no longer isolates one test from the
// previous one's location switch.
function clearStoredActiveLocationIds() {
  localStorage.removeItem(ACTIVE_LOCATION_STORAGE_KEY)
  localStorage.removeItem(activeLocationStorageKey('local'))
  localStorage.removeItem(activeLocationStorageKey('cloud'))
}

async function seedLocations() {
  await db.locations.clear()
  await db.locations.put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  })
  await db.locations.put({
    id: 'loc-office',
    name: 'Office',
    order: 1,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  })
}

function renderSwitcher(props?: {
  variant?: 'compact' | 'full'
  className?: string
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <ActiveLocationProvider>
        <LocationSwitcher {...props} />
      </ActiveLocationProvider>
    ),
  })
  const settingsLocationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings/household/locations',
    component: () => <div>Locations Settings Page</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, settingsLocationsRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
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

describe('LocationSwitcher', () => {
  beforeEach(async () => {
    await seedLocations()
    clearStoredActiveLocationIds()
  })

  it("trigger shows the active location's first letter", async () => {
    // Given no stored active location (defaults to 'local' → "My Home")
    renderSwitcher()

    // Then the trigger shows the uppercase first letter "M"
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('M')
    })
  })

  // In a top bar, inverted means "active" (owner review of #763 round 9):
  // both triggers are outline while the list is closed, inverted while open
  it.each([
    'compact',
    'full',
  ] as const)('user sees the %s trigger inverted only while the list is open', async (variant) => {
    renderSwitcher({ variant })
    const user = userEvent.setup()
    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    // Closed: outline
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveClass('bg-importance-neutral-background')
    expect(trigger).toHaveClass('border-importance-neutral-background')
    // Open: inverted
    await user.click(trigger)
    await screen.findByRole('menuitem', { name: /^My Home/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveClass('bg-importance-neutral-background')
    // Closed again: outline
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(trigger).toHaveAttribute('aria-expanded', 'false'),
    )
    expect(trigger).not.toHaveClass('bg-importance-neutral-background')
  })

  it('defaults to the local location when nothing is stored', async () => {
    // Given no stored active location
    renderSwitcher()

    // Then the trigger aria-label references the default location name
    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: /switch location \(current: My Home\)/i,
        }),
      ).toBeInTheDocument()
    })
  })

  it('selecting a location updates the trigger and persists to localStorage', async () => {
    // Given the switcher is open
    const user = userEvent.setup()
    renderSwitcher()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('M'),
    )
    await user.click(screen.getByRole('button', { name: /switch location/i }))

    // When the user selects "Office"
    await user.click(await screen.findByText('Office'))

    // Then the trigger shows "O" and the choice is persisted
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('O')
    })
    expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
      'loc-office',
    )
  })

  it('falls back to the default when the stored id no longer exists', async () => {
    // Given a stored active id that does not match any location
    localStorage.setItem(activeLocationStorageKey('local'), 'deleted-location')
    renderSwitcher()

    // Then it falls back to the default and re-persists 'local'
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('M')
    })
    await waitFor(() => {
      expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
        DEFAULT_LOCATION_ID,
      )
    })
  })

  it('user can pass a className that merges onto the compact trigger', async () => {
    // Given the compact variant rendered with a responsive utility class
    renderSwitcher({ className: 'lg:hidden' })

    // Then the class lands on the trigger alongside the component's own classes
    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    expect(trigger).toHaveClass('lg:hidden')
    expect(trigger).toHaveClass('flex-shrink-0')
  })

  it('"Manage" navigates to /settings/household/locations', async () => {
    // Given the switcher is open
    const user = userEvent.setup()
    const router = renderSwitcher()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('M'),
    )
    await user.click(screen.getByRole('button', { name: /switch location/i }))

    // When the user clicks "Manage locations"
    await user.click(await screen.findByText(/manage locations/i))

    // Then the router navigates to the locations settings page
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        '/settings/household/locations',
      )
    })
  })
})

describe('LocationSwitcher in local mode — no View only', () => {
  beforeEach(async () => {
    await seedLocations()
    clearStoredActiveLocationIds()
  })

  it('user in local mode sees no View only badge, because every location is organizer there', async () => {
    // A NEGATIVE CONTROL, not evidence about roles. In local mode
    // `usePermissions().roleAt` is hard-coded to `organizer`, so no role
    // change can turn this test red. It goes red only when the switcher
    // badges a location that is NOT a viewer one (measured in task F.4: "badge
    // for every role" made it fail). The role rules are tested in
    // LocationSwitcher.cloud.test.tsx.
    const user = userEvent.setup()
    renderSwitcher({ variant: 'full' })
    const button = await screen.findByRole('button', {
      name: 'Switch location (current: My Home)',
    })
    expect(button).not.toHaveTextContent('View only')

    await user.click(button)
    expect(
      await screen.findByRole('menuitem', { name: 'Office' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('View only')).not.toBeInTheDocument()
  })
})

describe('LocationSwitcher variant="full"', () => {
  beforeEach(async () => {
    await seedLocations()
    clearStoredActiveLocationIds()
  })

  it('user sees the full location name, not the initial', async () => {
    // Given the full (sidebar) variant is rendered
    renderSwitcher({ variant: 'full' })

    // Then the trigger shows the whole name
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('My Home')
    })
  })

  it('renders the location name as stored, with no capitalize class', async () => {
    // Given a location whose stored name is lowercase
    await db.locations.update(DEFAULT_LOCATION_ID, { name: 'my home' })
    renderSwitcher({ variant: 'full' })

    // Then the label keeps the stored casing and carries no capitalize class
    const label = await screen.findByText('my home')
    expect(label.className).not.toMatch(/capitalize/)
  })

  it('user can open the same menu and set the active location', async () => {
    // Given the full variant is open
    const user = userEvent.setup()
    renderSwitcher({ variant: 'full' })
    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    await user.click(trigger)

    // Then the menu lists every location plus the Manage entry
    expect(
      await screen.findByRole('menuitem', { name: 'Office' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: /manage locations/i }),
    ).toBeInTheDocument()

    // When the user selects "Office"
    await user.click(screen.getByRole('menuitem', { name: 'Office' }))

    // Then the trigger shows the new full name and the choice is persisted
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('Office')
    })
    expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
      'loc-office',
    )
  })

  it('user can pass a className that merges onto the full trigger', async () => {
    // Given the full variant rendered with an extra class
    renderSwitcher({ variant: 'full', className: 'mt-4' })

    // Then the class lands on the trigger, which is full-width
    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    expect(trigger).toHaveClass('mt-4')
    expect(trigger).toHaveClass('w-full')
  })
})

// ── Households H7b task M.4: the switcher uses the chosen sort (owner
// decisions O53-A and O54-B) ──
//
// The order is My Home, Office, Attic. By name it is Attic, My Home, Office,
// so a switcher that sorted by `order` only could not pass.
describe('LocationSwitcher — the sort in local mode', () => {
  beforeEach(async () => {
    clearStoredActiveLocationIds()
    localStorage.removeItem('location-sort')
    await seedLocations()
    await db.locations.put({
      id: 'loc-attic',
      name: 'Attic',
      order: 2,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    })
  })

  async function menuNames() {
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', {
        name: 'Switch location (current: My Home)',
      }),
    )
    return (await screen.findAllByRole('menuitem'))
      .map((i) => i.textContent ?? '')
      .filter((t) => ['My Home', 'Office', 'Attic'].includes(t))
  }

  it('user sees the custom order when no sort is stored', async () => {
    renderSwitcher({ variant: 'full' })
    expect(await menuNames()).toEqual(['My Home', 'Office', 'Attic'])
  })

  it('user who chose Name sees the switcher by name', async () => {
    localStorage.setItem('location-sort', 'name')
    renderSwitcher({ variant: 'full' })
    expect(await menuNames()).toEqual(['Attic', 'My Home', 'Office'])
  })

  it('a cloud-only sort stored on the device falls back to Custom', async () => {
    localStorage.setItem('location-sort', 'lastVisited')
    renderSwitcher({ variant: 'full' })
    expect(await menuNames()).toEqual(['My Home', 'Office', 'Attic'])
  })
})

// The warning mark (sub-locations plan PR W3, task W3.4; design 4.7, N14).
// My Home holds Go bag. Go bag has "Not checked" on and holds Flour, which
// nobody checked; My Home's own switches are off. So any mark on My Home
// comes from Go bag, and only with the person's choice.
describe('LocationSwitcher warning mark', () => {
  beforeEach(async () => {
    await seedLocations()
    clearStoredActiveLocationIds()
    localStorage.removeItem('sub-location-view')
    await db.items.clear()
    await db.itemStocks.clear()
    await db.locations.put({
      id: 'loc-bag',
      name: 'Go bag',
      order: 2,
      parentId: DEFAULT_LOCATION_ID,
      warnNotChecked: true,
      notCheckedDays: 180,
      createdAt: now,
      updatedAt: now,
    })
    await createItem({ name: 'Flour', tagIds: [] }, 'loc-bag', {
      counted: false,
    })
  })

  async function openMenu() {
    // Go bag is active, so the My Home branch is open and Go bag shows
    localStorage.setItem(activeLocationStorageKey('local'), 'loc-bag')
    const user = userEvent.setup()
    renderSwitcher()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('G'),
    )
    await user.click(screen.getByRole('button', { name: /switch location/i }))
    return screen.findByRole('menuitem', { name: /^My Home/ })
  }

  it('user sees the warning icon on a parent with the counts of its sub-location', async () => {
    const row = await openMenu()
    const mark = await within(row).findByRole('img', {
      name: 'Needs attention: 1 not checked',
    })
    expect(mark.querySelector('svg.lucide-triangle-alert')).not.toBeNull()
  })

  it('user sees no ! on a parent viewed with "Include sub-locations" off', async () => {
    // Given the person chose "My Home only"
    writeSubLocationView(DEFAULT_LOCATION_ID, { includeSubLocations: false })
    const row = await openMenu()
    // Go bag's own mark shows (the counts have loaded) …
    expect(
      await within(
        screen.getByRole('menuitem', { name: /^Go bag/ }),
      ).findByRole('img', { name: 'Needs attention: 1 not checked' }),
    ).toBeInTheDocument()
    // … and My Home has none
    expect(within(row).queryByRole('img')).not.toBeInTheDocument()
  })
  // The compact button shows a dot, not the icon (owner review of #763
  // round 3). Wait for Go bag's row icon first, so the counts have loaded
  // before any "no dot" check.
  async function renderAt(locationId: string) {
    localStorage.setItem(activeLocationStorageKey('local'), locationId)
    const user = userEvent.setup()
    renderSwitcher()
    const button = await screen.findByRole('button', {
      name: /switch location/i,
    })
    await user.click(button)
    // Open the My Home branch when it is closed, so Go bag shows
    const toggle = await screen.findByRole('menuitem', {
      name: 'Sub-locations of My Home',
    })
    if (toggle.getAttribute('aria-expanded') !== 'true') {
      await user.click(toggle)
    }
    await within(
      await screen.findByRole('menuitem', { name: /^Go bag/ }),
    ).findByRole('img', { name: 'Needs attention: 1 not checked' })
    await user.keyboard('{Escape}')
    return button
  }

  it('user sees the warning dot on the switcher button of a parent with a warning in its sub-location', async () => {
    // Given My Home is active and its view includes Go bag's warnings
    const button = await renderAt(DEFAULT_LOCATION_ID)
    // Then the button shows the dot and says so in its name
    expect(button).toHaveAccessibleName(
      'Switch location (current: My Home), needs attention',
    )
    expect(within(button).getByTestId('warning-dot')).toBeInTheDocument()
    expect(within(button).queryByRole('img')).not.toBeInTheDocument()
  })

  it('user sees no warning dot when the parent is viewed with "Include sub-locations" off', async () => {
    // Given the person chose "My Home only"
    writeSubLocationView(DEFAULT_LOCATION_ID, { includeSubLocations: false })
    const button = await renderAt(DEFAULT_LOCATION_ID)
    // Then the button has no dot and a plain name
    expect(button).toHaveAccessibleName('Switch location (current: My Home)')
    expect(within(button).queryByTestId('warning-dot')).not.toBeInTheDocument()
  })
})
