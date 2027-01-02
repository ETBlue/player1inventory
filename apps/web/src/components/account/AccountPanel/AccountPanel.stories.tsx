import { MockedProvider } from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { WithRouterContext } from '@/test/routerContext'
import { AccountPanel } from '.'

// The panel reads `data-mode` from localStorage, so each story sets it in
// `beforeEach`. In cloud mode it calls Clerk's `useUser()`; Storybook aliases
// `@clerk/react` to `.storybook/mocks/clerk.tsx`, whose user has a name, an
// email and both dates. DataModeCard's cloud section calls `useApolloClient()`,
// hence the MockedProvider.
const meta: Meta<typeof AccountPanel> = {
  title: 'Components/Account & Data/AccountPanel',
  component: AccountPanel,
  decorators: [
    (Story) => (
      <MockedProvider mocks={[]}>
        {/* The Access tokens row is a router link */}
        <WithRouterContext>
          <Story />
        </WithRouterContext>
      </MockedProvider>
    ),
  ],
  parameters: {
    layout: 'padded',
  },
}

export default meta
type Story = StoryObj<typeof AccountPanel>

// Local mode: only the data mode card, where a local user signs in to cloud
export const LocalMode: Story = {
  beforeEach() {
    localStorage.setItem('data-mode', 'local')
    return () => localStorage.removeItem('data-mode')
  },
}

// Cloud mode: the account details card, then the data mode card
export const CloudMode: Story = {
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
}

// Compact, in the 224px column the desktop user sidebar gives it
export const CompactCloudMode: Story = {
  args: { compact: true },
  decorators: [
    (Story) => (
      <div className="w-56 bg-background-surface">
        <Story />
      </div>
    ),
  ],
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
}
