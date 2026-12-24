// The Settings Items tabs with an active effect filter (catalog templates
// plan PR N5, design 10.11.2): the "Both ways" rows come after the other
// rows, under their heading, and still count for Select all shown.
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { TagColor } from '@/types'

let queryClient: QueryClient

beforeEach(async () => {
  for (const table of [
    db.items,
    db.itemStocks,
    db.tags,
    db.tagTypes,
    db.vendors,
    db.recipes,
    db.shelves,
    db.itemNutrients,
    db.nutrientEffects,
  ]) {
    await table.clear()
  }
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

function renderAt(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] })
  const router = createRouter({ routeTree, history })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

const make = (name: string) =>
  createItem({
    name,
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 0,
    unpackedQuantity: 0,
    consumeAmount: 1,
    tagIds: [],
    vendorIds: [],
  })

// Salmon lowers inflammatory markers; Aged Cheese lowers AND (by the
// household's own link) raises them; White Rice has no nutrient.
async function seed() {
  const salmon = await make('Salmon')
  const cheese = await make('Aged Cheese')
  await make('White Rice')
  await db.itemNutrients.bulkAdd([
    {
      id: 'n1',
      itemId: salmon.id,
      nutrientRef: 'b:epa-dha',
      level: 'contains',
      links: [],
    },
    {
      id: 'n2',
      itemId: cheese.id,
      nutrientRef: 'b:carotenoids',
      level: 'contains',
      links: [],
    },
    {
      id: 'n3',
      itemId: cheese.id,
      nutrientRef: 'b:histamine',
      level: 'contains',
      links: [],
    },
  ])
  await db.nutrientEffects.add({
    id: 'own-link',
    nutrientRef: 'b:histamine',
    effectRef: 'b:inflammation',
    direction: 'raises',
    links: [],
    updatedAt: new Date(),
  })
}

const tabs: { tab: string; url: () => Promise<string> }[] = [
  {
    tab: 'tag',
    url: async () => {
      const type = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const tag = await createTag({ name: 'Dairy', typeId: type.id })
      return `/settings/household/tags/${tag.id}/items`
    },
  },
  {
    tab: 'vendor',
    url: async () =>
      `/settings/household/vendors/${(await createVendor('Costco')).id}/items`,
  },
  {
    tab: 'recipe',
    url: async () =>
      `/settings/household/recipes/${(await createRecipe({ name: 'Pancakes' })).id}/items`,
  },
  {
    tab: 'shelf',
    url: async () => {
      const shelf = await createShelf({
        name: 'Fridge',
        type: 'selection',
        order: 0,
        itemIds: [],
      })
      return `/settings/household/shelves/${shelf.id}/items`
    },
  },
  {
    tab: 'location',
    url: async () =>
      `/settings/household/locations/${(await createLocation('Office')).id}/items`,
  },
]

describe('Settings Items tabs: the effect filter', () => {
  for (const { tab, url } of tabs) {
    it(`user sees the "both ways" item last, under its heading, on the ${tab} Items tab`, async () => {
      // Given the three items, and the tab filtered by "Inflammatory markers ↓"
      await seed()
      renderAt(`${await url()}?f_effects=b%3Ainflammation%3Alowers`)

      // Then the heading comes after the salmon and before the cheese
      const heading = await screen.findByRole(
        'heading',
        {
          name: 'Both ways: 1 item also raises inflammatory markers',
        },
        { timeout: 5000 },
      )
      const salmon = await screen.findByText('Salmon')
      const cheese = screen.getByText('Aged Cheese')
      expect(
        salmon.compareDocumentPosition(heading) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(
        heading.compareDocumentPosition(cheese) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      // And the rice is hidden
      expect(screen.queryByText('White Rice')).not.toBeInTheDocument()
    })
  }
})

describe('Settings Items tabs: the "both ways" rows', () => {
  it('user sees the assigned "both ways" rows first, as in the main list', async () => {
    // Given the three items, and a Blue Cheese (both ways too) that the
    // vendor already has
    await seed()
    const vendor = await createVendor('Costco')
    const blue = await createItem({
      name: 'Blue Cheese',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [vendor.id],
    })
    await db.itemNutrients.bulkAdd([
      {
        id: 'n4',
        itemId: blue.id,
        nutrientRef: 'b:carotenoids',
        level: 'contains',
        links: [],
      },
      {
        id: 'n5',
        itemId: blue.id,
        nutrientRef: 'b:histamine',
        level: 'contains',
        links: [],
      },
    ])

    // When the vendor's Items tab is filtered by "Inflammatory markers ↓"
    renderAt(
      `/settings/household/vendors/${vendor.id}/items?f_effects=b%3Ainflammation%3Alowers`,
    )

    // Then the assigned Blue Cheese comes before the Aged Cheese, both
    // under the "Both ways" heading
    const heading = await screen.findByRole(
      'heading',
      { name: 'Both ways: 2 items also raise inflammatory markers' },
      { timeout: 5000 },
    )
    const blueRow = await screen.findByText('Blue Cheese')
    const aged = screen.getByText('Aged Cheese')
    expect(
      heading.compareDocumentPosition(blueRow) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      blueRow.compareDocumentPosition(aged) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And the Blue Cheese keeps its ticked state
    expect(screen.getByRole('checkbox', { name: /Blue Cheese/ })).toBeChecked()
  })
})
