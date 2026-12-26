import { composeStories } from '@storybook/react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as stories from './LocationSwitcher.stories'

// `MockedProvider` takes effect only in real Storybook; here `setup.ts` stubs
// the generated hooks. This factory REPLACES that stub, so it gives the two
// cloud stories the roles their mocks name, and honours `skip` the way Apollo
// does, so the local stories still read Dexie.
const KITCHEN = 'clw3story0a000s9f8h7g6d5e4'
vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  const row = (id: string, name: string, order: number, myRole: string) => ({
    __typename: 'Location',
    id,
    name,
    order,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    myRole,
  })
  return {
    ...original,
    useGetLocationsQuery: (o?: { skip?: boolean }) => ({
      data: o?.skip
        ? undefined
        : {
            locations: [
              row(KITCHEN, 'Kitchen', 0, 'viewer'),
              row('clw3story0b001s9f8h7g6d5e5', 'Garage', 1, 'organizer'),
              row('clw3story0c002s9f8h7g6d5e6', 'Pantry', 2, 'participant'),
            ],
          },
      loading: false,
      error: undefined,
    }),
    useGetHouseholdQuery: (o?: { skip?: boolean }) => ({
      data: o?.skip
        ? undefined
        : {
            household: {
              __typename: 'Household',
              id: 'household-1',
              name: 'Home',
              role: 'member',
              hasOwner: true,
              maxLocationDepth: 4,
              pendingTransfer: null,
            },
          },
      loading: false,
      error: undefined,
    }),
    useBootstrapCartsMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
  }
})

/** composeStories does not run a story's `beforeEach`. */
function asCloudViewerOfKitchen() {
  localStorage.setItem('data-mode', 'cloud')
  localStorage.setItem('active-location-id:cloud', KITCHEN)
}

afterEach(() => {
  localStorage.removeItem('data-mode')
  localStorage.removeItem('active-location-id:cloud')
})

const {
  DefaultOnly,
  MultipleLocations,
  FullVariant,
  FullVariantNonDefaultActive,
  FullVariantLongName,
  SubLocations,
  SubLocationsActiveDeep,
  CloudViewOnly,
  CloudViewOnlyCompact,
} = composeStories(stories)

describe('LocationSwitcher stories smoke tests', () => {
  it('DefaultOnly shows the first letter of the default location', async () => {
    render(<DefaultOnly />)
    // Trigger renders the uppercase first letter of "My Home" → "M"
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('M')
    })
  })

  it('MultipleLocations lists all locations and a Manage item when opened', async () => {
    const user = userEvent.setup()
    render(<MultipleLocations />)

    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    await user.click(trigger)

    expect(await screen.findByText('My Home')).toBeInTheDocument()
    expect(screen.getByText('Office')).toBeInTheDocument()
    expect(screen.getByText('Beach House')).toBeInTheDocument()
    expect(screen.getByText(/manage locations/i)).toBeInTheDocument()
  })

  it('FullVariant shows the whole location name instead of an initial', async () => {
    render(<FullVariant />)
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('My Home')
    })
  })

  it('FullVariantNonDefaultActive shows the stored active location name', async () => {
    render(<FullVariantNonDefaultActive />)
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('Beach House')
    })
  })

  it('FullVariantLongName truncates rather than wrapping', async () => {
    render(<FullVariantLongName />)
    const label = await screen.findByText('Grandparents’ Summer House')
    expect(label).toHaveClass('truncate')
  })

  it('FullVariant opens the same menu as the compact variant', async () => {
    const user = userEvent.setup()
    render(<FullVariant />)

    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    await user.click(trigger)

    expect(
      await screen.findByRole('menuitem', { name: 'Office' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: /manage locations/i }),
    ).toBeInTheDocument()
  })
})

describe('LocationSwitcher sub-locations (sub-locations PR W1a)', () => {
  async function openMenu() {
    const user = userEvent.setup()
    const trigger = await screen.findByRole('button', {
      name: /switch location/i,
    })
    await user.click(trigger)
    return user
  }

  it('user sees sub-locations folded under their parent by default', async () => {
    render(<SubLocations />)
    const user = await openMenu()

    // The top locations show; what is inside them is folded
    expect(
      await screen.findByRole('menuitem', { name: 'House' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Car' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Go bag' })).toBeNull()
    const fold = screen.getByRole('menuitem', {
      name: 'Sub-locations of House',
    })
    expect(fold).toHaveAttribute('aria-expanded', 'false')

    // When the user opens House, Go bag shows and the menu stays open
    await user.click(fold)
    expect(
      await screen.findByRole('menuitem', { name: 'Go bag' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'Sub-locations of House' }),
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('menuitem', { name: 'Power' })).toBeNull()
  })

  it('user sees the branch of the active location open', async () => {
    render(<SubLocationsActiveDeep />)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('Power'),
    )
    await openMenu()

    // Power, 2 levels deep, shows; the other branch (Car) stays folded
    expect(
      await screen.findByRole('menuitem', { name: 'Power' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Go bag' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Trunk box' })).toBeNull()
  })

  it('user sees the check on the left and the fold arrow at the right end of the row', async () => {
    render(<SubLocationsActiveDeep />)
    await openMenu()

    // The check of the active location comes first, then the name
    const power = await screen.findByRole('menuitem', { name: 'Power' })
    const check = power.firstElementChild
    expect(check?.tagName.toLowerCase()).toBe('svg')
    expect(check).toHaveClass('opacity-100')

    // The fold row of Go bag comes AFTER Go bag in the menu, at the right end
    const items = screen.getAllByRole('menuitem')
    const goBag = items.findIndex((item) => item.textContent === 'Go bag')
    const fold = items.findIndex(
      (item) => item.getAttribute('aria-label') === 'Sub-locations of Go bag',
    )
    expect(goBag).toBeGreaterThanOrEqual(0)
    expect(fold).toBe(goBag + 1)
  })
})

describe('LocationSwitcher search (sub-locations PR W1b)', () => {
  it('user can search the tree and sees a match inside its parents', async () => {
    render(<SubLocations />)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /switch location/i }),
    )
    // Given every branch folded: Power is not shown
    expect(
      await screen.findByRole('menuitem', { name: 'House' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Power' })).toBeNull()

    // When the user types "pow" in the search box
    await user.type(
      screen.getByRole('textbox', { name: 'Search locations' }),
      'pow',
    )

    // Then Power shows with its parents House and Go bag, and nothing else
    expect(
      await screen.findByRole('menuitem', { name: 'Power' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Go bag' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'House' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Car' })).toBeNull()
    // The typed letters stayed in the box (not the menu's type-to-find)
    expect(
      screen.getByRole('textbox', { name: 'Search locations' }),
    ).toHaveValue('pow')
    // No fold arrows while searching
    expect(
      screen.queryByRole('menuitem', { name: 'Sub-locations of House' }),
    ).toBeNull()

    // When the user picks Power, it becomes the active location
    await user.click(screen.getByRole('menuitem', { name: 'Power' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /switch location/i }),
      ).toHaveTextContent('Power'),
    )
  })

  it('user sees a message when no location matches', async () => {
    render(<SubLocations />)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /switch location/i }),
    )
    await user.type(
      await screen.findByRole('textbox', { name: 'Search locations' }),
      'zzz',
    )
    expect(
      await screen.findByText('No location matches “zzz”'),
    ).toBeInTheDocument()
  })

  it('user with one location sees no search box', async () => {
    render(<DefaultOnly />)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /switch location/i }),
    )
    expect(
      await screen.findByRole('menuitem', { name: /manage locations/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('textbox', { name: 'Search locations' }),
    ).toBeNull()
  })
})

describe('LocationSwitcher cloud stories smoke tests', () => {
  it('CloudViewOnly shows View only on the trigger and on the Kitchen row only', async () => {
    asCloudViewerOfKitchen()
    const user = userEvent.setup()
    render(<CloudViewOnly />)

    const trigger = await screen.findByRole('button', {
      name: 'Switch location (current: Kitchen View only)',
    })
    expect(within(trigger).getByText('View only')).toBeInTheDocument()

    await user.click(trigger)
    const items = await screen.findAllByRole('menuitem')
    const withBadge = items
      .filter((i) => within(i).queryByText('View only') !== null)
      .map((i) => i.textContent)
    expect(withBadge).toEqual(['Kitchen View only'])
  })

  it('CloudViewOnlyCompact names the view only state on the compact trigger', async () => {
    asCloudViewerOfKitchen()
    render(<CloudViewOnlyCompact />)

    const trigger = await screen.findByRole('button', {
      name: 'Switch location (current: Kitchen View only)',
    })
    expect(trigger).toHaveTextContent('K')
  })
})
