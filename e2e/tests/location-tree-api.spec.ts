import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The location tree on real Postgres, sub-locations plan PR S1 task S1.10
// (docs/features/locations/2026-12-25-sub-locations-plan.md; design
// docs/features/locations/2026-12-25-sub-locations-design.md). The server
// unit tests run the tree writer (apps/server/src/lib/locationTree.ts)
// against the hand-written Prisma fake. This file is the only check of the
// two real self foreign keys, "Location"."parentId" and
// "Location"."topLocationId" (both ON DELETE NO ACTION):
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | a new row writes its own id as its top in ONE insert; a sub-location's top is the top of the chain |
//   | 2    | a participant of the top reads and writes stock in a sub-location; a person with a role on another top is refused |
//   | 3    | a move to another tree changes access; a promotion and a demotion write and delete the member rows |
//   | 4    | delete with "move up" keeps the children; delete with sub-locations removes the whole tree in one statement |
//   | 5    | `deleteAllLocations` and `clearAllData` delete whole trees in one statement (NO ACTION is checked at the statement's end); the next test's `/e2e/cleanup` does the same |
//
// PR S2 (task S2 E2E) adds the tree reads and writes on real SQL:
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 6    | `itemStocks(includeSubLocations)` reads the subtree only; the view choice is saved per person; the switches and `locationWarnings` count each location's own rows |
//   | 6b   | interchangeable groups plan PR G2: `locationWarnings` adds a group below its refill level, from that location's member stock only (Car's never counts); a bag's group is not added to House; exactly at the refill level is not counted |
//   | 7    | `checkout` sends a line into a sub-location; a place in another tree is refused and writes nothing |
//   | 8    | `consumeRecipes` takes an item from a sub-location (the raw row lock names that place) |
//
// No browser: this file checks the API only.
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts). Not in `NEON_SPECS`: no lock race or socket.

type Loc = {
  id: string
  name: string
  parentId: string | null
  topLocationId: string
  myRole: string | null
}

const FIELDS = 'id name parentId topLocationId myRole'
const LOCATIONS = `query { locations { ${FIELDS} } }`
const CREATE = `mutation ($name: String!, $parentId: ID) {
  createLocation(name: $name, parentId: $parentId) { ${FIELDS} }
}`
const MOVE = `mutation ($id: ID!, $parentId: ID, $gain: [ID!]!, $loss: [ID!]!) {
  moveLocation(id: $id, parentId: $parentId, expectedGain: $gain, expectedLoss: $loss) { ${FIELDS} }
}`
const DELETE = `mutation ($id: ID!, $all: Boolean) { deleteLocation(id: $id, withSubLocations: $all) }`
const DELETE_ALL = 'mutation { deleteAllLocations }'
const CLEAR_ALL = 'mutation { clearAllData }'
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const ADD_TO_LOCATION = `mutation ($itemId: ID!, $locationId: ID!) {
  addItemToLocation(itemId: $itemId, locationId: $locationId) { itemId locationId }
}`
const STOCKS = `query ($locationId: ID!) { itemStocks(locationId: $locationId) { itemId } }`
const TREE_STOCKS = `query ($locationId: ID!, $all: Boolean) {
  itemStocks(locationId: $locationId, includeSubLocations: $all) { itemId locationId packedQuantity }
}`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const SET_VIEW = `mutation ($id: ID!, $sub: Boolean) {
  setLocationViewPreference(locationId: $id, includeSubLocations: $sub) { id includeSubLocations includeSubLocationWarnings }
}`
const VIEWS = `query { locations { name includeSubLocations includeSubLocationWarnings } }`
const UPDATE_LOCATION = `mutation ($id: ID!, $input: UpdateLocationInput!) {
  updateLocation(id: $id, input: $input) { id warnLowStock warnNotChecked notCheckedDays }
}`
const WARNINGS = `query { locationWarnings { locationId expiring notChecked low } }`
const VENDOR_CART = `query ($locationId: ID!) { vendorCart(locationId: $locationId) { id } }`
const ADD_TO_CART = `mutation ($cartId: ID!, $itemId: ID!, $quantity: Int!) {
  addToCart(cartId: $cartId, itemId: $itemId, quantity: $quantity) { id quantity }
}`
const CHECKOUT = `mutation ($cartId: ID!, $items: [CheckoutItemInput!]!) { checkout(cartId: $cartId, items: $items) { id } }`
const COOK = `mutation ($input: ConsumeRecipesInput!) { consumeRecipes(input: $input) { allSucceeded } }`
const NOT_IN_TREE = /"reason":"LOCATION_NOT_IN_TREE"/

/** `makeGql` throws the GraphQL errors as JSON text. These match the refusals. */
const FORBIDDEN = /"code":"FORBIDDEN"/

const OWNER = `${E2E_SECOND_USER_ID}-tree-owner`
const HOUSE_PERSON = `${E2E_SECOND_USER_ID}-tree-house`
const CAR_PERSON = `${E2E_SECOND_USER_ID}-tree-car`

type Gql = ReturnType<typeof makeGql>

async function locationsOf(gql: Gql) {
  const { locations } = await gql<{ locations: Loc[] }>(LOCATIONS)
  return new Map(locations.map((l) => [l.name, l]))
}

/** House › Go bag › Power, and Car, in the owner's household. */
async function seedTree(gql: Gql) {
  const { createLocation: house } = await gql<{ createLocation: Loc }>(CREATE, {
    name: 'House',
  })
  const { createLocation: bag } = await gql<{ createLocation: Loc }>(CREATE, {
    name: 'Go bag',
    parentId: house.id,
  })
  const { createLocation: power } = await gql<{ createLocation: Loc }>(CREATE, {
    name: 'Power',
    parentId: bag.id,
  })
  const { createLocation: car } = await gql<{ createLocation: Loc }>(CREATE, {
    name: 'Car',
  })
  return { house, bag, power, car }
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  // A tree left by the test before is deleted here by the cleanup's one statement.
  await cleanupCloudData(request, [
    CAR_PERSON,
    HOUSE_PERSON,
    OWNER,
    E2E_USER_ID,
  ])
})

test('user can add locations inside locations, and each knows its top', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)

  // When House › Go bag › Power is made
  const { house, bag, power } = await seedTree(gql)

  // Then a top location is its own top, and the others point to House
  expect(house).toMatchObject({
    parentId: null,
    topLocationId: house.id,
    myRole: 'organizer',
  })
  expect(bag).toMatchObject({
    parentId: house.id,
    topLocationId: house.id,
    myRole: 'organizer',
  })
  expect(power).toMatchObject({
    parentId: bag.id,
    topLocationId: house.id,
    myRole: 'organizer',
  })
  // And a fresh read gives the same
  const stored = await locationsOf(gql)
  expect(stored.get('Power')?.topLocationId).toBe(house.id)
})

test('user with a role on the top location reads and writes stock in a sub-location', async ({
  request,
}) => {
  // Given the tree, a House participant and a Car participant
  const owner = makeGql(request, OWNER)
  const { house, power, car } = await seedTree(owner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: HOUSE_PERSON,
    householdRole: 'member',
    locations: [{ locationId: house.id, role: 'participant' }],
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: CAR_PERSON,
    householdRole: 'member',
    locations: [{ locationId: car.id, role: 'participant' }],
  })
  const { createItem } = await owner<{ createItem: { id: string } }>(
    CREATE_ITEM,
    {
      input: { name: 'Torch battery', estimatedDueDays: 7 },
    },
  )

  // When the House participant adds the item to Power
  const housePerson = makeGql(request, HOUSE_PERSON)
  await housePerson(ADD_TO_LOCATION, {
    itemId: createItem.id,
    locationId: power.id,
  })

  // Then they read it there, and see Power with the role of House
  const stocks = await housePerson<{ itemStocks: { itemId: string }[] }>(
    STOCKS,
    {
      locationId: power.id,
    },
  )
  expect(stocks.itemStocks.map((s) => s.itemId)).toEqual([createItem.id])
  expect((await locationsOf(housePerson)).get('Power')?.myRole).toBe(
    'participant',
  )

  // And the Car participant is refused at Power, and does not see it
  const carPerson = makeGql(request, CAR_PERSON)
  await expect(carPerson(STOCKS, { locationId: power.id })).rejects.toThrow(
    FORBIDDEN,
  )
  expect((await locationsOf(carPerson)).has('Power')).toBe(false)
})

test('user can move a location to another tree, promote it and demote it', async ({
  request,
}) => {
  // Given the tree, and a House participant
  const owner = makeGql(request, OWNER)
  const { house, bag, power, car } = await seedTree(owner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: HOUSE_PERSON,
    householdRole: 'member',
    locations: [{ locationId: house.id, role: 'participant' }],
  })
  const housePerson = makeGql(request, HOUSE_PERSON)

  // When Go bag moves into Car (the House participant loses it)
  await owner(MOVE, {
    id: bag.id,
    parentId: car.id,
    gain: [],
    loss: [HOUSE_PERSON],
  })

  // Then Power's top is Car, and the House participant no longer sees it
  expect((await locationsOf(owner)).get('Power')?.topLocationId).toBe(car.id)
  expect((await locationsOf(housePerson)).has('Power')).toBe(false)

  // When Go bag becomes a top location (it keeps Car's people: the owner)
  const { moveLocation: promoted } = await owner<{ moveLocation: Loc }>(MOVE, {
    id: bag.id,
    parentId: null,
    gain: [],
    loss: [],
  })
  expect(promoted).toMatchObject({
    parentId: null,
    topLocationId: bag.id,
    myRole: 'organizer',
  })
  expect((await locationsOf(owner)).get('Power')?.topLocationId).toBe(bag.id)

  // When Go bag goes back inside House (a demotion: its own member rows go)
  await owner(MOVE, {
    id: bag.id,
    parentId: house.id,
    gain: [HOUSE_PERSON],
    loss: [],
  })

  // Then the whole subtree has House as its top, and the House participant sees it again
  const after = await locationsOf(owner)
  expect(after.get('Go bag')?.topLocationId).toBe(house.id)
  expect(after.get('Power')).toMatchObject({
    parentId: bag.id,
    topLocationId: house.id,
  })
  expect((await locationsOf(housePerson)).get('Power')?.myRole).toBe(
    'participant',
  )
  expect(power.id).toBeTruthy()
})

test('user can delete a location: its sub-locations move up, or go with it', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)
  const { house, bag } = await seedTree(gql)

  // When Go bag is deleted alone, Power moves up into House
  await gql(DELETE, { id: bag.id })
  let stored = await locationsOf(gql)
  expect(stored.has('Go bag')).toBe(false)
  expect(stored.get('Power')).toMatchObject({
    parentId: house.id,
    topLocationId: house.id,
  })

  // When House is deleted with its sub-locations, House and Power go in one statement
  await gql(DELETE, { id: house.id, all: true })
  stored = await locationsOf(gql)
  expect(stored.has('House')).toBe(false)
  expect(stored.has('Power')).toBe(false)
  expect(stored.has('Car')).toBe(true)
})

test('user can delete every location and clear all data while trees exist', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)

  // Given a tree: deleteAllLocations deletes it in one statement
  await seedTree(gql)
  await gql(DELETE_ALL)
  expect([...(await locationsOf(gql)).keys()]).toEqual([])

  // Given a new tree: clearAllData deletes it in one statement too
  await seedTree(gql)
  await gql(CLEAR_ALL)
  const left = await locationsOf(gql)
  for (const name of ['House', 'Go bag', 'Power', 'Car'])
    expect(left.has(name)).toBe(false)

  // And a tree is left on purpose for the next test's `/e2e/cleanup`
  await seedTree(gql)
})

type StockRow = { itemId: string; locationId: string; packedQuantity: number }

async function newItem(gql: Gql, name: string) {
  const { createItem } = await gql<{ createItem: { id: string } }>(
    CREATE_ITEM,
    {
      input: { name },
    },
  )
  return createItem.id
}

async function treeStocks(gql: Gql, locationId: string, all?: boolean) {
  const { itemStocks } = await gql<{ itemStocks: StockRow[] }>(TREE_STOCKS, {
    locationId,
    all,
  })
  return itemStocks
}

test('user can read a location with its sub-locations, choose the view, and see the warnings', async ({
  request,
}) => {
  // Given the tree, and one item stocked at House, Power and Car
  const gql = makeGql(request, OWNER)
  const { house, bag, power, car } = await seedTree(gql)
  const water = await newItem(gql, 'Tree water')
  for (const [locationId, packed] of [
    [house.id, 1],
    [power.id, 2],
    [car.id, 9],
  ] as const) {
    await gql(UPSERT_STOCK, {
      itemId: water,
      locationId,
      input: {
        packedQuantity: packed,
        targetQuantity: 4,
        refillThreshold: 3,
        isActive: true,
      },
    })
  }

  // When House is read alone, then with its sub-locations
  const own = await treeStocks(gql, house.id)
  const all = await treeStocks(gql, house.id, true)

  // Then the own view has House's row only, and the tree view adds Power's,
  // never Car's (another tree)
  expect(own.map((r) => r.locationId)).toEqual([house.id])
  expect(all.map((r) => r.locationId).sort()).toEqual(
    [house.id, power.id].sort(),
  )

  // And the view choice is saved for the caller (default: include)
  const before = await gql<{
    locations: { name: string; includeSubLocations: boolean }[]
  }>(VIEWS)
  expect(
    before.locations.find((l) => l.name === 'House')?.includeSubLocations,
  ).toBe(true)
  const { setLocationViewPreference } = await gql<{
    setLocationViewPreference: {
      includeSubLocations: boolean
      includeSubLocationWarnings: boolean
    }
  }>(SET_VIEW, { id: house.id, sub: false })
  expect(setLocationViewPreference).toMatchObject({
    includeSubLocations: false,
    includeSubLocationWarnings: true,
  })

  // When the Low stock switch is on at House and Power
  for (const id of [house.id, power.id]) {
    await gql(UPDATE_LOCATION, { id, input: { warnLowStock: true } })
  }

  // Then each location counts its OWN low rows: House 1, Power 1, Go bag 0
  // (Power's row is not added to its parents)
  const { locationWarnings } = await gql<{
    locationWarnings: { locationId: string; low: number }[]
  }>(WARNINGS)
  const lowAt = new Map(locationWarnings.map((w) => [w.locationId, w.low]))
  expect(lowAt.get(house.id)).toBe(1)
  expect(lowAt.get(power.id)).toBe(1)
  expect(lowAt.get(bag.id)).toBe(0)
  expect(lowAt.get(car.id)).toBe(0)

  // And after a stock write at Power that fills it, Power counts 0
  await gql(UPSERT_STOCK, {
    itemId: water,
    locationId: power.id,
    input: { packedQuantity: 4 },
  })
  const after = await gql<{
    locationWarnings: { locationId: string; low: number }[]
  }>(WARNINGS)
  expect(
    after.locationWarnings.find((w) => w.locationId === power.id)?.low,
  ).toBe(0)

  // And "Not checked" days out of range are refused
  await expect(
    gql(UPDATE_LOCATION, { id: house.id, input: { notCheckedDays: 0 } }),
  ).rejects.toThrow(/NOT_CHECKED_DAYS_RANGE/)
})

const CREATE_GROUP = `mutation ($names: [LocalizedNameInput!]!) { createItemGroup(names: $names) { id } }`
const ADD_MEMBERS = `mutation ($groupId: ID!, $members: [ItemGroupMemberInput!]!) {
  addItemGroupMembers(groupId: $groupId, members: $members) { id }
}`
const GROUP_STOCKS = `query ($locationId: ID!) { itemGroupStocks(locationId: $locationId) { updatedAt } }`
const SET_GROUP_STOCK = `mutation ($groupId: ID!, $locationId: ID!, $base: String, $target: Float, $refill: Float) {
  setItemGroupStock(groupId: $groupId, locationId: $locationId, baseUpdatedAt: $base,
    targetQuantity: $target, refillThreshold: $refill) { id }
}`

test('user sees a low interchangeable group in the location warnings', async ({
  request,
}) => {
  // Given the group 葉菜 (one member, counts as 4) with target 8 and refill 4
  // at House and at the Go bag. House holds 0.5 (2 份, low); Car holds 3
  // (12 份), which must not count at House. The bag holds none (low there).
  const gql = makeGql(request, OWNER)
  const { house, bag, car } = await seedTree(gql)
  const greens = await newItem(gql, 'Tree greens')
  for (const [locationId, packed] of [
    [house.id, 0.5],
    [car.id, 3],
  ] as const) {
    await gql(UPSERT_STOCK, {
      itemId: greens,
      locationId,
      input: {
        packedQuantity: packed,
        targetQuantity: 0,
        refillThreshold: 0,
        isActive: true,
      },
    })
  }
  const { createItemGroup } = await gql<{ createItemGroup: { id: string } }>(
    CREATE_GROUP,
    {
      names: [{ lang: 'tw', value: '葉菜' }],
    },
  )
  const group = createItemGroup.id
  await gql(ADD_MEMBERS, {
    groupId: group,
    members: [{ itemId: greens, countsAs: 4 }],
  })
  for (const locationId of [house.id, bag.id]) {
    await gql(SET_GROUP_STOCK, {
      groupId: group,
      locationId,
      target: 8,
      refill: 4,
    })
    await gql(UPDATE_LOCATION, {
      id: locationId,
      input: { warnLowStock: true },
    })
  }

  // When the warnings are read
  const read = async () => {
    const { locationWarnings } = await gql<{
      locationWarnings: { locationId: string; low: number }[]
    }>(WARNINGS)
    return new Map(locationWarnings.map((w) => [w.locationId, w.low]))
  }
  const lowAt = await read()

  // Then House and the bag each count their own low group once
  expect(lowAt.get(house.id)).toBe(1)
  expect(lowAt.get(bag.id)).toBe(1)

  // And with House's refill level at 2, exactly the amount, House counts 0
  const { itemGroupStocks } = await gql<{
    itemGroupStocks: { updatedAt: string }[]
  }>(GROUP_STOCKS, {
    locationId: house.id,
  })
  await gql(SET_GROUP_STOCK, {
    groupId: group,
    locationId: house.id,
    base: itemGroupStocks[0]?.updatedAt,
    target: 8,
    refill: 2,
  })
  const after = await read()
  expect(after.get(house.id)).toBe(0)
  expect(after.get(bag.id)).toBe(1)
})

test('user can check out a cart line into a sub-location', async ({
  request,
}) => {
  // Given the tree and a House cart with two lines
  const gql = makeGql(request, OWNER)
  const { house, bag, car } = await seedTree(gql)
  const water = await newItem(gql, 'Tree checkout water')
  const torch = await newItem(gql, 'Tree checkout torch')
  const cartId = (
    await gql<{ vendorCart: { id: string } }>(VENDOR_CART, {
      locationId: house.id,
    })
  ).vendorCart.id
  const { addToCart: waterLine } = await gql<{
    addToCart: { id: string; quantity: number }
  }>(ADD_TO_CART, { cartId, itemId: water, quantity: 3 })
  const { addToCart: torchLine } = await gql<{
    addToCart: { id: string; quantity: number }
  }>(ADD_TO_CART, { cartId, itemId: torch, quantity: 1 })

  // When a line names Car (another tree), the checkout is refused
  await expect(
    gql(CHECKOUT, {
      cartId,
      items: [
        { cartItemId: waterLine.id, quantity: 3, locationId: car.id },
        { cartItemId: torchLine.id, quantity: 1 },
      ],
    }),
  ).rejects.toThrow(NOT_IN_TREE)
  // And nothing was written: Car has no row, the cart lines are still there
  expect(await treeStocks(gql, car.id)).toEqual([])

  // When the water line goes to Go bag
  await gql(CHECKOUT, {
    cartId,
    items: [
      { cartItemId: waterLine.id, quantity: 3, locationId: bag.id },
      { cartItemId: torchLine.id, quantity: 1 },
    ],
  })

  // Then Go bag holds the water, and House holds the torch (no location)
  const bagRows = await treeStocks(gql, bag.id)
  expect(bagRows.map((r) => [r.itemId, r.packedQuantity])).toEqual([[water, 3]])
  const houseRows = await treeStocks(gql, house.id)
  expect(houseRows.map((r) => [r.itemId, r.packedQuantity])).toEqual([
    [torch, 1],
  ])
})

test('user can cook with an item from a sub-location', async ({ request }) => {
  // Given rice at House and at Power
  const gql = makeGql(request, OWNER)
  const { house, power, car } = await seedTree(gql)
  const rice = await newItem(gql, 'Tree rice')
  for (const locationId of [house.id, power.id]) {
    await gql(UPSERT_STOCK, {
      itemId: rice,
      locationId,
      input: { packedQuantity: 5, targetQuantity: 5, isActive: true },
    })
  }
  const cook = (locationId: string | null) =>
    gql(COOK, {
      input: {
        occurredAt: new Date().toISOString(),
        recipeIds: [],
        items: [{ itemId: rice, delta: -2, locationId }],
        locationId: house.id,
      },
    })

  // When the cook names Car (another tree), it is refused
  await expect(cook(car.id)).rejects.toThrow(NOT_IN_TREE)

  // When the cook takes rice from Power
  await cook(power.id)

  // Then only Power's rice went down
  const rows = await treeStocks(gql, house.id, true)
  const packed = new Map(rows.map((r) => [r.locationId, r.packedQuantity]))
  expect(packed.get(power.id)).toBe(3)
  expect(packed.get(house.id)).toBe(5)
})
