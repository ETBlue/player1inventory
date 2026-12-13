import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { setLocationNote } from '@/db/operations'
import { noopApolloClient } from '@/test/apolloStub'
import {
  ACTIVE_LOCAL_LOCATION,
  asHouseholdMember,
  asLocationRole,
  NO_ROLE_LOCATION,
  OTHER_LOCATION,
  resetRole,
  VIEWER_LOCATION,
} from '@/test/rolePermissions'
import type { Location, NoteTarget } from '@/types'
import { TargetNotesList } from '.'
import type { RowNoteTarget } from './TargetNotesList'

// The Notes tab of the vendor, shelf and recipe Settings pages (notes
// descriptions plan PR A, task A.1). Local mode, real Dexie; the roles come
// through the same rules the app uses (`test/rolePermissions.ts`).
//
// The fixtures follow the location rule: Home (`'local'`) is the ACTIVE
// location (the fallback of `useActiveLocation`), and the notes that matter
// are at Cabin, which is not. Each location also has a note for ANOTHER row
// of the same kind, and a note for a row of ANOTHER kind with the SAME id.

vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

// One location's read can be made to fail (the row error test)
const failRead = vi.hoisted(() => ({ locationId: null as string | null }))
vi.mock('@/db/operations', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...real,
    getLocationNotes: async (locationId: string) => {
      if (locationId === failRead.locationId) throw new Error('read failed')
      return real.getLocationNotes(locationId)
    },
  }
})

const HOME = ACTIVE_LOCAL_LOCATION
const CABIN = OTHER_LOCATION
const ACME: RowNoteTarget = { kind: 'vendor', id: 'acme' }
const SHARED_ID = 'row-1'

async function putLocations(rows: [id: string, name: string][]) {
  const now = new Date('2026-12-01T00:00:00Z')
  await db.locations.bulkPut(
    rows.map(
      ([id, name], order): Location => ({
        id,
        name,
        order,
        isDefault: order === 0,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  )
}

const note = (locationId: string, target: NoteTarget, text: string) =>
  setLocationNote(locationId, target, text, null)

function renderList(target: RowNoteTarget, name: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <TargetNotesList target={target} name={name} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

/** The card of one location, by its heading. */
const card = (heading: string | RegExp) =>
  screen.findByRole('article', { name: heading })

describe('TargetNotesList', () => {
  beforeEach(async () => {
    await Promise.all([db.locations.clear(), db.locationNotes.clear()])
    await putLocations([
      [HOME, 'Home'],
      [CABIN, 'Cabin'],
    ])
    failRead.locationId = null
  })

  afterEach(() => {
    resetRole()
  })

  it('user sees the row note of every location, also one that is not the active location', async () => {
    // Given a note for Acme at Home and at Cabin (not the active one)
    await note(HOME, ACME, 'Home wants the big bags')
    await note(CABIN, ACME, 'Cabin wants coffee')

    // When the Notes tab shows
    renderList(ACME, 'Acme')

    // Then both notes show, each under its own location's heading
    const cabin = await card('Note for Acme at Cabin')
    expect(within(cabin).getByText('Cabin wants coffee')).toBeInTheDocument()
    const home = await card('Note for Acme at Home')
    expect(
      within(home).getByText('Home wants the big bags'),
    ).toBeInTheDocument()
  })

  it('user does not see a note about another vendor, nor a shelf note with the same id', async () => {
    // Given, at Cabin, a note for another vendor (written first) and a shelf
    // note with the same id string, and the Acme note
    await note(CABIN, { kind: 'vendor', id: 'other' }, 'About another vendor')
    await note(CABIN, { kind: 'shelf', id: 'acme' }, 'About a shelf')
    await note(CABIN, ACME, 'About Acme')

    // When the Notes tab shows
    renderList(ACME, 'Acme')

    // Then only the Acme note shows
    const cabin = await card('Note for Acme at Cabin')
    expect(within(cabin).getByText('About Acme')).toBeInTheDocument()
    expect(screen.queryByText('About another vendor')).toBeNull()
    expect(screen.queryByText('About a shelf')).toBeNull()
  })

  it('location participant sees Edit at one location, and a viewer at the other sees the read-only line and no Edit', async () => {
    // Given a participant at Home and a viewer at Cabin, with a note at both
    asLocationRole('participant')
    await note(HOME, ACME, 'Home note')
    await note(CABIN, ACME, 'Cabin note')

    // When the Notes tab shows
    renderList(ACME, 'Acme')

    // Then Home has Edit; Cabin has no Edit, and says it is read only
    const home = await card('Note for Acme at Home')
    expect(
      within(home).getByRole('button', { name: 'Edit note' }),
    ).toBeInTheDocument()
    const cabin = await card('Note for Acme at Cabin')
    expect(within(cabin).getByText('Cabin note')).toBeInTheDocument()
    expect(
      within(cabin).queryByRole('button', { name: 'Edit note' }),
    ).toBeNull()
    expect(
      screen.getAllByText('You can read this note, but not change it.'),
    ).toHaveLength(1)
  })

  it('a viewer location with no note is not listed; a participant location with no note shows Add a note', async () => {
    // Given a participant at Home and a viewer at Cabin, and no Acme note
    asLocationRole('participant')
    await note(CABIN, { kind: 'vendor', id: 'other' }, 'Another vendor')

    // When the Notes tab shows
    renderList(ACME, 'Acme')

    // Then Home offers Add a note, and Cabin is not listed
    const home = await card('Note for Acme at Home')
    expect(
      within(home).getByRole('button', { name: 'Add a note' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('article', { name: 'Note for Acme at Cabin' }),
    ).toBeNull()
    expect(screen.queryByText(/No location has a note/)).toBeNull()
  })

  it('user can save a note at the second location, and the write names that location and the target', async () => {
    // Given a viewer at Home (the active, first location) and a participant
    // at Cabin
    asLocationRole('viewer')
    renderList(ACME, 'Acme')
    const user = userEvent.setup()

    // When the user adds a note on the Cabin card
    const cabin = await card('Note for Acme at Cabin')
    await user.click(within(cabin).getByRole('button', { name: 'Add a note' }))
    await user.type(within(cabin).getByLabelText('Add a note'), 'Buy filters')
    await user.click(within(cabin).getByRole('button', { name: 'Save' }))

    // Then the note is stored at Cabin, for Acme, and nowhere else
    await waitFor(async () => {
      const rows = await db.locationNotes.toArray()
      expect(rows.map((r) => [r.locationId, r.targetKey, r.text])).toEqual([
        [CABIN, 'vendor:acme', 'Buy filters'],
      ])
    })
    // And the Cabin card shows it. The card is looked up again after the
    // save (the list may render it anew), and this one check waits longer:
    // under machine load the read after the save can take over 1 s
    const cabinAfter = await card('Note for Acme at Cabin')
    expect(
      await within(cabinAfter).findByText('Buy filters', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('a changed note keeps the draft and shows the new note', async () => {
    // Given a note at Cabin that the user starts to edit
    await note(CABIN, ACME, 'First text')
    renderList(ACME, 'Acme')
    const user = userEvent.setup()
    const cabin = await card('Note for Acme at Cabin')
    await user.click(within(cabin).getByRole('button', { name: 'Edit note' }))
    const field = within(cabin).getByLabelText('Edit note')
    await user.clear(field)
    await user.type(field, 'My draft')

    // When someone else changes the note before the user saves
    const stored = await db.locationNotes.get({
      locationId: CABIN,
      targetKey: 'vendor:acme',
    })
    await setLocationNote(CABIN, ACME, 'Their text', stored?.updatedAt ?? null)
    await user.click(within(cabin).getByRole('button', { name: 'Save' }))

    // Then the draft stays, the message says why, and their note shows
    expect(
      await within(cabin).findByText(/Someone changed this note/),
    ).toBeInTheDocument()
    expect(within(cabin).getByLabelText('Edit note')).toHaveValue('My draft')
    expect(await within(cabin).findByText('Their text')).toBeInTheDocument()
  })

  it('a shelf target and a recipe target show the shelf and recipe headings', async () => {
    // Given, at Cabin, a shelf note and a recipe note with the same id, and a
    // vendor note with that id too
    await note(CABIN, { kind: 'vendor', id: SHARED_ID }, 'Vendor text')
    await note(CABIN, { kind: 'shelf', id: SHARED_ID }, 'Shelf text')
    await note(CABIN, { kind: 'recipe', id: SHARED_ID }, 'Recipe text')

    // When the shelf Notes tab shows
    renderList({ kind: 'shelf', id: SHARED_ID }, 'top shelf')

    // Then the shelf note shows under the shelf heading, and no other note
    const shelf = await card('Note for top shelf at Cabin')
    expect(within(shelf).getByText('Shelf text')).toBeInTheDocument()
    expect(screen.queryByText('Vendor text')).toBeNull()
    expect(screen.queryByText('Recipe text')).toBeNull()
  })

  it('a recipe target shows the recipe note under the recipe heading', async () => {
    await note(CABIN, { kind: 'vendor', id: SHARED_ID }, 'Vendor text')
    await note(CABIN, { kind: 'recipe', id: SHARED_ID }, 'Recipe text')

    renderList({ kind: 'recipe', id: SHARED_ID }, 'curry')

    const recipe = await card('Note for curry at Cabin')
    expect(within(recipe).getByText('Recipe text')).toBeInTheDocument()
    expect(screen.queryByText('Vendor text')).toBeNull()
  })

  it('user sees the empty line when no location shows a note', async () => {
    // Given a person who is a viewer at one location and has no role at the
    // other, and no Acme note anywhere
    await db.locations.clear()
    await putLocations([
      [VIEWER_LOCATION, 'Garage'],
      [NO_ROLE_LOCATION, 'Office'],
    ])
    asHouseholdMember()
    await note(VIEWER_LOCATION, { kind: 'vendor', id: 'other' }, 'Other')

    // When the Notes tab shows
    renderList(ACME, 'Acme')

    // Then it says no location has a note for Acme
    expect(
      await screen.findByText(/No location has a note for/),
    ).toHaveTextContent('No location has a note for Acme yet.')
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('user with no location sees the line that notes belong to locations', async () => {
    await db.locations.clear()

    renderList(ACME, 'Acme')

    expect(
      await screen.findByText(/Notes belong to locations/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/No location has a note/)).toBeNull()
  })

  it('one row with a failed read shows its error line and the other rows still show', async () => {
    // Given Home's read fails, and Cabin has a note
    failRead.locationId = HOME
    await note(CABIN, ACME, 'Cabin note')

    // When the Notes tab shows
    renderList(ACME, 'Acme')

    // Then Home says its note could not load, and Cabin's note shows
    expect(
      await screen.findByText('Could not load the note of Home.'),
    ).toBeInTheDocument()
    const cabin = await card('Note for Acme at Cabin')
    expect(within(cabin).getByText('Cabin note')).toBeInTheDocument()
  })
})
