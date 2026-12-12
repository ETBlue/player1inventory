import { describe, expect, it } from 'vitest'
import {
  isCreateDefault,
  matchTemplateTags,
  rememberFill,
  templateFill,
  wasText,
} from './applyTemplate'
import { loadTemplate } from './templateLoader'
import { suggest, type TemplateSuggestion } from './templateSuggestions'

// `entry` runs at module load, before the setup's `beforeAll` has loaded
// the template (`lib/templateLoader.ts`)
await loadTemplate()

// The template fill form's rule (plan task F.4; design
// docs/features/items/2026-12-04-template-fill-form-design.md, section 6,
// decisions T1–T9), and the tag match Add Item uses (T25). Pure, so each
// decision is tested here without the UI.

function entry<K extends 'item' | 'tag' | 'tagType' | 'vendor'>(
  kind: K,
  key: string,
): TemplateSuggestion<K> {
  const found = suggest(kind, key === 'milk' ? 'Milk' : key).find(
    (e) => e.key === key,
  )
  if (!found) throw new Error(`no template ${kind} ${key}`)
  return found
}

// Milk: bottle, mL, 936 per bottle, consumes 250 mL (measurement)
const MILK = entry('item', 'milk')

describe('matchTemplateTags', () => {
  const TAGS = [
    { id: 't-fridge', name: '', names: { tw: '冷藏' }, typeId: 'type-pres' },
    { id: 't-drinks-a', name: '', names: { en: 'Drinks' }, typeId: 'type-x' },
    {
      id: 't-drinks-b',
      name: '',
      names: { en: 'drinks' },
      typeId: 'type-cat',
    },
  ]
  const TYPES = [
    { id: 'type-pres', name: '', names: { en: 'Preservation' }, color: 'cyan' },
    { id: 'type-cat', name: '', names: { tw: '類別' }, color: 'pink' },
    { id: 'type-x', name: '', names: { en: 'Other' }, color: 'blue' },
  ]

  it('matches a household tag by either template name', () => {
    const matches = matchTemplateTags(
      MILK.template.tagKeys,
      TAGS,
      TYPES as never,
    )
    expect(matches.map((m) => [m.key, m.tagId])).toEqual([
      ['refrigerated', 't-fridge'],
      // Two tags are named Drinks: the one under 類別 (Category) wins
      ['drinks', 't-drinks-b'],
    ])
  })

  it('a missing tag has no id', () => {
    const matches = matchTemplateTags(['frozen'], TAGS, TYPES as never)
    expect(matches).toEqual([
      expect.objectContaining({ key: 'frozen', tagId: undefined }),
    ])
  })
})

// The template fill form, plan task F.4 (design section 6, decisions T1–T9).
// A pick fills the form; a "Was: …" line shows the old value.

describe('templateFill', () => {
  it('Milk sets both names, both units, 936, 250 and measurement', () => {
    expect(templateFill(MILK, { consumable: true })).toEqual({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
      tagKeys: ['refrigerated', 'drinks'],
    })
  })

  it('a template with no package unit empties it (T28)', () => {
    // Every template item has a package unit today, so the test builds one
    const { packageUnit: _left, ...template } = MILK.template
    const noPackage: TemplateSuggestion<'item'> = { ...MILK, template }
    const fill = templateFill(noPackage, { consumable: true })
    expect(fill.packageUnitNames).toEqual({})
    expect(fill.measurementUnitNames).toEqual({ en: 'mL', tw: '毫升' })
  })

  it('a package-only template empties the measurement unit and the amount (T28)', () => {
    // Tofu: a box, no measurement unit, no amount per package. A pick sets
    // the unit group as a whole, so Milk's mL and 936 do not stay.
    const fill = templateFill(entry('item', 'tofu'), { consumable: true })
    expect(fill.packageUnitNames).toEqual({ en: 'box', tw: '盒' })
    expect(fill.measurementUnitNames).toEqual({})
    expect(fill.amountPerPackage).toBeNull()
    expect(fill.consumeAmount).toBe(1)
    expect(fill.targetUnit).toBe('package')
  })

  it('a non-consumable item gets the names and the package unit only', () => {
    // T9: a template must not move a cup to a measurement unit. The
    // measurement fields are hidden for a non-consumable item, so a pick
    // must not set them either.
    const fill = templateFill(MILK, { consumable: false })
    expect(Object.keys(fill).sort()).toEqual(
      ['names', 'packageUnitNames', 'tagKeys'].sort(),
    )
    expect(fill.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(fill.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
  })

  it('a tag entry fills names only', () => {
    expect(templateFill(entry('tag', 'frozen'), { consumable: true })).toEqual({
      names: { en: 'Frozen', tw: '冷凍' },
      tagKeys: [],
    })
  })

  it('never sets consumable', () => {
    for (const consumable of [true, false]) {
      expect(Object.keys(templateFill(MILK, { consumable }))).not.toContain(
        'consumable',
      )
    }
  })

  it('returns copies, so a caller cannot change the template', () => {
    const fill = templateFill(MILK, { consumable: true })
    fill.names.en = 'changed'
    fill.tagKeys.push('x')
    expect(MILK.names.en).toBe('Milk')
    expect(MILK.template.tagKeys).toEqual(['refrigerated', 'drinks'])
  })
})

describe('rememberFill', () => {
  it('remembers the old value of each filled field', () => {
    const memory = rememberFill({}, ['names', 'amountPerPackage'], {
      names: { en: 'milk' },
      amountPerPackage: undefined,
      consumeAmount: { amount: 2, targetUnit: 'package', unitNames: {} },
    })
    // Only the filled fields; an old `undefined` is remembered too
    expect(memory).toEqual({
      names: { en: 'milk' },
      amountPerPackage: undefined,
    })
    expect(Object.keys(memory)).toEqual(['names', 'amountPerPackage'])
  })

  it('a second fill keeps the first old value', () => {
    // T5: the line names the person's value, never the first template's
    const first = rememberFill({}, ['names'], { names: { en: 'milk' } })
    const second = rememberFill(first, ['names', 'consumeAmount'], {
      names: { en: 'Milk', tw: '牛奶' },
      consumeAmount: 3,
    })
    expect(second).toEqual({ names: { en: 'milk' }, consumeAmount: 3 })
    // The first memory is not changed
    expect(first).toEqual({ names: { en: 'milk' } })
  })
})

describe('wasText', () => {
  const EDIT = { language: 'en', createForm: false } as const
  const CREATE = { language: 'en', createForm: true } as const
  const ONE_PACK = {
    amount: 1,
    targetUnit: 'package',
    unitNames: { en: 'pack', tw: '包' },
  }

  it('no line when the old name was empty', () => {
    // B8
    expect(wasText('names', {}, { en: 'Milk' }, EDIT)).toBeUndefined()
    expect(wasText('names', { en: '  ' }, { en: 'Milk' }, EDIT)).toBeUndefined()
    expect(
      wasText('packageUnitNames', undefined, { en: 'bottle' }, EDIT),
    ).toBeUndefined()
  })

  it('no line when the old value equals the new one', () => {
    // T4
    expect(
      wasText(
        'names',
        { en: 'Milk', tw: '牛奶' },
        { tw: '牛奶', en: ' Milk ' },
        EDIT,
      ),
    ).toBeUndefined()
    expect(wasText('amountPerPackage', '936', 936, EDIT)).toBeUndefined()
    expect(
      wasText('consumeAmount', ONE_PACK, { ...ONE_PACK }, EDIT),
    ).toBeUndefined()
  })

  it('"milk · 牛奶" style for a name map', () => {
    // T7: the app-language value first, then the other one
    const old = { en: 'milk', tw: '牛奶' }
    expect(wasText('names', old, { en: 'Milk' }, EDIT)).toBe('milk · 牛奶')
    expect(
      wasText('names', old, { en: 'Milk' }, { ...EDIT, language: 'tw' }),
    ).toBe('牛奶 · milk')
    // One value when only one exists, or both are equal
    expect(wasText('packageUnitNames', { tw: '瓶' }, { en: 'can' }, EDIT)).toBe(
      '瓶',
    )
    expect(
      wasText('names', { en: 'IKEA', tw: 'IKEA' }, { en: 'X' }, EDIT),
    ).toBe('IKEA')
  })

  it('"1 pack" for a consume amount in packages', () => {
    // T8: the amount with its unit
    const now = {
      amount: 250,
      targetUnit: 'measurement',
      unitNames: { en: 'mL' },
    }
    expect(wasText('consumeAmount', ONE_PACK, now, EDIT)).toBe('1 pack')
    expect(
      wasText('consumeAmount', ONE_PACK, now, { ...EDIT, language: 'tw' }),
    ).toBe('1 包')
    // The caller can name the unit itself
    expect(
      wasText('consumeAmount', ONE_PACK, now, {
        ...EDIT,
        unitLabel: () => 'packs',
      }),
    ).toBe('1 packs')
    // A unit with no name: the number alone
    expect(
      wasText(
        'consumeAmount',
        { amount: 2, targetUnit: 'package', unitNames: {} },
        now,
        EDIT,
      ),
    ).toBe('2')
  })

  it('no line for a create default in a create form', () => {
    // T3: 1 pack, tracked in packages, is where every Add Item starts
    const now = {
      amount: 250,
      targetUnit: 'measurement',
      unitNames: { en: 'mL' },
    }
    expect(wasText('consumeAmount', ONE_PACK, now, CREATE)).toBeUndefined()
    // Another amount is the person's own value, so it shows
    expect(
      wasText('consumeAmount', { ...ONE_PACK, amount: 2 }, now, CREATE),
    ).toBe('2 pack')
  })

  it('a line for the same value in an edit form', () => {
    // T1: the saved "1 pack" is a real value there
    const now = {
      amount: 250,
      targetUnit: 'measurement',
      unitNames: { en: 'mL' },
    }
    expect(wasText('consumeAmount', ONE_PACK, now, EDIT)).toBe('1 pack')
  })

  it('amount per package 0 counts as empty', () => {
    expect(wasText('amountPerPackage', 0, 936, EDIT)).toBeUndefined()
    expect(wasText('amountPerPackage', '', 936, EDIT)).toBeUndefined()
    expect(wasText('amountPerPackage', undefined, 936, EDIT)).toBeUndefined()
    // Numbers as typed
    expect(wasText('amountPerPackage', ' 500 ', 936, EDIT)).toBe('500')
  })

  it('no line under the name in a create form', () => {
    // T2: the text before a pick is a search, not a value
    expect(
      wasText('names', { en: 'mil' }, { en: 'Milk' }, CREATE),
    ).toBeUndefined()
    // The units still get their line there
    expect(
      wasText('packageUnitNames', { en: 'can' }, { en: 'bottle' }, CREATE),
    ).toBe('can')
  })
})

describe('isCreateDefault', () => {
  it('1 pack in packages is the consume default; 2 or measurement is not', () => {
    expect(
      isCreateDefault('consumeAmount', {
        amount: 1,
        targetUnit: 'package',
        unitNames: {},
      }),
    ).toBe(true)
    expect(
      isCreateDefault('consumeAmount', { amount: '1', targetUnit: 'package' }),
    ).toBe(true)
    expect(
      isCreateDefault('consumeAmount', { amount: 2, targetUnit: 'package' }),
    ).toBe(false)
    expect(
      isCreateDefault('consumeAmount', {
        amount: 1,
        targetUnit: 'measurement',
      }),
    ).toBe(false)
  })

  it('no unit and no amount per package are defaults; a value is not', () => {
    expect(isCreateDefault('packageUnitNames', {})).toBe(true)
    expect(isCreateDefault('measurementUnitNames', { en: 'mL' })).toBe(false)
    expect(isCreateDefault('amountPerPackage', '')).toBe(true)
    expect(isCreateDefault('amountPerPackage', 500)).toBe(false)
  })
})
