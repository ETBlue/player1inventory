import { ApolloProvider } from '@apollo/client/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { setItemNutrients } from '@/db/referenceOperations'
import type { ItemNutrientWriteInput } from '@/lib/referenceWrites'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'

// The item Nutrients tab (catalog templates design 10.10, plan PR N3b) in
// local mode. "Brown Rice" matches the template row with 3.6 g fibre and
// 7.54 g protein per 100 g.

const meta = {
  title: 'Pages/Item/Detail/Nutrients',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'

function TabStory({
  itemName,
  nutrients,
}: {
  itemName: string
  nutrients: ItemNutrientWriteInput[]
}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [itemId, setItemId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()
      const item = await createItem({ name: itemName, tagIds: [] })
      if (nutrients.length > 0) await setItemNutrients(item.id, nutrients)
      setItemId(item.id)
    }
    setup()
  }, [itemName, nutrients])

  if (!itemId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/items/${itemId}/nutrients`],
    }),
    context: { queryClient },
  })
  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}

const NONE: ItemNutrientWriteInput[] = []

// Brown rice with nothing decided: two suggestions from the template
export const Suggestions: Story = {
  render: () => <TabStory itemName="Brown Rice" nutrients={NONE} />,
}

const DECIDED: ItemNutrientWriteInput[] = [
  {
    nutrientRef: 'b:dietary-fibre',
    level: 'contains',
    amount: 3.6,
    unit: 'g',
    basis: '100g',
    links: [{ url: FDC }],
  },
  {
    nutrientRef: 'b:protein',
    level: 'declined',
    amount: 7.54,
    unit: 'g',
    basis: '100g',
    links: [{ url: FDC }],
  },
]

// Fibre accepted, protein declined: the nutrients, the declined fold and
// the derived effects
export const AcceptedAndDeclined: Story = {
  render: () => <TabStory itemName="Brown Rice" nutrients={DECIDED} />,
}

const BY_HAND: ItemNutrientWriteInput[] = [
  { nutrientRef: 'b:epa-dha', level: 'high' },
]

// An item the template does not know, with a nutrient added by hand
export const AddedByHand: Story = {
  render: () => <TabStory itemName="Salmon Fillet" nutrients={BY_HAND} />,
}
