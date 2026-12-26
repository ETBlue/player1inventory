// Shared cloud-mode fixture for the location tests.
//
// THE FIXTURE IS THE TEST. Cloud location ids are server-generated cuids, never
// the local `'local'` sentinel, and there are always TWO of them: with a single
// location "stocked in the active location" and "exists in the catalog at all"
// are the same set, so every assertion below would pass against code that
// ignored the location entirely (root CLAUDE.md → Proving a Test Works).
//
// Lives outside a `.test.ts` file on purpose: `tsconfig.app.json` excludes test
// files from the build's type-check, so a fixture shared by five specs is worth
// having type-checked.
import { isStockActive, nameLanguageOf } from '@p1i/types'
import {
  BootstrapCartsDocument,
  GetLocationsDocument,
  MarkLocationVisitedDocument,
} from '@/generated/graphql'

export const LOC_A = 'clw3loc0a0000s9f8h7g6d5e4' // Cloud Kitchen — the first location (order 0), active first
export const LOC_B = 'clw3loc0b0001s9f8h7g6d5e5' // Cloud Garage

export const cloudLocation = (id: string, name: string, order: number) => ({
  __typename: 'Location' as const,
  id,
  name,
  // Selected by every location query since notes plan PR 5.
  description: null as string | null,
  order,
  createdAt: '2026-08-01T10:00:00.000Z',
  updatedAt: '2026-08-02T11:00:00.000Z',
  // `GetLocations` selects the caller's role (households H5 task F.1).
  myRole: 'organizer' as const,
  // And, since households H7b task M.4, the two dates the sorts read. A
  // cached answer that lacks a selected field is incomplete, and Apollo
  // reads it as missing.
  dataUpdatedAt: null as string | null,
  lastVisitedAt: null as string | null,
  ...cloudLocationTreeFields(id),
})

/**
 * The sub-location fields every location document selects since
 * sub-locations PR W1a: a top location (`parentId` null, its own
 * `topLocationId`) with the warning switches off. Spread it into a hand-made
 * `Location` mock, or Apollo reads the answer as incomplete.
 */
export function cloudLocationTreeFields(
  id: string,
  parentId: string | null = null,
  topLocationId: string = id,
) {
  return {
    parentId,
    topLocationId,
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
  }
}

export const CLOUD_LOCATIONS = [
  cloudLocation(LOC_A, 'Cloud Kitchen', 0),
  cloudLocation(LOC_B, 'Cloud Garage', 1),
]

export const getLocationsMock = {
  request: { query: GetLocationsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { locations: CLOUD_LOCATIONS } },
}

// `ActiveLocationProvider` fires `bootstrapCarts` in CLOUD mode whenever the
// active location changes (PR 3b Task 4), so every cloud test that mounts the
// provider on a `MockedProvider` needs this — an unmatched mock is a link
// error, and the provider's own `.catch` turns it into a console line plus a
// test that times out waiting for data that never came.
//
// It returns no carts on purpose. Nothing in these fixtures reads the result;
// the provider only refetches `AllCarts` after it, and `AllCarts` is not part
// of any of these tests.
export const bootstrapCartsMock = {
  request: {
    query: BootstrapCartsDocument,
    variables: () => true,
  },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { bootstrapCarts: [] } },
}

// `ActiveLocationProvider` also records a visit in CLOUD mode whenever the
// active location changes (households H7b task M.4, decision T80). Like
// `bootstrapCartsMock`, every cloud test that mounts the provider on a
// `MockedProvider` needs it, or each mount logs "No more mocked responses".
// The answer `false` means "under 60 seconds since the last visit", so the
// provider writes nothing into the cache.
export const markLocationVisitedMock = {
  request: {
    query: MarkLocationVisitedDocument,
    variables: () => true,
  },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { markLocationVisited: false } },
}

// The cloud `Item` is CONFIGURATION ONLY since cloud locations PR 5 dropped the
// five stock STATE fields from it. There is no `inline` override parameter any
// more, and adding one back would be wrong: a quantity or a due date can only
// reach a test through `cloudStock`, which names its location. The `GetItems`
// and `PantryData` selection sets this has to match live in
// `apps/web/src/apollo/operations/`.
// A names map as the GraphQL list of pairs (catalog names, plan task W.4). One
// pair in the language of `value`, the same map the server's migration and
// the "only `name`" rule give a row with one name. `null` or `''` give `[]`,
// the server's answer for "no unit". Every catalog document selects the map
// beside `name` (and the item unit maps beside the units), so a mock without
// it makes Apollo write a partial row and warn "Missing field 'names'".
export const cloudNames = (value: unknown) =>
  typeof value === 'string' && value.trim() !== ''
    ? [
        {
          __typename: 'LocalizedName' as const,
          lang: nameLanguageOf(value),
          value: value.trim(),
        },
      ]
    : []

export const cloudItem = (
  id: string,
  name: string,
  overrides: Record<string, unknown> = {},
) => ({
  // The three maps follow the name and the units, also when `overrides`
  // changes those; an override of a map itself wins.
  names: cloudNames(overrides.name ?? name),
  packageUnitNames: cloudNames(overrides.packageUnit),
  measurementUnitNames: cloudNames(overrides.measurementUnit),
  __typename: 'Item' as const,
  id,
  name,
  // `GetItem`, `GetItems` and `PantryData` all select these two (`links`
  // since catalog templates plan PR L2, before it `wikidataUrl`; `description`
  // since issue #335), so a mock without them makes Apollo write a partial
  // `Item` and warn.
  links: [],
  description: null,
  tagIds: [],
  vendorIds: [],
  packageUnit: null,
  measurementUnit: null,
  amountPerPackage: null,
  targetUnit: 'package',
  consumeAmount: 1,
  // Selected by `GetItem`, `GetItems`, `PantryData` and the item mutations
  // since consumable items PR 2.
  consumable: true,
  expirationMode: null,
  estimatedDueDays: null,
  expirationThreshold: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

export const cloudStock = (
  id: string,
  itemId: string,
  locationId: string,
  fields: {
    targetQuantity: number
    refillThreshold: number
    packedQuantity: number
    unpackedQuantity: number
    dueDate?: string | null
    isActive?: boolean
  },
) => ({
  __typename: 'ItemStock' as const,
  id,
  itemId,
  locationId,
  dueDate: null,
  // `ItemStock.isActive: Boolean!`: a real row always carries it, and a mock
  // without it makes Apollo warn "Missing field 'isActive'" and may drop the
  // result. Left out, it takes the old meaning of the target (target 0 =
  // inactive), so every fixture written before the switch means what it did.
  isActive: isStockActive({
    targetQuantity: fields.targetQuantity,
    ...(fields.isActive !== undefined ? { isActive: fields.isActive } : {}),
  }),
  ...fields,
  createdAt: '2026-02-01T00:00:00.000Z',
  updatedAt: '2026-02-02T00:00:00.000Z',
})

export type CloudStock = ReturnType<typeof cloudStock>

// Catalog rows in the shape the cloud read queries select
// (`apollo/operations/tags.graphql`, `vendors.graphql`, `recipes.graphql`,
// `shelves.graphql`).
export const cloudTagType = (id: string, name: string, color = 'blue') => ({
  __typename: 'TagType' as const,
  id,
  name,
  names: cloudNames(name),
  // Selected by the catalog queries since notes plan PR 5.
  description: null as string | null,
  color,
})

export const cloudTag = (
  id: string,
  name: string,
  typeId: string,
  parentId: string | null = null,
) => ({
  __typename: 'Tag' as const,
  id,
  name,
  names: cloudNames(name),
  // Selected by the catalog queries since notes plan PR 5.
  description: null as string | null,
  typeId,
  parentId,
})

export const cloudVendor = (id: string, name: string) => ({
  __typename: 'Vendor' as const,
  id,
  name,
  names: cloudNames(name),
  // Selected by the catalog queries since notes plan PR 5.
  description: null as string | null,
  // Selected by `GetVendors` since catalog templates plan PR L2.
  links: [] as Array<{ url: string; kind: string | null }>,
})

export const cloudRecipe = (
  id: string,
  name: string,
  items: { itemId: string; defaultAmount: number }[] = [],
) => ({
  __typename: 'Recipe' as const,
  id,
  name,
  names: cloudNames(name),
  // Selected by the catalog queries since notes plan PR 5.
  description: null as string | null,
  items: items.map((i) => ({ __typename: 'RecipeItem' as const, ...i })),
  lastCookedAt: null,
})

export const cloudShelf = (
  id: string,
  name: string,
  overrides: Record<string, unknown> = {},
) => ({
  __typename: 'Shelf' as const,
  id,
  name,
  names: cloudNames(overrides.name ?? name),
  // Selected by the catalog queries since notes plan PR 5.
  description: null as string | null,
  type: 'selection',
  order: 0,
  filterConfig: null,
  itemIds: [] as string[],
  ...overrides,
})
