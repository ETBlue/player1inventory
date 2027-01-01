import { ApolloProvider } from '@apollo/client/react'
import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { expect, screen, userEvent, waitFor, within } from 'storybook/test'
import { db } from '@/db'
import {
  addItemToLocation,
  createItem,
  createLocation,
  upsertItemStock,
} from '@/db/operations'
import {
  GetHouseholdDocument,
  GetItemDocument,
  GetLocationsDocument,
  ItemStocksForItemDocument,
} from '@/generated/graphql'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { DEFAULT_LOCATION_ID } from '@/types'

const meta = {
  title: 'Pages/Items/Detail/Stock',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

// Local-mode harness: wipes the DB, runs `seed` (which returns the item id to
// open the Stock tab on), then mounts the real route.
function LocalStockHarness({ seed }: { seed: () => Promise<string> }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )
  const [itemId, setItemId] = useState<string | null>(null)

  useEffect(() => {
    async function setup() {
      await db.delete()
      await db.open()
      setItemId(await seed())
    }
    setup()
  }, [seed])

  if (!itemId) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/items/${itemId}/stock`],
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

// One location only — the pager renders no chrome at all (a lone dot between
// two dead chevrons would read as a broken carousel).
const seedSingleLocation = async () => {
  const item = await createItem({
    name: 'Milk',
    tagIds: [],
    packageUnit: 'bottle',
    targetUnit: 'package',
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
  })
  return item.id
}

const seedMeasurementItem = async () => {
  const item = await createItem({
    name: 'Flour',
    tagIds: [],
    packageUnit: 'pack',
    measurementUnit: 'g',
    amountPerPackage: 500,
    targetUnit: 'measurement',
    targetQuantity: 2000,
    refillThreshold: 500,
    packedQuantity: 2,
    unpackedQuantity: 250,
    consumeAmount: 100,
  })
  return item.id
}

// Date mode: the only shape in which the Stock tab renders the "Expires on"
// row. The two halves live on different tables — `expirationMode` is global
// (on `Item`), the date itself is per-location (on `ItemStock`) — and both are
// needed, so setting only one leaves the row hidden or empty.
//
// `createItem` splits one flat object across both: `expirationMode` goes to
// the `Item`, `dueDate` goes through `pickStockFields` to the default
// location's `ItemStock`.
//
// The date is far in the future ON PURPOSE. A near date would drift into the
// "expiring soon", then "expired", state as real time passes, so the story
// would slowly stop showing what it is named after.
const seedDateModeItem = async () => {
  const item = await createItem({
    name: 'Yogurt',
    tagIds: [],
    packageUnit: 'cup',
    targetUnit: 'package',
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 2,
    unpackedQuantity: 1,
    consumeAmount: 1,
    expirationMode: 'date',
    dueDate: new Date('2030-06-30'),
  })
  return item.id
}

// Three locations, stocked in all of them with different quantities.
const seedStockedEverywhere = async () => {
  const cabin = await createLocation('Cabin')
  const office = await createLocation('Office')
  const item = await createItem({
    name: 'Milk',
    tagIds: [],
    packageUnit: 'bottle',
    targetUnit: 'package',
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
  })
  await addItemToLocation(item.id, cabin.id)
  await upsertItemStock(item.id, cabin.id, { packedQuantity: 7 })
  await addItemToLocation(item.id, office.id)
  return item.id
}

// Three locations, stocked only in the active one — the other pages show the
// not-stocked empty state and its "Add to location" call to action.
const seedStockedHereOnly = async () => {
  await createLocation('Cabin')
  await createLocation('Office')
  const item = await createItem({
    name: 'Butter',
    tagIds: [],
    packageUnit: 'block',
    targetUnit: 'package',
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
  })
  return item.id
}

// A non-consumable item (cups): the stock row draws one square per piece,
// like the item's pantry card.
const seedNotConsumableItem = async () => {
  const item = await createItem({
    name: 'Cups',
    tagIds: [],
    packageUnit: 'cup',
    targetUnit: 'package',
    targetQuantity: 5,
    refillThreshold: 2,
    packedQuantity: 3,
    unpackedQuantity: 0,
    consumeAmount: 1,
    consumable: false,
  })
  return item.id
}

// Turned off here with the "Active here" switch, but it keeps its target of
// 4: the switch is off, the bar is grey, and Target still reads 4.
const seedInactiveWithTarget = async () => {
  const id = await seedSingleLocation()
  await upsertItemStock(id, DEFAULT_LOCATION_ID, { isActive: false })
  return id
}

export const InactiveWithTarget: Story = {
  name: 'Inactive here — switch off, target kept',
  render: () => <LocalStockHarness seed={seedInactiveWithTarget} />,
}

export const PackageItem: Story = {
  name: 'Single location — no pager chrome',
  render: () => <LocalStockHarness seed={seedSingleLocation} />,
}

export const MeasurementItem: Story = {
  render: () => <LocalStockHarness seed={seedMeasurementItem} />,
}

export const NotConsumableItem: Story = {
  name: 'Not consumable — one square per piece',
  render: () => <LocalStockHarness seed={seedNotConsumableItem} />,
}

// The route-level counterpart of `ItemForm`'s `StockSectionDateMode` story:
// same row, but reached through the real Stock tab, so it shows the row in its
// real position — Packed, Unpacked, "Expires on", then the progress bar,
// Target Quantity and Refill When Below.
export const DateModeItem: Story = {
  name: 'Date mode — "Expires on" row',
  render: () => <LocalStockHarness seed={seedDateModeItem} />,
}

export const MultipleLocations: Story = {
  name: 'Pager — viewing the active location',
  render: () => <LocalStockHarness seed={seedStockedEverywhere} />,
}

export const ViewingAnotherLocation: Story = {
  name: 'Pager — active location stays marked while viewing another',
  render: () => <LocalStockHarness seed={seedStockedEverywhere} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const user = userEvent.setup()

    await canvas.findByLabelText(/^packed/i)
    await user.click(await canvas.findByRole('tab', { name: 'Cabin' }))

    await waitFor(async () => {
      expect(await canvas.findByLabelText(/^packed/i)).toHaveValue(7)
    })
  },
}

export const NotStockedHere: Story = {
  name: 'Pager — a location the item is not stocked in',
  render: () => <LocalStockHarness seed={seedStockedHereOnly} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const user = userEvent.setup()

    await canvas.findByLabelText(/^packed/i)
    await user.click(await canvas.findByRole('tab', { name: 'Cabin' }))

    expect(
      await canvas.findByRole('button', { name: /add to location/i }),
    ).toBeInTheDocument()
  },
}

export const RemoveFromLocationConfirmation: Story = {
  name: 'Pager — remove-from-location confirmation',
  render: () => <LocalStockHarness seed={seedStockedEverywhere} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const user = userEvent.setup()

    await canvas.findByLabelText(/^packed/i)
    await user.click(await canvas.findByRole('tab', { name: 'Cabin' }))
    await user.click(
      await canvas.findByRole('button', { name: /remove from location/i }),
    )

    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    })
  },
}

// Cloud mode pages over CLOUD locations since PR 2 — same pager, same actions
// as local. Everything comes from GraphQL, so this mocks `GetItem`,
// `GetLocations` and `ItemStocksForItem` rather than seeding Dexie. The item is
// stocked in the second cloud location only, so the tab opens on the
// not-stocked empty state and the pager is what reaches its stock.
//
// These three fixtures must stay module-local. CSF treats EVERY named export
// of a stories file as a story, so exporting a plain object put three
// unrenderable entries in the sidebar (`pages-item-stock--cloud-item`,
// `--cloud-locations`, `--cloud-stocks`), each of which threw on open.
// `stock.stories.test.tsx` keeps its own `vi.hoisted` copies and imports
// nothing from here.
const CLOUD_ITEM = {
  id: 'item-cloud-1',
  name: 'Cloud Milk',
  tagIds: [],
  vendorIds: [],
  packageUnit: 'bottle',
  measurementUnit: null,
  amountPerPackage: null,
  targetUnit: 'package',
  consumeAmount: 1,
  expirationMode: null,
  estimatedDueDays: null,
  expirationThreshold: null,
  links: [],
  note: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const CLOUD_LOCATIONS = [
  {
    id: 'cloud-kitchen',
    name: 'Cloud Kitchen',
    order: 0,
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
    myRole: 'organizer' as const,
  },
  {
    id: 'cloud-garage',
    name: 'Cloud Garage',
    order: 1,
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
    myRole: 'organizer' as const,
  },
]

const CLOUD_STOCKS = [
  {
    id: 'stock-cloud-garage',
    itemId: CLOUD_ITEM.id,
    locationId: 'cloud-garage',
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 2,
    unpackedQuantity: 0,
    dueDate: null,
    // `ItemStocksForItem` selects it; a mock without it is incomplete.
    isActive: true,
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
  },
]

function CloudStockHarness() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  )

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/items/${CLOUD_ITEM.id}/stock`],
    }),
    context: { queryClient },
  })

  // Annotated, not inferred. Inferring across the three entries gives each
  // `variables` the other entries' keys as `?: never` (`itemId?: never`), and
  // with `exactOptionalPropertyTypes` that is not assignable to
  // `MockedProvider`'s `mocks`. `NonNullable` because the prop is optional, so
  // its own type includes `undefined`, which an explicit value may not be.
  const mocks: NonNullable<MockedProviderProps['mocks']> = [
    {
      request: { query: GetItemDocument, variables: { id: CLOUD_ITEM.id } },
      result: { data: { item: CLOUD_ITEM } },
      maxUsageCount: Number.POSITIVE_INFINITY,
    },
    {
      request: { query: GetLocationsDocument },
      result: { data: { locations: CLOUD_LOCATIONS } },
      maxUsageCount: Number.POSITIVE_INFINITY,
    },
    // The household role. `usePermissions` waits for it before it allows
    // any write, the Stock tab's included (households H5 task F.6).
    {
      request: { query: GetHouseholdDocument },
      result: {
        data: {
          household: {
            __typename: 'Household',
            id: 'household-stock-story',
            name: 'The Lin home',
            role: 'owner',
            hasOwner: true,
            maxLocationDepth: 4,
            pendingTransfer: null,
          },
        },
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
    },
    {
      request: {
        query: ItemStocksForItemDocument,
        variables: { itemId: CLOUD_ITEM.id },
      },
      result: { data: { itemStocksForItem: CLOUD_STOCKS } },
      maxUsageCount: Number.POSITIVE_INFINITY,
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
  name: 'Cloud mode — pager over cloud locations',
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem('active-location-id:cloud', 'cloud-kitchen')
    // `__root.tsx` now reads the data mode at render time (not once at module
    // load), so this story genuinely mounts PostLoginMigrationDialog. That
    // dialog checks local Dexie for existing items on every cloud sign-in —
    // and an earlier story in this same file (`LocalStockHarness`) can leave
    // items behind in local Dexie, since this harness never calls
    // `db.delete()`. `migration-prompted` stops it opening on top of the
    // page and covering the tabs this story's `play` function clicks.
    localStorage.setItem('migration-prompted', '1')
    return () => {
      localStorage.removeItem('data-mode')
      localStorage.removeItem('active-location-id:cloud')
      localStorage.removeItem('migration-prompted')
    }
  },
  render: () => <CloudStockHarness />,
}
