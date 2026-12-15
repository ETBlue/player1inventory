import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import * as stories from './TargetNotesList.stories'

// The real generated hooks and Apollo React hooks, so the stories'
// `MockedProvider` takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const {
  VendorParticipantAndViewer,
  VendorCartDescriptions,
  ShelfAddANote,
  RecipeViewer,
  NoNote,
  NoLocations,
} = composeStories(stories)

// composeStories does not run the meta's `beforeEach`, so each test runs it.

describe('TargetNotesList stories smoke tests', () => {
  it('VendorParticipantAndViewer shows Edit at the Kitchen and the read-only line at the Cabin', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<VendorParticipantAndViewer />)
    const kitchen = await screen.findByRole('article', {
      name: 'Note for Costco at Kitchen',
    })
    expect(
      await within(kitchen).findByRole('button', { name: 'Edit note' }),
    ).toBeInTheDocument()
    const cabin = await screen.findByRole('article', {
      name: 'Note for Costco at the Cabin',
    })
    expect(
      within(cabin).queryByRole('button', { name: 'Edit note' }),
    ).toBeNull()
    expect(
      screen.getByText('You can read this note, but not change it.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Not this vendor.')).toBeNull()
  })

  it('VendorCartDescriptions shows Edit at the Kitchen and Add a description at the Cabin', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<VendorCartDescriptions />)
    expect(
      await screen.findByRole('button', {
        name: 'Edit the description of Costco at Kitchen',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('The Neihu branch. Park on level 2.'),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', {
        name: 'Add a description of Costco at the Cabin',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Not this vendor.')).toBeNull()
  })

  it('ShelfAddANote offers Add a note at the Kitchen', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<ShelfAddANote />)
    const kitchen = await screen.findByRole('article', {
      name: 'Note for top shelf at Kitchen',
    })
    expect(
      await within(kitchen).findByRole('button', { name: 'Add a note' }),
    ).toBeInTheDocument()
  })

  it('RecipeViewer shows the recipe note with no Edit', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<RecipeViewer />)
    expect(
      await screen.findByText('Use the mild curry powder.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit note' })).toBeNull()
  })

  it('NoNote shows the empty line', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<NoNote />)
    expect(
      await screen.findByText(/No location has a note for/),
    ).toBeInTheDocument()
  })

  it('NoLocations says notes belong to locations', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<NoLocations />)
    expect(
      await screen.findByText(/Notes belong to locations/),
    ).toBeInTheDocument()
  })
})
