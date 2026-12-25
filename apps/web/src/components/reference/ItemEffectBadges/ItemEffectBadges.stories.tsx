import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ItemEffectLinkView } from '@/lib/referenceView'
import { noopApolloClient } from '@/test/apolloStub'
import type { EvidenceLevel } from '@/types'
import { ItemEffectBadges } from './ItemEffectBadges'

// What an active effect filter adds to an item card (catalog templates plan
// PR N5). The names and sources come from the built-in reference data.
const queryClient = new QueryClient()

function link(
  nutrientKey: string,
  direction: 'lowers' | 'raises',
  evidence: EvidenceLevel,
  origin: 'builtIn' | 'own' = 'builtIn',
): ItemEffectLinkView {
  return {
    linkRef:
      origin === 'builtIn' ? `b:${nutrientKey}>inflammation` : 'h:own-link',
    origin,
    nutrientRef: `b:${nutrientKey}`,
    effectRef: 'b:inflammation',
    direction,
    evidence,
    viaRefs: [`b:${nutrientKey}`],
  }
}

const meta = {
  title: 'Components/Reference/ItemEffectBadges',
  component: ItemEffectBadges,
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
} satisfies Meta<typeof ItemEffectBadges>

export default meta
type Story = StoryObj<typeof meta>

// Salmon under "Inflammatory markers ↓": one badge, its strongest level
export const Main: Story = {
  args: {
    entry: {
      group: 'main',
      match: {
        itemId: 'salmon',
        strongestEvidence: 'review',
        matches: [
          {
            effectRef: 'b:inflammation',
            direction: 'lowers',
            lowers: [link('epa-dha', 'lowers', 'review')],
            raises: [],
          },
        ],
      },
    },
  },
}

// An aged cheese with a household link "histamine raises inflammatory
// markers": both badges, each in the colour of its own direction (green
// for lowers, red for raises), like the Effects menu
export const BothWays: Story = {
  args: {
    entry: {
      group: 'bothWays',
      match: {
        itemId: 'cheese',
        strongestEvidence: 'review',
        matches: [
          {
            effectRef: 'b:inflammation',
            direction: 'lowers',
            lowers: [
              link('carotenoids', 'lowers', 'review'),
              link('vitamin-c', 'lowers', 'mixed'),
            ],
            raises: [link('histamine', 'raises', 'household', 'own')],
          },
        ],
      },
    },
  },
}
