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
// Tests 1 to 4 write no household row of the new tables. Tests 5 and 6 (plan
// PR N1c-1, task N1c.7) use the writers, and tests 7 and 8 (plan PR N1c-2) the
// merges, the tag conversion and the imports; see their own tables below.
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

// ── The writes (plan PR N1c-1, task N1c.7) ───────────────────────────────────
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 5    | `setReferenceOverride` upserts on the unique key (household, kind, key) and writes `data` JSONB; an edit keeps the row; `keepReferenceOverride` and `restoreReference` find it by its three columns; both activity rows are written |
//   | 6    | own rows: `createNutrient` / `createEffect` write the JSON columns; `setNutrientEffect` upserts on the id-id unique index (a second call replaces, not adds); `setItemNutrients` replaces the item's rows in one transaction; `itemsByEffect` then finds the item through the own link; `deleteNutrient` takes its links by ON DELETE CASCADE |

const SET_OVERRIDE = `mutation ($input: ReferenceOverrideInput!) {
  setReferenceOverride(input: $input) { key nutrient { ref origin names { lang value } builtInChangedSince } }
}`
const KEEP = `mutation { keepReferenceOverride(kind: nutrient, key: "vitamin-c") }`
const RESTORE = `mutation { restoreReference(kind: nutrient, key: "vitamin-c") }`
const ACTIVITY = `query { householdActivity { action } }`

test('user can make, keep and restore a household version of a built-in nutrient', async ({
  request,
}) => {
  const gql = makeGql(request)

  // When the user (the owner) saves a household name for vitamin C
  const made = await gql<{
    setReferenceOverride: { nutrient: { origin: string; names: unknown[] } }
  }>(SET_OVERRIDE, {
    input: {
      kind: 'nutrient',
      key: 'vitamin-c',
      names: [{ lang: 'en', value: 'Ascorbic acid' }],
    },
  })
  // Then the merged row is the household version
  expect(made.setReferenceOverride.nutrient).toMatchObject({
    origin: 'household',
    names: [{ lang: 'en', value: 'Ascorbic acid' }],
  })

  // And a second save edits the SAME row (the unique key holds: no P2002)
  await gql(SET_OVERRIDE, {
    input: {
      kind: 'nutrient',
      key: 'vitamin-c',
      names: [{ lang: 'tw', value: '抗壞血酸' }],
    },
  })
  const { nutrients } = await gql<{
    nutrients: { ref: string; origin: string; names: { lang: string }[] }[]
  }>(NUTRIENTS)
  const c = nutrients.find((n) => n.ref === 'b:vitamin-c')
  expect(c?.origin).toBe('household')
  expect(c?.names).toEqual([{ lang: 'tw', value: '抗壞血酸' }])

  // When the user keeps it, then restores it
  expect(await gql<{ keepReferenceOverride: boolean }>(KEEP)).toEqual({
    keepReferenceOverride: true,
  })
  expect(await gql<{ restoreReference: boolean }>(RESTORE)).toEqual({
    restoreReference: true,
  })

  // Then the built-in row is back, a second restore finds nothing
  const after = await gql<{ nutrients: { ref: string; origin: string }[] }>(
    NUTRIENTS,
  )
  expect(after.nutrients.find((n) => n.ref === 'b:vitamin-c')?.origin).toBe(
    'builtIn',
  )
  expect(await gql<{ restoreReference: boolean }>(RESTORE)).toEqual({
    restoreReference: false,
  })
  // And the log has two saves and one restore
  const { householdActivity } = await gql<{
    householdActivity: { action: string }[]
  }>(ACTIVITY)
  const actions = householdActivity.map((row) => row.action)
  expect(actions.filter((a) => a === 'REFERENCE_OVERRIDDEN')).toHaveLength(2)
  expect(actions.filter((a) => a === 'REFERENCE_RESTORED')).toHaveLength(1)
})

test('user can add an own nutrient, link it to an own effect, give it to an item and filter by it', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { locations } = await gql<{ locations: { id: string }[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('no Home location')

  // Given an own nutrient under a built-in one, and an own effect
  const { createNutrient } = await gql<{
    createNutrient: { ref: string; parentRef: string | null }
  }>(
    `mutation ($input: NutrientInput!) { createNutrient(input: $input) { ref parentRef } }`,
    {
      input: {
        names: [{ lang: 'en', value: 'Resistant starch' }],
        parentRef: 'b:carbohydrates',
        links: [{ url: 'https://example.org/starch' }],
      },
    },
  )
  expect(createNutrient.parentRef).toBe('b:carbohydrates')
  const { createEffect } = await gql<{ createEffect: { ref: string } }>(
    `mutation { createEffect(input: { names: [{ lang: "en", value: "Gut comfort" }] }) { ref } }`,
  )

  // When the user links them twice (the second call replaces the first)
  const SET_LINK = `mutation ($input: NutrientEffectInput!) { setNutrientEffect(input: $input) { ref direction evidence } }`
  const first = await gql<{ setNutrientEffect: { ref: string } }>(SET_LINK, {
    input: {
      nutrientRef: createNutrient.ref,
      effectRef: createEffect.ref,
      direction: 'lowers',
    },
  })
  const second = await gql<{
    setNutrientEffect: { ref: string; direction: string; evidence: string }
  }>(SET_LINK, {
    input: {
      nutrientRef: createNutrient.ref,
      effectRef: createEffect.ref,
      direction: 'raises',
    },
  })
  expect(second.setNutrientEffect).toEqual({
    ref: first.setNutrientEffect.ref,
    direction: 'raises',
    evidence: 'household',
  })

  // And an item gets the nutrient, then a new list without the old row
  const { createItem } = await gql<{ createItem: { id: string } }>(
    CREATE_ITEM,
    { input: { name: 'Oats' } },
  )
  const SET_ITEM = `mutation ($itemId: ID!, $nutrients: [ItemNutrientInput!]!) {
    setItemNutrients(itemId: $itemId, nutrients: $nutrients) { id }
  }`
  await gql(SET_ITEM, {
    itemId: createItem.id,
    nutrients: [{ nutrientRef: 'b:iron', level: 'high' }],
  })
  await gql(SET_ITEM, {
    itemId: createItem.id,
    nutrients: [
      {
        nutrientRef: createNutrient.ref,
        amount: 4.5,
        unit: 'g',
        basis: '100g',
        links: [{ url: 'https://example.org/oats' }],
      },
      { nutrientRef: 'b:dietary-fibre', level: 'declined' },
    ],
  })

  // Then the item reads exactly the second list
  const { item } = await gql<{
    item: { nutrients: { nutrientRef: string; level: string }[] }
  }>(ITEM_NUTRIENTS, { id: createItem.id })
  expect(
    item.nutrients.map((n) => `${n.nutrientRef}:${n.level}`).sort(),
  ).toEqual(['b:dietary-fibre:declined', `${createNutrient.ref}:contains`])

  // And the effect filter finds the item through the own link
  const raised = await gql<{ itemsByEffect: ByEffect }>(BY_EFFECT, {
    picks: [{ effectRef: createEffect.ref, direction: 'raises' }],
  })
  expect(raised.itemsByEffect.main).toEqual([
    expect.objectContaining({
      item: { id: createItem.id },
      strongestEvidence: 'household',
    }),
  ])

  // When the own nutrient is deleted, its link and item row go by cascade
  await gql(`mutation ($id: ID!) { deleteNutrient(id: $id) }`, {
    id: createNutrient.ref.slice(2),
  })
  const left = await gql<{
    item: { nutrients: { nutrientRef: string }[] }
  }>(ITEM_NUTRIENTS, { id: createItem.id })
  expect(left.item.nutrients.map((n) => n.nutrientRef)).toEqual([
    'b:dietary-fibre',
  ])
  const { effects } = await gql<{ effects: { ref: string }[] }>(EFFECTS)
  expect(effects.map((e) => e.ref)).toContain(createEffect.ref)
  const { nutrients } = await gql<{
    nutrients: { ref: string; effects: { effectRef: string }[] }[]
  }>(NUTRIENTS)
  expect(
    nutrients
      .flatMap((n) => n.effects)
      .filter((l) => l.effectRef === createEffect.ref),
  ).toEqual([])
})

// ── The merges, the conversion and the imports (plan PR N1c-2, task N1c.7) ──
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 7    | `convertTagsToNutrients` on two tags in ONE interactive transaction: the `ItemTag` reads, `ItemNutrient.createMany` with `skipDuplicates`, the household version of "Keep my name", the tag deletes (their `ItemTag` rows by ON DELETE CASCADE), the `NUTRIENTS_CONVERTED` row; a second run finds only the work that is left. Then `mergeTags` (`ItemTag.createMany` with `skipDuplicates`) |
//   | 8    | `bulkCreateNutrientData` writes the five models in one transaction (an own parent LATER in the file resolves), `bulkUpsertNutrientData` replaces by id and by key, and `mergeNutrients` moves the item links and deletes the merged row |

const CREATE_TAG_TYPE = `mutation ($name: String!) { createTagType(name: $name, color: "blue") { id } }`
const CREATE_TAG = `mutation ($name: String!, $typeId: String!) { createTag(name: $name, typeId: $typeId) { id } }`
const ITEM_TAGS = `query ($id: ID!) { item(id: $id) { id tagIds nutrients { nutrientRef level } } }`
const TAGS = `query { tags { id } }`

test('user can turn two composition tags into nutrients, and merge tags', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { createTagType } = await gql<{ createTagType: { id: string } }>(
    CREATE_TAG_TYPE,
    { name: 'composition' },
  )
  const tag = async (name: string) =>
    (
      await gql<{ createTag: { id: string } }>(CREATE_TAG, {
        name,
        typeId: createTagType.id,
      })
    ).createTag.id
  const vitE = await tag('Tocopherols (Vitamin E)')
  const vitC = await tag('Ascorbic Acid (Vitamin C)')
  const keep = await tag('Refined Carbs')
  const item = async (name: string, tagIds: string[]) =>
    (
      await gql<{ createItem: { id: string } }>(CREATE_ITEM, {
        input: { name, tagIds },
      })
    ).createItem.id
  const oil = await item('Olive oil', [vitE, keep])
  const kiwi = await item('Kiwi', [vitC, vitE])

  // When the user converts vitamin E, and vitamin C keeping their own name
  const CONVERT = `mutation ($input: TagConversionInput!) {
    convertTagsToNutrients(input: $input) { converted created deleted skipped }
  }`
  const rows = [
    { tagId: vitE, action: 'convert', nutrientRef: 'b:vitamin-e' },
    {
      tagId: vitC,
      action: 'convert',
      nutrientRef: 'b:vitamin-c',
      names: [{ lang: 'en', value: 'Ascorbic Acid (Vitamin C)' }],
    },
    { tagId: keep, action: 'keep' },
  ]
  const first = await gql<{ convertTagsToNutrients: unknown }>(CONVERT, {
    input: { rows },
  })
  expect(first.convertTagsToNutrients).toEqual({
    converted: 2,
    created: 0,
    deleted: 2,
    skipped: [],
  })

  // Then the items have the nutrients and lost the two tags; the kept tag stays
  const read = async (id: string) =>
    (
      await gql<{
        item: {
          tagIds: string[]
          nutrients: { nutrientRef: string; level: string }[]
        }
      }>(ITEM_TAGS, {
        id,
      })
    ).item
  const oilAfter = await read(oil)
  expect(oilAfter.tagIds).toEqual([keep])
  expect(oilAfter.nutrients.map((n) => `${n.nutrientRef}:${n.level}`)).toEqual([
    'b:vitamin-e:contains',
  ])
  const kiwiAfter = await read(kiwi)
  expect(kiwiAfter.tagIds).toEqual([])
  expect(kiwiAfter.nutrients.map((n) => n.nutrientRef).sort()).toEqual([
    'b:vitamin-c',
    'b:vitamin-e',
  ])
  // And vitamin C shows the kept name, as a household version
  const { nutrients } = await gql<{
    nutrients: { ref: string; origin: string; names: unknown[] }[]
  }>(NUTRIENTS)
  expect(nutrients.find((n) => n.ref === 'b:vitamin-c')).toMatchObject({
    origin: 'household',
    names: [{ lang: 'en', value: 'Ascorbic Acid (Vitamin C)' }],
  })
  const { householdActivity } = await gql<{
    householdActivity: { action: string }[]
  }>(ACTIVITY)
  expect(
    householdActivity.filter((a) => a.action === 'NUTRIENTS_CONVERTED'),
  ).toHaveLength(1)

  // When the same rows are sent again, only the kept tag is left: nothing more
  const again = await gql<{ convertTagsToNutrients: unknown }>(CONVERT, {
    input: { rows },
  })
  expect(again.convertTagsToNutrients).toEqual({
    converted: 0,
    created: 0,
    deleted: 0,
    skipped: [vitE, vitC],
  })

  // When the user merges a new tag into the kept one
  const other = await tag('Refined carbohydrates')
  await gql(
    `mutation ($id: ID!, $input: UpdateItemInput!) { updateItem(id: $id, input: $input) { id } }`,
    {
      id: kiwi,
      input: { tagIds: [other] },
    },
  )
  const MERGE = `mutation ($from: [ID!]!, $into: ID!) { mergeTags(fromIds: $from, intoId: $into) { id } }`
  expect(await gql(MERGE, { from: [other], into: keep })).toEqual({
    mergeTags: { id: keep },
  })
  expect((await read(kiwi)).tagIds).toEqual([keep])
  const { tags } = await gql<{ tags: { id: string }[] }>(TAGS)
  expect(tags.map((t) => t.id)).toEqual([keep])
})

test('user can restore and replace nutrient data from a backup, and merge nutrients', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { createItem } = await gql<{ createItem: { id: string } }>(
    CREATE_ITEM,
    { input: { name: 'Oats' } },
  )
  const en = (value: string) => [{ lang: 'en', value }]
  const COUNTS =
    'referenceOverrides effects nutrients nutrientEffects itemNutrients skipped unknownKeys'
  const input = {
    referenceOverrides: [
      {
        id: 'e2e-ov-iron',
        kind: 'nutrient',
        key: 'iron',
        names: en('Our iron'),
      },
    ],
    effects: [{ id: 'e2e-eff-calm', names: en('Calm') }],
    nutrients: [
      {
        id: 'e2e-nut-child',
        names: en('Child'),
        parentRef: 'h:e2e-nut-parent',
      },
      {
        id: 'e2e-nut-parent',
        names: en('Parent'),
        parentRef: 'b:carbohydrates',
      },
    ],
    nutrientEffects: [
      {
        id: 'e2e-ne-1',
        nutrientRef: 'h:e2e-nut-child',
        effectRef: 'h:e2e-eff-calm',
        direction: 'lowers',
      },
    ],
    itemNutrients: [
      {
        itemId: createItem.id,
        nutrientRef: 'h:e2e-nut-child',
        amount: 2,
        unit: 'g',
        basis: '100g',
      },
      { itemId: createItem.id, nutrientRef: 'b:future-key' },
    ],
  }

  // When the backup is restored with "skip", twice
  const CREATE = `mutation ($input: NutrientDataInput!) { bulkCreateNutrientData(input: $input) { ${COUNTS} } }`
  const made = await gql<{ bulkCreateNutrientData: unknown }>(CREATE, { input })
  expect(made.bulkCreateNutrientData).toEqual({
    referenceOverrides: 1,
    effects: 1,
    nutrients: 2,
    nutrientEffects: 1,
    itemNutrients: 1,
    skipped: 1,
    unknownKeys: 1,
  })
  const skipped = await gql<{ bulkCreateNutrientData: { skipped: number } }>(
    CREATE,
    { input },
  )
  expect(skipped.bulkCreateNutrientData.skipped).toBe(7)

  // Then the rows read back, the parent resolved from later in the file
  const { nutrients } = await gql<{
    nutrients: { ref: string; origin: string; parentRef: string | null }[]
  }>(NUTRIENTS)
  expect(nutrients.find((n) => n.ref === 'h:e2e-nut-child')?.parentRef).toBe(
    'h:e2e-nut-parent',
  )
  expect(nutrients.find((n) => n.ref === 'h:e2e-nut-parent')?.parentRef).toBe(
    'b:carbohydrates',
  )
  expect(nutrients.find((n) => n.ref === 'b:iron')?.origin).toBe('household')

  // When it is restored with "replace", the item row is replaced
  const UPSERT = `mutation ($input: NutrientDataInput!) { bulkUpsertNutrientData(input: $input) { ${COUNTS} } }`
  const replaced = await gql<{
    bulkUpsertNutrientData: { itemNutrients: number; nutrients: number }
  }>(UPSERT, {
    input: {
      ...input,
      itemNutrients: [
        {
          itemId: createItem.id,
          nutrientRef: 'h:e2e-nut-child',
          level: 'high',
        },
      ],
    },
  })
  expect(replaced.bulkUpsertNutrientData).toMatchObject({
    itemNutrients: 1,
    nutrients: 2,
  })

  // When the child is merged into its parent
  const MERGE = `mutation ($from: [ID!]!, $into: ID!) {
    mergeNutrients(fromIds: $from, intoRef: $into) { nutrient { ref effects { effectRef } } keptLinks { ref } }
  }`
  const merged = await gql<{
    mergeNutrients: {
      nutrient: { ref: string; effects: { effectRef: string }[] }
    }
  }>(MERGE, { from: ['e2e-nut-child'], into: 'h:e2e-nut-parent' })
  // Then the parent has the item and the own effect link; the child is gone
  expect(
    merged.mergeNutrients.nutrient.effects.map((l) => l.effectRef),
  ).toEqual(['h:e2e-eff-calm'])
  const { item } = await gql<{
    item: { nutrients: { nutrientRef: string; level: string }[] }
  }>(ITEM_NUTRIENTS, {
    id: createItem.id,
  })
  expect(item.nutrients.map((n) => `${n.nutrientRef}:${n.level}`)).toEqual([
    'h:e2e-nut-parent:high',
  ])
  const after = await gql<{ nutrients: { ref: string }[] }>(NUTRIENTS)
  expect(after.nutrients.map((n) => n.ref)).not.toContain('h:e2e-nut-child')
})

// ── The good direction of an effect (owner decision 2026-12-25) ─────────────
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 9    | the new nullable column `Effect.goodDirection` (enum `EffectDirection`) is written by `createEffect`, kept by an `updateEffect` that leaves it out, cleared by `null`, and read back through the `select` of `householdReference`; a household version keeps it in `ReferenceOverride.data`; `bulkCreateNutrientData` writes both |

const GOOD_EFFECTS = `query { effects { ref goodDirection builtIn { goodDirection } } }`
type GoodEffect = {
  ref: string
  goodDirection: string | null
  builtIn: { goodDirection: string | null } | null
}

test('user can give an effect a good direction, and a backup restores it', async ({
  request,
}) => {
  const gql = makeGql(request)
  const read = async (ref: string) =>
    (await gql<{ effects: GoodEffect[] }>(GOOD_EFFECTS)).effects.find(
      (e) => e.ref === ref,
    )

  // Given the built-in good direction of inflammatory markers
  expect(await read('b:inflammation')).toEqual({
    ref: 'b:inflammation',
    goodDirection: 'lowers',
    builtIn: null,
  })

  // When the user creates an own effect with a good direction
  const { createEffect } = await gql<{ createEffect: { ref: string } }>(
    `mutation ($input: EffectInput!) { createEffect(input: $input) { ref } }`,
    {
      input: {
        names: [{ lang: 'en', value: 'Mood' }],
        goodDirection: 'raises',
      },
    },
  )
  const id = createEffect.ref.slice(2)
  expect((await read(createEffect.ref))?.goodDirection).toBe('raises')

  // Then an update that leaves it out keeps it, and null removes it
  const UPDATE = `mutation ($id: ID!, $input: EffectInput!) { updateEffect(id: $id, input: $input) { goodDirection } }`
  expect(
    await gql(UPDATE, { id, input: { description: 'How we feel' } }),
  ).toEqual({ updateEffect: { goodDirection: 'raises' } })
  expect(await gql(UPDATE, { id, input: { goodDirection: null } })).toEqual({
    updateEffect: { goodDirection: null },
  })

  // When the user turns the good direction of a built-in effect
  await gql(SET_OVERRIDE, {
    input: { kind: 'effect', key: 'tiredness', goodDirection: 'raises' },
  })
  // Then the household value wins, with the built-in value beside it
  expect(await read('b:tiredness')).toEqual({
    ref: 'b:tiredness',
    goodDirection: 'raises',
    builtIn: { goodDirection: 'lowers' },
  })

  // When a backup with both kinds of rows is restored
  await gql(
    `mutation ($input: NutrientDataInput!) { bulkCreateNutrientData(input: $input) { effects referenceOverrides } }`,
    {
      input: {
        referenceOverrides: [
          {
            id: 'e2e-ov-sleep',
            kind: 'effect',
            key: 'sleep',
            goodDirection: 'lowers',
          },
        ],
        effects: [
          {
            id: 'e2e-eff-thirst',
            names: [{ lang: 'en', value: 'Thirst' }],
            goodDirection: 'lowers',
          },
        ],
      },
    },
  )
  // Then both read back
  expect((await read('h:e2e-eff-thirst'))?.goodDirection).toBe('lowers')
  expect(await read('b:sleep')).toEqual({
    ref: 'b:sleep',
    goodDirection: 'lowers',
    builtIn: { goodDirection: 'raises' },
  })
})
