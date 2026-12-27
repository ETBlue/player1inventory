import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import {
  AllCartsDocument,
  type AllCartsQuery,
  GetLocationsDocument,
  type HouseholdRole,
  LocationNotesDocument,
  type LocationNotesQuery,
  type LocationRole,
  type NoteTargetKind,
} from '@/generated/graphql'
import {
  cloudRoleBaseMocks,
  cloudRoleStorySetup,
  ROLE_STORY_LOCATION,
} from '@/test/cloudRoleStory'
import { hoursAgo } from '@/test/noteFixtures'
import { cartIdFor } from '@/types'
import { TargetNotesList, type TargetNotesListProps } from '.'

// The Notes tab of a vendor, shelf or recipe Settings page (notes
// descriptions plan PR A, task A.1), in cloud mode. The roles come through
// `GetLocations` (`myRole`), the notes through `LocationNotes` and the cart
// descriptions (a vendor only) through `AllCarts`, the way the app reads them. Demo data only.

const meta = {
  title: 'Components/Notes/TargetNotesList',
  component: TargetNotesList,
  parameters: { layout: 'padded' },
  beforeEach: cloudRoleStorySetup,
} satisfies Meta<typeof TargetNotesList>

export default meta
type Story = StoryObj<typeof meta>

const KITCHEN = ROLE_STORY_LOCATION
const CABIN = 'clw3cabinstory0a00s9f8h7g6d5'

type WireNote = LocationNotesQuery['locationNotes'][number]

function wireNote(
  locationId: string,
  kind: NoteTargetKind,
  targetId: string,
  text: string,
  author: string,
  hours: number,
): WireNote {
  return {
    __typename: 'LocationNote',
    locationId,
    kind,
    targetId,
    text,
    updatedAt: hoursAgo(hours).toISOString(),
    updatedBy: {
      __typename: 'PersonRef',
      userId: `u-${author.toLowerCase()}`,
      displayName: author,
      deleted: false,
      isMe: false,
    },
  }
}

type WireCart = AllCartsQuery['allCarts'][number]

function wireCart(
  locationId: string,
  vendorId: string,
  description: string | null,
  links: WireCart['links'] = [],
): WireCart {
  return {
    __typename: 'Cart',
    id: cartIdFor(locationId, vendorId),
    lastPurchasedAt: null,
    description,
    links,
  }
}

const MAP_LINK: WireCart['links'][number] = {
  __typename: 'Link',
  url: 'https://maps.example.com/costco-kitchen',
  kind: 'website',
  title: 'Map',
}

function mocks(
  roles: [id: string, name: string, role: LocationRole][],
  notes: WireNote[],
  carts: WireCart[] = [],
  householdRole: HouseholdRole = 'manager',
): NonNullable<MockedProviderProps['mocks']> {
  return [
    ...cloudRoleBaseMocks(householdRole).filter(
      (m) => m.request.query !== GetLocationsDocument,
    ),
    {
      request: { query: GetLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          locations: roles.map(([id, name, myRole], order) => ({
            __typename: 'Location',
            description: null,
            id,
            name,
            order,
            createdAt: '2026-11-01T00:00:00.000Z',
            updatedAt: '2026-11-01T00:00:00.000Z',
            myRole,
            dataUpdatedAt: null,
            lastVisitedAt: null,
            parentId: null,
            topLocationId: id,
            warnExpiring: false,
            warnNotChecked: false,
            notCheckedDays: 180,
            warnLowStock: false,
          })),
        },
      },
    },
    {
      request: { query: AllCartsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: { data: { allCarts: carts } },
    },
    ...roles.map(([id]) => ({
      request: { query: LocationNotesDocument, variables: { locationId: id } },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: { locationNotes: notes.filter((n) => n.locationId === id) },
      },
    })),
  ]
}

function Tab({
  mocks: m,
  ...props
}: TargetNotesListProps & {
  mocks: NonNullable<MockedProviderProps['mocks']>
}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  return (
    <MockedProvider mocks={m}>
      <QueryClientProvider client={queryClient}>
        <TargetNotesList {...props} />
      </QueryClientProvider>
    </MockedProvider>
  )
}

const TWO_LOCATIONS: [string, string, LocationRole][] = [
  [KITCHEN, 'Kitchen', 'participant'],
  [CABIN, 'the Cabin', 'viewer'],
]

/** A participant at the Kitchen (Edit) and a viewer at the Cabin (read only). */
export const VendorParticipantAndViewer: Story = {
  args: { target: { kind: 'vendor', id: 'v-costco' }, name: 'Costco' },
  render: (args) => (
    <Tab
      {...args}
      mocks={mocks(TWO_LOCATIONS, [
        wireNote(
          KITCHEN,
          'VENDOR',
          'v-costco',
          'Bring the big bags.',
          'Ana',
          3,
        ),
        wireNote(
          CABIN,
          'VENDOR',
          'v-costco',
          'Buy two packs of coffee for the Cabin.',
          'Ben',
          26,
        ),
        wireNote(KITCHEN, 'VENDOR', 'v-other', 'Not this vendor.', 'Ana', 1),
      ])}
    />
  ),
}

/**
 * An organizer at both locations. The Kitchen has a description and a map
 * link; the Cabin has none, so it offers Add a description.
 */
export const VendorCartDescriptions: Story = {
  args: { target: { kind: 'vendor', id: 'v-costco' }, name: 'Costco' },
  render: (args) => (
    <Tab
      {...args}
      mocks={mocks(
        [
          [KITCHEN, 'Kitchen', 'organizer'],
          [CABIN, 'the Cabin', 'organizer'],
        ],
        [
          wireNote(
            KITCHEN,
            'VENDOR',
            'v-costco',
            'Bring the big bags.',
            'Ana',
            3,
          ),
        ],
        [
          wireCart(KITCHEN, 'v-costco', 'The Neihu branch. Park on level 2.', [
            MAP_LINK,
          ]),
          wireCart(CABIN, 'v-costco', null),
          wireCart(CABIN, 'v-other', 'Not this vendor.'),
        ],
      )}
    />
  ),
}

/** A shelf: the Kitchen has no note yet, so a participant gets Add a note. */
export const ShelfAddANote: Story = {
  args: { target: { kind: 'shelf', id: 's-top' }, name: 'top shelf' },
  render: (args) => (
    <Tab
      {...args}
      mocks={mocks(TWO_LOCATIONS, [
        wireNote(CABIN, 'SHELF', 's-top', 'Keep the jam here.', 'Ben', 5),
      ])}
    />
  ),
}

/** A recipe, for a viewer at both locations: read only. */
export const RecipeViewer: Story = {
  args: { target: { kind: 'recipe', id: 'r-curry' }, name: 'curry' },
  render: (args) => (
    <Tab
      {...args}
      mocks={mocks(
        [
          [KITCHEN, 'Kitchen', 'viewer'],
          [CABIN, 'the Cabin', 'viewer'],
        ],
        [
          wireNote(
            KITCHEN,
            'RECIPE',
            'r-curry',
            'Use the mild curry powder.',
            'Ana',
            8,
          ),
        ],
      )}
    />
  ),
}

/**
 * A household member who is a viewer, with no note and no description: the
 * empty line. (A manager would get Add a description.)
 */
export const NoNote: Story = {
  args: { target: { kind: 'vendor', id: 'v-costco' }, name: 'Costco' },
  render: (args) => (
    <Tab
      {...args}
      mocks={mocks([[KITCHEN, 'Kitchen', 'viewer']], [], [], 'member')}
    />
  ),
}

/** An owner or manager with no location role: notes belong to locations. */
export const NoLocations: Story = {
  args: { target: { kind: 'vendor', id: 'v-costco' }, name: 'Costco' },
  render: (args) => <Tab {...args} mocks={mocks([], [])} />,
}
