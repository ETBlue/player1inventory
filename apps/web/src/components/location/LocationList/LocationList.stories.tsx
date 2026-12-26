import type { Meta, StoryObj } from '@storybook/react'
import { type ReactNode, useState } from 'react'
import { LOCATION_FOLDS_KEY } from '@/hooks/useLocationTreeRows'
import { WithRouterContext } from '@/test/routerContext'
import { DEFAULT_LOCATION_ID, type Location } from '@/types'
import { LocationList } from './LocationList'

const now = new Date()

const defaultLocation: Location = {
  id: DEFAULT_LOCATION_ID,
  name: 'My Home',
  order: 0,
  isDefault: true,
  createdAt: now,
  updatedAt: now,
}

const office: Location = {
  id: 'loc-office',
  name: 'Office',
  order: 1,
  isDefault: false,
  createdAt: now,
  updatedAt: now,
}

const beachHouse: Location = {
  id: 'loc-beach',
  name: 'Beach House',
  order: 2,
  isDefault: false,
  createdAt: now,
  updatedAt: now,
}

const meta = {
  title: 'Components/Location/LocationList',
  component: LocationList,
  args: {
    onReorder: () => {},
    onDelete: () => {},
  },
} satisfies Meta<typeof LocationList>

export default meta
type Story = StoryObj<typeof meta>

export const DefaultOnly: Story = {
  args: {
    locations: [defaultLocation],
  },
}

export const MultipleLocations: Story = {
  args: {
    locations: [defaultLocation, office, beachHouse],
  },
}

/**
 * Cloud mode. A household has no default location (households task 3.12), so
 * cloud rows carry no `isDefault`. Every row, the first one too, has a drag
 * handle and a delete button, and no row says "Default". The last location
 * can be deleted too (since households H5 task F.7); Pantry, Shopping and
 * Cooking then show the empty locations screen.
 */
export const CloudLocations: Story = {
  args: {
    locations: [
      {
        id: 'cloud-home',
        name: 'Home',
        order: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cloud-office',
        name: 'Office',
        order: 1,
        createdAt: now,
        updatedAt: now,
      },
    ],
  },
}

/**
 * Cloud mode with ONE location. The row shows Delete. Since households H5 task
 * F.7 the server allows deleting the last location; Pantry, Shopping and
 * Cooking then show "You have no locations in this household yet."
 */
export const CloudLastLocation: Story = {
  args: {
    locations: [
      {
        id: 'cloud-home',
        name: 'Home',
        order: 0,
        createdAt: now,
        updatedAt: now,
      },
    ],
  },
}

/**
 * Location names are user-specified, so they render exactly as stored — the
 * same exception vendor names get. No `capitalize`, so intentional casing like
 * "iHerb pantry" and a lowercase leading word in "my Garage" both survive.
 */
export const MixedCaseNames: Story = {
  args: {
    locations: [
      defaultLocation,
      { ...office, id: 'loc-garage', name: 'my Garage' },
      { ...beachHouse, id: 'loc-iherb', name: 'iHerb pantry' },
    ],
  },
}

// ── Households H5 task F.3: roles (cloud) ──
//
// The settings page passes `showRoles` and `canManage` (household owner or
// manager). These stories pass the same props the page would for each
// person. No row has a Rename button since 2026-12-07: the name is edited on
// the location page.

const cloudRow = (
  id: string,
  name: string,
  order: number,
  myRole: 'organizer' | 'participant' | 'viewer' | null,
  hasOrganizer = true,
) => ({ id, name, order, myRole, hasOrganizer, createdAt: now, updatedAt: now })

/**
 * A household manager. They are a viewer of the Kitchen and have no role on
 * the Shed, so the Shed says "No access": they may move or delete it, and
 * its data stays closed to them.
 */
export const ManagerWithNoAccessRow: Story = {
  args: {
    showRoles: true,
    canManage: true,
    locations: [
      cloudRow('cloud-kitchen', 'Kitchen', 0, 'viewer'),
      cloudRow('cloud-shed', 'Shed', 1, null),
      cloudRow('cloud-garage', 'Garage', 2, 'organizer'),
    ],
  },
}

/**
 * A household member. They see only their own locations, with their role.
 * No Delete. Since households H7b the order is their own (decision T78),
 * so they get drag handles.
 */
export const MemberOwnOrder: Story = {
  args: {
    showRoles: true,
    canManage: false,
    canReorder: true,
    locations: [
      cloudRow('cloud-kitchen', 'Kitchen', 0, 'organizer'),
      cloudRow('cloud-garage', 'Garage', 1, 'participant'),
    ],
  },
}

/**
 * Households H7b: a sort other than Custom (here Name). The page passes the
 * rows already sorted and `canReorder: false`, so no row can be dragged: a
 * drag would save an order the person cannot see. Delete stays.
 */
export const SortedByName: Story = {
  args: {
    showRoles: true,
    canManage: true,
    canReorder: false,
    locations: [
      cloudRow('cloud-attic', 'Attic', 2, 'organizer'),
      cloudRow('cloud-garage', 'Garage', 0, 'viewer'),
      cloudRow('cloud-kitchen', 'Kitchen', 1, 'organizer'),
    ],
  },
}

/**
 * The Shed's only organizer left the household. The row warns "No
 * organizer", so an owner knows someone must be given that role.
 */
export const NoOrganizer: Story = {
  args: {
    showRoles: true,
    canManage: true,
    locations: [
      cloudRow('cloud-kitchen', 'Kitchen', 0, 'organizer'),
      cloudRow('cloud-shed', 'Shed', 1, null, false),
    ],
  },
}

/**
 * Households H5c task H.6: a household manager. Each name links to that
 * location's people page, the Shed's too, where they have No access (owner
 * decision O24-A). The page passes `usePermissions().canOpenLocationPage`;
 * a household member gets a link only where they hold a role, and local mode
 * links every row (since 2026-12-07: the name is edited on that page). The drag handle stays a separate button. The name is
 * underlined, so it reads as a link at rest.
 */
export const ManagerWithPeopleLinks: Story = {
  decorators: [
    (Story) => (
      <WithRouterContext initialPath="/settings/household/locations">
        <Story />
      </WithRouterContext>
    ),
  ],
  args: {
    showRoles: true,
    canManage: true,
    canOpen: () => true,
    locations: [
      cloudRow('cloud-kitchen', 'Kitchen', 0, 'organizer'),
      cloudRow('cloud-shed', 'Shed', 1, null, false),
      cloudRow('cloud-garage', 'my Garage', 2, 'viewer'),
    ],
  },
}

// The description as a muted second line under the name (notes plan PR 6,
// design D7). Office has one; the others have none, so no empty line.
export const WithDescriptions: Story = {
  args: {
    locations: [
      defaultLocation,
      {
        ...office,
        description: 'Second floor, room 204. The fridge is shared.',
      },
      beachHouse,
    ],
  },
}

// Sub-locations (sub-locations plan PR W1a; design 4.6): House › Go bag ›
// Power, and Car › Trunk box. Each story starts with the default folds.
const treeRow = (
  id: string,
  name: string,
  order: number,
  parentId?: string,
): Location => ({
  id,
  name,
  order,
  isDefault: false,
  ...(parentId ? { parentId } : {}),
  createdAt: now,
  updatedAt: now,
})

const TREE: Location[] = [
  defaultLocation,
  treeRow('house', 'House', 1),
  treeRow('bag', 'Go bag', 2, 'house'),
  treeRow('power', 'Power', 3, 'bag'),
  treeRow('car', 'Car', 4),
  treeRow('trunk', 'Trunk box', 5, 'car'),
]

function FreshFolds({ children }: { children: ReactNode }) {
  useState(() => localStorage.removeItem(LOCATION_FOLDS_KEY))
  return <>{children}</>
}

/** Sub-locations, folded by default: only the top locations show. */
export const SubLocations: Story = {
  decorators: [
    (Story) => (
      <FreshFolds>
        <Story />
      </FreshFolds>
    ),
  ],
  args: { locations: TREE },
}

/** The active location is 2 levels deep: its branch is open. */
export const SubLocationsActiveDeep: Story = {
  decorators: [
    (Story) => (
      <FreshFolds>
        <Story />
      </FreshFolds>
    ),
  ],
  args: { locations: TREE, activeId: 'power' },
}
