import { MockedProvider } from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { WithRouterContext } from '@/test/routerContext'
import { UserSidebar } from './UserSidebar'

// The user views on their own, in the same 224px column `Sidebar` gives them.
// They are rendered directly rather than through `Sidebar`, so the story shows
// them at any canvas width (`Sidebar` shows them only on desktop, after the
// 👤 Account or ⚙ Preferences button is pressed). No router: no links.
const meta: Meta<typeof UserSidebar> = {
  title: 'Components/App Shell/Sidebar/UserSidebar',
  component: UserSidebar,
  args: { view: 'account', onBack: fn() },
  decorators: [
    (Story) => (
      <MockedProvider mocks={[]}>
        <nav
          aria-label="Sidebar navigation"
          className="flex flex-col w-56 min-h-dvh bg-background-surface border-r border-accessory-default"
        >
          {/* The Access tokens row of the Account panel is a router link */}
          <WithRouterContext>
            <Story />
          </WithRouterContext>
        </nav>
      </MockedProvider>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
  },
}

export default meta
type Story = StoryObj<typeof UserSidebar>

// Account, local mode: the heading says Account, and only the data mode card
export const AccountLocalMode: Story = {
  beforeEach() {
    localStorage.setItem('data-mode', 'local')
    return () => localStorage.removeItem('data-mode')
  },
}

// Account, cloud mode: the heading is the user's name, and the account card
// leads
export const AccountCloudMode: Story = {
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
}

// Preferences: theme and language, the same in both modes
export const Preferences: Story = {
  args: { view: 'preferences' },
}
