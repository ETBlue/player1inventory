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
import { createTag, createTagType } from '@/db/operations'
import { GetTagsDocument, GetTagTypesDocument } from '@/generated/graphql'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { cloudNames } from '@/test/cloudFixtures'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'
import { TagColor } from '@/types'

const meta = {
  title: 'Pages/Settings/Household/Tags/List',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

function TagsListStory() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      // Create sample tag types and tags
      const category = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })
      const location = await createTagType({
        name: 'Location',
        color: TagColor.green,
      })
      const diet = await createTagType({ name: 'Diet', color: TagColor.purple })

      await createTag({ name: 'Organic', typeId: category.id })
      await createTag({ name: 'Fresh', typeId: category.id })
      await createTag({ name: 'Frozen', typeId: category.id })
      await createTag({ name: 'Fridge', typeId: location.id })
      await createTag({ name: 'Pantry', typeId: location.id })
      await createTag({ name: 'Vegan', typeId: diet.id })

      setReady(true)
    }
    setup()
  }, [])

  if (!ready) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/tags'],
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

function WithNestedTagsStory() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      // Create a tag type with nested tags to demonstrate visual hierarchy
      const category = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })

      // Top-level parent tags
      const produce = await createTag({ name: 'Produce', typeId: category.id })
      const dairy = await createTag({ name: 'Dairy', typeId: category.id })

      // Child tags nested under Produce
      await createTag({
        name: 'Vegetables',
        typeId: category.id,
        parentId: produce.id,
      })
      await createTag({
        name: 'Fruits',
        typeId: category.id,
        parentId: produce.id,
      })

      // Child tag nested under Dairy
      await createTag({
        name: 'Cheese',
        typeId: category.id,
        parentId: dairy.id,
      })

      setReady(true)
    }
    setup()
  }, [])

  if (!ready) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/tags'],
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

function WithParentSelectorStory() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      // Create a tag type with existing tags that can serve as parents
      const category = await createTagType({
        name: 'Category',
        color: TagColor.blue,
      })

      // Existing sibling tags — these appear in the parent dropdown when adding
      const produce = await createTag({ name: 'Produce', typeId: category.id })
      await createTag({ name: 'Dairy', typeId: category.id })
      await createTag({
        name: 'Vegetables',
        typeId: category.id,
        parentId: produce.id,
      })

      setReady(true)
    }
    setup()
  }, [])

  if (!ready) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/tags'],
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

function WithNewTagTypeDialogStory() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()

      await createTagType({ name: 'Category', color: TagColor.blue })

      setReady(true)
    }
    setup()
  }, [])

  if (!ready) return <div>Loading...</div>

  // Navigate with a hash that opens the dialog via a click after render
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/tags'],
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

export const Default: Story = {
  render: () => <TagsListStory />,
}

export const WithNestedTags: Story = {
  render: () => <WithNestedTagsStory />,
}

export const WithParentSelector: Story = {
  render: () => <WithParentSelectorStory />,
}

export const WithNewTagTypeDialog: Story = {
  render: () => <WithNewTagTypeDialogStory />,
}

// Households H5 task F.5. A household `member` in cloud mode: the tag types and tags are listed, with no add, edit or delete, and no drag.
const memberTagMocks = [
  {
    request: { query: GetTagTypesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        tagTypes: [
          {
            __typename: 'TagType',
            id: 'tagtype-story-storage',
            name: 'Storage',
            names: cloudNames('Storage'),
            // Long on purpose: the list cuts it to one line, and a member
            // reads it in full with View (*Read only, never hidden*)
            description:
              'Where the item is kept at home. Cold things go in the fridge on the left, frozen things in the big freezer under the stairs.',
            color: 'blue',
          },
        ],
      },
    },
  },
  {
    request: { query: GetTagsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        tags: [
          {
            __typename: 'Tag',
            id: 'tag-story-dairy',
            name: 'Dairy',
            names: cloudNames('Dairy'),
            typeId: 'tagtype-story-storage',
            parentId: null,
            description: null,
          },
        ],
      },
    },
  },
]

export const MemberReadOnly: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/household/tags"
      householdRole="member"
      mocks={memberTagMocks}
    />
  ),
}
