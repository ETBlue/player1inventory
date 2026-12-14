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

const {
  WithMissingNames,
  NothingMissing,
  MemberReadOnly,
  WithSuggestions,
  MemberWithSuggestions,
  LocalWithRejected,
  CloudRejectedBoth,
} = composeStories(stories)

describe('Missing names page stories smoke tests', APP_TEST_TIMEOUT, () => {
  it('WithMissingNames lists names in both directions with proposals', async () => {
    render(<WithMissingNames />)
    expect(
      await screen.findByLabelText(
        'TW name of Milk',
        { selector: 'input' },
        APP_LOAD_WAIT,
      ),
    ).toHaveValue('牛奶')
    expect(
      screen.getByLabelText('EN name of 豆漿', { selector: 'input' }),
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

  it('WithSuggestions shows the AI suggestion next to the template proposal', async () => {
    onTestFinished(cloudRoleStorySetup())
    // The local stories above left items in Dexie: without this the "Copy
    // your offline data" dialog opens over the page
    localStorage.setItem('migration-prompted', 'true')
    onTestFinished(() => localStorage.removeItem('migration-prompted'))
    render(<WithSuggestions />)
    const field = await screen.findByLabelText(
      'TW name of Milk',
      { selector: 'input' },
      APP_LOAD_WAIT,
    )
    expect(await screen.findByText('AI: Bea Member')).toBeInTheDocument()
    expect(field).toHaveValue('鮮奶')
  })

  it('LocalWithRejected hides the rejected Costco proposal', async () => {
    render(<LocalWithRejected />)
    // The data first: Milk's proposal shows
    expect(
      await screen.findByLabelText(
        'TW name of Milk',
        { selector: 'input' },
        APP_LOAD_WAIT,
      ),
    ).toHaveValue('牛奶')
    expect(
      screen.getByLabelText('TW name of Costco', { selector: 'input' }),
    ).toHaveValue('')
  })

  it('CloudRejectedBoth hides the rejected Costco proposal in Waiting', async () => {
    onTestFinished(cloudRoleStorySetup())
    localStorage.setItem('migration-prompted', 'true')
    onTestFinished(() => localStorage.removeItem('migration-prompted'))
    render(<CloudRejectedBoth />)
    expect(
      await screen.findByLabelText(
        'TW name of Milk',
        { selector: 'input' },
        APP_LOAD_WAIT,
      ),
    ).toHaveValue('鮮奶')
    expect(
      screen.getByLabelText('TW name of Costco', { selector: 'input' }),
    ).toHaveValue('')
  })

  it('MemberWithSuggestions shows the AI text read only', async () => {
    onTestFinished(cloudRoleStorySetup())
    render(<MemberWithSuggestions />)
    const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)
    expect(
      await within(main).findByText('鮮奶', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(within(main).queryByRole('textbox')).toBeNull()
  })
})
