import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { callTool, mcpCall } from '../helpers/mcpClient'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Name suggestions on real Postgres (catalog templates plan PR M1, task M1.8;
// design docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// section 9). The server unit tests run against hand-written fakes, and
// `ownedRowFake` ignores `select`: a column missing from a `select` shows only
// here. So every new field is read back.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `list_tags`, `list_missing_names` and the item `tagIds` and `links` of `get_shopping_needs`; `suggest_names` from a household `member`'s token for all eight kinds and a unit, with its skip rules; every field of `nameSuggestions` read back; the `pending` mark |
//   | 2    | reject, the Rejected list, restore, `applyNames` (names, mirror, unit, own nutrient and effect), NAMES_FILLED, and a `member` refused |
//   | 3    | another household's id refuses `suggest_names`; deleting an item takes its suggestion (the ON DELETE CASCADE) |
//   | 4    | plan PR M1b: `deleteNameSuggestions` (rejected only, member refused); the rejected template proposals (`rejectNameProposals`, `rejectedNameProposals` read back, `restoreNameProposals`), `suggest_names` skipping a rejected template text, another household's id refused, and the cascade |
//
// No browser: the review page comes in plan PR M2. Cloud only: it is in
// `CLOUD_SPECS` and in the `local` project's `testIgnore`.

const OWNER = `${E2E_SECOND_USER_ID}-names-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-names-member`
const OTTO = `${E2E_SECOND_USER_ID}-names-otto`
const ALL_USERS = [MEMBER, OWNER, OTTO]

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }
type Pair = { lang: string; value: string }

const LOCATIONS = `query { locations { id } }`
const HOUSEHOLD = `query { household { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const CREATE_TOKEN = `mutation ($householdId: ID!) {
  createAccessToken(name: "E2E names", expiry: NEVER, householdId: $householdId) { plainToken }
}`
const SUGGESTIONS = `query ($state: NameSuggestionState) {
  nameSuggestions(state: $state) {
    id kind targetId field lang text source state createdAt rejectedAt
    suggestedBy { userId displayName deleted }
  }
}`
const APPLY = `mutation ($fills: [NameFillInput!]!) { applyNames(fills: $fills) { filled skipped } }`
const REJECT = `mutation ($ids: [ID!]!) { rejectNameSuggestions(ids: $ids) }`
const RESTORE = `mutation ($ids: [ID!]!) { restoreNameSuggestions(ids: $ids) }`
const DELETE = `mutation ($ids: [ID!]!) { deleteNameSuggestions(ids: $ids) }`
const PROPOSALS = `query {
  rejectedNameProposals {
    id kind targetId field lang text rejectedAt
    rejectedBy { userId displayName deleted }
  }
}`
const REJECT_PROPOSALS = `mutation ($p: [NameProposalInput!]!) { rejectNameProposals(proposals: $p) }`
const RESTORE_PROPOSALS = `mutation ($ids: [ID!]!) { restoreNameProposals(ids: $ids) }`
const NAMES = `query {
  items { id name names { lang value } packageUnit packageUnitNames { lang value } }
  tagTypes { id names { lang value } }
  tags { id names { lang value } }
  vendors { id names { lang value } }
  recipes { id names { lang value } }
  shelves { id names { lang value } }
  nutrients { ref origin names { lang value } }
  effects { ref origin names { lang value } }
}`

type Suggestion = {
  id: string
  kind: string
  targetId: string
  field: string
  lang: string
  text: string
  source: string
  state: string
  createdAt: string
  rejectedAt: string | null
  suggestedBy: { userId: string; displayName: string; deleted: boolean } | null
}
type Missing = {
  kind: string
  targetId: string
  field: string
  lang: string
  names: Record<string, string>
  pending: boolean
}

/** A household with one row of every kind, each with an EN name only. */
async function seed(gql: Gql) {
  const home = (await gql<{ locations: Row[] }>(LOCATIONS)).locations[0]?.id
  if (!home) throw new Error('no Home after first sign-in')
  const household = (await gql<{ household: Row }>(HOUSEHOLD)).household.id
  const tagType = (
    await gql<{ createTagType: Row }>(
      `mutation { createTagType(name: "Food", names: [{ lang: "en", value: "Food" }], color: "blue") { id } }`,
    )
  ).createTagType.id
  const tag = (
    await gql<{ createTag: Row }>(
      `mutation ($typeId: String!) { createTag(name: "Dairy", typeId: $typeId) { id } }`,
      {
        typeId: tagType,
      },
    )
  ).createTag.id
  const vendor = (
    await gql<{ createVendor: Row }>(
      `mutation { createVendor(name: "IKEA") { id } }`,
    )
  ).createVendor.id
  const milk = (
    await gql<{ createItem: Row }>(CREATE_ITEM, {
      input: {
        name: 'Milk',
        packageUnit: 'bottle',
        tagIds: [tag],
        vendorIds: [vendor],
        links: [{ url: 'https://www.wikidata.org/wiki/Q8495' }],
      },
    })
  ).createItem.id
  await gql(UPSERT_STOCK, {
    itemId: milk,
    locationId: home,
    input: {
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
    },
  })
  const recipe = (
    await gql<{ createRecipe: Row }>(
      `mutation { createRecipe(name: "Pancakes") { id } }`,
    )
  ).createRecipe.id
  const shelf = (
    await gql<{ createShelf: Row }>(
      `mutation { createShelf(name: "Fridge", type: "selection") { id } }`,
    )
  ).createShelf.id
  const nutrient = (
    await gql<{ createNutrient: { ref: string } }>(
      `mutation { createNutrient(input: { names: [{ lang: "en", value: "Mine" }] }) { ref } }`,
    )
  ).createNutrient.ref.slice(2)
  const effect = (
    await gql<{ createEffect: { ref: string } }>(
      `mutation { createEffect(input: { names: [{ lang: "en", value: "Calm" }] }) { ref } }`,
    )
  ).createEffect.ref.slice(2)
  return {
    home,
    household,
    tagType,
    tag,
    vendor,
    milk,
    recipe,
    shelf,
    nutrient,
    effect,
  }
}

async function token(gql: Gql, householdId: string): Promise<string> {
  return (
    await gql<{ createAccessToken: { plainToken: string } }>(CREATE_TOKEN, {
      householdId,
    })
  ).createAccessToken.plainToken
}

function namesOf(
  rows: { id?: string; ref?: string; names: Pair[] }[],
  id: string,
) {
  const row = rows.find((r) => r.id === id || r.ref === `h:${id}`)
  return Object.fromEntries((row?.names ?? []).map((p) => [p.lang, p.value]))
}

test.beforeEach(async ({ request }) => {
  await cleanupCloudData(request, ALL_USERS)
})

test('user can send name suggestions through the MCP endpoint with a member token, and the household reads them back', async ({
  request,
}) => {
  // Given a household with one row of each kind, EN names only, and a member
  const owner = makeGql(request, OWNER)
  const s = await seed(owner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const member = makeGql(request, MEMBER)
  const ownerToken = await token(owner, s.household)
  const memberToken = await token(member, s.household)

  // When an agent reads the tags (owner token)
  const tags = await callTool<{
    tags: { id: string; typeId: string; names: Record<string, string> }[]
  }>(request, ownerToken, 'list_tags')
  // Then the tag comes with its type
  expect(tags.tags).toEqual([
    {
      id: s.tag,
      names: { en: 'Dairy' },
      description: null,
      typeId: s.tagType,
      parentId: null,
    },
  ])

  // And an item answer carries its tags and links (real `Item.tagIds` and `links`)
  const needs = await callTool<{
    needs: {
      itemId: string
      tagIds: string[]
      links: { url: string; kind: string | null }[]
    }[]
  }>(request, ownerToken, 'get_shopping_needs', { locationId: s.home })
  expect(needs.needs.find((n) => n.itemId === s.milk)).toMatchObject({
    tagIds: [s.tag],
    links: [{ url: 'https://www.wikidata.org/wiki/Q8495', kind: 'wikidata' }],
  })

  // And the missing names list every empty TW name, the unit included
  const before = await callTool<{ missing: Missing[]; total: number }>(
    request,
    memberToken,
    'list_missing_names',
    {
      lang: 'tw',
    },
  )
  expect(
    before.missing.map((m) => [m.kind, m.targetId, m.field, m.pending]).sort(),
  ).toEqual(
    [
      ['effect', s.effect, 'names', false],
      ['item', s.milk, 'names', false],
      ['item', s.milk, 'packageUnitNames', false],
      ['nutrient', s.nutrient, 'names', false],
      ['recipe', s.recipe, 'names', false],
      ['shelf', s.shelf, 'names', false],
      ['tag', s.tag, 'names', false],
      ['tagType', s.tagType, 'names', false],
      ['vendor', s.vendor, 'names', false],
    ].sort(),
  )

  // When the MEMBER's agent suggests a TW name for each, plus two that must be skipped
  const sent = await callTool<{
    added: number
    replaced: number
    skipped: { index: number; reason: string }[]
  }>(request, memberToken, 'suggest_names', {
    suggestions: [
      { kind: 'item', targetId: s.milk, lang: 'tw', text: '牛奶' },
      {
        kind: 'item',
        targetId: s.milk,
        field: 'packageUnitNames',
        lang: 'tw',
        text: '瓶',
      },
      { kind: 'tagType', targetId: s.tagType, lang: 'tw', text: '食物' },
      { kind: 'tag', targetId: s.tag, lang: 'tw', text: '乳製品' },
      { kind: 'vendor', targetId: s.vendor, lang: 'tw', text: 'IKEA' },
      { kind: 'recipe', targetId: s.recipe, lang: 'tw', text: '鬆餅' },
      { kind: 'shelf', targetId: s.shelf, lang: 'tw', text: '冰箱' },
      { kind: 'nutrient', targetId: s.nutrient, lang: 'tw', text: '我的' },
      { kind: 'effect', targetId: s.effect, lang: 'tw', text: '平靜' },
      { kind: 'item', targetId: s.milk, lang: 'en', text: 'Whole milk' },
      { kind: 'recipe', targetId: s.recipe, lang: 'tw', text: 'pancakes' },
    ],
  })
  // Then nine are added: EN is filled, and a copy of the EN name is not a translation
  expect(sent).toEqual({
    added: 9,
    replaced: 0,
    skipped: [
      { index: 9, reason: 'ALREADY_FILLED' },
      { index: 10, reason: 'DUPLICATE_IN_CALL' },
    ],
  })

  // And the household reads every field back through GraphQL
  const { nameSuggestions } = await member<{ nameSuggestions: Suggestion[] }>(
    SUGGESTIONS,
  )
  expect(nameSuggestions).toHaveLength(9)
  const milkTw = nameSuggestions.find(
    (r) => r.targetId === s.milk && r.field === 'names',
  )
  expect(milkTw).toMatchObject({
    kind: 'item',
    lang: 'tw',
    text: '牛奶',
    source: 'mcp',
    state: 'pending',
    rejectedAt: null,
    suggestedBy: { userId: MEMBER, deleted: false },
  })
  expect(Date.parse(milkTw?.createdAt ?? '')).not.toBeNaN()
  expect(nameSuggestions.map((r) => r.kind).sort()).toEqual(
    [
      'effect',
      'item',
      'item',
      'nutrient',
      'recipe',
      'shelf',
      'tag',
      'tagType',
      'vendor',
    ].sort(),
  )
  expect(
    nameSuggestions.find((r) => r.field === 'packageUnitNames'),
  ).toMatchObject({ targetId: s.milk, text: '瓶' })

  // And the catalog itself is unchanged: a suggestion is not a name
  const names = await owner<{ items: { id: string; names: Pair[] }[] }>(NAMES)
  expect(namesOf(names.items, s.milk)).toEqual({ en: 'Milk' })

  // And the missing names now say a suggestion waits
  const after = await callTool<{ missing: Missing[] }>(
    request,
    memberToken,
    'list_missing_names',
    { lang: 'tw' },
  )
  expect(after.missing.every((m) => m.pending)).toBe(true)
})

test('user can reject, restore and approve name suggestions as a manager, and a member cannot', async ({
  request,
}) => {
  // Given nine suggestions from a member's agent
  const owner = makeGql(request, OWNER)
  const s = await seed(owner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const member = makeGql(request, MEMBER)
  const memberToken = await token(member, s.household)
  const pairs: [string, string, string, string][] = [
    ['item', s.milk, 'names', '牛奶'],
    ['item', s.milk, 'packageUnitNames', '瓶'],
    ['tagType', s.tagType, 'names', '食物'],
    ['tag', s.tag, 'names', '乳製品'],
    ['vendor', s.vendor, 'names', '宜家'],
    ['recipe', s.recipe, 'names', '鬆餅'],
    ['shelf', s.shelf, 'names', '冰箱'],
    ['nutrient', s.nutrient, 'names', '我的'],
    ['effect', s.effect, 'names', '平靜'],
  ]
  await callTool(request, memberToken, 'suggest_names', {
    suggestions: pairs.map(([kind, targetId, field, text]) => ({
      kind,
      targetId,
      field,
      lang: 'tw',
      text,
    })),
  })
  const pending = (await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS))
    .nameSuggestions
  const vendorRow = pending.find((r) => r.kind === 'vendor')
  if (!vendorRow) throw new Error('no vendor suggestion')

  // When the owner rejects the vendor one
  expect(
    (
      await owner<{ rejectNameSuggestions: number }>(REJECT, {
        ids: [vendorRow.id],
      })
    ).rejectNameSuggestions,
  ).toBe(1)
  // Then it is in the Rejected list, with when, and out of the pending list
  const rejected = (
    await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS, {
      state: 'rejected',
    })
  ).nameSuggestions
  expect(rejected).toEqual([
    expect.objectContaining({ id: vendorRow.id, state: 'rejected' }),
  ])
  expect(Date.parse(rejected[0]?.rejectedAt ?? '')).not.toBeNaN()
  // And the same text from the agent is skipped
  const again = await callTool<{ skipped: { reason: string }[] }>(
    request,
    memberToken,
    'suggest_names',
    {
      suggestions: [
        { kind: 'vendor', targetId: s.vendor, lang: 'tw', text: '宜家' },
      ],
    },
  )
  expect(again.skipped).toEqual([{ index: 0, reason: 'REJECTED_BEFORE' }])
  // When the owner restores it
  expect(
    (
      await owner<{ restoreNameSuggestions: number }>(RESTORE, {
        ids: [vendorRow.id],
      })
    ).restoreNameSuggestions,
  ).toBe(1)

  // And a member tries to approve: refused, nothing written
  await expect(
    member(APPLY, {
      fills: [
        {
          kind: 'tag',
          targetId: s.tag,
          field: 'names',
          lang: 'tw',
          text: '乳製品',
        },
      ],
    }),
  ).rejects.toThrow(/FORBIDDEN|Forbidden/)

  // When the owner approves all nine
  const fills = pending.map((r) => ({
    kind: r.kind,
    targetId: r.targetId,
    field: r.field,
    lang: r.lang,
    text: r.text,
    suggestionId: r.id,
  }))
  const applied = await owner<{
    applyNames: { filled: number; skipped: string[] }
  }>(APPLY, { fills })
  expect(applied.applyNames).toEqual({ filled: 9, skipped: [] })

  // Then every row has both names, the mirror stays EN, and the unit got its TW name
  const names = await owner<{
    items: {
      id: string
      name: string
      names: Pair[]
      packageUnit: string
      packageUnitNames: Pair[]
    }[]
    tagTypes: { id: string; names: Pair[] }[]
    tags: { id: string; names: Pair[] }[]
    vendors: { id: string; names: Pair[] }[]
    recipes: { id: string; names: Pair[] }[]
    shelves: { id: string; names: Pair[] }[]
    nutrients: { ref: string; names: Pair[] }[]
    effects: { ref: string; names: Pair[] }[]
  }>(NAMES)
  const milk = names.items.find((i) => i.id === s.milk)
  expect(milk).toMatchObject({ name: 'Milk', packageUnit: 'bottle' })
  expect(namesOf(names.items, s.milk)).toEqual({ en: 'Milk', tw: '牛奶' })
  expect(
    Object.fromEntries(
      (milk?.packageUnitNames ?? []).map((p) => [p.lang, p.value]),
    ),
  ).toEqual({ en: 'bottle', tw: '瓶' })
  expect(namesOf(names.tagTypes, s.tagType)).toEqual({ en: 'Food', tw: '食物' })
  expect(namesOf(names.tags, s.tag)).toEqual({ en: 'Dairy', tw: '乳製品' })
  expect(namesOf(names.vendors, s.vendor)).toEqual({ en: 'IKEA', tw: '宜家' })
  expect(namesOf(names.recipes, s.recipe)).toEqual({
    en: 'Pancakes',
    tw: '鬆餅',
  })
  expect(namesOf(names.shelves, s.shelf)).toEqual({ en: 'Fridge', tw: '冰箱' })
  expect(namesOf(names.nutrients, s.nutrient)).toEqual({
    en: 'Mine',
    tw: '我的',
  })
  expect(namesOf(names.effects, s.effect)).toEqual({ en: 'Calm', tw: '平靜' })
  // And the suggestions are gone, and nothing is missing any more
  expect(
    (await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS))
      .nameSuggestions,
  ).toEqual([])
  const left = await callTool<{ total: number }>(
    request,
    memberToken,
    'list_missing_names',
    { lang: 'tw' },
  )
  expect(left.total).toBe(0)
  // And one NAMES_FILLED activity row with the count
  const { householdActivity } = await owner<{
    householdActivity: { action: string; count: number | null }[]
  }>(`query { householdActivity { action count } }`)
  expect(householdActivity.filter((a) => a.action === 'NAMES_FILLED')).toEqual([
    { action: 'NAMES_FILLED', count: 9 },
  ])

  // When the same fills are sent again: every language is filled, all skipped
  const second = await owner<{
    applyNames: { filled: number; skipped: string[] }
  }>(APPLY, { fills })
  expect(second.applyNames.filled).toBe(0)
  expect(second.applyNames.skipped).toHaveLength(9)
})

test("another household's id refuses suggest_names, and deleting an item takes its suggestion", async ({
  request,
}) => {
  // Given two households
  const owner = makeGql(request, OWNER)
  const s = await seed(owner)
  const otto = makeGql(request, OTTO)
  const bread = (
    await otto<{ createItem: Row }>(CREATE_ITEM, { input: { name: 'Bread' } })
  ).createItem.id
  const ownerToken = await token(owner, s.household)

  // When the agent names Otto's item
  const refused = await mcpCall(request, ownerToken, 'tools/call', {
    name: 'suggest_names',
    arguments: {
      suggestions: [
        { kind: 'item', targetId: bread, lang: 'tw', text: '麵包' },
      ],
    },
  })
  // Then the call is refused and nothing is stored
  expect(refused.body.result).toMatchObject({ isError: true })
  expect(
    (await otto<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS))
      .nameSuggestions,
  ).toEqual([])

  // When a suggestion for Milk is stored and Milk is deleted
  await callTool(request, ownerToken, 'suggest_names', {
    suggestions: [{ kind: 'item', targetId: s.milk, lang: 'tw', text: '牛奶' }],
  })
  expect(
    (await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS))
      .nameSuggestions,
  ).toHaveLength(1)
  await owner(`mutation ($id: ID!) { deleteItem(id: $id) }`, { id: s.milk })
  // Then the suggestion went with it (ON DELETE CASCADE), even in the Rejected list
  expect(
    (await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS))
      .nameSuggestions,
  ).toEqual([])
  expect(
    (
      await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS, {
        state: 'rejected',
      })
    ).nameSuggestions,
  ).toEqual([])
})

type ProposalRejection = {
  id: string
  kind: string
  targetId: string
  field: string
  lang: string
  text: string
  rejectedAt: string
  rejectedBy: { userId: string; displayName: string; deleted: boolean } | null
}

test('user can delete a rejected suggestion forever, and reject and restore a template name, and the agent skips a rejected one', async ({
  request,
}) => {
  // Given a household with a member's agent
  const owner = makeGql(request, OWNER)
  const s = await seed(owner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const member = makeGql(request, MEMBER)
  const memberToken = await token(member, s.household)

  // ── Delete forever ──
  // Given one rejected and one pending suggestion
  await callTool(request, memberToken, 'suggest_names', {
    suggestions: [
      { kind: 'vendor', targetId: s.vendor, lang: 'tw', text: '宜家' },
      { kind: 'tag', targetId: s.tag, lang: 'tw', text: '乳製品' },
    ],
  })
  const waiting = (await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS))
    .nameSuggestions
  const vendorRow = waiting.find((r) => r.kind === 'vendor')
  const tagRow = waiting.find((r) => r.kind === 'tag')
  if (!vendorRow || !tagRow) throw new Error('suggestions not stored')
  await owner(REJECT, { ids: [vendorRow.id] })
  // When a member tries to delete: refused
  await expect(member(DELETE, { ids: [vendorRow.id] })).rejects.toThrow(
    /FORBIDDEN|Forbidden/,
  )
  // When the owner deletes both ids: only the rejected one goes
  expect(
    (
      await owner<{ deleteNameSuggestions: number }>(DELETE, {
        ids: [vendorRow.id, tagRow.id],
      })
    ).deleteNameSuggestions,
  ).toBe(1)
  expect(
    (
      await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS, {
        state: 'rejected',
      })
    ).nameSuggestions,
  ).toEqual([])
  expect(
    (
      await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS)
    ).nameSuggestions.map((r) => r.id),
  ).toEqual([tagRow.id])
  // And nothing remembers the deleted text: the agent may send it again
  const resent = await callTool<{ added: number }>(
    request,
    memberToken,
    'suggest_names',
    {
      suggestions: [
        { kind: 'vendor', targetId: s.vendor, lang: 'tw', text: '宜家' },
      ],
    },
  )
  expect(resent.added).toBe(1)

  // ── Option A: rejected rows stay beside ONE pending row per slot ──
  // Given the re-sent text is rejected again
  const vendorAgain = (
    await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS)
  ).nameSuggestions.find((r) => r.kind === 'vendor')
  if (!vendorAgain) throw new Error('vendor suggestion not stored')
  await owner(REJECT, { ids: [vendorAgain.id] })
  // When the agent sends another text for the same slot
  const another = await callTool<{ added: number; replaced: number }>(
    request,
    memberToken,
    'suggest_names',
    {
      suggestions: [
        { kind: 'vendor', targetId: s.vendor, lang: 'tw', text: '宜家家居' },
      ],
    },
  )
  // Then it is a new pending row, and the rejected one stays (real SQL keys)
  expect(another).toMatchObject({ added: 1, replaced: 0 })
  const vendorRows = async (state: string) =>
    (
      await owner<{ nameSuggestions: Suggestion[] }>(SUGGESTIONS, { state })
    ).nameSuggestions
      .filter((r) => r.kind === 'vendor')
      .map((r) => r.text)
  expect(await vendorRows('rejected')).toEqual(['宜家'])
  expect(await vendorRows('pending')).toEqual(['宜家家居'])
  // And Restore of the rejected one is skipped: a suggestion already waits
  expect(
    (
      await owner<{ restoreNameSuggestions: number }>(RESTORE, {
        ids: [vendorAgain.id],
      })
    ).restoreNameSuggestions,
  ).toBe(0)
  expect(await vendorRows('rejected')).toEqual(['宜家'])

  // ── Rejected template proposals ──
  // When the owner rejects two template names for Milk (a name and a unit)
  expect(
    (
      await owner<{ rejectNameProposals: number }>(REJECT_PROPOSALS, {
        p: [
          {
            kind: 'item',
            targetId: s.milk,
            field: 'names',
            lang: 'tw',
            text: '鮮奶',
          },
          {
            kind: 'item',
            targetId: s.milk,
            field: 'packageUnitNames',
            lang: 'tw',
            text: '瓶',
          },
        ],
      })
    ).rejectNameProposals,
  ).toBe(2)
  // And again: nothing new (the unique key on real SQL)
  expect(
    (
      await owner<{ rejectNameProposals: number }>(REJECT_PROPOSALS, {
        p: [
          {
            kind: 'item',
            targetId: s.milk,
            field: 'names',
            lang: 'tw',
            text: '鮮奶',
          },
        ],
      })
    ).rejectNameProposals,
  ).toBe(0)
  // Then a member reads every field back
  const rejected = (
    await member<{ rejectedNameProposals: ProposalRejection[] }>(PROPOSALS)
  ).rejectedNameProposals
  expect(rejected).toHaveLength(2)
  const nameRow = rejected.find((r) => r.field === 'names')
  expect(nameRow).toMatchObject({
    kind: 'item',
    targetId: s.milk,
    lang: 'tw',
    text: '鮮奶',
    rejectedBy: { userId: OWNER, deleted: false },
  })
  expect(Date.parse(nameRow?.rejectedAt ?? '')).not.toBeNaN()
  // And the agent's same texts are skipped; another text is not
  const skipped = await callTool<{
    added: number
    skipped: { index: number; reason: string }[]
  }>(request, memberToken, 'suggest_names', {
    suggestions: [
      { kind: 'item', targetId: s.milk, lang: 'tw', text: '鮮奶' },
      {
        kind: 'item',
        targetId: s.milk,
        field: 'packageUnitNames',
        lang: 'tw',
        text: '瓶',
      },
      { kind: 'recipe', targetId: s.recipe, lang: 'tw', text: '鮮奶' },
    ],
  })
  expect(skipped.skipped).toEqual([
    { index: 0, reason: 'REJECTED_BEFORE' },
    { index: 1, reason: 'REJECTED_BEFORE' },
  ])
  expect(skipped.added).toBe(1)
  // And a member cannot reject or restore
  await expect(
    member(REJECT_PROPOSALS, {
      p: [
        {
          kind: 'tag',
          targetId: s.tag,
          field: 'names',
          lang: 'tw',
          text: '奶',
        },
      ],
    }),
  ).rejects.toThrow(/FORBIDDEN|Forbidden/)
  await expect(
    member(RESTORE_PROPOSALS, { ids: [nameRow?.id] }),
  ).rejects.toThrow(/FORBIDDEN|Forbidden/)
  // And another household's item refuses the call
  const otto = makeGql(request, OTTO)
  const bread = (
    await otto<{ createItem: Row }>(CREATE_ITEM, { input: { name: 'Bread' } })
  ).createItem.id
  await expect(
    owner(REJECT_PROPOSALS, {
      p: [
        {
          kind: 'item',
          targetId: bread,
          field: 'names',
          lang: 'tw',
          text: '麵包',
        },
      ],
    }),
  ).rejects.toThrow(/FORBIDDEN|Forbidden/)
  expect(
    (await otto<{ rejectedNameProposals: ProposalRejection[] }>(PROPOSALS))
      .rejectedNameProposals,
  ).toEqual([])

  // When the owner restores the name one: the agent may send it now
  expect(
    (
      await owner<{ restoreNameProposals: number }>(RESTORE_PROPOSALS, {
        ids: [nameRow?.id],
      })
    ).restoreNameProposals,
  ).toBe(1)
  const afterRestore = await callTool<{ added: number }>(
    request,
    memberToken,
    'suggest_names',
    {
      suggestions: [
        { kind: 'item', targetId: s.milk, lang: 'tw', text: '鮮奶' },
      ],
    },
  )
  expect(afterRestore.added).toBe(1)

  // When Milk is deleted: its rejected unit name goes with it (the cascade)
  await owner(`mutation ($id: ID!) { deleteItem(id: $id) }`, { id: s.milk })
  expect(
    (await owner<{ rejectedNameProposals: ProposalRejection[] }>(PROPOSALS))
      .rejectedNameProposals,
  ).toEqual([])
})
