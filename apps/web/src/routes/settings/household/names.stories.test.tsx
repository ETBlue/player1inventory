import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import * as stories from './names.stories'

// The real generated hooks and Apollo React hooks, so the `MockedProvider`
// of `MemberReadOnly` takes effect. `setup.ts` stubs both for every other
// test. The local stories read Dexie, and their Apollo hooks skip.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const { WithMissingNames, NothingMissing, MemberReadOnly } =
  composeStories(stories)

describe('Missing names page stories smoke tests', APP_TEST_TIMEOUT, () => {
  it('WithMissingNames lists names in both directions with proposals', async () => {
    render(<WithMissingNames />)
    expect(
      await screen.findByRole(
        'textbox',
        { name: 'TW name of Milk' },
        APP_LOAD_WAIT,
      ),
    ).toHaveValue('牛奶')
    expect(
      screen.getByRole('textbox', { name: 'EN name of 豆漿' }),
    ).toHaveValue('Soy Milk')
  })

  it('NothingMissing says every name has both languages', async () => {
    render(<NothingMissing />)
    expect(
      await screen.findByText('No missing names', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('MemberReadOnly lists the names read only', async () => {
    // composeStories does not run a story's `beforeEach`, so it runs here
    onTestFinished(cloudRoleStorySetup())
    render(<MemberReadOnly />)
    const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)
    // The data first: the vendor proposal from the template
    expect(
      await within(main).findByText('好市多', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(
      await within(main).findByText(
        'Only a household owner or manager can add or change these.',
      ),
    ).toBeInTheDocument()
    expect(within(main).queryByRole('textbox')).toBeNull()
    expect(within(main).queryByRole('button', { name: /^Approve/ })).toBeNull()
  })
})
