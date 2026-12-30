import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aboutOf } from '@/lib/noteAbout'
import { locationNote } from '@/test/noteFixtures'
import {
  type NotesPlace,
  useLocationNotesPlace,
  useNotesPanel,
} from './useNotesPanel'

// The notes button and panel for a location viewer, with descriptions
// (notes descriptions design P2, P7, P8; plan PR B, task B.3). The data hooks
// are stubbed, so each test sets the role, the notes and the location.

const state = vi.hoisted(() => ({
  canEditHere: false,
  isViewerHere: true,
  notes: new Map<string, unknown>(),
  location: {
    id: 'home',
    name: 'My Home',
    description: undefined as string | undefined,
  },
  // `false` while the location list has not loaded: the id names no row
  // yet, so `activeLocation` is undefined (a cold cloud load)
  locationKnown: true,
  // Tells the mounted hook that `location` changed (see `moveLocation`)
  listeners: new Set<() => void>(),
  version: 0,
}))

vi.mock('./useActiveLocation', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useActiveLocation: () => {
      useSyncExternalStore(
        (listener) => {
          state.listeners.add(listener)
          return () => state.listeners.delete(listener)
        },
        () => state.version,
      )
      return {
        activeLocationId: state.location.id,
        activeLocation: state.locationKnown ? state.location : undefined,
        setActiveLocationId: vi.fn(),
      }
    },
    useLocationSwitchBlocker: () => {},
  }
})

/** The provider moves the active location; the mounted hook renders again. */
function moveLocation(id: string, name: string, known: boolean) {
  act(() => {
    state.location = { id, name, description: undefined }
    state.locationKnown = known
    state.version += 1
    for (const listener of state.listeners) listener()
  })
}
vi.mock('./useActiveLocationRights', () => ({
  useActiveLocationRights: () => ({
    canEditHere: state.canEditHere,
    isViewerHere: state.isViewerHere,
  }),
}))
// The warnings section (PR W3) is not this file's subject: no location has
// a warning, and the hook reads no location list.
vi.mock('./useLocationWarnings', () => ({
  useLocationWarnings: () => ({
    countsOf: () => undefined,
    placesOf: (id: string) => [id],
  }),
}))

vi.mock('./useLocationNotes', () => ({
  useLocationNotes: () => ({ data: state.notes }),
  useSetLocationNote: () => ({ setNote: vi.fn() }),
}))

const COSTCO = {
  description: 'Bring the membership card.',
  links: [{ url: 'https://www.costco.com.tw/', kind: 'online-shop' }],
}

const BRANCH = {
  description: 'The Neihu branch.',
  links: [
    { url: 'https://maps.example.com/neihu', kind: 'custom', title: 'Map' },
  ],
}

function Page({
  vendor,
  cart,
}: {
  vendor?: typeof COSTCO
  cart?: typeof BRANCH
}) {
  const locationPlace = useLocationNotesPlace()
  const places: NotesPlace[] = [
    locationPlace,
    {
      target: { kind: 'vendor', id: 'costco' },
      heading: 'Note for Costco at My Home',
      // The Shopping cart page passes the vendor's block, then the cart's
      about: [aboutOf(vendor, 'Costco'), aboutOf(cart, 'Costco at My Home')],
    },
  ]
  const { button, panel } = useNotesPanel(places)
  return (
    <main>
      <span>toolbar</span>
      {button}
      {panel}
    </main>
  )
}

// The open panel holds `NoteDraftGuard`, which blocks route changes with
// TanStack's `useBlocker` and so needs a router (gap G4)
function renderInRouter(ui: ReactNode) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <>{ui}</> }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return render(<RouterProvider router={router} />)
}

beforeEach(() => {
  localStorage.clear()
  state.canEditHere = false
  state.isViewerHere = true
  state.notes = new Map()
  state.location = { id: 'home', name: 'My Home', description: undefined }
  state.locationKnown = true
})

describe('useNotesPanel with descriptions', () => {
  it('location viewer with no note and no description gets no button', () => {
    render(<Page />)
    expect(screen.getByText('toolbar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Notes/ })).toBeNull()
  })

  it('location viewer with only a vendor description sees the button and the description', async () => {
    // Given a viewer, no note, and a vendor with a description and a link
    renderInRouter(<Page vendor={COSTCO} />)

    // Then the button shows, empty, with no dot (P7, P8)
    const button = await screen.findByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('data-note-state', 'empty')
    expect(screen.queryByTestId('notes-new-dot')).toBeNull()

    // When the viewer opens it, the vendor's description and links show
    await userEvent.click(button)
    const panel = screen.getByRole('region', { name: 'Notes' })
    const about = within(panel).getByRole('region', { name: 'About Costco' })
    expect(about).toHaveTextContent('Bring the membership card.')
    expect(
      within(about).getByRole('link', {
        name: 'Online shop (opens in a new tab)',
      }),
    ).toHaveAttribute('target', '_blank')
    // And no note card: the viewer has no note to read
    expect(within(panel).queryByRole('article')).toBeNull()
    // And nothing about the location, which has nothing written
    expect(
      within(panel).queryByRole('region', { name: 'About My Home' }),
    ).toBeNull()
  })

  it('location viewer sees the location description', async () => {
    // Given the active location has a description, and nothing else exists
    state.location = {
      id: 'home',
      name: 'My Home',
      description: 'The kitchen and the hall cupboard.',
    }
    renderInRouter(<Page />)

    // Then the viewer gets the button, and the panel shows it (P2)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Notes, empty' }),
    )
    expect(
      screen.getByRole('region', { name: 'About My Home' }),
    ).toHaveTextContent('The kitchen and the hall cupboard.')
  })

  it('a note still fills the icon, with a description next to it', () => {
    state.notes = new Map([['location', locationNote]])
    render(<Page vendor={COSTCO} />)
    expect(screen.getByRole('button', { name: /^Notes/ })).toHaveAttribute(
      'data-note-state',
      'filled',
    )
  })

  it('location viewer sees the button when only the cart has a description, and the icon stays empty', async () => {
    // Given a viewer, no note, no vendor description, and a cart description
    renderInRouter(<Page cart={BRANCH} />)

    // Then the button shows, empty and with no dot (the cart description is
    // not a note)
    const button = await screen.findByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('data-note-state', 'empty')
    expect(screen.queryByTestId('notes-new-dot')).toBeNull()

    // When the viewer opens it, the cart's description and its link show
    await userEvent.click(button)
    const about = screen.getByRole('region', {
      name: 'About Costco at My Home',
    })
    expect(about).toHaveTextContent('The Neihu branch.')
    expect(
      within(
        within(about).getByRole('list', { name: 'Links of Costco at My Home' }),
      ).getByText('Map'),
    ).toBeInTheDocument()
  })

  it('location viewer sees the vendor description first, then the cart description', async () => {
    // Given a vendor description and a cart description
    renderInRouter(<Page vendor={COSTCO} cart={BRANCH} />)

    // When the viewer opens the panel
    await userEvent.click(
      await screen.findByRole('button', { name: 'Notes, empty' }),
    )

    // Then the two blocks show in that order
    const panel = screen.getByRole('region', { name: 'Notes' })
    const order = Array.from(panel.querySelectorAll('h3')).map(
      (h) => h.textContent,
    )
    expect(order).toEqual(['About Costco', 'About Costco at My Home'])
  })
})

// Bug #724: on a slow network the notes button can be pressed before the
// location list has loaded. The provider then moves from the unknown id to
// the real one, and the panel used to close by itself.
describe('useNotesPanel while the active location loads', () => {
  it('user who opens the notes before the location has loaded keeps the panel open', async () => {
    // Given a cold cloud load: the active id is the sentinel, no row yet
    state.location = { id: 'local', name: '', description: undefined }
    state.locationKnown = false
    renderInRouter(<Page vendor={COSTCO} />)

    // When the person opens the notes
    await userEvent.click(
      await screen.findByRole('button', { name: 'Notes, empty' }),
    )
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()

    // And the location list arrives, so the provider moves to My Home
    moveLocation('home', 'My Home', true)

    // Then the panel is still open, now for My Home
    const panel = screen.getByRole('region', { name: 'Notes' })
    expect(
      within(panel).getByRole('region', { name: 'About Costco' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Notes, empty' }),
    ).toHaveAttribute('aria-expanded', 'true')
  })

  it('user who switches from a loaded location still gets the panel closed', async () => {
    // Given the panel open at My Home, a location that has loaded
    renderInRouter(<Page vendor={COSTCO} />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Notes, empty' }),
    )
    expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()

    // When the active location changes to Cabin
    moveLocation('cabin', 'Cabin', true)

    // Then the panel closes: a panel never follows a real switch
    expect(screen.queryByRole('region', { name: 'Notes' })).toBeNull()
  })
})
