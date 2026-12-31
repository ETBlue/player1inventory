import { expect, test } from '@playwright/test'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Catalog names in two languages, PR 2 (server), task S.6 of
// docs/features/items/2026-11-29-catalog-name-i18n-plan.md. The write rule is
// in apps/server/src/lib/catalogNames.ts; the server unit tests run it against
// the hand-written Prisma fake. This file runs it against real Postgres:
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `createItem` with `names`: the map is stored as JSONB and read back as pairs, in NAME_LANGUAGES order; `name` is the mirror |
//   | 2    | `updateItem` with `name` only: the language of `name` is set, the other language stays, and `name` is the value sent |
//   | 3    | `createItem` with an empty `names` is refused (NAME_REQUIRED), and no item is written |
//   | 4    | `bulkUpsertItems` with `names` and `packageUnitNames`: the maps are stored |
//   | 5    | `createTag` with `name` only: `names` holds that one name, in its own language |
//   | 6    | `updateTag` with `names` only: the mirror `name` follows the new map |
//   | 7    | `bulkUpsertTags` with `name` only on an existing tag: the other language stays |
//
// Test 7 is the one the unit tests cannot prove. The upsert reads the stored
// maps of the rows it replaces with `findMany({ select: { id, names } })`
// (`storedNamesOf` in apps/server/src/resolvers/import.resolver.ts), and
// `ownedRowFake` ignores `select`. So only real SQL shows that the selected
// column really comes back.
//
// No browser: the web documents do not select `names` yet (PR 3). Everything
// goes through `makeGql`. Cloud only: it is in `CLOUD_SPECS` and in the
// `local` project's `testIgnore` (e2e/playwright.config.ts). Not in
// `NEON_SPECS`: no lock, race or socket.

type Pair = { lang: string; value: string }
type Named = { id: string; name: string; names: Pair[] }
type NamedItem = Named & {
  packageUnit: string | null
  packageUnitNames: Pair[]
}

const ITEM_FIELDS =
  'id name names { lang value } packageUnit packageUnitNames { lang value }'
const TAG_FIELDS = 'id name names { lang value }'

const CREATE_ITEM = `mutation ($input: CreateItemInput!) {
  createItem(input: $input) { ${ITEM_FIELDS} }
}`
const UPDATE_ITEM = `mutation ($id: ID!, $input: UpdateItemInput!) {
  updateItem(id: $id, input: $input) { ${ITEM_FIELDS} }
}`
const GET_ITEM = `query ($id: ID!) { item(id: $id) { ${ITEM_FIELDS} } }`
const GET_ITEMS = `query { items { id } }`
const BULK_UPSERT_ITEMS = `mutation ($items: [ItemInput!]!) {
  bulkUpsertItems(items: $items) { id }
}`
const CREATE_TAG_TYPE = `mutation ($name: String!, $color: String!) {
  createTagType(name: $name, color: $color) { id }
}`
const CREATE_TAG = `mutation ($name: String!, $names: [LocalizedNameInput!], $typeId: String!) {
  createTag(name: $name, names: $names, typeId: $typeId) { ${TAG_FIELDS} }
}`
const UPDATE_TAG = `mutation ($id: ID!, $names: [LocalizedNameInput!]) {
  updateTag(id: $id, names: $names) { ${TAG_FIELDS} }
}`
const GET_TAGS = `query { tags { ${TAG_FIELDS} } }`
const BULK_UPSERT_TAGS = `mutation ($tags: [TagInput!]!) {
  bulkUpsertTags(tags: $tags) { id }
}`

/** `makeGql` throws the GraphQL errors as JSON text. This matches the refusal. */
const NAME_REQUIRED = /"reason":"NAME_REQUIRED"/

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request)
})

test('user can create an item with names in two languages', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given a new item with a name in each language, `tw` sent first
  const { createItem } = await gql<{ createItem: NamedItem }>(CREATE_ITEM, {
    input: {
      name: 'ignored',
      names: [
        { lang: 'tw', value: '牛奶' },
        { lang: 'en', value: 'Milk' },
      ],
    },
  })

  // When the item is read back
  const { item } = await gql<{ item: NamedItem }>(GET_ITEM, {
    id: createItem.id,
  })

  // Then both names come back in NAME_LANGUAGES order (en, tw), and the
  // mirror `name` is the first one: `name: 'ignored'` lost to `names`
  expect(item.names).toEqual([
    { lang: 'en', value: 'Milk' },
    { lang: 'tw', value: '牛奶' },
  ])
  expect(item.name).toBe('Milk')
})

test('user keeps the other language when an item is renamed with name only', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given an item named in both languages
  const { createItem } = await gql<{ createItem: NamedItem }>(CREATE_ITEM, {
    input: {
      name: 'Milk',
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    },
  })

  // When an old bundle renames it with `name` only, in TW Mandarin
  await gql(UPDATE_ITEM, { id: createItem.id, input: { name: '鮮奶' } })

  // Then only the `tw` name changed, and the English name stays. The mirror
  // `name` is the name that was sent, because the old bundle reads it back
  // (docs/features/items/2026-11-30-bug-name-mirror-turns-english.md)
  const { item } = await gql<{ item: NamedItem }>(GET_ITEM, {
    id: createItem.id,
  })
  expect(item.names).toEqual([
    { lang: 'en', value: 'Milk' },
    { lang: 'tw', value: '鮮奶' },
  ])
  expect(item.name).toBe('鮮奶')
})

test('user cannot create an item with an empty names list', async ({
  request,
}) => {
  const gql = makeGql(request)

  // When an item is created with `names: []`
  // Then it is refused with NAME_REQUIRED
  await expect(
    gql(CREATE_ITEM, { input: { name: 'Milk', names: [] } }),
  ).rejects.toThrow(NAME_REQUIRED)

  // And no item was written
  const { items } = await gql<{ items: { id: string }[] }>(GET_ITEMS)
  expect(items).toEqual([])
})

test('user can import an item with names and unit names', async ({
  request,
}) => {
  const gql = makeGql(request)
  const now = new Date().toISOString()

  // When a backup row with name maps is imported with "Overwrite conflicts"
  await gql(BULK_UPSERT_ITEMS, {
    items: [
      {
        id: 'item-catalog-names-milk',
        name: 'ignored',
        names: [
          { lang: 'en', value: 'Milk' },
          { lang: 'tw', value: '牛奶' },
        ],
        packageUnitNames: [
          { lang: 'en', value: 'bottle' },
          { lang: 'tw', value: '瓶' },
        ],
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      },
    ],
  })

  // Then the item reads back with both maps and their mirrors
  const { item } = await gql<{ item: NamedItem }>(GET_ITEM, {
    id: 'item-catalog-names-milk',
  })
  expect(item.names).toEqual([
    { lang: 'en', value: 'Milk' },
    { lang: 'tw', value: '牛奶' },
  ])
  expect(item.name).toBe('Milk')
  expect(item.packageUnitNames).toEqual([
    { lang: 'en', value: 'bottle' },
    { lang: 'tw', value: '瓶' },
  ])
  expect(item.packageUnit).toBe('bottle')
})

/** A tag type to put tags in. */
async function createTagType(gql: ReturnType<typeof makeGql>): Promise<string> {
  const { createTagType } = await gql<{ createTagType: { id: string } }>(
    CREATE_TAG_TYPE,
    {
      name: 'Category',
      color: 'blue',
    },
  )
  return createTagType.id
}

test('user sees the names of a tag created with name only', async ({
  request,
}) => {
  const gql = makeGql(request)
  const typeId = await createTagType(gql)

  // Given a tag created by an old bundle, with `name` only, in TW Mandarin
  const { createTag } = await gql<{ createTag: Named }>(CREATE_TAG, {
    name: '乳製品',
    typeId,
  })

  // When the tags are read back
  const { tags } = await gql<{ tags: Named[] }>(GET_TAGS)

  // Then `names` holds that one name, under `tw`
  expect(tags).toEqual([
    {
      id: createTag.id,
      name: '乳製品',
      names: [{ lang: 'tw', value: '乳製品' }],
    },
  ])
})

test('user can rename a tag with names only, and the name follows', async ({
  request,
}) => {
  const gql = makeGql(request)
  const typeId = await createTagType(gql)
  const { createTag } = await gql<{ createTag: Named }>(CREATE_TAG, {
    name: 'Dairy',
    typeId,
  })

  // When the tag is updated with `names` only, in TW Mandarin only
  await gql(UPDATE_TAG, {
    id: createTag.id,
    names: [{ lang: 'tw', value: '乳製品' }],
  })

  // Then `names` replaced the whole map, and the mirror `name` follows it
  const { tags } = await gql<{ tags: Named[] }>(GET_TAGS)
  expect(tags).toEqual([
    {
      id: createTag.id,
      name: '乳製品',
      names: [{ lang: 'tw', value: '乳製品' }],
    },
  ])
})

test('user keeps the other language when a backup replaces a tag with name only', async ({
  request,
}) => {
  const gql = makeGql(request)
  const typeId = await createTagType(gql)

  // Given a tag named in both languages
  const { createTag } = await gql<{ createTag: Named }>(CREATE_TAG, {
    name: 'Dairy',
    names: [
      { lang: 'en', value: 'Dairy' },
      { lang: 'tw', value: '乳製品' },
    ],
    typeId,
  })

  // When an old backup (no `names`) replaces it with a new English name
  await gql(BULK_UPSERT_TAGS, {
    tags: [{ id: createTag.id, name: 'Milk products', typeId }],
  })

  // Then the English name changed and the TW Mandarin name stays. This needs the
  // stored map, read with `select: { id, names }` before the write
  const { tags } = await gql<{ tags: Named[] }>(GET_TAGS)
  expect(tags).toEqual([
    {
      id: createTag.id,
      name: 'Milk products',
      names: [
        { lang: 'en', value: 'Milk products' },
        { lang: 'tw', value: '乳製品' },
      ],
    },
  ])
})
