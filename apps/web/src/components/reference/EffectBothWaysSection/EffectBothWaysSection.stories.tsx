import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { noopApolloClient } from '@/test/apolloStub'
import { EffectBothWaysSection } from './EffectBothWaysSection'

// The "Both ways" section at the end of an item list (catalog templates
// plan PR N5). It reads the picks from the URL, so each story sets one.
const queryClient = new QueryClient()

function withUrl(search: string) {
  return (Story: () => React.JSX.Element) => {
    const router = createRouter({
      routeTree: createRootRoute({ component: () => <Story /> }),
    })
    window.history.replaceState(null, '', `/${search}`)
    return (
      <ApolloProvider client={noopApolloClient}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApolloProvider>
    )
  }
}

const meta = {
  title: 'Components/Reference/EffectBothWaysSection',
  component: EffectBothWaysSection,
  parameters: { layout: 'padded' },
  args: {
    count: 2,
    children: (
      <>
        <div className="bg-background-surface px-3 py-2">Aged Cheese</div>
        <div className="bg-background-surface px-3 py-2">Kimchi</div>
      </>
    ),
  },
} satisfies Meta<typeof EffectBothWaysSection>

export default meta
type Story = StoryObj<typeof meta>

// "Inflammatory markers ↓": the items that also raise them
export const Lowers: Story = {
  decorators: [withUrl('?f_effects=b%3Ainflammation%3Alowers')],
}

// "Alertness ↑", authorised only: the intro says the level
export const RaisesAuthorisedOnly: Story = {
  decorators: [
    withUrl('?f_effects=b%3Aalertness%3Araises&f_evidence=authorised'),
  ],
}
