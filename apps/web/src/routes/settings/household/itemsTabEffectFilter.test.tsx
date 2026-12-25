// The Settings Items tabs with an active effect filter (catalog templates
// plan PR N5): ONE list in the normal assigned-first order. An item with
// links in both directions stays in it with both badges (owner review of
// PR #707, round 2).
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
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

/** The row of an item name: the nearest box that holds its badges. */
function rowOf(name: HTMLElement): HTMLElement {
  let node: HTMLElement | null = name
  while (node && !node.querySelector('[data-effect-badges]')) {
    node = node.parentElement
  }
  if (!node) throw new Error('no row with badges')
  return node
}

describe('Settings Items tabs: the effect filter', () => {
  for (const { tab, url } of tabs) {
    it(`user sees an item with links in both directions in the one list, with both badges, on the ${tab} Items tab`, async () => {
      // Given the three items, and the tab filtered by "Inflammatory markers ↓"
      await seed()
      renderAt(`${await url()}?f_effects=b%3Ainflammation%3Alowers`)

      // Then the cheese shows with a badge for each direction
      const cheese = await screen.findByText('Aged Cheese', undefined, {
        timeout: 5000,
      })
      const row = rowOf(cheese)
      expect(
        await within(row).findByRole('button', {
          name: 'Inflammatory markers, raises, evidence: added by the household',
        }),
      ).toBeInTheDocument()
      expect(
        within(row).getByRole('button', {
          name: 'Inflammatory markers, lowers, evidence: systematic review',
        }),
      ).toBeInTheDocument()
      expect(screen.getByText('Salmon')).toBeInTheDocument()
      // And there is no "Both ways" section; the rice is hidden
      expect(
        screen.queryByRole('heading', { name: /Both ways/ }),
      ).not.toBeInTheDocument()
      expect(screen.queryByText('White Rice')).not.toBeInTheDocument()
    })
  }
})

describe('Settings Items tabs: the order with an effect pick', () => {
  it('user sees the assigned rows first, also an item with links in both directions', async () => {
    // Given the three items, and a Blue Cheese (links in both directions)
    // that the vendor already has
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

    // Then the assigned Blue Cheese comes first, before the unassigned
    // salmon and aged cheese, and keeps its ticked state
    const blueRow = await screen.findByText('Blue Cheese', undefined, {
      timeout: 5000,
    })
    for (const other of ['Salmon', 'Aged Cheese']) {
      expect(
        blueRow.compareDocumentPosition(screen.getByText(other)) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    }
    expect(screen.getByRole('checkbox', { name: /Blue Cheese/ })).toBeChecked()
  })
})
