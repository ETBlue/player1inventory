import { composeStories } from '@storybook/react'
import { render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import * as stories from './index.stories'

// The real generated hooks and Apollo React hooks, so the stories'
// `MockedProvider` takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const {
  OwnerView,
  OrganizerView,
  ParticipantView,
  ParticipantNoDescription,
  NoOrganizer,
  NobodyToAdd,
  BagView,
} = composeStories(stories)

// composeStories does not run a story's `beforeEach`, so each test runs it.
// Each test waits for something that shows only once the roles have loaded.

async function main() {
  return await screen.findByRole('main')
}

describe('Location people page stories smoke tests', () => {
  it('OwnerView shows Add person and a picker on an organizer row', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<OwnerView />)
    const page = await main()
    expect(
      await within(page).findByRole('button', { name: 'Add person' }),
    ).toBeInTheDocument()
    expect(
      await within(page).findByRole('combobox', {
        name: 'Location role of oz',
      }),
    ).toBeInTheDocument()
  })

  it('OrganizerView shows Leave, Remove all items and no picker on the other organizer', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<OrganizerView />)
    const page = await main()
    expect(
      await within(page).findByRole('button', { name: 'Leave location' }),
    ).toBeInTheDocument()
    expect(
      within(page).queryByRole('combobox', { name: 'Location role of oz' }),
    ).toBeNull()
    // The danger zone (households H6, task J.7): organizers only
    expect(
      await within(page).findByRole('button', { name: 'Remove all items' }),
    ).toBeInTheDocument()
    // The name field and Save (since 2026-12-07): organizers only
    expect(within(page).getByRole('textbox', { name: 'Name' })).toHaveValue(
      'my Kitchen',
    )
    expect(within(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('ParticipantView shows Leave and no picker', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<ParticipantView />)
    const page = await main()
    expect(
      await within(page).findByRole('button', { name: 'Leave location' }),
    ).toBeInTheDocument()
    // No role picker; the parent field is there, turned off
    expect(
      within(page).getByRole('combobox', { name: 'Parent location' }),
    ).toBeDisabled()
    expect(within(page).getAllByRole('combobox')).toHaveLength(1)
    // The name read only, and no Save: only an organizer renames
    expect(within(page).getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'readonly',
    )
    expect(within(page).queryByRole('button', { name: 'Save' })).toBeNull()
    // The description shows, read only (notes plan PR 6)
    expect(
      within(page).getByRole('textbox', { name: 'Description' }),
    ).toHaveAttribute('readonly')
  })

  it('ParticipantNoDescription shows the empty Description read only', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<ParticipantNoDescription />)
    const page = await main()
    const field = await within(page).findByRole('textbox', {
      name: 'Description',
    })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('readonly')
  })

  it('NoOrganizer shows the note', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<NoOrganizer />)
    expect(
      await within(await main()).findByText('No organizer'),
    ).toBeInTheDocument()
  })

  it('NobodyToAdd says everyone already has a role', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<NobodyToAdd />)
    expect(
      await within(await main()).findByText(
        'Everyone in this household already has a role at my Kitchen.',
      ),
    ).toBeInTheDocument()
  })

  it('BagView shows the Kitchen people read only, and its parent in the form', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<BagView />)
    const page = await main()
    expect(await within(page).findByText('oz')).toBeInTheDocument()
    expect(page).toHaveTextContent('People come from my Kitchen.')
    expect(
      within(page).queryByRole('button', { name: 'Add person' }),
    ).not.toBeInTheDocument()
    // The field shows as soon as the tree has loaded, but stays off until
    // the viewer's own role has loaded too (`canRename` reads
    // `isOrganizerAt`). The people list ("oz") and the role are two mocked
    // queries that can answer in either order, so wait for the field to turn
    // on rather than read it once.
    const parent = await within(page).findByRole('combobox', {
      name: 'Parent location',
    })
    await waitFor(() => expect(parent).toBeEnabled())
    expect(parent).toHaveTextContent('my Kitchen')
  })
})
