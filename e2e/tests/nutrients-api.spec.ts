import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The nutrient and effect reads, catalog templates plan PR N1b, task N1b.6
// (docs/global/catalog-templates/2026-12-10-catalog-templates-plan.md; design
// sections 10.7 and 10.11). The resolver is
// apps/server/src/resolvers/nutrient.resolver.ts; it reads the four household
// tables through `householdReference` (apps/server/src/lib/reference.ts).
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `nutrients` and `effects` read the four new tables with their `select`s and answer the 35 built-in nutrients and 10 effects (no database rows), every field selected |
//   | 2    | `referenceVersion` is 1 |
//   | 3    | `itemsByEffect` on an empty household, then with one item and its stock: nothing matches, the item is counted as hidden; `Item.nutrients` reads `ItemNutrient` and is empty |
//   | 4    | `itemsByEffect` with ANOTHER household's location is FORBIDDEN |
//
// Why on real SQL: `ownedRowFake` ignores `select`, so a column missing from a
// `select` shows only here (found in plan PR L1). And `ItemNutrient` is read
// with the relation filter `item: { householdId }`, which no fake models the
// way Postgres joins it.
//
// No household row of the new tables is written: plan PR N1b adds no writer.
// Plan PR N1c adds the writes and extends this file (task N1c.7).
//
// No browser: no web document selects these fields yet (plan PR N2). Cloud
// only: it is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts). Not in `NEON_SPECS`: no lock, race or socket.

const OTHER = `${E2E_SECOND_USER_ID}-nutrients`

const TEXT = 'lang value'
const LIMIT = `type unit measure per100g per100mL per100kcal kcalRule text { ${TEXT} } source proposal`
const LINK = 'url kind'
const NUTRIENTS = `query { nutrients {
  ref origin names { lang value } description { ${TEXT} } parentRef
  standardIds { infoods fdc }
  limits { contains { ${LIMIT} } high { ${LIMIT} } }
  links { ${LINK} }
  retired { since reason { ${TEXT} } links { ${LINK} } }
  builtIn { rev }
  builtInChangedSince
  effects { ref origin nutrientRef effectRef direction evidence hidden retired links { ${LINK} } description { ${TEXT} } builtInChangedSince }
} }`
const EFFECTS = `query { effects {
  ref origin names { lang value } description { ${TEXT} } links { ${LINK} } retired { since } builtIn { rev } builtInChangedSince
} }`
const BY_EFFECT = `query ($picks: [EffectPick!]!, $locationId: ID) {
  itemsByEffect(picks: $picks, locationId: $locationId) {
    main { item { id } strongestEvidence stock { id } }
    bothWays { item { id } }
    mainCountsByLevel { level count }
    hiddenCount
  }
}`
const LOCATIONS = `query { locations { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const ITEM_NUTRIENTS = `query ($id: ID!) { item(id: $id) { id nutrients { nutrientRef level amount unit basis links { url } } } }`

const INFLAMMATION_DOWN = [{ effectRef: 'b:inflammation', direction: 'lowers' }]

type ByEffect = {
  main: unknown[]
  bothWays: unknown[]
  mainCountsByLevel: { level: string; count: number }[]
  hiddenCount: number
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request, [E2E_USER_ID, OTHER])
})

test('user reads the built-in nutrients and effects, with every field', async ({
  request,
}) => {
  const gql = makeGql(request)

  // When a user with a new household reads the nutrients and the effects
  const { nutrients } = await gql<{
    nutrients: {
      ref: string
      origin: string
      parentRef: string | null
      effects: { ref: string; evidence: string }[]
    }[]
  }>(NUTRIENTS)
  const { effects } = await gql<{ effects: { ref: string; origin: string }[] }>(
    EFFECTS,
  )

  // Then every built-in row comes back, and no household row exists
  expect(nutrients).toHaveLength(35)
  expect(
    nutrients.every((n) => n.origin === 'builtIn' && n.ref.startsWith('b:')),
  ).toBe(true)
  expect(effects).toHaveLength(10)
  expect(effects.every((e) => e.origin === 'builtIn')).toBe(true)
  // And one known row, with its parent and its link
  const epa = nutrients.find((n) => n.ref === 'b:epa-dha')
  expect(epa?.parentRef).toBe('b:omega-3')
  expect(epa?.effects).toContainEqual(
    expect.objectContaining({
      ref: 'b:epa-dha>inflammation',
      evidence: 'review',
    }),
  )
})

test('user reads the reference version', async ({ request }) => {
  const gql = makeGql(request)
  const { referenceVersion } = await gql<{ referenceVersion: number }>(
    `query { referenceVersion }`,
  )
  expect(referenceVersion).toBe(1)
})

test('user filters by an effect in a household with no nutrient links: nothing matches', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { locations } = await gql<{ locations: { id: string }[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('no Home location')

  // Given an empty household: nothing to sort
  const empty = await gql<{ itemsByEffect: ByEffect }>(BY_EFFECT, {
    picks: INFLAMMATION_DOWN,
  })
  expect(empty.itemsByEffect).toEqual({
    main: [],
    bothWays: [],
    mainCountsByLevel: [
      { level: 'authorised', count: 0 },
      { level: 'review', count: 0 },
      { level: 'mixed', count: 0 },
      { level: 'household', count: 0 },
    ],
    hiddenCount: 0,
  })

  // When the household has one item, stocked at Home, with no nutrient
  const { createItem } = await gql<{ createItem: { id: string } }>(
    CREATE_ITEM,
    {
      input: { name: 'Rice' },
    },
  )
  await gql(UPSERT_STOCK, {
    itemId: createItem.id,
    locationId: home,
    input: { packedQuantity: 2 },
  })

  // Then the filter, also at Home, counts it as hidden: a present thing (the
  // count of 1) proves the item list was read
  const withItem = await gql<{ itemsByEffect: ByEffect }>(BY_EFFECT, {
    picks: INFLAMMATION_DOWN,
    locationId: home,
  })
  expect(withItem.itemsByEffect.hiddenCount).toBe(1)
  expect(withItem.itemsByEffect.main).toEqual([])
  // And the item's nutrients read from "ItemNutrient": none
  const { item } = await gql<{ item: { id: string; nutrients: unknown[] } }>(
    ITEM_NUTRIENTS,
    {
      id: createItem.id,
    },
  )
  expect(item).toEqual({ id: createItem.id, nutrients: [] })
})

test("user cannot read the effect filter's stock at another household's location", async ({
  request,
}) => {
  // Given another person with their own household and its Home
  const theirs = makeGql(request, OTHER)
  const { locations } = await theirs<{ locations: { id: string }[] }>(LOCATIONS)
  const otherHome = locations[0]?.id
  if (!otherHome) throw new Error('no Home location for the other person')

  // When the user asks the filter with that location
  const gql = makeGql(request)
  const refused = gql(BY_EFFECT, {
    picks: INFLAMMATION_DOWN,
    locationId: otherHome,
  })

  // Then it is refused, and the owner of that location may ask it
  await expect(refused).rejects.toThrow(/FORBIDDEN/)
  const own = await theirs<{ itemsByEffect: ByEffect }>(BY_EFFECT, {
    picks: INFLAMMATION_DOWN,
    locationId: otherHome,
  })
  expect(own.itemsByEffect.hiddenCount).toBe(0)
})
