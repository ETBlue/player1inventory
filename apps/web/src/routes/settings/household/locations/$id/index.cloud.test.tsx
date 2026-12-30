import { ApolloClient, ApolloLink } from '@apollo/client'
import { ApolloProvider } from '@apollo/client/react'
import { MockLink } from '@apollo/client/testing'
import type { MockedProviderProps } from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  BootstrapCartsDocument,
  DeleteLocationDocument,
  GetHouseholdDocument,
  GetHouseholdLocationsDocument,
  GetLocationsDocument,
  HouseholdMembersDocument,
  type HouseholdRole,
  LeaveLocationDocument,
  LocationPeopleDocument,
  type LocationRole,
  MoveLocationDocument,
  RemoveAllLocationItemsDocument,
  RemoveLocationRoleDocument,
  SetLocationRoleDocument,
  UpdateLocationDocument,
} from '@/generated/graphql'
import { entriesFromUrls } from '@/lib/navigationHistory'
import { saveNavigationHistory } from '@/lib/sessionStorage'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT } from '@/test/appLoad'
import {
  cloudRoleBaseMocks,
  cloudRoleStorySetup,
  ROLE_STORY_LOCATION,
} from '@/test/cloudRoleStory'

// The people page of one location (households H5c, task H.5), in cloud
// mode, on the REAL route tree, with the real generated hooks, the REAL
// `usePermissions` and `MockedProvider` answering. The caller's household
// role reaches the page through `GetHousehold` and their location roles
// through `GetLocations` (`myRole`), the way they do in the app. A page test
// through `permissionsFor` could not tell `canManageLocations` from
// `canEditCatalog` (the H5b G.9 pattern).
//
// The fake server keeps one people list per location. Every fixture has
// people of all three location roles, a second organizer, and a location the
// caller has no role on, so a rule that reads the wrong role shows a control
// where it must not.

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const KITCHEN = ROLE_STORY_LOCATION
const GARAGE = 'loc-garage'
const LOCATION_NAMES: Record<string, string> = {
  [KITCHEN]: 'my Kitchen',
  [GARAGE]: 'Garage',
}

// The household. Ola, Oz, Pia, Vic and Max are household members; Olive is
// the owner, Mona a manager. Max has no location role anywhere.
const HOUSEHOLD: {
  userId: string
  displayName: string
  role: HouseholdRole
}[] = [
  { userId: 'u-olive', displayName: 'Olive', role: 'owner' },
  { userId: 'u-mona', displayName: 'Mona', role: 'manager' },
  { userId: 'u-ola', displayName: 'Ola', role: 'member' },
  { userId: 'u-oz', displayName: 'oz Lin', role: 'member' },
  { userId: 'u-pia', displayName: 'Pia', role: 'member' },
  { userId: 'u-vic', displayName: 'vic', role: 'member' },
  { userId: 'u-max', displayName: 'Max', role: 'member' },
]

interface Server {
  me: string
  /** Location id -> userId -> role. */
  roles: Record<string, Record<string, LocationRole>>
  /** When set, the next `LocationPeople` reads answer this error. */
  peopleFail?: 'DOWN' | undefined
  /** When set, `SetLocationRole` is refused with this code. */
  setFails?: string | undefined
  /** Milliseconds `SetLocationRole` waits before it answers. */
  setDelay?: number | undefined
  /** When set, `HouseholdMembers` answers an error. */
  membersFail?: boolean | undefined
  setCalls: Record<string, unknown>[]
  removeCalls: Record<string, unknown>[]
  leaveCalls: Record<string, unknown>[]
  /** `RemoveAllLocationItems` calls (households H6, task J.7). */
  removeAllCalls: Record<string, unknown>[]
  peopleCalls: number
  /** Names saved by `UpdateLocation`, by location id (2026-12-07). */
  names: Record<string, string>
  /** Descriptions, by location id (notes plan PR 6). */
  descriptions: Record<string, string | null>
  /** `UpdateLocation` calls. */
  updateCalls: Record<string, unknown>[]
  /** When set, `UpdateLocation` is refused with this code. */
  updateFails?: string | undefined
  /**
   * Sub-locations (sub-locations plan PR W1b): id -> name and parent. A
   * bag's people and roles are its top location's.
   */
  bags: Record<string, { name: string; parentId: string }>
  /** `MoveLocation` calls. */
  moveCalls: Record<string, unknown>[]
  /**
   * When set, the next `MoveLocation` is refused with this reason, and
   * `onMoveRefused` runs first (another tab changed the people).
   */
  moveFails?: string | undefined
  onMoveRefused?: (() => void) | undefined
}

/** The top location of `id` (a bag's chain up). */
function topIdOf(id: string): string {
  let current = id
  let bag = server.bags[current]
  while (bag) {
    current = bag.parentId
    bag = server.bags[current]
  }
  return current
}

let server: Server
/** `DeleteLocation` calls (owner review round 4 of #729). */
let deleteCalls: Record<string, unknown>[] = []
/** When set, `DeleteLocation` is refused with this code. */
let deleteFails: string | undefined
let ops: { name: string; variables: Record<string, unknown> }[]

const myHouseholdRole = () =>
  HOUSEHOLD.find((p) => p.userId === server.me)?.role ?? 'member'
const nameOf = (userId: string) =>
  HOUSEHOLD.find((p) => p.userId === userId)?.displayName ?? userId
const RANK: Record<LocationRole, number> = {
  organizer: 0,
  participant: 1,
  viewer: 2,
}

/** Like the server: organizers first, then by name (decision T39). */
function peopleOf(locationId: string) {
  return Object.entries(server.roles[locationId] ?? {})
    .map(([userId, role]) => ({
      __typename: 'LocationPerson' as const,
      userId,
      displayName: nameOf(userId),
      role,
      isMe: userId === server.me,
    }))
    .sort(
      (a, b) =>
        RANK[a.role] - RANK[b.role] || (a.displayName < b.displayName ? -1 : 1),
    )
}

function locationRow(id: string, order: number) {
  const top = topIdOf(id)
  const roles = server.roles[top] ?? {}
  return {
    __typename: 'Location' as const,
    id,
    name: server.names[id] ?? LOCATION_NAMES[id] ?? server.bags[id]?.name ?? id,
    description: server.descriptions[id] ?? null,
    order,
    myRole: roles[server.me] ?? null,
    hasOrganizer: Object.values(roles).includes('organizer'),
    dataUpdatedAt: null,
    lastVisitedAt: null,
    parentId: server.bags[id]?.parentId ?? null,
    topLocationId: top,
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
  }
}

const forbidden = {
  errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
}

const allIds = () => [KITCHEN, GARAGE, ...Object.keys(server.bags)]

function dynamicMocks(): NonNullable<MockedProviderProps['mocks']> {
  return [
    {
      request: { query: GetHouseholdDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => ({
        data: {
          household: {
            __typename: 'Household',
            id: 'household-role-story',
            name: 'The Lin home',
            role: myHouseholdRole(),
            hasOwner: true,
            maxLocationDepth: 4,
            pendingTransfer: null,
          },
        },
      }),
    },
    {
      request: { query: GetLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => ({
        data: {
          locations: allIds()
            .map((id, order) => locationRow(id, order))
            .filter((l) => l.myRole !== null)
            .map(({ hasOrganizer: _, ...l }) => ({
              ...l,
              createdAt: '2026-11-01T00:00:00.000Z',
              updatedAt: '2026-11-01T00:00:00.000Z',
            })),
        },
      }),
    },
    {
      request: { query: GetHouseholdLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => {
        const all = allIds().map((id, order) => locationRow(id, order))
        const manages = myHouseholdRole() !== 'member'
        return {
          data: {
            householdLocations: manages
              ? all
              : all.filter((l) => l.myRole !== null),
          },
        }
      },
    },
    {
      request: {
        query: LocationPeopleDocument,
        variables: () => true,
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: Record<string, unknown>) => {
        server.peopleCalls += 1
        // A bag answers with its top location's people (the server rule)
        const locationId = topIdOf(variables.locationId as string)
        if (server.peopleFail === 'DOWN') {
          return {
            errors: [
              {
                message: 'down',
                extensions: { code: 'INTERNAL_SERVER_ERROR' },
              },
            ],
          }
        }
        const mine = server.roles[locationId]?.[server.me]
        if (!(locationId in server.roles)) return forbidden
        if (myHouseholdRole() === 'member' && !mine) return forbidden
        return { data: { locationPeople: peopleOf(locationId) } }
      },
    },
    {
      request: { query: HouseholdMembersDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () =>
        server.membersFail
          ? {
              errors: [
                {
                  message: 'down',
                  extensions: { code: 'INTERNAL_SERVER_ERROR' },
                },
              ],
            }
          : {
              data: {
                householdMembers: HOUSEHOLD.map((p) => ({
                  __typename: 'HouseholdPerson',
                  ...p,
                  joinedAt: '2026-11-01T00:00:00.000Z',
                  isMe: p.userId === server.me,
                  hasLocationRole: Object.values(server.roles).some(
                    (r) => p.userId in r,
                  ),
                })),
              },
            },
    },
    // The active location's carts (`ActiveLocationProvider`). Not this
    // page's data; answered so the console stays quiet.
    {
      request: { query: BootstrapCartsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: { data: { bootstrapCarts: [] } },
    },
    {
      request: { query: SetLocationRoleDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      delay: () => server.setDelay ?? 0,
      result: (variables: Record<string, unknown>) => {
        server.setCalls.push(variables)
        if (server.setFails)
          return {
            errors: [{ message: 'no', extensions: { code: server.setFails } }],
          }
        const { locationId, userId, role } = variables as {
          locationId: string
          userId: string
          role: LocationRole
        }
        server.roles[locationId] = {
          ...server.roles[locationId],
          [userId]: role,
        }
        return {
          data: {
            setLocationRole: {
              __typename: 'LocationPerson',
              userId,
              displayName: nameOf(userId),
              role,
              isMe: userId === server.me,
            },
          },
        }
      },
    },
    {
      request: { query: RemoveLocationRoleDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      delay: 100,
      result: (variables: Record<string, unknown>) => {
        server.removeCalls.push(variables)
        const { locationId, userId } = variables as {
          locationId: string
          userId: string
        }
        const had = !!server.roles[locationId]?.[userId]
        const next = { ...server.roles[locationId] }
        delete next[userId]
        server.roles[locationId] = next
        return { data: { removeLocationRole: had } }
      },
    },
    {
      request: { query: DeleteLocationDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: Record<string, unknown>) => {
        deleteCalls.push(variables)
        if (deleteFails)
          return {
            errors: [{ message: 'no', extensions: { code: deleteFails } }],
          }
        return { data: { deleteLocation: true } }
      },
    },
    {
      request: { query: MoveLocationDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: Record<string, unknown>) => {
        server.moveCalls.push(variables)
        if (server.moveFails) {
          const reason = server.moveFails
          server.moveFails = undefined
          server.onMoveRefused?.()
          return {
            errors: [
              {
                message: 'changed',
                extensions: { code: 'BAD_USER_INPUT', reason },
              },
            ],
          }
        }
        const { id, parentId } = variables as {
          id: string
          parentId: string | null
        }
        const bag = server.bags[id]
        if (bag && parentId) server.bags[id] = { ...bag, parentId }
        return {
          data: {
            moveLocation: {
              ...locationRow(id, allIds().indexOf(id)),
              createdAt: '2026-11-01T00:00:00.000Z',
              updatedAt: '2026-12-26T00:00:00.000Z',
            },
          },
        }
      },
    },
    {
      request: {
        query: RemoveAllLocationItemsDocument,
        variables: () => true,
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      delay: 100,
      result: (variables: Record<string, unknown>) => {
        server.removeAllCalls.push(variables)
        return { data: { removeAllLocationItems: true } }
      },
    },
    {
      request: { query: UpdateLocationDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: Record<string, unknown>) => {
        server.updateCalls.push(variables)
        if (server.updateFails)
          return {
            errors: [
              { message: 'no', extensions: { code: server.updateFails } },
            ],
          }
        const { id, input } = variables as {
          id: string
          input: { name: string; description?: string | null }
        }
        server.names[id] = input.name
        if ('description' in input)
          server.descriptions[id] = input.description || null
        return {
          data: {
            updateLocation: {
              ...locationRow(id, allIds().indexOf(id)),
              createdAt: '2026-11-01T00:00:00.000Z',
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          },
        }
      },
    },
    {
      request: { query: LeaveLocationDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      delay: 100,
      result: (variables: Record<string, unknown>) => {
        server.leaveCalls.push(variables)
        const { locationId } = variables as { locationId: string }
        const had = !!server.roles[locationId]?.[server.me]
        const next = { ...server.roles[locationId] }
        delete next[server.me]
        server.roles[locationId] = next
        return { data: { leaveLocation: had } }
      },
    },
  ]
}

function renderPage(locationId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/settings/household/locations/${locationId}`],
    }),
    context: { queryClient },
  })
  // The base mocks without GetHousehold and GetLocations: this file answers
  // both itself, from the fake server.
  const base = cloudRoleBaseMocks('member').filter(
    (m) =>
      m.request.query !== GetHouseholdDocument &&
      m.request.query !== GetLocationsDocument,
  )
  // Every operation the page sends, with its variables (Review Focus 4)
  const spy = new ApolloLink((operation, forward) => {
    ops.push({
      name: operation.operationName ?? '',
      variables: operation.variables as Record<string, unknown>,
    })
    return forward(operation)
  })
  const link = ApolloLink.from([
    spy,
    new MockLink([...dynamicMocks(), ...base], {
      defaultOptions: { delay: 0 },
    }),
  ])
  // Our own client, not MockedProvider's, so a test can read every active
  // ACTIVE query again, the way a live LOCATION event does.
  const client = new ApolloClient({ cache: createCache(), link })
  render(
    <ApolloProvider client={client}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return Object.assign(router, { apolloClient: client })
}

async function main() {
  return await screen.findByRole('main')
}

/** The list item of a person, found by their name. */
async function rowOf(name: string) {
  const title = await within(await main()).findByText(name)
  const row = title.closest('li')
  if (!row) throw new Error(`no list row for ${name}`)
  return row as HTMLElement
}

// Kitchen: two organizers (Ola, Oz), a participant (Pia), a viewer (Vic).
// Garage: Pia as participant only, so it has NO organizer.
function standardRoles(): Server['roles'] {
  return {
    [KITCHEN]: {
      'u-ola': 'organizer',
      'u-oz': 'organizer',
      'u-pia': 'participant',
      'u-vic': 'viewer',
    },
    [GARAGE]: { 'u-pia': 'participant' },
  }
}

beforeEach(() => {
  cloudRoleStorySetup()
  ops = []
  server = {
    me: 'u-pia',
    roles: standardRoles(),
    setCalls: [],
    removeCalls: [],
    leaveCalls: [],
    removeAllCalls: [],
    peopleCalls: 0,
    names: {},
    descriptions: {},
    updateCalls: [],
    bags: {},
    moveCalls: [],
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('location people page — who sees what', () => {
  it('user sees the people of a location and their roles', async () => {
    // Given Pia, a participant of the Kitchen
    renderPage(KITCHEN)

    // Then the heading is the location name, as stored
    expect(
      await within(await main()).findByRole('heading', {
        level: 1,
        name: 'my Kitchen',
      }),
    ).toBeInTheDocument()
    // And every person shows with their role, in the server's order
    expect(await rowOf('Ola')).toHaveTextContent('Organizer')
    expect(await rowOf('oz Lin')).toHaveTextContent('Organizer')
    expect(await rowOf('Pia')).toHaveTextContent('Participant')
    expect(await rowOf('Pia')).toHaveTextContent('(you)')
    expect(await rowOf('vic')).toHaveTextContent('Viewer')
    const items = within(await within(await main()).findByRole('list'))
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '')
    expect(
      items.map((t) => t.split(/Organizer|Participant|Viewer|\(you\)/)[0]),
    ).toEqual(['Ola', 'oz Lin', 'Pia', 'vic'])
  })

  it('location participant sees the people and Leave, and no other control', async () => {
    // Given Pia, a participant of the Kitchen and a household member
    renderPage(KITCHEN)
    const page = await main()
    await rowOf('vic')

    // Then they see Leave location
    expect(
      await within(page).findByRole('button', { name: 'Leave location' }),
    ).toBeInTheDocument()
    // And no role picker, no Remove, no Add person and no rename. The
    // parent field is there, but off: only an organizer moves the location
    expect(
      within(page).getByRole('combobox', { name: 'Parent location' }),
    ).toBeDisabled()
    expect(within(page).getAllByRole('combobox')).toHaveLength(1)
    expect(within(page).queryByRole('button', { name: /^Remove / })).toBeNull()
    expect(
      within(page).queryByRole('button', { name: 'Add person' }),
    ).toBeNull()
    expect(within(page).queryByRole('button', { name: /^Rename/ })).toBeNull()
    // And the name is read only, with no Save: only an organizer renames
    expect(
      await within(page).findByRole('textbox', { name: 'Name' }),
    ).toHaveAttribute('readonly')
    expect(within(page).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(within(page).queryByText(/already has a role at/)).toBeNull()
    // And the warning switches show, turned off, with the note (PR W3)
    expect(
      within(page).getByRole('switch', { name: 'Expiring soon' }),
    ).toBeDisabled()
    expect(
      within(page).getByText(
        'Only an organizer of my Kitchen can change the warnings.',
      ),
    ).toBeInTheDocument()
  })

  it('location organizer sees only participant and viewer as choices', async () => {
    // Given Ola, an organizer of the Kitchen and a household member
    server.me = 'u-ola'
    const user = userEvent.setup()
    renderPage(KITCHEN)

    // Then the other organizer's row and their own have no control
    for (const name of ['oz Lin', 'Ola']) {
      const row = await rowOf(name)
      expect(within(row).queryByRole('combobox')).toBeNull()
      expect(within(row).queryByRole('button')).toBeNull()
    }
    // And the viewer's row has Remove
    expect(
      within(await rowOf('vic')).getByRole('button', {
        name: 'Remove vic from my Kitchen',
      }),
    ).toBeInTheDocument()
    // And the participant's picker offers participant and viewer only
    await user.click(
      await within(await rowOf('Pia')).findByRole('combobox', {
        name: 'Location role of Pia',
      }),
    )
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Participant', 'Viewer'])
  })

  it('location organizer can add a member as participant or viewer, never organizer', async () => {
    server.me = 'u-ola'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    await user.click(
      await within(await main()).findByRole('button', { name: 'Add person' }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('combobox', { name: 'Role' }))
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Participant', 'Viewer'])
  })

  it('household owner can give a member the organizer role', async () => {
    // Given Olive, the owner, with no role on the Kitchen
    server.me = 'u-olive'
    const user = userEvent.setup()
    renderPage(KITCHEN)

    // When Olive makes Pia an organizer
    await user.click(
      await within(await rowOf('Pia')).findByRole('combobox', {
        name: 'Location role of Pia',
      }),
    )
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Organizer', 'Participant', 'Viewer'])
    await user.click(screen.getByRole('option', { name: 'Organizer' }))

    // Then exactly that change is sent
    await waitFor(() =>
      expect(server.setCalls).toEqual([
        { locationId: KITCHEN, userId: 'u-pia', role: 'organizer' },
      ]),
    )
    // And the list is read again and shows it
    await waitFor(async () =>
      expect(await rowOf('Pia')).toHaveTextContent('Organizer'),
    )
  })

  it('user sees No organizer, and only an owner or manager reads the action', async () => {
    // Given Pia, the only person on the Garage, which has no organizer
    renderPage(GARAGE)
    const page = await main()
    expect(await within(page).findByText('No organizer')).toBeInTheDocument()
    expect(
      within(page).getByText(
        'Garage has no organizer. Only a household owner or manager can rename it or add people.',
      ),
    ).toBeInTheDocument()
    // And no action sentence for a participant
    expect(
      within(page).queryByText('Give someone the Organizer role.'),
    ).toBeNull()
  })

  it('household manager sees No organizer with the action sentence', async () => {
    server.me = 'u-mona'
    renderPage(GARAGE)
    const page = await main()
    expect(await within(page).findByText('No organizer')).toBeInTheDocument()
    expect(
      await within(page).findByText('Give someone the Organizer role.'),
    ).toBeInTheDocument()
  })

  it('user sees no No organizer on a location that has one', async () => {
    renderPage(KITCHEN)
    await rowOf('vic')
    expect(within(await main()).queryByText('No organizer')).toBeNull()
  })
})

describe('location people page — Add person', () => {
  it('user can open Add person, which lists only members with no role here', async () => {
    // Given the owner on the Kitchen: Olive, Mona and Max have no role there
    server.me = 'u-olive'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    await user.click(
      await within(await main()).findByRole('button', { name: 'Add person' }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('combobox', { name: 'Person' }))
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Olive', 'Mona', 'Max'])
  })

  it('user sees that everyone already has a role, and no Add person', async () => {
    // Given every household member has a role on the Kitchen
    server.me = 'u-olive'
    server.roles[KITCHEN] = Object.fromEntries(
      HOUSEHOLD.map((p) => [p.userId, 'viewer' as LocationRole]),
    )
    server.roles[KITCHEN]['u-ola'] = 'organizer'
    renderPage(KITCHEN)
    const page = await main()
    expect(
      await within(page).findByText(
        'Everyone in this household already has a role at my Kitchen.',
      ),
    ).toBeInTheDocument()
    expect(
      within(page).queryByRole('button', { name: 'Add person' }),
    ).toBeNull()
  })

  it('household owner with No access sees the people and can give themselves a role, and nothing else of the location is read', async () => {
    // Given Olive, the owner, with no role on the Garage
    server.me = 'u-olive'
    const user = userEvent.setup()
    renderPage(GARAGE)

    // Then the people show
    expect(await rowOf('Pia')).toHaveTextContent('Participant')
    // And no request named the Garage except the people read
    const garageOps = () =>
      ops.filter((o) => o.variables.locationId === GARAGE).map((o) => o.name)
    expect(new Set(garageOps())).toEqual(new Set(['LocationPeople']))

    // When Olive adds herself as organizer
    await user.click(
      await within(await main()).findByRole('button', { name: 'Add person' }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('combobox', { name: 'Person' }))
    await user.click(screen.getByRole('option', { name: 'Olive' }))
    await user.click(within(dialog).getByRole('combobox', { name: 'Role' }))
    await user.click(screen.getByRole('option', { name: 'Organizer' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add person' }))

    // Then exactly that write is sent, and Olive now shows on the list
    await waitFor(() =>
      expect(server.setCalls).toEqual([
        { locationId: GARAGE, userId: 'u-olive', role: 'organizer' },
      ]),
    )
    expect(await rowOf('Olive')).toHaveTextContent('Organizer')
    // And the dialog closed
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('a refused role change shows a message', async () => {
    server.me = 'u-olive'
    server.setFails = 'FORBIDDEN'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    await user.click(
      await within(await rowOf('vic')).findByRole('combobox', {
        name: 'Location role of vic',
      }),
    )
    await user.click(screen.getByRole('option', { name: 'Participant' }))
    expect(
      await screen.findByText('Could not save the change. Try again.'),
    ).toBeInTheDocument()
  })
})

describe('location people page — Remove and Leave', () => {
  it('user who confirms Remove sees "Removing…" and the remove is sent once', async () => {
    server.me = 'u-ola'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const row = await rowOf('vic')
    await user.click(
      within(row).getByRole('button', {
        name: 'Remove vic from my Kitchen',
      }),
    )
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent(
      'Remove vic from my Kitchen? They can no longer see its stock, carts or logs.',
    )
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }))

    // Then the row says so and has no Remove to press again
    expect(within(row).getByRole('status')).toHaveTextContent('Removing…')
    expect(
      within(row).queryByRole('button', {
        name: 'Remove vic from my Kitchen',
      }),
    ).toBeNull()
    // And vic leaves the list; one remove was sent
    await waitFor(() =>
      expect(within(screen.getByRole('main')).queryByText('vic')).toBeNull(),
    )
    expect(server.removeCalls).toEqual([
      { locationId: KITCHEN, userId: 'u-vic' },
    ])
    // And no error shows
    expect(
      screen.queryByText('Could not save the change. Try again.'),
    ).toBeNull()
  })

  it('a remove the server answers false (already gone) shows no error', async () => {
    server.me = 'u-ola'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const row = await rowOf('vic')
    // vic is removed in another tab before the confirm
    delete server.roles[KITCHEN]?.['u-vic']
    await user.click(
      within(row).getByRole('button', {
        name: 'Remove vic from my Kitchen',
      }),
    )
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remove',
      }),
    )
    await waitFor(() => expect(server.removeCalls).toHaveLength(1))
    await waitFor(() =>
      expect(within(screen.getByRole('main')).queryByText('vic')).toBeNull(),
    )
    expect(
      screen.queryByText('Could not save the change. Try again.'),
    ).toBeNull()
    expect(screen.queryByText('Could not delete. Please try again.')).toBeNull()
  })

  async function openLeave() {
    const user = userEvent.setup()
    await user.click(
      await within(await main()).findByRole('button', {
        name: 'Leave location',
      }),
    )
    return { user, confirm: await screen.findByRole('alertdialog') }
  }

  it('the only organizer reads the extra warning in the Leave confirm', async () => {
    // Given Ola is the only organizer of the Kitchen
    server.me = 'u-ola'
    delete server.roles[KITCHEN]?.['u-oz']
    renderPage(KITCHEN)
    await rowOf('vic')
    const { confirm } = await openLeave()
    expect(confirm).toHaveTextContent(
      'Leave my Kitchen? You can no longer see its stock, carts or logs.',
    )
    expect(confirm).toHaveTextContent(
      'You are its only organizer. After you leave, only a household owner or manager can rename it or add people.',
    )
  })

  it('another organizer does not read the only-organizer warning', async () => {
    // Given Ola, with Oz as a second organizer
    server.me = 'u-ola'
    renderPage(KITCHEN)
    await rowOf('oz Lin')
    const { confirm } = await openLeave()
    expect(confirm).toHaveTextContent('Leave my Kitchen?')
    expect(confirm).not.toHaveTextContent('You are its only organizer.')
  })

  it('after Leave, a participant lands on the locations list', async () => {
    const router = renderPage(KITCHEN)
    await rowOf('vic')
    const { user, confirm } = await openLeave()
    await user.click(
      within(confirm).getByRole('button', { name: 'Leave location' }),
    )
    // "Leaving…" while it runs, so it cannot be confirmed again
    expect(
      await within(await main()).findByText('Leaving…'),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(
        /^\/settings\/household\/locations\/?$/,
      ),
    )
    expect(server.leaveCalls).toEqual([{ locationId: KITCHEN }])
  })

  it('after Leave, a household owner stays on the page', async () => {
    // Given Olive, the owner, a viewer of the Kitchen
    server.me = 'u-olive'
    server.roles[KITCHEN] = { ...server.roles[KITCHEN], 'u-olive': 'viewer' }
    const router = renderPage(KITCHEN)
    await rowOf('Olive')
    const { user, confirm } = await openLeave()
    await user.click(
      within(confirm).getByRole('button', { name: 'Leave location' }),
    )
    // Then Olive leaves the list, the page stays, and Leave is gone
    await waitFor(() =>
      expect(within(screen.getByRole('main')).queryByText('Olive')).toBeNull(),
    )
    expect(router.state.location.pathname).toBe(
      `/settings/household/locations/${KITCHEN}`,
    )
    await waitFor(() =>
      expect(
        within(screen.getByRole('main')).queryByRole('button', {
          name: 'Leave location',
        }),
      ).toBeNull(),
    )
    expect(server.leaveCalls).toEqual([{ locationId: KITCHEN }])
  })
})

describe('location people page — states', () => {
  it('user sees that they have no access', async () => {
    // Given Max, a household member with no role on the Kitchen
    server.me = 'u-max'
    renderPage(KITCHEN)
    const page = await main()
    expect(
      await within(page).findByText(
        'You do not have access to the location of this page.',
      ),
    ).toBeInTheDocument()
    expect(
      within(page).getByRole('button', { name: 'Back to locations' }),
    ).toBeInTheDocument()
    expect(within(page).queryByRole('list')).toBeNull()
  })

  it('user can retry after a network error', async () => {
    server.peopleFail = 'DOWN'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const page = await main()
    expect(
      await within(page).findByText('Could not load the people. Try again.'),
    ).toBeInTheDocument()
    // Not the no-access text: this is not FORBIDDEN
    expect(
      within(page).queryByText(
        'You do not have access to the location of this page.',
      ),
    ).toBeNull()

    server.peopleFail = undefined
    await user.click(within(page).getByRole('button', { name: 'Retry' }))
    expect(await rowOf('vic')).toHaveTextContent('Viewer')
  })
})

describe('location people page — Back', () => {
  it('user goes Back from a location page to the page they opened it from', async () => {
    // Given the user came to the Kitchen's page from an item's Stock tab. A
    // made-up opener on purpose: with the Locations list as the opener, a
    // plain link to the list would pass too
    saveNavigationHistory(
      entriesFromUrls([
        '/',
        '/items/i1/stock',
        `/settings/household/locations/${KITCHEN}`,
      ]),
    )
    const router = renderPage(KITCHEN)

    // When the user presses Back
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Back to locations' },
        APP_LOAD_WAIT,
      ),
    )

    // Then they are on the item's Stock tab again
    await waitFor(() =>
      expect(router.state.location.href).toBe('/items/i1/stock'),
    )
  })

  it('user who opened a location page from a link goes Back to the Locations list', async () => {
    // Given the user opened the Kitchen's page straight from a link, so the
    // history holds no other page
    const router = renderPage(KITCHEN)

    // When the user presses Back
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Back to locations' },
        APP_LOAD_WAIT,
      ),
    )

    // Then they are on the Locations list (the fallback)
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/settings/household/locations',
      ),
    )
  })
})

describe('location people page — review fixes', () => {
  it('user who loses their role in another tab sees no access, and no old names', async () => {
    // Given Pia, a participant of the Kitchen, looking at its people
    const router = renderPage(KITCHEN)
    await rowOf('vic')

    // When someone removes Pia in another tab, and a live LOCATION event
    // reads every active query again
    delete server.roles[KITCHEN]?.['u-pia']
    // (the read of the people is FORBIDDEN now, so the call rejects)
    await act(async () => {
      await router.apolloClient
        .refetchQueries({ include: 'active' })
        .catch(() => {})
    })

    // Then the page says so, and shows none of the old rows. Apollo keeps the
    // old rows next to the FORBIDDEN, so only `errorCode` can tell.
    const page = await main()
    expect(
      await within(page).findByText(
        'You do not have access to the location of this page.',
      ),
    ).toBeInTheDocument()
    expect(within(page).queryByText('vic')).toBeNull()
    expect(within(page).queryByText('oz Lin')).toBeNull()
    // And no read-only name or description: no access is no access
    expect(within(page).queryByRole('textbox')).toBeNull()
  })

  it('after a Remove, focus moves to the People heading', async () => {
    server.me = 'u-ola'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const row = await rowOf('vic')
    await user.click(
      within(row).getByRole('button', {
        name: 'Remove vic from my Kitchen',
      }),
    )
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remove',
      }),
    )
    const heading = within(await main()).getByRole('heading', {
      name: 'People',
    })
    await waitFor(() => expect(document.activeElement).toBe(heading))
  })

  it('after a Leave, a household owner who stays gets focus on the People heading', async () => {
    server.me = 'u-olive'
    server.roles[KITCHEN] = { ...server.roles[KITCHEN], 'u-olive': 'viewer' }
    const user = userEvent.setup()
    renderPage(KITCHEN)
    await rowOf('Olive')
    await user.click(
      await within(await main()).findByRole('button', {
        name: 'Leave location',
      }),
    )
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Leave location',
      }),
    )
    await waitFor(() =>
      expect(within(screen.getByRole('main')).queryByText('Olive')).toBeNull(),
    )
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(screen.getByRole('main')).getByRole('heading', {
          name: 'People',
        }),
      ),
    )
  })

  it('user sees a heading even when the location is not in their list', async () => {
    // Given Max, a household member with no role on the Kitchen: the
    // Kitchen is not in Max's list, so its name is not known
    server.me = 'u-max'
    renderPage(KITCHEN)
    const page = await main()
    await within(page).findByText(
      'You do not have access to the location of this page.',
    )
    expect(
      within(page).getByRole('heading', { level: 1, name: 'Location' }),
    ).toBeInTheDocument()
  })

  it('user sees the picked role, and cannot pick again, while the change runs', async () => {
    // Given the owner, and a slow server
    server.me = 'u-olive'
    server.setDelay = 300
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const picker = await within(await rowOf('vic')).findByRole('combobox', {
      name: 'Location role of vic',
    })

    // When the owner makes vic a participant
    await user.click(picker)
    await user.click(screen.getByRole('option', { name: 'Participant' }))

    // Then the picker shows the new role at once, and is off while it runs
    const running = within(await rowOf('vic')).getByRole('combobox', {
      name: 'Location role of vic',
    })
    expect(running).toHaveTextContent('Participant')
    expect(running).toBeDisabled()

    // And once the change has landed it is on again, still on the new role
    await waitFor(() =>
      expect(
        within(screen.getByText('vic').closest('li') as HTMLElement).getByRole(
          'combobox',
          { name: 'Location role of vic' },
        ),
      ).toBeEnabled(),
    )
    expect(
      within(screen.getByText('vic').closest('li') as HTMLElement).getByRole(
        'combobox',
        { name: 'Location role of vic' },
      ),
    ).toHaveTextContent('Participant')
    expect(server.setCalls).toEqual([
      { locationId: KITCHEN, userId: 'u-vic', role: 'participant' },
    ])
  })

  it('user sees why Add person is missing when the members cannot be read, and can retry', async () => {
    server.me = 'u-olive'
    server.membersFail = true
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const page = await main()
    await rowOf('vic')
    expect(
      await within(page).findByText(
        'Could not load the household members. Try again.',
      ),
    ).toBeInTheDocument()
    expect(
      within(page).queryByRole('button', { name: 'Add person' }),
    ).toBeNull()

    server.membersFail = false
    await user.click(within(page).getByRole('button', { name: 'Retry' }))
    expect(
      await within(page).findByRole('button', { name: 'Add person' }),
    ).toBeInTheDocument()
  })
})

// Remove all items (households H6, task J.7, decision T55). For an ORGANIZER
// of this location only. The fixture has a second organizer location
// (Garage, for Pia below), an owner and a manager with no role on the
// Kitchen, so a rule that reads the household role or "organizer anywhere"
// shows the button where it must not.
// Since 2026-12-07 (owner request) the name is edited on this page, with Save
// in the top bar, not in a Rename dialog.
describe('location page — warnings (PR W3)', () => {
  it('location organizer can turn on a warning, and only the switches are sent with the name', async () => {
    // Given Ola, an organizer of the Kitchen
    server.me = 'u-ola'
    renderPage(KITCHEN)
    const page = await main()
    const expiring = await within(page).findByRole(
      'switch',
      { name: 'Expiring soon' },
      APP_LOAD_WAIT,
    )
    expect(expiring).toBeEnabled()

    // When she turns on "Expiring soon" and presses Save
    const user = userEvent.setup()
    await user.click(expiring)
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    // Then the server gets the switches, with the stored days
    await waitFor(() =>
      expect(server.updateCalls).toEqual([
        {
          id: KITCHEN,
          input: {
            name: 'my Kitchen',
            warnExpiring: true,
            warnNotChecked: false,
            notCheckedDays: 180,
            warnLowStock: false,
          },
        },
      ]),
    )
  })
})

describe('location page — the name', () => {
  it('location organizer can rename the location, and the name is saved trimmed', async () => {
    // Given Ola, an organizer of the Kitchen
    server.me = 'u-ola'
    renderPage(KITCHEN)
    const page = await main()
    const field = await within(page).findByRole(
      'textbox',
      { name: 'Name' },
      APP_LOAD_WAIT,
    )
    expect(field).toHaveValue('my Kitchen')
    // Save is off while nothing changed
    expect(within(page).getByRole('button', { name: 'Save' })).toBeDisabled()

    // When she types " Pantry room " and presses Save
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, ' Pantry room ')
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    // Then the server gets the trimmed name, once
    await waitFor(() =>
      expect(server.updateCalls).toEqual([
        { id: KITCHEN, input: { name: 'Pantry room' } },
      ]),
    )
    // And the heading shows it
    expect(
      await within(page).findByRole('heading', {
        level: 1,
        name: 'Pantry room',
      }),
    ).toBeInTheDocument()
  })

  it('location organizer cannot save an empty name', async () => {
    // Given Ola, an organizer of the Kitchen
    server.me = 'u-ola'
    renderPage(KITCHEN)
    const page = await main()
    const field = await within(page).findByRole(
      'textbox',
      { name: 'Name' },
      APP_LOAD_WAIT,
    )

    // When she empties the name and presses Enter
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '{Enter}')

    // Then the field says it is required, Save is off, and nothing is sent
    expect(
      within(page).getByText('This field is required.'),
    ).toBeInTheDocument()
    expect(within(page).getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(server.updateCalls).toEqual([])
  })

  it('user sees a message when the server refuses a rename, and the field keeps the name', async () => {
    // Given Ola, an organizer of the Kitchen, and a server that refuses
    server.me = 'u-ola'
    server.updateFails = 'FORBIDDEN'
    renderPage(KITCHEN)
    const page = await main()
    const field = await within(page).findByRole(
      'textbox',
      { name: 'Name' },
      APP_LOAD_WAIT,
    )

    // When she renames it to "Studio"
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, 'Studio')
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    // Then a message says so, and the field keeps the name
    expect(
      await screen.findByText('Could not save the change. Please try again.'),
    ).toBeInTheDocument()
    expect(field).toHaveValue('Studio')
    expect(server.updateCalls).toHaveLength(1)
  })

  it('household owner who is not an organizer sees the name read only, with no Save', async () => {
    // Given Olive, the household owner, with no role on the Kitchen: she
    // may open the page (O24-A), but the server asks `organizer` to rename
    server.me = 'u-olive'
    renderPage(KITCHEN)
    const page = await main()

    // Then the heading shows the name, and the people show
    expect(
      await within(page).findByRole('heading', {
        level: 1,
        name: 'my Kitchen',
      }),
    ).toBeInTheDocument()
    await rowOf('vic')
    // And the name field shows read only (design guide, *Read only, never
    // hidden*), with no Save
    const name = within(page).getByRole('textbox', { name: 'Name' })
    expect(name).toHaveValue('my Kitchen')
    expect(name).toHaveAttribute('readonly')
    expect(within(page).queryByRole('button', { name: 'Save' })).toBeNull()
  })
})

describe('location page — description (cloud)', () => {
  it('location organizer can save a description with the name', async () => {
    // Given Ola, an organizer of the Kitchen, with no description there
    server.me = 'u-ola'
    renderPage(KITCHEN)
    const page = await main()
    const field = await within(page).findByRole(
      'textbox',
      { name: 'Description' },
      APP_LOAD_WAIT,
    )
    expect(field).not.toHaveAttribute('readonly')

    // When she writes a description and presses Save
    const user = userEvent.setup()
    await user.type(field, 'Under the stairs')
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    // Then ONE updateLocation sends the name and the description
    await waitFor(() =>
      expect(server.updateCalls).toEqual([
        {
          id: KITCHEN,
          input: { name: 'my Kitchen', description: 'Under the stairs' },
        },
      ]),
    )
  })

  it('location organizer who only renames sends no description', async () => {
    server.me = 'u-ola'
    server.descriptions[KITCHEN] = 'Under the stairs'
    renderPage(KITCHEN)
    const page = await main()
    const name = await within(page).findByRole(
      'textbox',
      { name: 'Name' },
      APP_LOAD_WAIT,
    )

    const user = userEvent.setup()
    await user.type(name, '!')
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(server.updateCalls).toEqual([
        { id: KITCHEN, input: { name: 'my Kitchen!' } },
      ]),
    )
  })

  it('location participant sees the description read only, with no Save', async () => {
    // Given Pia, a participant of the Kitchen, which has a description
    server.me = 'u-pia'
    server.descriptions[KITCHEN] = 'Under the stairs'
    renderPage(KITCHEN)
    const page = await main()

    // Then the description shows, read only, with who can change it
    const field = await within(page).findByRole(
      'textbox',
      { name: 'Description' },
      APP_LOAD_WAIT,
    )
    expect(field).toHaveValue('Under the stairs')
    expect(field).toHaveAttribute('readonly')
    expect(
      within(page).getByText(
        'Only the people who can change the name can change this.',
      ),
    ).toBeInTheDocument()
    // And the name field is read only, and there is no Save
    expect(within(page).getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'readonly',
    )
    expect(within(page).queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('location participant sees an empty description read only when there is none', async () => {
    // Given Pia, a participant of the Kitchen, which has no description
    server.me = 'u-pia'
    renderPage(KITCHEN)
    const page = await main()

    // Then the name and the empty Description show, both read only: a
    // read-only form shows every field (*Read only, never hidden*)
    const name = await within(page).findByRole(
      'textbox',
      { name: 'Name' },
      APP_LOAD_WAIT,
    )
    expect(name).toHaveValue('my Kitchen')
    expect(name).toHaveAttribute('readonly')
    const field = within(page).getByRole('textbox', { name: 'Description' })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('readonly')
    expect(within(page).queryByRole('button', { name: 'Save' })).toBeNull()
  })
})

describe('location people page — Remove all items', () => {
  it('location organizer can remove all items after typing the location name', async () => {
    server.me = 'u-ola'
    const user = userEvent.setup()
    renderPage(KITCHEN)
    const page = await main()

    const zone = await within(page).findByRole('region', {
      name: 'Danger zone',
    })
    await user.click(
      within(zone).getByRole('button', { name: 'Remove all items' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    const confirm = within(dialog).getByRole('button', {
      name: 'Remove all items',
    })
    expect(confirm).toBeDisabled()
    await user.type(
      within(dialog).getByRole('textbox', {
        name: 'Type my Kitchen to confirm',
      }),
      'my Kitchen',
    )
    await user.click(confirm)
    // A second press while it runs sends nothing more
    await user.click(confirm)

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(server.removeAllCalls).toEqual([{ locationId: KITCHEN }])
  })

  it.each([
    ['participant', 'u-pia'],
    ['viewer', 'u-vic'],
  ])('location %s does not see Remove all items', async (_role, me) => {
    server.me = me
    // Pia and Vic each organize the Garage, so "organizer anywhere" would
    // show the button here
    server.roles[GARAGE] = { [me]: 'organizer' }
    renderPage(KITCHEN)
    const page = await main()
    await rowOf('vic')
    expect(
      within(page).queryByRole('button', { name: 'Remove all items' }),
    ).toBeNull()
  })

  it.each([
    ['owner', 'u-olive'],
    ['manager', 'u-mona'],
  ])('household %s with no role on the location does not see Remove all items', async (_role, me) => {
    server.me = me
    server.roles[GARAGE] = { [me]: 'organizer' }
    renderPage(KITCHEN)
    const page = await main()
    // The owner and manager can read the page (Add person shows)
    expect(
      await within(page).findByRole('button', { name: 'Add person' }),
    ).toBeInTheDocument()
    expect(
      within(page).queryByRole('region', { name: 'Danger zone' }),
    ).toBeNull()
  })
})

// The title is a switcher to the other location pages (owner request
// 2026-12-10). Its rows are the rows Settings › Locations shows as links
// (`canOpenLocationPage`): an owner or manager gets every location, "No
// access" ones too (O24-A); a household member only where they hold a role.
describe('location page — title switcher', () => {
  const optionNames = () =>
    screen
      .getAllByRole('option')
      .map((o) => o.textContent?.replace('(current)', '').trim())

  it('household owner with no role anywhere sees every location in the title list', async () => {
    const user = userEvent.setup()
    // Given Olive, the owner, with No access to both locations
    server.me = 'u-olive'
    renderPage(KITCHEN)

    // When Olive opens the title
    await user.click(
      await within(await main()).findByRole(
        'button',
        { name: 'my Kitchen' },
        APP_LOAD_WAIT,
      ),
    )

    // Then both locations are listed, names as stored
    expect(optionNames()).toEqual(['my Kitchen', 'Garage'])
  })

  it('household member sees only the locations where they hold a role', async () => {
    const user = userEvent.setup()
    // Given Ola, a household member who organizes the Kitchen only
    server.me = 'u-ola'
    renderPage(KITCHEN)

    await user.click(
      await within(await main()).findByRole(
        'button',
        { name: 'my Kitchen' },
        APP_LOAD_WAIT,
      ),
    )

    // Then the Garage, where Ola has no role, is not listed
    expect(optionNames()).toEqual(['my Kitchen'])
  })

  it('user with no access to the location sees a plain title, not a switcher', async () => {
    // Given Max, with no role on the Kitchen
    server.me = 'u-max'
    renderPage(KITCHEN)
    const page = await main()
    await within(page).findByText(
      'You do not have access to the location of this page.',
    )
    // Then the heading is there, with no button in it
    const heading = within(page).getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent('Location')
    expect(within(heading).queryByRole('button')).toBeNull()
  })
})

// Owner review round 4 of #729: Delete moved from the Settings › Locations
// rows to the location's Info tab. Who may delete is the same: a household
// owner or manager.
describe('location page — delete (cloud)', () => {
  beforeEach(() => {
    deleteCalls = []
    deleteFails = undefined
  })

  it('user sees a message naming the location when a delete fails, and stays on the page', async () => {
    // Given a server that refuses the delete
    server.me = 'u-olive'
    deleteFails = 'FORBIDDEN'
    const router = renderPage(KITCHEN)
    const page = await main()
    await rowOf('vic')

    // When the owner confirms Delete
    const user = userEvent.setup()
    await user.click(
      await within(page).findByRole('button', { name: 'Delete my Kitchen' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: /delete/i }))

    // Then the page says so, once, and stays on the location
    expect(
      await screen.findByText('Could not delete my Kitchen. Please try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Could not delete. Please try again.')).toBeNull()
    expect(router.state.location.pathname).toBe(
      `/settings/household/locations/${KITCHEN}`,
    )
  })

  it('household owner can delete a location from its Info tab and returns to the Locations list', async () => {
    // Given Olive, the household owner, on the Kitchen page
    server.me = 'u-olive'
    const router = renderPage(KITCHEN)
    const page = await main()
    await rowOf('vic')

    // When she presses Delete and confirms
    const user = userEvent.setup()
    await user.click(
      await within(page).findByRole('button', { name: 'Delete my Kitchen' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('my Kitchen will be removed.')
    await user.click(within(dialog).getByRole('button', { name: /delete/i }))

    // Then the delete is sent once and the Locations list shows
    await waitFor(() => expect(deleteCalls).toEqual([{ id: KITCHEN }]))
    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(
        /^\/settings\/household\/locations\/?$/,
      ),
    )
  })

  it('household member sees no Delete on a location page', async () => {
    // Given Ola, a household member and the organizer of the Kitchen
    server.me = 'u-ola'
    renderPage(KITCHEN)
    const page = await main()
    await rowOf('vic')

    // Then the page has no Delete: only an owner or manager deletes
    expect(
      within(page).queryByRole('button', { name: 'Delete my Kitchen' }),
    ).toBeNull()
  })
})

describe('location page — sub-locations (cloud, sub-locations PR W1b)', () => {
  const BAG = 'loc-bag'

  beforeEach(() => {
    // Go bag sits in my Kitchen. Ola organizes my Kitchen AND Garage.
    server.me = 'u-ola'
    server.bags = { [BAG]: { name: 'Go bag', parentId: KITCHEN } }
    server.roles[GARAGE] = { 'u-ola': 'organizer', 'u-pia': 'participant' }
  })

  // Picks a parent in the Info form's "Parent location" field. Nothing is
  // sent until Save.
  async function pickParent(
    user: ReturnType<typeof userEvent.setup>,
    page: HTMLElement,
    name: RegExp,
  ) {
    // The field shows before the viewer's role has loaded, turned off until
    // then. Wait for it to turn on: a click on a disabled field opens nothing.
    const field = await within(page).findByRole('combobox', {
      name: 'Parent location',
    })
    await waitFor(() => expect(field).toBeEnabled())
    await user.click(field)
    await user.click(await screen.findByRole('option', { name }))
  }

  it("user sees a bag's people read only, from its top location", async () => {
    renderPage(BAG)
    const page = await main()
    // The top's people are listed
    expect(await within(page).findByText('oz Lin')).toBeInTheDocument()
    expect(page).toHaveTextContent('People come from my Kitchen.')
    expect(
      within(page).getByRole('link', { name: 'Open my Kitchen' }),
    ).toHaveAttribute('href', `/settings/household/locations/${KITCHEN}`)
    // No role picker, no Remove, no Add person, no Leave (the one combobox
    // is the Info form's parent field)
    expect(
      within(page)
        .getAllByRole('combobox')
        .map((c) => c.getAttribute('id')),
    ).toEqual([`location-parent-${BAG}`])
    expect(
      within(page).queryByRole('button', { name: /^Remove .* from Go bag$/ }),
    ).not.toBeInTheDocument()
    expect(
      within(page).queryByRole('button', { name: /add person/i }),
    ).not.toBeInTheDocument()
    expect(
      within(page).queryByRole('button', { name: /leave/i }),
    ).not.toBeInTheDocument()
  })

  it('user who moves a bag to another tree confirms who loses access first', async () => {
    renderPage(BAG)
    const page = await main()
    const user = userEvent.setup()
    // When the user picks Garage as the parent: nothing is sent yet
    await pickParent(user, page, /^Garage/)
    expect(server.moveCalls).toHaveLength(0)
    // And presses Save
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    // Then the confirm lists Oz and Vic under "Lose access", and nothing is
    // sent yet
    const confirm = await screen.findByRole('dialog', {
      name: 'Move Go bag into Garage?',
    })
    const loss = within(confirm)
      .getByRole('heading', { name: 'Lose access to Go bag' })
      .closest('section') as HTMLElement
    expect(within(loss).getByText('oz Lin')).toBeInTheDocument()
    expect(within(loss).getByText('vic')).toBeInTheDocument()
    expect(server.moveCalls).toHaveLength(0)

    // When the user presses Move
    await user.click(within(confirm).getByRole('button', { name: 'Move' }))

    // Then the move sends the lists the confirm showed
    await waitFor(() => expect(server.moveCalls).toHaveLength(1))
    const sent = server.moveCalls[0] as {
      expectedGain: string[]
      expectedLoss: string[]
      parentId: string
    }
    expect(sent.parentId).toBe(GARAGE)
    expect(sent.expectedGain).toEqual([])
    expect([...sent.expectedLoss].sort()).toEqual(['u-oz', 'u-vic'])
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Move Go bag into Garage?' }),
      ).not.toBeInTheDocument(),
    )
  })

  it('user who cancels the move confirm keeps the picked parent and sends nothing', async () => {
    renderPage(BAG)
    const page = await main()
    const user = userEvent.setup()
    await pickParent(user, page, /^Garage/)
    await user.click(within(page).getByRole('button', { name: 'Save' }))
    const confirm = await screen.findByRole('dialog', {
      name: 'Move Go bag into Garage?',
    })

    // When the user presses Cancel
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))

    // Then nothing was sent, and the field still holds Garage, with Save on
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Move Go bag into Garage?' }),
      ).not.toBeInTheDocument(),
    )
    expect(server.moveCalls).toHaveLength(0)
    expect(
      within(page).getByRole('combobox', { name: 'Parent location' }),
    ).toHaveTextContent('Garage')
    expect(within(page).getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('user who renames and moves in one Save keeps the new name when the move is refused', async () => {
    // Given every move is refused
    server.moveFails = 'FORBIDDEN'
    server.bags.pouch = { name: 'Pouch', parentId: KITCHEN }
    renderPage(BAG)
    const page = await main()
    const user = userEvent.setup()
    // When the user types a new name and picks Pouch (same tree: no confirm)
    const name = await within(page).findByRole('textbox', { name: 'Name' })
    await user.clear(name)
    await user.type(name, 'Grab bag')
    await pickParent(user, page, /^Pouch/)
    await user.click(within(page).getByRole('button', { name: 'Save' }))

    // Then the name is saved first, the move is tried and refused
    await waitFor(() => expect(server.moveCalls).toHaveLength(1))
    expect(server.updateCalls).toHaveLength(1)
    expect(server.updateCalls[0]).toMatchObject({
      id: BAG,
      input: { name: 'Grab bag' },
    })
    // And the picked parent stays, with Save on to try again
    await waitFor(() =>
      expect(within(page).getByRole('button', { name: 'Save' })).toBeEnabled(),
    )
    expect(
      within(page).getByRole('combobox', { name: 'Parent location' }),
    ).toHaveTextContent('Pouch')
  })

  it('user sees the new lists when the people changed before the move', async () => {
    // Given the first try is refused: Max got a role on Garage meanwhile
    server.moveFails = 'LOCATION_MOVE_CHANGED'
    server.onMoveRefused = () => {
      server.roles[GARAGE] = { ...server.roles[GARAGE], 'u-max': 'viewer' }
    }
    renderPage(BAG)
    const user = userEvent.setup()
    const page = await main()
    await pickParent(user, page, /^Garage/)
    await user.click(within(page).getByRole('button', { name: 'Save' }))
    await user.click(
      within(
        await screen.findByRole('dialog', { name: 'Move Go bag into Garage?' }),
      ).getByRole('button', { name: 'Move' }),
    )

    // Then the confirm shows again, says so, and lists Max under Gain
    const again = await screen.findByRole('alert')
    expect(again).toHaveTextContent('The people who can see Go bag changed.')
    const confirm = screen.getByRole('dialog', {
      name: 'Move Go bag into Garage?',
    })
    expect(within(confirm).getByText('Max')).toBeInTheDocument()

    // When the user presses Move again, it sends the new lists
    await user.click(within(confirm).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(server.moveCalls).toHaveLength(2))
    expect(
      (server.moveCalls[1] as { expectedGain: string[] }).expectedGain,
    ).toEqual(['u-max'])
  })

  it('user who moves inside one tree moves at once, with no confirm', async () => {
    // Given Pouch, also in my Kitchen
    server.bags.pouch = { name: 'Pouch', parentId: KITCHEN }
    renderPage(BAG)
    const user = userEvent.setup()
    const page = await main()
    await pickParent(user, page, /^Pouch/)
    await user.click(within(page).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.moveCalls).toHaveLength(1))
    expect(server.moveCalls[0]).toMatchObject({
      parentId: 'pouch',
      expectedGain: [],
      expectedLoss: [],
    })
    expect(
      screen.queryByRole('dialog', { name: /Move Go bag into/ }),
    ).not.toBeInTheDocument()
  })

  it('location participant sees the parent field turned off', async () => {
    server.me = 'u-pia'
    renderPage(BAG)
    const page = await main()
    expect(await within(page).findByText('oz Lin')).toBeInTheDocument()
    const field = within(page).getByRole('combobox', {
      name: 'Parent location',
    })
    expect(field).toBeDisabled()
    expect(field).toHaveTextContent('my Kitchen')
  })
})
