import { getApolloContext } from '@apollo/client/react'
import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useContext } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  BootstrapCartsDocument,
  GetLocationsDocument,
} from '@/generated/graphql'
import { cartIdFor, DEFAULT_LOCATION_ID } from '@/types'
import {
  ACTIVE_LOCATION_STORAGE_KEY,
  ActiveLocationProvider,
  activeLocationStorageKey,
  type LocationSwitchBlocker,
  useActiveLocation,
  useLocationSwitchBlocker,
} from './useActiveLocation'
import * as dataModeHooks from './useDataMode'

// Restore the REAL generated Apollo hooks for this file. `src/test/setup.ts`
// stubs every one of them (all other tests run in local mode), but the cloud
// cases below must drive the provider from a real `GetLocations` response:
// a hand-stubbed `useGetLocationsQuery` would keep returning whatever shape the
// stub happened to hold, so "the stale id is corrected to the first cloud location"
// could pass without the provider ever consulting a real list.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())

vi.mock('./useDataMode', () => ({ useDataMode: vi.fn() }))

function mockMode(mode: 'local' | 'cloud') {
  vi.mocked(dataModeHooks.useDataMode).mockReturnValue({
    mode,
    setMode: vi.fn(),
  })
}

// Cloud ids are server-generated cuids, NOT the local sentinel `'local'`.
//
// A household has no default location (households task 3.12), and cloud rows
// carry no `isDefault`. The cloud fallback is the FIRST location, which the
// server returns by `order`. TWO locations, so "the first" and "the last"
// differ: with one location a fallback that picked any row would pass.
const CLOUD_FIRST_ID = 'clw3k1q2a0000s9f8h7g6d5e4'
const CLOUD_SECOND_ID = 'clw3k1q2b0001s9f8h7g6d5e5'

const cloudLocation = (id: string, name: string, order: number) => ({
  __typename: 'Location' as const,
  id,
  name,
  order,
  createdAt: '2026-08-01T10:00:00.000Z',
  updatedAt: '2026-08-02T11:00:00.000Z',
  // `GetLocations` selects the caller's role (households H5 task F.1).
  myRole: 'organizer' as const,
  dataUpdatedAt: null,
  lastVisitedAt: null,
  parentId: null,
  topLocationId: id,
  warnExpiring: false,
  warnNotChecked: false,
  notCheckedDays: 180,
  warnLowStock: false,
})

const CLOUD_LOCATIONS = [
  cloudLocation(CLOUD_FIRST_ID, 'Cloud Warehouse', 0),
  cloudLocation(CLOUD_SECOND_ID, 'Cloud Office', 1),
]

const getLocationsMock = {
  request: { query: GetLocationsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { locations: CLOUD_LOCATIONS } },
}

const emptyLocationsMock = {
  request: { query: GetLocationsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { locations: [] } },
}

function clearStoredActiveLocationIds() {
  localStorage.removeItem(ACTIVE_LOCATION_STORAGE_KEY)
  localStorage.removeItem(activeLocationStorageKey('local'))
  localStorage.removeItem(activeLocationStorageKey('cloud'))
}

function Consumer({
  switchTo,
  switchBackTo,
}: {
  switchTo: string
  switchBackTo?: string | undefined
}) {
  const { activeLocationId, setActiveLocationId, activeLocation } =
    useActiveLocation()
  // The real client from MockedProvider. `useApolloClient` is a stub in
  // src/test/setup.ts, so it cannot refetch.
  const client = useContext(getApolloContext()).client
  return (
    <div>
      <span data-testid="active-location-id">{activeLocationId}</span>
      <span data-testid="active-location-name">
        {activeLocation?.name ?? '—'}
      </span>
      <button type="button" onClick={() => setActiveLocationId(switchTo)}>
        switch
      </button>
      <button
        type="button"
        onClick={() => client?.refetchQueries({ include: 'active' })}
      >
        refetch
      </button>
      {switchBackTo && (
        <button type="button" onClick={() => setActiveLocationId(switchBackTo)}>
          switch back
        </button>
      )}
    </div>
  )
}

function renderProvider(
  mocks: MockedProviderProps['mocks'] = [],
  switchTo = 'loc-2',
  switchBackTo?: string,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  // A FRESH element every time: re-rendering the identical element object lets
  // React bail out of the subtree, so the provider would never see the newly
  // mocked data mode unless some other update happened to re-render it anyway.
  const ui = () => (
    <MockedProvider mocks={mocks} mockLinkDefaultOptions={{ delay: 0 }}>
      <QueryClientProvider client={queryClient}>
        <ActiveLocationProvider>
          <Consumer switchTo={switchTo} switchBackTo={switchBackTo} />
        </ActiveLocationProvider>
      </QueryClientProvider>
    </MockedProvider>
  )
  const utils = render(ui())
  // Re-renders the same tree in place, so the provider keeps its state and only
  // the (mocked) data mode changes underneath it.
  return { ...utils, rerenderSameTree: () => utils.rerender(ui()) }
}

async function seedLocalLocations() {
  await db.locations.clear()
  const now = new Date()
  await db.locations.bulkPut([
    {
      id: DEFAULT_LOCATION_ID,
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'loc-garage',
      name: 'Garage',
      order: 1,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    },
  ])
}

function activeId() {
  return screen.getByTestId('active-location-id').textContent
}

describe('ActiveLocationProvider — cart bootstrap effect', () => {
  beforeEach(async () => {
    mockMode('local')
    clearStoredActiveLocationIds()
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.locations.clear()
    // The default location row is normally seeded by Dexie's `populate` hook
    // on first open; re-add it here since we just cleared the table (the
    // provider's stale-id fallback effect resets to the default location
    // whenever the active id doesn't match a known location).
    await db.locations.put({
      id: DEFAULT_LOCATION_ID,
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: new Date(),
      // `Location.updatedAt` is required, and `db/index.ts:69` stamps it on the
      // row the `populate` hook really seeds.
      updatedAt: new Date(),
    })
  })

  afterEach(() => {
    clearStoredActiveLocationIds()
  })

  it('user opens the app — no-vendor and per-vendor carts are bootstrapped for the active location', async () => {
    // Given a vendor exists but no cart rows do yet
    await db.vendors.add({
      id: 'vendor-1',
      name: 'Costco',
      createdAt: new Date(),
    })
    expect(await db.shoppingCarts.toArray()).toHaveLength(0)

    // When the provider mounts (default active location)
    renderProvider()
    await screen.findByTestId('active-location-id')

    // Then the no-vendor cart and the vendor's cart both exist for that location
    await waitFor(async () => {
      const carts = await db.shoppingCarts.toArray()
      const ids = carts.map((c) => c.id)
      expect(ids).toContain(cartIdFor(DEFAULT_LOCATION_ID, null))
      expect(ids).toContain(cartIdFor(DEFAULT_LOCATION_ID, 'vendor-1'))
    })
  })

  it('user switches the active location — carts are bootstrapped for the new location too', async () => {
    // Given a vendor, a second location, and the provider mounted at the default location
    await db.vendors.add({
      id: 'vendor-1',
      name: 'Costco',
      createdAt: new Date(),
    })
    await db.locations.put({
      id: 'loc-2',
      name: 'Cabin',
      order: 1,
      isDefault: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    const user = userEvent.setup()
    renderProvider()
    await waitFor(async () => {
      const ids = (await db.shoppingCarts.toArray()).map((c) => c.id)
      expect(ids).toContain(cartIdFor(DEFAULT_LOCATION_ID, null))
    })

    // When the user switches the active location
    await user.click(screen.getByRole('button', { name: 'switch' }))
    await screen.findByText('loc-2')

    // Then carts are bootstrapped for the new location too
    await waitFor(async () => {
      const ids = (await db.shoppingCarts.toArray()).map((c) => c.id)
      expect(ids).toContain(cartIdFor('loc-2', null))
      expect(ids).toContain(cartIdFor('loc-2', 'vendor-1'))
    })
  })
})

describe('ActiveLocationProvider — cloud cart bootstrap follows the location role (households H5 task F.6)', () => {
  // `bootstrapCarts` creates rows, so the server asks `participant` for it. A
  // location viewer would get FORBIDDEN on every switch. The provider now
  // sends it only where the caller's `myRole` is participant or higher.
  //
  // Three locations: a viewer one (first, so the app falls back to it), a
  // participant one, and a stored id with NO role at all (it is not in the
  // switcher list, which holds only locations with a role).
  const VIEWER_ID = 'clw3k1q2v0000s9f8h7g6d5v1'
  const PARTICIPANT_ID = 'clw3k1q2p0001s9f8h7g6d5p2'
  const NO_ROLE_ID = 'clw3k1q2n0002s9f8h7g6d5n3'

  const roleLocationsMock = {
    request: { query: GetLocationsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        locations: [
          { ...cloudLocation(VIEWER_ID, 'Shed', 0), myRole: 'viewer' as const },
          {
            ...cloudLocation(PARTICIPANT_ID, 'Kitchen', 1),
            myRole: 'participant' as const,
          },
        ],
      },
    },
  }

  function bootstrapMock(
    locationId: string,
    result: () => { data: { bootstrapCarts: never[] } },
  ) {
    return {
      request: { query: BootstrapCartsDocument, variables: { locationId } },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result,
    }
  }

  beforeEach(() => {
    mockMode('cloud')
    clearStoredActiveLocationIds()
  })

  afterEach(() => {
    clearStoredActiveLocationIds()
    vi.restoreAllMocks()
  })

  it('location viewer switching to a location sends no bootstrapCarts, and logs no error', async () => {
    // Given the stored active id names a location with no role, so the app
    // falls back to the first one, where the caller is a viewer
    localStorage.setItem(activeLocationStorageKey('cloud'), NO_ROLE_ID)
    const toViewer = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    const toParticipant = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()

    renderProvider(
      [
        roleLocationsMock,
        bootstrapMock(VIEWER_ID, toViewer),
        bootstrapMock(PARTICIPANT_ID, toParticipant),
      ],
      PARTICIPANT_ID,
    )
    await waitFor(() => expect(activeId()).toBe(VIEWER_ID))

    // When the caller switches to the participant location
    await user.click(screen.getByRole('button', { name: 'switch' }))
    await waitFor(() => expect(activeId()).toBe(PARTICIPANT_ID))

    // Then only the participant location was bootstrapped. The order makes
    // the absence trustworthy: the viewer location came first, so a call for
    // it would have been made before this one.
    await waitFor(() => expect(toParticipant).toHaveBeenCalledTimes(1))
    expect(toViewer).not.toHaveBeenCalled()
    // And nothing went wrong on the way
    expect(errors).not.toHaveBeenCalledWith(
      'cloud bootstrapCarts failed',
      expect.anything(),
    )
  })

  it('location participant who passes through a viewer location gets a second bootstrap on the way back', async () => {
    // Given the app opens at the participant location (one bootstrap)
    localStorage.setItem(activeLocationStorageKey('cloud'), PARTICIPANT_ID)
    const toViewer = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    const toParticipant = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    const user = userEvent.setup()
    renderProvider(
      [
        roleLocationsMock,
        bootstrapMock(VIEWER_ID, toViewer),
        bootstrapMock(PARTICIPANT_ID, toParticipant),
      ],
      VIEWER_ID,
      PARTICIPANT_ID,
    )
    await waitFor(() => expect(toParticipant).toHaveBeenCalledTimes(1))

    // When they switch to the viewer location, and back
    await user.click(screen.getByRole('button', { name: 'switch' }))
    await waitFor(() => expect(activeId()).toBe(VIEWER_ID))
    await user.click(screen.getByRole('button', { name: 'switch back' }))
    await waitFor(() => expect(activeId()).toBe(PARTICIPANT_ID))

    // Then the participant location is bootstrapped again, the same as after
    // any other switch, and the viewer location never is. Before the fix the
    // ref still said "participant location done", so the second call never
    // came: a vendor made at another location meanwhile had no cart here.
    await waitFor(() => expect(toParticipant).toHaveBeenCalledTimes(2))
    expect(toViewer).not.toHaveBeenCalled()
  })

  it('location viewer whose role rises to participant gets the carts bootstrapped then', async () => {
    // Given the caller is a viewer of the only location, and the next read of
    // the list says participant (someone raised the role meanwhile)
    localStorage.setItem(activeLocationStorageKey('cloud'), VIEWER_ID)
    let reads = 0
    const risingMock = {
      request: { query: GetLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => {
        reads++
        return {
          data: {
            locations: [
              {
                ...cloudLocation(VIEWER_ID, 'Shed', 0),
                myRole: (reads === 1 ? 'viewer' : 'participant') as
                  | 'viewer'
                  | 'participant',
              },
            ],
          },
        }
      },
    }
    const toShed = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    const user = userEvent.setup()
    renderProvider([risingMock, bootstrapMock(VIEWER_ID, toShed)])
    await waitFor(() => expect(activeId()).toBe(VIEWER_ID))
    expect(toShed).not.toHaveBeenCalled()

    // When the list is read again
    await user.click(screen.getByRole('button', { name: 'refetch' }))

    // Then the location is bootstrapped, now that the caller may write there
    await waitFor(() => expect(toShed).toHaveBeenCalledTimes(1))
  })

  it('location participant opening the app gets the carts bootstrapped', async () => {
    // The control for the test above: the same list, starting at the
    // participant location
    localStorage.setItem(activeLocationStorageKey('cloud'), PARTICIPANT_ID)
    const toParticipant = vi.fn(() => ({ data: { bootstrapCarts: [] } }))

    renderProvider([
      roleLocationsMock,
      bootstrapMock(PARTICIPANT_ID, toParticipant),
    ])

    await waitFor(() => expect(toParticipant).toHaveBeenCalledTimes(1))
  })
})

describe('ActiveLocationProvider — the active id is validated against the real list', () => {
  beforeEach(async () => {
    clearStoredActiveLocationIds()
    await seedLocalLocations()
  })

  afterEach(() => {
    clearStoredActiveLocationIds()
  })

  it('user signs into cloud carrying the local sentinel — the active location is corrected to the first cloud location', async () => {
    // Given cloud mode holding the LOCAL sentinel 'local' as its active id (the
    // state every existing user lands in on their first cloud session), and a
    // cloud list in which no location has that id
    mockMode('cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), DEFAULT_LOCATION_ID)

    // When the provider mounts and the cloud list loads
    renderProvider([getLocationsMock])

    // Then 'local' is treated as the stale id it is and corrected to the
    // first cloud location — NOT left standing as a permanently "valid"
    // sentinel, which would scope every cloud query to a location that does
    // not exist
    await waitFor(() => expect(activeId()).toBe(CLOUD_FIRST_ID))
    expect(screen.getByTestId('active-location-name')).toHaveTextContent(
      'Cloud Warehouse',
    )
    expect(localStorage.getItem(activeLocationStorageKey('cloud'))).toBe(
      CLOUD_FIRST_ID,
    )
  })

  it('user with a deleted cloud location falls back to the first location in the list', async () => {
    // Given a stored cloud id naming a location that has since been deleted
    mockMode('cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), 'deleted-cloud-loc')

    // When the provider mounts and the cloud list loads
    renderProvider([getLocationsMock])

    // Then it falls back to the FIRST location (the list is by `order`). A
    // household has no default location, so there is no flag to look for.
    // The list has two rows, so "the last row" would give a different id.
    await waitFor(() => expect(activeId()).toBe(CLOUD_FIRST_ID))
    expect(localStorage.getItem(activeLocationStorageKey('cloud'))).toBe(
      CLOUD_FIRST_ID,
    )
  })

  it('user with a deleted local location falls back to the default location, not to the first one', async () => {
    // Given local mode, with the default ("My Home") NOT first in the list.
    // With the default first, `find(isDefault)` and `locations[0]` give the
    // same id and this test could not tell them apart.
    mockMode('local')
    await db.locations.clear()
    const now = new Date()
    await db.locations.bulkPut([
      {
        id: 'loc-garage',
        name: 'Garage',
        order: 0,
        isDefault: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: DEFAULT_LOCATION_ID,
        name: 'My Home',
        order: 1,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      },
    ])
    localStorage.setItem(activeLocationStorageKey('local'), 'deleted-local-loc')

    // When the provider mounts and the local list loads
    renderProvider()

    // Then it falls back to the `isDefault` row, which is second in the list
    await waitFor(() => expect(activeId()).toBe(DEFAULT_LOCATION_ID))
    expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
      DEFAULT_LOCATION_ID,
    )
  })

  it('user whose cloud list comes back empty has the stale active location cleared, and no bootstrapCarts is sent', async () => {
    // Given cloud mode with a stored id, and a list that loads but is empty.
    // Since households H5 task F.7 an empty household is real: its last
    // location was deleted, or a member was added with no location role.
    mockMode('cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), 'ghost')
    const toGhost = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    const toSentinel = vi.fn(() => ({ data: { bootstrapCarts: [] } }))
    renderProvider([
      emptyLocationsMock,
      {
        request: {
          query: BootstrapCartsDocument,
          variables: { locationId: 'ghost' },
        },
        maxUsageCount: Number.POSITIVE_INFINITY,
        result: toGhost,
      },
      {
        request: {
          query: BootstrapCartsDocument,
          variables: { locationId: DEFAULT_LOCATION_ID },
        },
        maxUsageCount: Number.POSITIVE_INFINITY,
        result: toSentinel,
      },
    ])

    // When the empty list resolves
    // Then the stored id is removed, and the active id is the sentinel again,
    // which names no cloud location. A location created later is picked up by
    // the fallback above (the first location).
    await waitFor(() =>
      expect(
        localStorage.getItem(activeLocationStorageKey('cloud')),
      ).toBeNull(),
    )
    expect(activeId()).toBe(DEFAULT_LOCATION_ID)
    expect(screen.getByTestId('active-location-name')).toHaveTextContent('—')
    // And nothing was bootstrapped: there is no location to bootstrap
    expect(toGhost).not.toHaveBeenCalled()
    expect(toSentinel).not.toHaveBeenCalled()
  })

  it('user in local mode whose list is empty keeps the stored id (local mode is unchanged)', async () => {
    // Local mode always has its default location, so an empty local list is
    // not a real state. The rule above is cloud only.
    mockMode('local')
    await db.locations.clear()
    localStorage.setItem(activeLocationStorageKey('local'), 'loc-garage')
    renderProvider()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(activeId()).toBe('loc-garage')
    expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
      'loc-garage',
    )
  })
})

describe('ActiveLocationProvider — the stored id is per data mode', () => {
  beforeEach(async () => {
    clearStoredActiveLocationIds()
    await seedLocalLocations()
  })

  afterEach(() => {
    clearStoredActiveLocationIds()
  })

  it('user switching local → cloud → local comes back to each modes own last location', async () => {
    // Given a last location remembered for each mode, from disjoint id spaces
    localStorage.setItem(activeLocationStorageKey('local'), 'loc-garage')
    localStorage.setItem(activeLocationStorageKey('cloud'), CLOUD_SECOND_ID)
    mockMode('local')
    const { rerenderSameTree } = renderProvider([getLocationsMock])

    // Then local mode opens on the local location
    await waitFor(() => expect(activeId()).toBe('loc-garage'))

    // When the user switches to cloud
    mockMode('cloud')
    rerenderSameTree()

    // Then the cloud location is restored — not carried over from local, and
    // not reset to the first cloud location
    await waitFor(() => expect(activeId()).toBe(CLOUD_SECOND_ID))
    expect(screen.getByTestId('active-location-name')).toHaveTextContent(
      'Cloud Office',
    )

    // When the user switches back
    mockMode('local')
    rerenderSameTree()

    // Then the local location is restored, untouched by the cloud session
    await waitFor(() => expect(activeId()).toBe('loc-garage'))
    expect(localStorage.getItem(activeLocationStorageKey('cloud'))).toBe(
      CLOUD_SECOND_ID,
    )
  })

  it('user switching locations in cloud does not disturb the local slot', async () => {
    // Given cloud mode with a local location already remembered
    localStorage.setItem(activeLocationStorageKey('local'), 'loc-garage')
    mockMode('cloud')
    const user = userEvent.setup()
    renderProvider([getLocationsMock], CLOUD_SECOND_ID)
    await waitFor(() => expect(activeId()).toBe(CLOUD_FIRST_ID))

    // When the user picks the other cloud location
    await user.click(screen.getByRole('button', { name: 'switch' }))

    // Then the write lands in the cloud slot only
    await waitFor(() =>
      expect(localStorage.getItem(activeLocationStorageKey('cloud'))).toBe(
        CLOUD_SECOND_ID,
      ),
    )
    expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
      'loc-garage',
    )
  })

  it('user upgrading with a location stored under the legacy key keeps it', async () => {
    // Given the pre-upgrade state: one bare key, no per-mode slots
    localStorage.setItem(ACTIVE_LOCATION_STORAGE_KEY, 'loc-garage')
    mockMode('local')

    // When the app starts after the upgrade
    renderProvider()

    // Then the user is still in their location, which has moved into the local
    // slot — the legacy key is read once and retired, not consulted forever
    await waitFor(() => expect(activeId()).toBe('loc-garage'))
    await waitFor(() =>
      expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
        'loc-garage',
      ),
    )
    expect(localStorage.getItem(ACTIVE_LOCATION_STORAGE_KEY)).toBeNull()
  })

  it('user upgrading and signing into cloud does not inherit the legacy local id', async () => {
    // Given the same pre-upgrade bare key, but the session is a cloud one
    localStorage.setItem(ACTIVE_LOCATION_STORAGE_KEY, 'loc-garage')
    mockMode('cloud')

    // When the app starts
    renderProvider([getLocationsMock])

    // Then cloud opens on its own first location, and the legacy id is preserved for
    // local mode rather than being spent on a cloud session
    await waitFor(() => expect(activeId()).toBe(CLOUD_FIRST_ID))
    await waitFor(() =>
      expect(localStorage.getItem(activeLocationStorageKey('local'))).toBe(
        'loc-garage',
      ),
    )
  })
})

// The person's own switch asks the registered blockers first (gap G4
// follow-up, owner request 2026-12-13); the app's own fallback never does
describe('ActiveLocationProvider — location switch blockers', () => {
  beforeEach(async () => {
    clearStoredActiveLocationIds()
    await seedLocalLocations()
    mockMode('local')
  })

  afterEach(() => {
    clearStoredActiveLocationIds()
  })

  function renderWithBlocker(blocker: LocationSwitchBlocker) {
    function Blocker() {
      useLocationSwitchBlocker(blocker)
      return null
    }
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    return render(
      <MockedProvider mocks={[]}>
        <QueryClientProvider client={queryClient}>
          <ActiveLocationProvider>
            <Blocker />
            <Consumer switchTo="loc-garage" />
          </ActiveLocationProvider>
        </QueryClientProvider>
      </MockedProvider>,
    )
  }

  it('user switching the location is held by a blocker until it lets the switch go', async () => {
    // Given a blocker that takes every switch over
    let proceed: (() => void) | undefined
    const blocker = vi.fn((p: () => void) => {
      proceed = p
      return true
    })
    renderWithBlocker(blocker)
    await waitFor(() =>
      expect(screen.getByTestId('active-location-name')).toHaveTextContent(
        'My Home',
      ),
    )

    // When the user switches to the Garage
    await userEvent.click(screen.getByRole('button', { name: 'switch' }))

    // Then the blocker was asked, and My Home stays active
    expect(blocker).toHaveBeenCalledTimes(1)
    expect(activeId()).toBe(DEFAULT_LOCATION_ID)

    // When the blocker lets it go (Discard), the Garage is active
    act(() => proceed?.())
    await waitFor(() => expect(activeId()).toBe('loc-garage'))
  })

  it('user switching the location goes at once when the blocker lets it pass', async () => {
    // Given a blocker that takes nothing over
    const blocker = vi.fn(() => false)
    renderWithBlocker(blocker)
    await waitFor(() =>
      expect(screen.getByTestId('active-location-name')).toHaveTextContent(
        'My Home',
      ),
    )

    // When the user switches, it is asked and the switch happens
    await userEvent.click(screen.getByRole('button', { name: 'switch' }))
    expect(blocker).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(activeId()).toBe('loc-garage'))
  })

  it('user whose stored location was deleted is moved to the default without asking the blocker', async () => {
    // Given a stored id that names no location, and a blocker that holds
    localStorage.setItem(activeLocationStorageKey('local'), 'deleted-loc')
    const blocker = vi.fn(() => true)

    // When the provider mounts and the list loads
    renderWithBlocker(blocker)

    // Then the app moves to the default, and no blocker was asked
    await waitFor(() => expect(activeId()).toBe(DEFAULT_LOCATION_ID))
    expect(blocker).not.toHaveBeenCalled()
  })
})
