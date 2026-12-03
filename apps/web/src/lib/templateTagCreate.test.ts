import { describe, expect, it, vi } from 'vitest'
import { elementAt } from '@/test/narrow'
import type { Tag, TagType } from '@/types'
import {
  type CreateTemplateTagsActions,
  runTemplateTagPlan,
  templateTagPlan,
} from './templateTagCreate'

// Catalog names task P.4: the template tags a household does not have yet
// (design *Tags that do not exist yet*). Pure plan, plus a runner that gets
// the two create functions, so the order is tested without the UI.

type TagRow = Pick<Tag, 'id' | 'name' | 'names' | 'typeId' | 'parentId'>
type TypeRow = Pick<TagType, 'id' | 'name' | 'names'>

const CATEGORY: TypeRow = {
  id: 'type-cat',
  name: '',
  names: { tw: '類別' },
}
const OTHER: TypeRow = { id: 'type-x', name: '', names: { en: 'Other' } }

// A fake that records every create, in order, and gives each a new id
function recorder(failOn?: string) {
  const calls: { kind: 'tagType' | 'tag'; input: Record<string, unknown> }[] =
    []
  let seq = 0
  const actions: CreateTemplateTagsActions = {
    createTagType: vi.fn(async (input) => {
      calls.push({ kind: 'tagType', input })
      return { id: `new-type-${++seq}` }
    }),
    createTag: vi.fn(async (input) => {
      calls.push({ kind: 'tag', input })
      if (failOn && input.names.en === failOn) throw new Error('boom')
      return { id: `new-tag-${++seq}` }
    }),
  }
  return { calls, actions }
}

describe('templateTagPlan', () => {
  it('a missing child tag plans its missing parents first, top-down', () => {
    // Given a household with the Category type but no tags
    const plan = templateTagPlan(['meat'], [], [CATEGORY])
    // Then Food & Dining, Produce and Meat are planned in that order
    expect(plan.tags.map((t) => t.key)).toEqual([
      'food-and-dining',
      'produce',
      'meat',
    ])
    // Only Meat was chosen; the two parents are created because Meat needs them
    expect(plan.tags.map((t) => t.chosen)).toEqual([false, false, true])
    // The household's own Category type is used, no type is created
    expect(plan.tagTypes).toEqual([])
    expect(elementAt(plan.tags, 0).type).toEqual({ id: 'type-cat' })
  })

  it('a missing tag type is planned too', () => {
    const plan = templateTagPlan(['frozen'], [], [])
    expect(plan.tagTypes.map((t) => t.key)).toEqual(['preservation'])
    expect(elementAt(plan.tags, 0).type).toEqual({ key: 'preservation' })
  })

  it('two top-level tags of one missing type plan the type once', () => {
    // Frozen and Refrigerated are both top-level Preservation tags
    const plan = templateTagPlan(['frozen', 'refrigerated'], [], [])
    expect(plan.tagTypes.map((t) => t.key)).toEqual(['preservation'])
    expect(plan.tags.map((t) => [t.key, t.type])).toEqual([
      ['frozen', { key: 'preservation' }],
      ['refrigerated', { key: 'preservation' }],
    ])
  })

  it('a parent the household has is not created; the child goes under it and its type', () => {
    const tags: TagRow[] = [
      { id: 't-produce', name: '', names: { en: 'Produce' }, typeId: 'type-x' },
    ]
    const plan = templateTagPlan(['meat'], tags, [OTHER])
    expect(plan.tags.map((t) => t.key)).toEqual(['meat'])
    const meat = elementAt(plan.tags, 0)
    expect(meat.parent).toEqual({ id: 't-produce' })
    // In the parent's type, so the tag tree stays in one type
    expect(meat.type).toEqual({ id: 'type-x' })
    expect(plan.tagTypes).toEqual([])
  })

  it('two parent matches: the one under the template type wins', () => {
    const tags: TagRow[] = [
      { id: 'p-other', name: '', names: { en: 'Produce' }, typeId: 'type-x' },
      { id: 'p-cat', name: '', names: { tw: '生鮮' }, typeId: 'type-cat' },
    ]
    const plan = templateTagPlan(['meat'], tags, [OTHER, CATEGORY])
    expect(elementAt(plan.tags, 0).parent).toEqual({ id: 'p-cat' })
  })

  it('two chosen tags with one missing parent plan the parent once', () => {
    const plan = templateTagPlan(['meat', 'fruits'], [], [CATEGORY])
    expect(plan.tags.map((t) => t.key)).toEqual([
      'food-and-dining',
      'produce',
      'meat',
      'fruits',
    ])
  })

  it('a chosen tag that is also another chosen tag’s parent is created once, as chosen', () => {
    const plan = templateTagPlan(['meat', 'produce'], [], [CATEGORY])
    expect(plan.tags.map((t) => [t.key, t.chosen])).toEqual([
      ['food-and-dining', false],
      ['produce', true],
      ['meat', true],
    ])
  })
})

describe('runTemplateTagPlan', () => {
  it('creates the parent before the child, and gives the child the parent id', async () => {
    const { calls, actions } = recorder()
    const plan = templateTagPlan(['meat'], [], [CATEGORY])
    const result = await runTemplateTagPlan(plan, actions)
    expect(calls.map((c) => c.input.names)).toEqual([
      { en: 'Food & Dining', tw: '飲食' },
      { en: 'Produce', tw: '生鮮' },
      { en: 'Meat', tw: '肉類' },
    ])
    // Produce under Food & Dining, Meat under Produce
    expect(elementAt(calls, 1).input.parentId).toBe('new-tag-1')
    expect(elementAt(calls, 2).input.parentId).toBe('new-tag-2')
    expect(elementAt(calls, 0).input.parentId).toBeUndefined()
    expect(result).toEqual({
      made: {
        tagTypes: {},
        tags: {
          'food-and-dining': 'new-tag-1',
          produce: 'new-tag-2',
          meat: 'new-tag-3',
        },
      },
      error: undefined,
    })
  })

  it('creates the tag type before the tag, and the tag gets its id', async () => {
    const { calls, actions } = recorder()
    const plan = templateTagPlan(['frozen'], [], [])
    await runTemplateTagPlan(plan, actions)
    expect(calls.map((c) => c.kind)).toEqual(['tagType', 'tag'])
    expect(elementAt(calls, 0).input).toEqual({
      name: 'Preservation',
      names: { en: 'Preservation', tw: '保存方式' },
      color: 'cyan',
    })
    expect(elementAt(calls, 1).input.typeId).toBe('new-type-1')
  })

  it('writes both names, and the mirror from them', async () => {
    const { calls, actions } = recorder()
    await runTemplateTagPlan(templateTagPlan(['frozen'], [], []), actions)
    expect(elementAt(calls, 1).input).toMatchObject({
      name: 'Frozen',
      names: { en: 'Frozen', tw: '冷凍' },
    })
  })

  it('a failure stops the run: it returns what was made and the error', async () => {
    // Given the second of three creates fails
    const { calls, actions } = recorder('Produce')
    const plan = templateTagPlan(['meat'], [], [CATEGORY])
    const result = await runTemplateTagPlan(plan, actions)
    // Then Meat is never tried, and Food & Dining stays made
    expect(calls).toHaveLength(2)
    expect(result.made.tags).toEqual({ 'food-and-dining': 'new-tag-1' })
    expect(result.error).toBeInstanceOf(Error)
  })

  // Plan task F.4 (design T16): Add Item keeps what a failed run made, and
  // Create again passes it back, so nothing is made twice.
  it('a rerun with made creates only the missing rows', async () => {
    // Given a first run that made the Preservation type and then failed
    const plan = templateTagPlan(['frozen'], [], [])
    const { calls, actions } = recorder()
    const result = await runTemplateTagPlan(plan, actions, {
      tagTypes: { preservation: 'type-made' },
      tags: {},
    })
    // Then only the tag is created, under the type made before
    expect(calls.map((c) => c.kind)).toEqual(['tag'])
    expect(elementAt(calls, 0).input.typeId).toBe('type-made')
    expect(result).toEqual({
      made: {
        tagTypes: { preservation: 'type-made' },
        tags: { frozen: 'new-tag-1' },
      },
      error: undefined,
    })
  })

  it('a rerun uses the made parent id for a child', async () => {
    // Given Food & Dining and Produce were made by a run that failed on Meat
    const plan = templateTagPlan(['meat'], [], [CATEGORY])
    const { calls, actions } = recorder()
    const result = await runTemplateTagPlan(plan, actions, {
      tagTypes: {},
      tags: { 'food-and-dining': 'made-1', produce: 'made-2' },
    })
    // Then only Meat is created, under the made Produce
    expect(calls).toHaveLength(1)
    expect(elementAt(calls, 0).input).toMatchObject({
      names: { en: 'Meat', tw: '肉類' },
      parentId: 'made-2',
    })
    expect(result.made.tags).toEqual({
      'food-and-dining': 'made-1',
      produce: 'made-2',
      meat: 'new-tag-1',
    })
  })

  it('a failure returns the made ids so far, types and tags', async () => {
    // Given a new type, then Frozen fails
    const plan = templateTagPlan(['frozen'], [], [])
    const { calls, actions } = recorder('Frozen')
    const result = await runTemplateTagPlan(plan, actions, {
      tagTypes: {},
      tags: { earlier: 'made-0' },
    })
    expect(calls.map((c) => c.kind)).toEqual(['tagType', 'tag'])
    expect(result.made).toEqual({
      tagTypes: { preservation: 'new-type-1' },
      tags: { earlier: 'made-0' },
    })
    expect(result.error).toBeInstanceOf(Error)
  })

  it('does not change the made map it was given', async () => {
    const made = { tagTypes: {}, tags: {} }
    const { actions } = recorder()
    await runTemplateTagPlan(templateTagPlan(['frozen'], [], []), actions, made)
    expect(made).toEqual({ tagTypes: {}, tags: {} })
  })

  it('a create that answers no row counts as a failure', async () => {
    const actions: CreateTemplateTagsActions = {
      createTagType: vi.fn(async () => undefined),
      createTag: vi.fn(async () => ({ id: 'x' })),
    }
    const result = await runTemplateTagPlan(
      templateTagPlan(['frozen'], [], []),
      actions,
    )
    expect(result.error).toBeInstanceOf(Error)
    expect(actions.createTag).not.toHaveBeenCalled()
  })
})
