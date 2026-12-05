import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// `itemCountsByTag` (apps/server/src/resolvers/item.resolver.ts), against
// real Postgres. It is the list form of `itemCountByTag`: one SQL
// `GROUP BY "tagId"` for the whole Settings › Tags page, instead of one
// request per tag badge. Design:
// docs/features/tags/2026-12-05-item-counts-by-tag-design.md.
//
// The unit tests run it against a hand-written `groupBy` fake. Only real SQL
// shows that Prisma's `groupBy` with two relation filters
// (`item: { householdId }`, `tag: { householdId }`) and `_count: { _all }`
// gives the numbers we expect.
//
// Two users, A and B, each alone in their own household, so a count that
// leaks across households gives a different number. Each has a tag with
// items and a tag with none.
//
// No browser: the web does not select this field until PR 2. Cloud only: it
// is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts). Not in `NEON_SPECS`: no lock, race or socket.

const USER_A = `${E2E_SECOND_USER_ID}-counts-a`
const USER_B = `${E2E_SECOND_USER_ID}-counts-b`

type Row = { id: string }
type TagCount = { tagId: string; count: number }

const CREATE_TAG_TYPE = `mutation ($name: String!, $color: String!) {
  createTagType(name: $name, color: $color) { id }
}`
const CREATE_TAG = `mutation ($name: String!, $typeId: String!) {
  createTag(name: $name, typeId: $typeId) { id }
}`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) {
  createItem(input: $input) { id }
}`
const COUNTS = `query { itemCountsByTag { tagId count } }`
const ONE_COUNT = `query ($tagId: String!) { itemCountByTag(tagId: $tagId) }`

/**
 * One household's catalog: tag "Dairy" on `dairyItems` items, tag "Empty" on
 * none, and one untagged item.
 */
async function seed(gql: ReturnType<typeof makeGql>, dairyItems: number) {
  const { createTagType } = await gql<{ createTagType: Row }>(CREATE_TAG_TYPE, {
    name: 'Category',
    color: 'blue',
  })
  const tag = async (name: string) =>
    (
      await gql<{ createTag: Row }>(CREATE_TAG, {
        name,
        typeId: createTagType.id,
      })
    ).createTag.id
  const dairy = await tag('Dairy')
  const empty = await tag('Empty')
  for (let i = 0; i < dairyItems; i++) {
    await gql(CREATE_ITEM, { input: { name: `Milk ${i}`, tagIds: [dairy] } })
  }
  await gql(CREATE_ITEM, { input: { name: 'Untagged', tagIds: [] } })
  return { dairy, empty }
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request, [USER_A, USER_B])
})

test('user reads every tag count of their household in one query, and never another household', async ({
  request,
}) => {
  const gqlA = makeGql(request, USER_A)
  const gqlB = makeGql(request, USER_B)

  // Given household A has 3 items on "Dairy", household B has 2
  const a = await seed(gqlA, 3)
  const b = await seed(gqlB, 2)

  // When each user reads every count
  const { itemCountsByTag: countsA } = await gqlA<{
    itemCountsByTag: TagCount[]
  }>(COUNTS)
  const { itemCountsByTag: countsB } = await gqlB<{
    itemCountsByTag: TagCount[]
  }>(COUNTS)

  // Then each sees only their own tag with items, with their own count.
  // The tag with no item is not listed (the web reads it as 0).
  expect(countsA).toEqual([{ tagId: a.dairy, count: 3 }])
  expect(countsB).toEqual([{ tagId: b.dairy, count: 2 }])

  // And the list gives the same numbers as the one-tag query
  const one = async (gql: ReturnType<typeof makeGql>, tagId: string) =>
    (await gql<{ itemCountByTag: number }>(ONE_COUNT, { tagId })).itemCountByTag
  expect(await one(gqlA, a.dairy)).toBe(3)
  expect(await one(gqlA, a.empty)).toBe(0)
  expect(await one(gqlB, b.dairy)).toBe(2)
})
