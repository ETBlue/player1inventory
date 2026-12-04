import { ApolloProvider } from '@apollo/client/react'
import { MockedProvider } from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { db } from '@/db'
import { GetLocationsDocument, PantryDataDocument } from '@/generated/graphql'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import { noopApolloClient } from '@/test/apolloStub'
import { DEFAULT_LOCATION_ID, TagColor } from '@/types'
import { NewItemDialog, type NewItemDialogContext } from './NewItemDialog'

const meta = {
  title: 'Components/Item/NewItemDialog',
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

// Seeds a small catalog: some items stocked in the active ('local') location
// and some only existing globally (not stocked here) so the combobox shows both
// selectable and already-stocked rows.
//
// `withTags` adds two tag types with tags, so the Add Item Tags section shows
// (template fill form task F.9; with no tag type it is left out, T27). The
// Preservation type holds 冷藏 (Refrigerated), a tag the Soy Milk template
// names.
function DialogHarness({
  initialName,
  withTags = false,
  context,
}: {
  initialName?: string
  withTags?: boolean
  context?: NewItemDialogContext
}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()
      const now = new Date()
      // `targetUnit` and `consumeAmount` are global stock CONFIGURATION and
      // live on `Item` since the v16 migration. Only the quantities are
      // per-location, so they are the only stock fields on `ItemStock`.
      const ensureItem = async (id: string, name: string) => {
        await db.items.put({
          id,
          name,
          tagIds: [],
          targetUnit: 'package',
          consumeAmount: 1,
          createdAt: now,
          updatedAt: now,
        })
      }
      const ensureStock = async (itemId: string) => {
        await db.itemStocks.put({
          id: `stock-${itemId}`,
          itemId,
          locationId: DEFAULT_LOCATION_ID,
          targetQuantity: 0,
          refillThreshold: 0,
          packedQuantity: 2,
          unpackedQuantity: 0,
          createdAt: now,
          updatedAt: now,
        })
      }
      // Stocked here (shown disabled / "already here")
      await ensureItem('item-milk', 'Milk')
      await ensureStock('item-milk')
      await ensureItem('item-eggs', 'Eggs')
      await ensureStock('item-eggs')
      // Not stocked here (selectable → copy-on-add)
      await ensureItem('item-butter', 'Butter')
      await ensureItem('item-flour', 'Flour')
      if (withTags) {
        await db.tagTypes.bulkPut([
          {
            id: 'type-preservation',
            name: '保存方式',
            names: { en: 'Preservation', tw: '保存方式' },
            color: TagColor.blue,
          },
          {
            id: 'type-diet',
            name: 'Diet',
            names: { en: 'Diet' },
            color: TagColor.green,
          },
        ])
        await db.tags.bulkPut([
          {
            id: 'tag-fridge',
            name: 'Refrigerated',
            names: { en: 'Refrigerated', tw: '冷藏' },
            typeId: 'type-preservation',
          },
          {
            id: 'tag-frozen',
            name: 'Frozen',
            names: { en: 'Frozen', tw: '冷凍' },
            typeId: 'type-preservation',
          },
          {
            id: 'tag-vegan',
            name: 'Vegan',
            names: { en: 'Vegan' },
            typeId: 'type-diet',
          },
        ])
      }
      setReady(true)
    }
    setup()
  }, [withTags])

  if (!ready) return <div>Loading…</div>

  const rootRoute = createRootRoute({
    component: () => (
      <ActiveLocationProvider>
        <NewItemDialog
          open
          onOpenChange={() => {}}
          {...(initialName ? { initialName } : {})}
          onSuccess={(item) => console.log('Added/created item:', item)}
          context={context}
        />
      </ActiveLocationProvider>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}

// Empty query: the combobox lists the whole catalog (stockable items first,
// already-stocked items disabled).
export const Default: Story = {
  render: () => <DialogHarness />,
}

// Pre-filled query that matches an existing, not-yet-stocked item — selecting it
// stocks it here via copy-on-add.
export const MatchingExisting: Story = {
  render: () => <DialogHarness initialName="But" />,
}

// Query with no catalog match — the "Create" option + package-unit field appear.
export const CreateNew: Story = {
  render: () => <DialogHarness initialName="Sparkling Water" />,
}

// Query exactly matches an item already stocked here ("Milk") — the sole
// option renders disabled, no Create option is offered, and inline feedback
// explains why (PR D review 3.3 / Important 3 — user ruling: inline feedback
// instead of skipping non-selectable options, since there's nothing else to
// skip to in the exact-match case).
export const AlreadyStockedExactMatch: Story = {
  render: () => <DialogHarness initialName="Milk" />,
}

// Template fill form task F.9: nothing typed yet. The three sections show
// (design B2): Item info, Stock Settings with the create defaults, and Tags
// with every tag type of the household.
export const Empty: Story = {
  render: () => <DialogHarness withTags />,
}

// After picking the Soy Milk template: the name in both languages (the fold
// is open), the units, 2000 and 200 mL, and the template's Refrigerated tag
// on. (Not the Milk template: this catalog has a Milk item, so the list
// leaves that template out.)
export const AfterTemplatePick: Story = {
  render: () => <DialogHarness withTags />,
  play: async () => {
    const user = userEvent.setup()
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'soy',
    )
    await user.click(
      await screen.findByRole('option', { name: 'Soy Milk · 豆漿' }),
    )
  },
}

// Template fill form task F.10: a household with no tags picks Soy Milk.
// Its two tags show as chosen "new" tags in two new tag type rows (one
// dropdown menu per type, design B14), Drinks's parent Food & Dining is in
// the Category menu, off, and a note lists what Create adds.
export const NewTemplateTags: Story = {
  render: () => <DialogHarness />,
  play: async () => {
    const user = userEvent.setup()
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'soy',
    )
    await user.click(
      await screen.findByRole('option', { name: 'Soy Milk · 豆漿' }),
    )
  },
}

// The same, with the Category menu open (design B14): Food & Dining (new)
// off, Drinks (new) on and indented under it
export const TagMenuOpen: Story = {
  render: () => <DialogHarness />,
  play: async (context) => {
    await NewTemplateTags.play?.(context)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /^Category \(new\): / }),
    )
  },
}

// Search Create from the Refrigerated tag's Items tab (search Create design,
// D1, D3, D7): the line under the title says where the item goes, the tag is
// chosen and fixed in its menu, nothing is stocked, and "Butter", which
// exists, cannot be picked.
export const FromTagPage: Story = {
  render: () => (
    <DialogHarness
      initialName="B"
      withTags
      context={{
        catalogOnly: true,
        tagIds: ['tag-fridge'],
        note: {
          text: 'It will get this tag:',
          target: 'Refrigerated',
          targetClassName: 'capitalize',
        },
      }}
    />
  ),
}

// Search Create from a recipe's Items tab (D6): Consumable is fixed on, with
// a line that says why.
export const FromRecipePage: Story = {
  render: () => (
    <DialogHarness
      initialName="Oat Milk"
      context={{
        catalogOnly: true,
        consumable: true,
        consumableNote: 'An item in a recipe must be consumable.',
        note: {
          text: 'It will be added to this recipe:',
          target: 'Pancakes',
          targetClassName: 'capitalize',
        },
      }}
    />
  ),
}

// Consumable turned off: the measurement fields hide, like on the Info tab.
export const NotConsumable: Story = {
  render: () => <DialogHarness initialName="Cup" withTags />,
  play: async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('switch', { name: 'Consumable' }))
  },
}

// A phone screen (design T21): the body scrolls, and Cancel and Create stay
// at the bottom of the dialog.
export const PhoneHeight: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  render: () => <DialogHarness initialName="Sparkling Water" withTags />,
}

// Cloud mode behaves exactly as local does since PR 2 Task 9b — the dialog no
// longer branches on the data mode at all. The catalog and the active
// location's stock come from `PantryData` via `MockedProvider` rather than
// Dexie, and the fixture is deliberately TWO locations with Milk stocked in the
// Kitchen and Flour stocked nowhere here, so "already here" and "stockable" are
// both visible in one screenshot.
//
// `variables` is a matcher rather than a literal: the provider starts on the
// stored id and only settles on the Kitchen once `GetLocations` resolves, so
// `PantryData` is asked for more than one location id across the render.
function CloudDialogHarness({ initialName }: { initialName?: string }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )

  const rootRoute = createRootRoute({
    component: () => (
      <ActiveLocationProvider>
        <NewItemDialog
          open
          onOpenChange={() => {}}
          {...(initialName ? { initialName } : {})}
          onSuccess={(item) => console.log('Added/created item:', item)}
        />
      </ActiveLocationProvider>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  const cloudItem = (id: string, name: string) => ({
    id,
    name,
    tagIds: [],
    vendorIds: [],
    packageUnit: null,
    measurementUnit: null,
    amountPerPackage: null,
    targetUnit: 'package',
    consumeAmount: 1,
    expirationMode: null,
    estimatedDueDays: null,
    expirationThreshold: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  const cloudLocation = (id: string, name: string, order: number) => ({
    id,
    name,
    order,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    myRole: 'organizer' as const,
  })

  const mocks = [
    {
      request: { query: GetLocationsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          locations: [
            cloudLocation('cloud-kitchen', 'Kitchen', 0),
            cloudLocation('cloud-garage', 'Garage', 1),
          ],
        },
      },
    },
    {
      request: { query: PantryDataDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          items: [
            cloudItem('item-milk', 'Milk'),
            cloudItem('item-flour', 'Flour'),
          ],
          // Milk is stocked in the Kitchen; Flour is not stocked here at all,
          // so it stays selectable and Milk renders "already here".
          itemStocks: [
            {
              __typename: 'ItemStock',
              id: 'stock-milk-kitchen',
              itemId: 'item-milk',
              locationId: 'cloud-kitchen',
              targetQuantity: 3,
              refillThreshold: 1,
              packedQuantity: 2,
              unpackedQuantity: 0,
              dueDate: null,
              isActive: true,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        },
      },
    },
  ]

  return (
    // No `addTypename`: `MockedProviderProps` in @apollo/client 4.1.6 has no
    // such prop (node_modules/@apollo/client/testing/react/MockedProvider.d.ts),
    // so passing it did nothing.
    <MockedProvider mocks={mocks}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MockedProvider>
  )
}

export const CloudMode: Story = {
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
  render: () => <CloudDialogHarness />,
}

// Cloud mode, query exactly matching an item already stocked in the active
// location ("Milk") — Create stays suppressed (duplicate names are impossible)
// and the sole option is disabled, so the same location-naming feedback local
// mode shows appears here. Before PR 2 Task 9b cloud rendered a separate
// location-free sentence, on the premise that cloud had no locations.
export const CloudExactMatch: Story = {
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
  render: () => <CloudDialogHarness initialName="Milk" />,
}
