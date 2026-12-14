// The smoke test of the cloud story `CloudNameProposals` (catalog templates
// plan PR M2c). Its own file, because it needs the real generated hooks and
// Apollo React hooks (for `MockedProvider`), and the other stories of
// `index.stories.tsx` run with the stubs of `src/test/setup.ts`.
import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { cloudRoleStorySetup } from '@/test/cloudRoleStory'
import * as stories from './index.stories'

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const { CloudNameProposals } = composeStories(stories)

describe('Item Info tab cloud story', APP_TEST_TIMEOUT, () => {
  it('CloudNameProposals lists the AI suggestion and the template proposal', async () => {
    onTestFinished(cloudRoleStorySetup())
    const user = userEvent.setup()
    render(<CloudNameProposals />)
    const tw = await screen.findByRole(
      'combobox',
      { name: 'Name (Traditional Chinese)' },
      APP_LOAD_WAIT,
    )
    await user.click(tw)
    const list = await screen.findByRole('listbox', {
      name: 'Proposals for the Traditional Chinese name',
    })
    expect(await within(list).findByText('鮮奶')).toBeInTheDocument()
    expect(within(list).getByText('牛奶')).toBeInTheDocument()
  })
})
