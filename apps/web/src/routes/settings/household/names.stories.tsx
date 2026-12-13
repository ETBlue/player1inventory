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
import {
  createItem,
  createRecipe,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import {
  GetRecipesDocument,
  GetShelvesDocument,
  GetTagsDocument,
  GetTagTypesDocument,
  GetVendorsDocument,
  PantryDataDocument,
} from '@/generated/graphql'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { cloudItem, cloudRecipe, cloudVendor } from '@/test/cloudFixtures'
import {
  CloudRolePage,
  cloudRoleStorySetup,
  ROLE_STORY_LOCATION,
} from '@/test/cloudRoleStory'
import { suggestionPageMocks } from '@/test/nameSuggestionFixtures'

// The "Missing names" page (catalog templates plan PR T3). The local
// stories seed Dexie; the cloud story mocks the six catalog queries for a
// household member. Fixtures stay module-local: a named export of a story
// file becomes a broken story.

const meta = {
  title: 'Pages/Settings/MissingNames',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function LocalPage({ seed }: { seed: () => Promise<void> }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      localStorage.setItem('e2e-skip-onboarding', 'true')
      await db.delete()
      await db.open()
      await seed()
      setReady(true)
    }
    setup()
  }, [seed])

  if (!ready) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/names'],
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

async function seedMissing() {
  await createItem({ names: { en: 'Milk' }, tagIds: [] })
  await createItem({ names: { tw: '豆漿' }, tagIds: [] })
  await createItem({ names: { en: 'Eggs', tw: '雞蛋' }, tagIds: [] })
  await createItem({
    names: { en: 'Juice', tw: '果汁' },
    tagIds: [],
    packageUnitNames: { en: 'bottle' },
  })
  const type = await createTagType({ names: { en: 'Category', tw: '類別' } })
  await createTag({ names: { en: 'Snacks' }, typeId: type.id })
  await createRecipe({ names: { tw: '咖哩飯' } })
  await createVendor('Costco')
}

async function seedComplete() {
  await createItem({ names: { en: 'Eggs', tw: '雞蛋' }, tagIds: [] })
}

// An owner in local mode: names in both directions, with template proposals
export const WithMissingNames: Story = {
  render: () => <LocalPage seed={seedMissing} />,
}

// Every name has both languages
export const NothingMissing: Story = {
  render: () => <LocalPage seed={seedComplete} />,
}

// A household member in cloud: the list and the proposals, read only
const memberMocks = [
  {
    request: {
      query: PantryDataDocument,
      variables: { locationId: ROLE_STORY_LOCATION },
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        items: [
          cloudItem('item-story-milk', 'Milk'),
          cloudItem('item-story-tofu', '豆腐'),
        ],
        itemStocks: [],
      },
    },
  },
  {
    request: { query: GetTagsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { tags: [] } },
  },
  {
    request: { query: GetTagTypesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { tagTypes: [] } },
  },
  {
    request: { query: GetVendorsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: { vendors: [cloudVendor('vendor-story-costco', 'Costco')] },
    },
  },
  {
    request: { query: GetRecipesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: { recipes: [cloudRecipe('recipe-story-curry', '咖哩飯')] },
    },
  },
  {
    request: { query: GetShelvesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { shelves: [] } },
  },
]

export const MemberReadOnly: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/household/names"
      householdRole="member"
      mocks={memberMocks}
    />
  ),
}

// A manager in cloud, with stored AI suggestions (plan PR M2): Milk shows
// the AI text and the template text with a Use button each; 咖哩飯 shows a
// suggestion from a gone account. "Rejected" lists one rejected suggestion.
export const WithSuggestions: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/household/names"
      householdRole="manager"
      mocks={suggestionPageMocks()}
    />
  ),
}

// A household member in cloud, with stored AI suggestions: read only
export const MemberWithSuggestions: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/household/names"
      householdRole="member"
      mocks={suggestionPageMocks()}
    />
  ),
}
