import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { APP_LOAD_WAIT } from '@/test/appLoad'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import * as stories from './template.stories'

// The real generated hooks and Apollo React hooks, so `CloudMember`'s
// `MockedProvider` takes effect. `Default` uses the no-op client.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const { Default, CloudMember } = composeStories(stories)

describe('Add from template page stories smoke tests', () => {
  it('Default shows the overview with the stock box off', async () => {
    render(<Default />)
    expect(
      await screen.findByRole('button', { name: /preview/i }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole(
        'checkbox',
        { name: /Also stock them at/ },
        APP_LOAD_WAIT,
      ),
    ).not.toBeChecked()
  })

  it('CloudMember shows the managers-only note', async () => {
    // composeStories does not run a story's `beforeEach`
    onTestFinished(cloudRoleStorySetup())
    render(<CloudMember />)
    expect(
      await screen.findByText(
        'Only a household owner or manager can add items from the template.',
        undefined,
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
  })
})
