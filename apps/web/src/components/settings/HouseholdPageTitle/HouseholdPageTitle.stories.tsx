import { MockedProvider } from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { GetHouseholdDocument } from '@/generated/graphql'
import { WithRouterContext } from '@/test/routerContext'
import { HouseholdPageTitle } from '.'

// The title of a household settings page, inside a phone top bar. On a phone
// it is a switcher to the other pages of the household sidebar group; on a
// desktop screen (Storybook's own width) it is plain text, so these stories
// set the viewport to a phone. Fixtures stay module-local: CSF turns every
// named export into a story.

const ownerHousehold = {
  __typename: 'Household' as const,
  id: 'household-1',
  name: 'The Lin home',
  description: null,
  role: 'owner' as const,
  hasOwner: true,
  maxLocationDepth: 4,
  pendingTransfer: null,
}

function Frame({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <WithRouterContext initialPath="/settings/household/locations">
        <div className="w-80 border-b-2 border-accessory-default bg-background-surface px-3 py-2">
          <h1>{children}</h1>
        </div>
      </WithRouterContext>
    </QueryClientProvider>
  )
}

const meta: Meta<typeof HouseholdPageTitle> = {
  title: 'Components/Household/HouseholdPageTitle',
  component: HouseholdPageTitle,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}

export default meta
type Story = StoryObj<typeof HouseholdPageTitle>

// Local mode: six pages, no Members and no Activity.
export const LocalMode: Story = {
  args: { current: '/settings/household/locations' },
  decorators: [
    (Story) => (
      <MockedProvider mocks={[]}>
        <Frame>
          <Story />
        </Frame>
      </MockedProvider>
    ),
  ],
  beforeEach() {
    localStorage.setItem('data-mode', 'local')
    return () => localStorage.removeItem('data-mode')
  },
}

// Cloud mode, a household owner: all eight pages, Members second and
// Activity last. The current page is Members.
export const CloudOwner: Story = {
  args: { current: '/settings/household/members' },
  decorators: [
    (Story) => (
      <MockedProvider
        mocks={[
          {
            request: { query: GetHouseholdDocument },
            result: { data: { household: ownerHousehold } },
            maxUsageCount: Number.POSITIVE_INFINITY,
          },
        ]}
      >
        <Frame>
          <Story />
        </Frame>
      </MockedProvider>
    ),
  ],
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
}
