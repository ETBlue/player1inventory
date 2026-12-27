import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import * as stories from './access-tokens.stories'

// The real generated hooks and Apollo React hooks, so the stories'
// `MockedProvider` takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const { ActiveTab, RevokedTab } = composeStories(stories)

// composeStories does not run a story's `beforeEach`, so each test runs it.

describe('Access tokens page stories smoke tests', () => {
  it('ActiveTab lists the working tokens only', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<ActiveTab />)
    expect(
      await screen.findByText('Claude Code on my laptop'),
    ).toBeInTheDocument()
    expect(screen.getByText('Shopping agent')).toBeInTheDocument()
    expect(screen.queryByText('Old agent')).toBeNull()
  })

  it('RevokedTab lists the revoked and the expired token', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<RevokedTab />)
    expect(await screen.findByText('Old agent')).toBeInTheDocument()
    expect(screen.getByText('Trial')).toBeInTheDocument()
    expect(screen.queryByText('Claude Code on my laptop')).toBeNull()
  })
})
