import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'
import { noopApolloClient } from '@/test/apolloStub'
import { EffectFilterSummary } from './EffectFilterSummary'

// The line under an active effect filter (catalog templates plan PR N5)
const queryClient = new QueryClient()

const meta = {
  title: 'Components/Reference/EffectFilterSummary',
  component: EffectFilterSummary,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <ApolloProvider client={noopApolloClient}>
        <QueryClientProvider client={queryClient}>
          <div className="max-w-sm">
            <Story />
          </div>
        </QueryClientProvider>
      </ApolloProvider>
    ),
  ],
  args: {
    picks: [{ effectRef: 'b:inflammation', direction: 'lowers' }],
    levelCounts: { authorised: 0, review: 4, mixed: 7, household: 1 },
    bothWaysCount: 3,
    strongestLevel: undefined,
    onStrongestChange: fn(),
  },
} satisfies Meta<typeof EffectFilterSummary>

export default meta
type Story = StoryObj<typeof meta>

// 12 items, 3 of them "both ways"
export const Default: Story = {}

// The person pressed "systematic review 4": the main list shows those 4
export const OneLevel: Story = { args: { strongestLevel: 'review' } }

// No item goes both ways: no "Both ways" link
export const NoBothWays: Story = { args: { bothWaysCount: 0 } }

// The answer is not there yet
export const Loading: Story = { args: { isLoading: true } }
