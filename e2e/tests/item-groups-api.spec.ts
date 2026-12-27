import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Interchangeable groups (可互替群組) on real Postgres, plan PR G1a
// (docs/features/items/2026-12-26-interchangeable-groups-plan.md; design
// docs/features/items/2026-12-26-interchangeable-groups-design.md). The
// server unit tests run the resolvers against itemGroupFake. Only this file
// runs them against the real tables of migration
// 20261229000000_add_item_groups: the unique index on the member item, the
// conditional writes in real transactions, and the cascades.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | create a group, add two members with "move the targets": the targets move into the group at BOTH locations, for a manager with no location role |
//   | 2    | a group target at one location: created from base null, saved again from its base, a stale base refused (ITEM_GROUP_CHANGED) |
//   | 3    | an item in another group is refused (ITEM_IN_OTHER_GROUP); "Move here" with the right base moves it |
//   | 4    | deleting an item removes its member row (cascade); deleting the group removes its group stock rows |
//   | 5    | a household member cannot create a group (FORBIDDEN) |
//
// No browser: this file checks the API only.
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's
// `testIgnore` (e2e/playwright.config.ts). Not in `NEON_SPECS`.

type Gql = ReturnType<typeof makeGql>
type Member = { itemId: string; countsAs: number; updatedAt: string }
type Group = { id: string; name: string; updatedAt: string; members: Member[] }
type GroupStock = {
  id: string
  locationId: string
  targetQuantity: number
  refillThreshold: number
  updatedAt: string
}

const GROUP_FIELDS = 'id name updatedAt members { itemId countsAs updatedAt }'
const LOCATIONS = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!) { createLocation(name: $name) { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const DELETE_ITEM = `mutation ($id: ID!) { deleteItem(id: $id) }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const STOCKS_FOR_ITEM = `query ($itemId: ID!) {
  itemStocksForItem(itemId: $itemId) { locationId targetQuantity refillThreshold }
}`
const CREATE_GROUP = `mutation ($names: [LocalizedNameInput!]!) {
  createItemGroup(names: $names, unitNames: [{ lang: "tw", value: "份" }]) { ${GROUP_FIELDS} }
}`
const GROUPS = `query { itemGroups { ${GROUP_FIELDS} } }`
const ADD_MEMBERS = `mutation ($groupId: ID!, $members: [ItemGroupMemberInput!]!, $move: Boolean) {
  addItemGroupMembers(groupId: $groupId, members: $members, moveTargets: $move) { ${GROUP_FIELDS} }
}`
const DELETE_GROUP = `mutation ($id: ID!) { deleteItemGroup(id: $id) }`
const GROUP_STOCKS = `query ($locationId: ID!) {
  itemGroupStocks(locationId: $locationId) { id locationId targetQuantity refillThreshold updatedAt }
}`
const SET_GROUP_STOCK = `mutation ($groupId: ID!, $locationId: ID!, $base: String, $target: Float, $refill: Float) {
  setItemGroupStock(groupId: $groupId, locationId: $locationId, baseUpdatedAt: $base,
    targetQuantity: $target, refillThreshold: $refill) { id targetQuantity refillThreshold updatedAt }
}`

/** `makeGql` throws the GraphQL errors as JSON text. These match the refusals. */
const FORBIDDEN = /"code":"FORBIDDEN"/
const ITEM_GROUP_CHANGED = /"reason":"ITEM_GROUP_CHANGED"/
const ITEM_IN_OTHER_GROUP = /"reason":"ITEM_IN_OTHER_GROUP"/

const OWNER = `${E2E_SECOND_USER_ID}-groups-owner`
const MANAGER = `${E2E_SECOND_USER_ID}-groups-manager`
const MEMBER = `${E2E_SECOND_USER_ID}-groups-member`

type Seed = { home: string; office: string; napa: string; cabbage: string }

/**
 * The owner's household: Home (from first sign-in) and Office; 大白菜 with a
 * target at Home only, 高麗菜 with a target at both. Then a manager with NO
 * location role, and a member.
 */
async function seed(
  request: Parameters<typeof makeGql>[0],
  owner: Gql,
): Promise<Seed> {
  const { locations } = await owner<{ locations: { id: string }[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('owner: no location after first sign-in')
  const office = (
    await owner<{ createLocation: { id: string } }>(CREATE_LOCATION, {
      name: 'Office',
    })
  ).createLocation.id
  const napa = (
    await owner<{ createItem: { id: string } }>(CREATE_ITEM, {
      input: { name: '大白菜' },
    })
  ).createItem.id
  const cabbage = (
    await owner<{ createItem: { id: string } }>(CREATE_ITEM, {
      input: { name: '高麗菜' },
    })
  ).createItem.id
  await owner(UPSERT_STOCK, {
    itemId: napa,
    locationId: home,
    input: { targetQuantity: 2, refillThreshold: 1 },
  })
  await owner(UPSERT_STOCK, {
    itemId: cabbage,
    locationId: home,
    input: { targetQuantity: 1, refillThreshold: 1 },
  })
  await owner(UPSERT_STOCK, {
    itemId: cabbage,
    locationId: office,
    input: { targetQuantity: 2, refillThreshold: 0 },
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MANAGER,
    householdRole: 'manager',
    locations: [],
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  return { home, office, napa, cabbage }
}

async function createGroup(gql: Gql, name: string): Promise<Group> {
  return (
    await gql<{ createItemGroup: Group }>(CREATE_GROUP, {
      names: [{ lang: 'tw', value: name }],
    })
  ).createItemGroup
}

async function groupStocksAt(
  gql: Gql,
  locationId: string,
): Promise<GroupStock[]> {
  return (
    await gql<{ itemGroupStocks: GroupStock[] }>(GROUP_STOCKS, { locationId })
  ).itemGroupStocks
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request, [MEMBER, MANAGER, OWNER, E2E_USER_ID])
})

test('household manager with no location role can move the member targets into a new group at every location', async ({
  request,
}) => {
  // Given the owner's household and a manager with no location role
  const owner = makeGql(request, OWNER)
  const s = await seed(request, owner)
  const manager = makeGql(request, MANAGER)

  // When the manager creates 葉菜 and adds both items, each 4 份, moving the targets
  const group = await createGroup(manager, '葉菜')
  const { addItemGroupMembers } = await manager<{ addItemGroupMembers: Group }>(
    ADD_MEMBERS,
    {
      groupId: group.id,
      members: [
        { itemId: s.napa, countsAs: 4 },
        { itemId: s.cabbage, countsAs: 4 },
      ],
      move: true,
    },
  )

  // Then the group has both members
  expect(addItemGroupMembers.members.map((m) => m.itemId).sort()).toEqual(
    [s.napa, s.cabbage].sort(),
  )
  // And the group targets are member target × counts as, at Home AND Office
  const [home] = await groupStocksAt(owner, s.home)
  expect(home).toMatchObject({ targetQuantity: 12, refillThreshold: 8 })
  const [office] = await groupStocksAt(owner, s.office)
  expect(office).toMatchObject({ targetQuantity: 8, refillThreshold: 0 })
  // And the members' own targets are 0 at both
  const { itemStocksForItem } = await owner<{
    itemStocksForItem: {
      locationId: string
      targetQuantity: number
      refillThreshold: number
    }[]
  }>(STOCKS_FOR_ITEM, { itemId: s.cabbage })
  expect(itemStocksForItem.map((r) => r.targetQuantity)).toEqual([0, 0])
})

test('user can set a group target at one location, and a stale save is refused', async ({
  request,
}) => {
  // Given a group with no target at Home
  const owner = makeGql(request, OWNER)
  const s = await seed(request, owner)
  const group = await createGroup(owner, '葉菜')

  // When the owner (organizer at Home) creates the row from base null, then saves again from its base
  const created = (
    await owner<{ setItemGroupStock: GroupStock }>(SET_GROUP_STOCK, {
      groupId: group.id,
      locationId: s.home,
      base: null,
      target: 8,
      refill: 4,
    })
  ).setItemGroupStock
  const saved = (
    await owner<{ setItemGroupStock: GroupStock }>(SET_GROUP_STOCK, {
      groupId: group.id,
      locationId: s.home,
      base: created.updatedAt,
      target: 10,
    })
  ).setItemGroupStock

  // Then the second save is kept, refill unchanged
  expect(saved).toMatchObject({ targetQuantity: 10, refillThreshold: 4 })
  // And a save from the first base, or a second create from null, is refused
  await expect(
    owner(SET_GROUP_STOCK, {
      groupId: group.id,
      locationId: s.home,
      base: created.updatedAt,
      target: 3,
    }),
  ).rejects.toThrow(ITEM_GROUP_CHANGED)
  await expect(
    owner(SET_GROUP_STOCK, {
      groupId: group.id,
      locationId: s.home,
      base: null,
      target: 3,
    }),
  ).rejects.toThrow(ITEM_GROUP_CHANGED)
  const [row] = await groupStocksAt(owner, s.home)
  expect(row).toMatchObject({ targetQuantity: 10 })
  // And Office has no group row
  expect(await groupStocksAt(owner, s.office)).toEqual([])
})

test('user can move an item from another group only by naming that group', async ({
  request,
}) => {
  // Given 大白菜 is in 葉菜
  const owner = makeGql(request, OWNER)
  const s = await seed(request, owner)
  const leafy = await createGroup(owner, '葉菜')
  const other = await createGroup(owner, '冬季蔬菜')
  const added = (
    await owner<{ addItemGroupMembers: Group }>(ADD_MEMBERS, {
      groupId: leafy.id,
      members: [{ itemId: s.napa, countsAs: 4 }],
    })
  ).addItemGroupMembers
  const base = added.members[0]?.updatedAt

  // When it is added to another group without naming 葉菜, it is refused
  await expect(
    owner(ADD_MEMBERS, {
      groupId: other.id,
      members: [{ itemId: s.napa, countsAs: 1 }],
    }),
  ).rejects.toThrow(ITEM_IN_OTHER_GROUP)

  // When "Move here" names 葉菜 with its base, it moves
  await owner(ADD_MEMBERS, {
    groupId: other.id,
    members: [
      {
        itemId: s.napa,
        countsAs: 1,
        fromGroupId: leafy.id,
        fromBaseUpdatedAt: base,
      },
    ],
  })
  const { itemGroups } = await owner<{ itemGroups: Group[] }>(GROUPS)
  const byId = new Map(
    itemGroups.map((g) => [g.id, g.members.map((m) => m.itemId)]),
  )
  expect(byId.get(leafy.id)).toEqual([])
  expect(byId.get(other.id)).toEqual([s.napa])
})

test('deleting an item removes its member row, and deleting a group removes its targets', async ({
  request,
}) => {
  // Given a group with two members and a target at Home
  const owner = makeGql(request, OWNER)
  const s = await seed(request, owner)
  const group = await createGroup(owner, '葉菜')
  await owner(ADD_MEMBERS, {
    groupId: group.id,
    members: [
      { itemId: s.napa, countsAs: 4 },
      { itemId: s.cabbage, countsAs: 4 },
    ],
  })
  await owner(SET_GROUP_STOCK, {
    groupId: group.id,
    locationId: s.home,
    base: null,
    target: 8,
  })

  // When 大白菜 is deleted
  await owner(DELETE_ITEM, { id: s.napa })

  // Then the group keeps only 高麗菜
  const { itemGroups } = await owner<{ itemGroups: Group[] }>(GROUPS)
  expect(itemGroups[0]?.members.map((m) => m.itemId)).toEqual([s.cabbage])

  // When the group is deleted, its target row goes and the item stays
  const { deleteItemGroup } = await owner<{ deleteItemGroup: boolean }>(
    DELETE_GROUP,
    { id: group.id },
  )
  expect(deleteItemGroup).toBe(true)
  expect(await groupStocksAt(owner, s.home)).toEqual([])
  const { itemStocksForItem } = await owner<{ itemStocksForItem: unknown[] }>(
    STOCKS_FOR_ITEM,
    {
      itemId: s.cabbage,
    },
  )
  expect(itemStocksForItem.length).toBe(2)
})

test('household member cannot create a group', async ({ request }) => {
  const owner = makeGql(request, OWNER)
  await seed(request, owner)
  const member = makeGql(request, MEMBER)
  await expect(createGroup(member, '葉菜')).rejects.toThrow(FORBIDDEN)
  const { itemGroups } = await owner<{ itemGroups: Group[] }>(GROUPS)
  expect(itemGroups).toEqual([])
})
