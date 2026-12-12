import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
}))

vi.mock('./useActiveLocation', () => ({
  useActiveLocation: () => ({
    activeLocationId: state.location.id,
    activeLocation: state.location,
    setActiveLocationId: vi.fn(),
  }),
}))
vi.mock('./useActiveLocationRights', () => ({
  useActiveLocationRights: () => ({
    canEditHere: state.canEditHere,
    isViewerHere: state.isViewerHere,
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

function Page({ vendor }: { vendor?: typeof COSTCO }) {
  const locationPlace = useLocationNotesPlace()
  const places: NotesPlace[] = [
    locationPlace,
    {
      target: { kind: 'vendor', id: 'costco' },
      heading: 'Note for Costco at My Home',
      about: aboutOf(vendor, 'Costco'),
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

beforeEach(() => {
  localStorage.clear()
  state.canEditHere = false
  state.isViewerHere = true
  state.notes = new Map()
  state.location = { id: 'home', name: 'My Home', description: undefined }
})

describe('useNotesPanel with descriptions', () => {
  it('location viewer with no note and no description gets no button', () => {
    render(<Page />)
    expect(screen.getByText('toolbar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Notes/ })).toBeNull()
  })

  it('location viewer with only a vendor description sees the button and the card', async () => {
    // Given a viewer, no note, and a vendor with a description and a link
    render(<Page vendor={COSTCO} />)

    // Then the button shows, empty, with no dot (P7, P8)
    const button = screen.getByRole('button', { name: 'Notes, empty' })
    expect(button).toHaveAttribute('data-note-state', 'empty')
    expect(screen.queryByTestId('notes-new-dot')).toBeNull()

    // When the viewer opens it, the vendor card shows the description
    await userEvent.click(button)
    const panel = screen.getByRole('region', { name: 'Notes' })
    const card = within(panel).getByRole('article', {
      name: 'Note for Costco at My Home',
    })
    expect(card).toHaveTextContent('Bring the membership card.')
    expect(
      within(card).getByRole('link', { name: /costco\.com\.tw/ }),
    ).toHaveAttribute('target', '_blank')
    // And no card for the location, which has nothing to show
    expect(
      within(panel).queryByRole('article', { name: 'Note for My Home' }),
    ).toBeNull()
  })

  it('location viewer sees the location description on the location card', async () => {
    // Given the active location has a description, and nothing else exists
    state.location = {
      id: 'home',
      name: 'My Home',
      description: 'The kitchen and the hall cupboard.',
    }
    render(<Page />)

    // Then the viewer gets the button, and the location card shows it (P2)
    await userEvent.click(screen.getByRole('button', { name: 'Notes, empty' }))
    expect(
      screen.getByRole('article', { name: 'Note for My Home' }),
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
})
