// The shared fixture of the interchangeable group resolver tests (plan PR
// G1a, *Fixtures for location-scoped tests*). Every location-scoped test has
// stock at ANOTHER location, so a write or a read that ignores the location
// goes red.
//
// | Person | Household | Household role | Location roles |
// |---|---|---|---|
// | MGR | hh_1 | manager | NONE anywhere (GQ1 C: still allowed on every catalog write) |
// | MEM | hh_1 | member | none |
// | HOUSEP | hh_1 | member | participant at House |
// | CARP | hh_1 | member | participant at Car only |
// | VIEW | hh_1 | member | viewer at House |
// | OTTO | hh_2 | owner | organizer at Other |
//
// Locations: House and Car (hh_1, top locations), Bag (inside House), Other
// (hh_2).
//
// Items of hh_1: 大白菜 `napa` and 高麗菜 `cabbage` (packages), 菠菜
// `spinach` (grams, 250 g a pack), `radish` (packages), `cup` (NOT
// consumable). Item of hh_2: `x_item`.
//
// Stock (the running example of design 1.2 at House; other amounts at Car):
//
// | Item | House | Car | Bag |
// |---|---|---|---|
// | napa | 0.5 open, target 2, refill 1 | — | — |
// | cabbage | 1, target 1, refill 1 | 3, target 2, refill 1 | 1 |
// | spinach | 0 g, target 500, refill 250, NOT active | — | — |
//
// Groups: `leafy` 葉菜 and `roots` (hh_1, no members), `x_group` (hh_2).
import type { HouseholdWorld } from './householdWorld.js'
import { householdMemberRow, householdRow, locationMemberRow } from './householdRows.js'
import type { ItemGroupWorld } from './itemGroupWorld.js'
import { type FakeLocation, makeStock } from './stockFake.js'

export const MGR = 'user_mgr'
export const MEM = 'user_mem'
export const HOUSEP = 'user_housep'
export const CARP = 'user_carp'
export const VIEW = 'user_view'
export const OTTO = 'user_otto'

function loc(id: string, parentId: string | null, top: string, householdId = 'hh_1'): FakeLocation {
  return { id, householdId, parentId, topLocationId: top, name: id, order: 0 }
}

function setActive(world: HouseholdWorld, pairs: [string, string][]) {
  for (const [userId, householdId] of pairs) world.setActiveHousehold(userId, householdId)
}

export function seedItemGroupWorld(g: ItemGroupWorld) {
  const { world } = g
  g.resetAll()
  world.stock.reset(
    [loc('house', null, 'house'), loc('car', null, 'car'), loc('bag', 'house', 'house'), loc('other', null, 'other', 'hh_2')],
    [
      makeStock({ id: 's-napa-house', itemId: 'napa', locationId: 'house', unpackedQuantity: 0.5, targetQuantity: 2, refillThreshold: 1, isActive: true }),
      makeStock({ id: 's-cab-house', itemId: 'cabbage', locationId: 'house', packedQuantity: 1, targetQuantity: 1, refillThreshold: 1, isActive: true }),
      makeStock({ id: 's-spin-house', itemId: 'spinach', locationId: 'house', targetQuantity: 500, refillThreshold: 250, isActive: false }),
      makeStock({ id: 's-cab-car', itemId: 'cabbage', locationId: 'car', packedQuantity: 3, targetQuantity: 2, refillThreshold: 1, isActive: true }),
      makeStock({ id: 's-cab-bag', itemId: 'cabbage', locationId: 'bag', packedQuantity: 1, isActive: true }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh_1', 'user_owner'), householdRow('hh_2', OTTO)],
    householdMembers: [
      householdMemberRow('hh_1', 'user_owner', 'owner'),
      householdMemberRow('hh_1', MGR, 'manager'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_1', HOUSEP, 'member'),
      householdMemberRow('hh_1', CARP, 'member'),
      householdMemberRow('hh_1', VIEW, 'member'),
      householdMemberRow('hh_2', OTTO, 'owner'),
    ],
    locationMembers: [
      locationMemberRow('house', 'user_owner', 'organizer'),
      locationMemberRow('car', 'user_owner', 'organizer'),
      locationMemberRow('house', HOUSEP, 'participant'),
      locationMemberRow('car', CARP, 'participant'),
      locationMemberRow('house', VIEW, 'viewer'),
      locationMemberRow('other', OTTO, 'organizer'),
    ],
  })
  setActive(world, [
    ['user_owner', 'hh_1'],
    [MGR, 'hh_1'],
    [MEM, 'hh_1'],
    [HOUSEP, 'hh_1'],
    [CARP, 'hh_1'],
    [VIEW, 'hh_1'],
    [OTTO, 'hh_2'],
  ])
  g.addItem({ id: 'napa', householdId: 'hh_1' })
  g.addItem({ id: 'cabbage', householdId: 'hh_1' })
  g.addItem({ id: 'spinach', householdId: 'hh_1', targetUnit: 'measurement', measurementUnit: 'g', amountPerPackage: 250 })
  g.addItem({ id: 'radish', householdId: 'hh_1' })
  g.addItem({ id: 'cup', householdId: 'hh_1', consumable: false })
  g.addItem({ id: 'x_item', householdId: 'hh_2' })
  g.addRecipe({ id: 'soup', householdId: 'hh_1' })
  addGroup(g, 'leafy', 'hh_1', { tw: '葉菜', en: 'leafy greens' })
  addGroup(g, 'roots', 'hh_1', { en: 'roots' })
  addGroup(g, 'x_group', 'hh_2', { en: 'stranger group' })
}

export function addGroup(g: ItemGroupWorld, id: string, householdId: string, names: Record<string, string>) {
  const now = g.groups.tick()
  g.groups.state.groups.push({
    id,
    name: names.tw ?? names.en ?? id,
    names,
    description: null,
    unit: '份',
    unitNames: { tw: '份' },
    householdId,
    createdAt: now,
    updatedAt: now,
  })
}

/** A member row, seeded directly. Answers its `updatedAt` as ISO. */
export function addMember(g: ItemGroupWorld, groupId: string, itemId: string, countsAs: number, order = 0): string {
  const updatedAt = g.groups.tick()
  g.groups.state.members.push({ groupId, itemId, countsAs, order, updatedAt })
  return updatedAt.toISOString()
}

/** A group stock row, seeded directly. Answers its `updatedAt` as ISO. */
export function addGroupStock(
  g: ItemGroupWorld,
  row: { id: string; groupId: string; locationId: string; targetQuantity: number; refillThreshold: number; isActive?: boolean },
): string {
  const now = g.groups.tick()
  g.groups.state.stocks.push({ isActive: true, createdAt: now, updatedAt: now, ...row })
  return now.toISOString()
}

/** The stored stock row of an item at a location. */
export function stockOf(g: ItemGroupWorld, itemId: string, locationId: string) {
  return g.world.stock.state.itemStocks.find((s) => s.itemId === itemId && s.locationId === locationId)
}
