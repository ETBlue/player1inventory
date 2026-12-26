import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useState } from 'react'
import {
  GetHouseholdLocationsDocument,
  GetLocationsDocument,
  HouseholdMembersDocument,
  type HouseholdRole,
  LocationPeopleDocument,
  type LocationRole,
} from '@/generated/graphql'
import { routeTree } from '@/routeTree.gen'
import {
  cloudRoleBaseMocks,
  cloudRoleStorySetup,
  ROLE_STORY_LOCATION,
} from '@/test/cloudRoleStory'

// The REAL people page of one location (households H5c, task H.5), in cloud
// mode. The caller's household role comes through `GetHousehold` and their
// location role through `GetLocations` (`myRole`), the way the app reads
// them, so each story shows what that role really gets.

const meta = {
  title: 'Pages/Settings/Household/LocationPeople',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const KITCHEN = ROLE_STORY_LOCATION

const HOUSEHOLD: [string, string, HouseholdRole][] = [
  ['u-olive', 'Olive Lin', 'owner'],
  ['u-mona', 'Mona', 'manager'],
  ['u-ola', 'Ola Chen', 'member'],
  ['u-oz', 'oz', 'member'],
  ['u-pia', 'Pia', 'member'],
  ['u-vic', 'vic Lin', 'member'],
]

/** Who has which role on the Kitchen, in the server's order. */
const KITCHEN_PEOPLE: [string, LocationRole][] = [
  ['u-ola', 'organizer'],
  ['u-oz', 'organizer'],
  ['u-pia', 'participant'],
  ['u-vic', 'viewer'],
]

// The Kitchen's description (notes plan PR 6). Demo text.
const KITCHEN_DESCRIPTION = 'Under the stairs. The big freezer is on the left.'

// A sub-location of the Kitchen (sub-locations plan PR W1b): its people
// are the Kitchen's.
const BAG = 'loc-go-bag'

function mocks({
  me,
  people,
  description = KITCHEN_DESCRIPTION,
  withBag = false,
}: {
  me: string
  people: [string, LocationRole][]
  /** The Kitchen's description; `null` for none */
  description?: string | null
  /** Add Go bag inside the Kitchen */
  withBag?: boolean
}): NonNullable<MockedProviderProps['mocks']> {
  const householdRole = HOUSEHOLD.find(([id]) => id === me)?.[2] ?? 'member'
  const myRole = people.find(([id]) => id === me)?.[1] ?? null
  const hasOrganizer = people.some(([, r]) => r === 'organizer')
  const nameOf = (id: string) => HOUSEHOLD.find(([u]) => u === id)?.[1] ?? id
  const base = cloudRoleBaseMocks(householdRole).filter(
    (m) => m.request.query !== GetLocationsDocument,
  )
  return [
    ...base,
    {
      request: { query: GetLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          locations: myRole
            ? [
                {
                  __typename: 'Location',
                  description,
                  id: KITCHEN,
                  name: 'my Kitchen',
                  order: 0,
                  createdAt: '2026-11-01T00:00:00.000Z',
                  updatedAt: '2026-11-01T00:00:00.000Z',
                  myRole,
                  dataUpdatedAt: null,
                  lastVisitedAt: null,
                  parentId: null,
                  topLocationId: KITCHEN,
                  warnExpiring: false,
                  warnNotChecked: false,
                  notCheckedDays: 180,
                  warnLowStock: false,
                },
                ...(withBag
                  ? [
                      {
                        __typename: 'Location',
                        description: null,
                        id: BAG,
                        name: 'Go bag',
                        order: 1,
                        createdAt: '2026-11-01T00:00:00.000Z',
                        updatedAt: '2026-11-01T00:00:00.000Z',
                        myRole,
                        dataUpdatedAt: null,
                        lastVisitedAt: null,
                        parentId: KITCHEN,
                        topLocationId: KITCHEN,
                        warnExpiring: false,
                        warnNotChecked: false,
                        notCheckedDays: 180,
                        warnLowStock: false,
                      },
                    ]
                  : []),
              ]
            : [],
        },
      },
    },
    {
      request: { query: GetHouseholdLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          householdLocations: [
            {
              __typename: 'Location',
              description,
              id: KITCHEN,
              name: 'my Kitchen',
              order: 0,
              myRole,
              hasOrganizer,
              dataUpdatedAt: null,
              lastVisitedAt: null,
              parentId: null,
              topLocationId: KITCHEN,
              warnExpiring: false,
              warnNotChecked: false,
              notCheckedDays: 180,
              warnLowStock: false,
            },
            ...(withBag
              ? [
                  {
                    __typename: 'Location',
                    description: null,
                    id: BAG,
                    name: 'Go bag',
                    order: 1,
                    myRole,
                    hasOrganizer,
                    dataUpdatedAt: null,
                    lastVisitedAt: null,
                    parentId: KITCHEN,
                    topLocationId: KITCHEN,
                    warnExpiring: false,
                    warnNotChecked: false,
                    notCheckedDays: 180,
                    warnLowStock: false,
                  },
                ]
              : []),
          ],
        },
      },
    },
    {
      request: {
        query: LocationPeopleDocument,
        // A bag answers with its top location's people (the server rule)
        variables: (v: Record<string, unknown>) =>
          v.locationId === KITCHEN || (withBag && v.locationId === BAG),
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          locationPeople: people.map(([userId, role]) => ({
            __typename: 'LocationPerson',
            userId,
            displayName: nameOf(userId),
            role,
            isMe: userId === me,
          })),
        },
      },
    },
    {
      request: { query: HouseholdMembersDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          householdMembers: HOUSEHOLD.map(([userId, displayName, role]) => ({
            __typename: 'HouseholdPerson',
            userId,
            displayName,
            role,
            joinedAt: '2026-11-01T00:00:00.000Z',
            isMe: userId === me,
            hasLocationRole: people.some(([id]) => id === userId),
          })),
        },
      },
    },
  ]
}

/** The page in its own router, with the mocks above (no `GetHousehold` twice). */
function PeoplePage({
  mocks: m,
  locationId = KITCHEN,
}: {
  mocks: NonNullable<MockedProviderProps['mocks']>
  locationId?: string
}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [router] = useState(() =>
    createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: [`/settings/household/locations/${locationId}`],
      }),
      context: { queryClient },
    }),
  )
  return (
    <MockedProvider mocks={m}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MockedProvider>
  )
}

/** A household owner with no role here: every control, Add person. */
export const OwnerView: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage mocks={mocks({ me: 'u-olive', people: KITCHEN_PEOPLE })} />
  ),
}

/** An organizer: participant and viewer only, Rename, Leave. */
export const OrganizerView: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage mocks={mocks({ me: 'u-ola', people: KITCHEN_PEOPLE })} />
  ),
}

/** A participant: the people and Leave location, nothing else. */
export const ParticipantView: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage mocks={mocks({ me: 'u-pia', people: KITCHEN_PEOPLE })} />
  ),
}

/**
 * A participant, and the Kitchen has no description. The name and the
 * Description show read only, the empty field too (design guide, *Patterns ›
 * Permissions and read-only*, *Read only, never hidden*).
 */
export const ParticipantNoDescription: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage
      mocks={mocks({ me: 'u-pia', people: KITCHEN_PEOPLE, description: null })}
    />
  ),
}

/** No organizer, seen by a participant: the note, no action sentence. */
export const NoOrganizer: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage
      mocks={mocks({
        me: 'u-pia',
        people: [
          ['u-pia', 'participant'],
          ['u-vic', 'viewer'],
        ],
      })}
    />
  ),
}

/** Everyone in the household has a role here: no Add person. */
export const NobodyToAdd: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage
      mocks={mocks({
        me: 'u-olive',
        people: [
          ['u-ola', 'organizer'],
          ['u-olive', 'participant'],
          ['u-mona', 'participant'],
          ['u-oz', 'participant'],
          ['u-pia', 'participant'],
          ['u-vic', 'viewer'],
        ],
      })}
    />
  ),
}

/**
 * A sub-location's page (sub-locations plan task W1b.6): the Kitchen's
 * people, read only, with a link to the Kitchen; the Parent location field and Add inside
 * for its organizer.
 */
export const BagView: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <PeoplePage
      locationId={BAG}
      mocks={mocks({ me: 'u-ola', people: KITCHEN_PEOPLE, withBag: true })}
    />
  ),
}
