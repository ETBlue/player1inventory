import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// `mergeTags` (catalog templates plan PR N1c-2, task N1c.4; design 10.7).
//
// ── THE FIXTURE ──
//
// | Person   | Household role |
// |----------|----------------|
// | MGR      | hh_1 manager   |
// | MEM      | hh_1 member    |
// | STRANGER | hh_2 owner     |
//
// hh_1 tags: `t_a` (type tt_1) > `t_child`; `t_b` (type tt_2); `t_into`
// (type tt_1). Items: `i1` has t_a; `i2` has t_a AND t_into; `i3` has t_b.
// hh_2: tag `t_s` on item `i_s`. A merge that read tag links without the
// household check would add hh_1's tag to `i_s`.

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const r = createReferenceWorld()
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const r = (prisma as unknown as { $r: ReferenceWorld }).$r
const { world, reference } = r

const MGR = 'user_mgr'
const MEM = 'user_mem'
const STRANGER = 'user_s'
const T = new Date('2026-12-01T00:00:00.000Z')

const item = (id: string, householdId: string) => ({
  id,
  householdId,
  name: id,
  names: { en: id },
  createdAt: T,
  updatedAt: T,
  expirationMode: 'disabled',
  targetUnit: 'package',
  consumeAmount: 1,
})
const tag = (id: string, householdId: string, typeId: string, parentId: string | null = null) => ({
  id,
  householdId,
  name: id,
  names: { en: id },
  description: null,
  typeId,
  parentId,
})

async function seed() {
  world.reset()
  r.resetReference()
  world.seedHouseholds({
    households: [householdRow('hh_1', MGR), householdRow('hh_2', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_1', MGR, 'manager'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', STRANGER, 'owner'),
    ],
    locationMembers: [],
  })
  r.items.state.rows = [item('i1', 'hh_1'), item('i2', 'hh_1'), item('i3', 'hh_1'), item('i_s', 'hh_2')] as never
  r.tags.state.rows = [
    tag('t_a', 'hh_1', 'tt_1'),
    tag('t_child', 'hh_1', 'tt_1', 't_a'),
    tag('t_b', 'hh_1', 'tt_2'),
    tag('t_into', 'hh_1', 'tt_1'),
    tag('t_s', 'hh_2', 'tt_s'),
  ] as never
  await reference.client.itemTag.createMany({
    data: [
      { itemId: 'i1', tagId: 't_a' },
      { itemId: 'i2', tagId: 't_a' },
      { itemId: 'i2', tagId: 't_into' },
      { itemId: 'i3', tagId: 't_b' },
      { itemId: 'i_s', tagId: 't_s' },
    ],
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const errorOf = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => ({
  code: res.errors?.[0]?.extensions?.code,
  reason: res.errors?.[0]?.extensions?.reason,
})

const MERGE = `mutation M($from: [ID!]!, $into: ID!) { mergeTags(fromIds: $from, intoId: $into) { id typeId } }`

const tagIds = () => (r.tags.state.rows as unknown as { id: string }[]).map((t) => t.id).sort()
const tagsOf = (itemId: string) =>
  reference.state.itemTags.rows
    .filter((link) => link.itemId === itemId)
    .map((link) => link.tagId)
    .sort()
const parentOf = (id: string) =>
  (r.tags.state.rows as unknown as { id: string; parentId: string | null }[]).find((t) => t.id === id)?.parentId

beforeEach(seed)

describe('mergeTags', () => {
  it('user can merge tags of two types into one tag', async () => {
    // When the manager merges t_a (with a child) and t_b into t_into
    const res = await run(MERGE, { from: ['t_a', 't_b'], into: 't_into' })

    // Then every item of a merged tag has t_into once, the merged tags are
    // gone, and the child moved under t_into
    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({ mergeTags: { id: 't_into', typeId: 'tt_1' } })
    expect(tagsOf('i1')).toEqual(['t_into'])
    expect(tagsOf('i2')).toEqual(['t_into'])
    expect(tagsOf('i3')).toEqual(['t_into'])
    expect(tagIds()).toEqual(['t_child', 't_into', 't_s'])
    expect(parentOf('t_child')).toBe('t_into')
    // hh_2 is untouched
    expect(tagsOf('i_s')).toEqual(['t_s'])
  })

  it("refuses another household's tag id, and changes nothing", async () => {
    // Given hh_2's tag t_s among the ids
    const res = await run(MERGE, { from: ['t_a', 't_s'], into: 't_into' })

    // Then it is FORBIDDEN, and no tag or tag link moved, in either household
    expect(errorOf(res).code).toBe('FORBIDDEN')
    expect(tagsOf('i_s')).toEqual(['t_s'])
    expect(tagsOf('i1')).toEqual(['t_a'])
    expect(tagIds()).toEqual(['t_a', 't_b', 't_child', 't_into', 't_s'])
  })

  it('refuses a household member', async () => {
    const res = await run(MERGE, { from: ['t_a'], into: 't_into' }, MEM)
    expect(errorOf(res).code).toBe('FORBIDDEN')
    expect(tagsOf('i1')).toEqual(['t_a'])
  })

  it('refuses an id no tag holds, more than 200 ids, and a merge into a child of a merged tag', async () => {
    expect(errorOf(await run(MERGE, { from: ['t_a', 'nope'], into: 't_into' })).code).toBe('BAD_USER_INPUT')
    const many = Array.from({ length: 201 }, (_, i) => `t_${i}`)
    expect(errorOf(await run(MERGE, { from: many, into: 't_into' }))).toEqual({
      code: 'BAD_USER_INPUT',
      reason: 'TOO_MANY_IDS',
    })
    expect(errorOf(await run(MERGE, { from: ['t_a'], into: 't_child' }))).toEqual({
      code: 'BAD_USER_INPUT',
      reason: 'PARENT_CYCLE',
    })
    expect(tagIds()).toEqual(['t_a', 't_b', 't_child', 't_into', 't_s'])
  })

  it('ignores the into tag in the from list, and a merge of nothing changes nothing', async () => {
    const res = await run(MERGE, { from: ['t_into'], into: 't_into' })
    expect(res.errors).toBeUndefined()
    expect(tagIds()).toEqual(['t_a', 't_b', 't_child', 't_into', 't_s'])
  })

  it('runs in one transaction: a failed last step keeps every tag and tag link', async () => {
    // Given the delete of the merged tags fails (the last step)
    vi.spyOn(prisma.tag, 'deleteMany').mockRejectedValueOnce(new Error('boom'))

    const res = await run(MERGE, { from: ['t_a', 't_b'], into: 't_into' })

    // Then the tag links added before it were rolled back
    expect(res.errors).toBeDefined()
    expect(tagsOf('i1')).toEqual(['t_a'])
    expect(tagsOf('i3')).toEqual(['t_b'])
    expect(parentOf('t_child')).toBe('t_a')
  })
})
