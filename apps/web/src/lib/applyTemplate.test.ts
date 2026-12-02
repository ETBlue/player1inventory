import { describe, expect, it } from 'vitest'
import { elementAt } from '@/test/narrow'
import {
  type ApplyCurrent,
  applyChoices,
  chosenMissingTags,
  defaultChoices,
  type ItemSettings,
  matchTemplateTags,
  templateRows,
  withConsumeChoice,
  withUnitsChoice,
} from './applyTemplate'
import { suggest, type TemplateSuggestion } from './templateSuggestions'

// Catalog names task P.3: the apply dialog's rule (design *The apply
// dialog*, decisions D15 and D26). Pure, so every row of the design's table
// is tested here without the UI.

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

const EMPTY_SETTINGS: ItemSettings = {
  packageUnitNames: {},
  measurementUnitNames: {},
  amountPerPackage: undefined,
  // The create defaults (D26)
  consumeAmount: 1,
  targetUnit: 'package',
}

function item(
  names: ApplyCurrent['names'],
  settings: Partial<ItemSettings> = {},
): ApplyCurrent {
  return { names, settings: { ...EMPTY_SETTINGS, ...settings } }
}

describe('templateRows: names', () => {
  it('an empty language is "empty", a different one "different", an equal one "same"', () => {
    // Given a TW name that differs and no EN name
    const rows = templateRows({ names: { tw: '鮮奶' } }, MILK)
    expect(rows.names).toEqual([
      {
        lang: 'en',
        current: '',
        template: 'Milk',
        status: 'empty',
        otherLanguage: false,
      },
      {
        lang: 'tw',
        current: '鮮奶',
        template: '牛奶',
        status: 'different',
        otherLanguage: false,
      },
    ])
  })

  it('an equal name ignores case and spaces at the ends', () => {
    const rows = templateRows({ names: { en: ' milk ' } }, MILK)
    expect(elementAt(rows.names, 0).status).toBe('same')
  })

  it('a tag, tag type or vendor template has names only', () => {
    const rows = templateRows({ names: {} }, entry('vendor', 'costco'))
    expect(rows.tags).toEqual([])
    expect(rows.units).toBeUndefined()
    expect(rows.consume).toBeUndefined()
  })

  it('an item with no settings given gets no unit or consume row', () => {
    const rows = templateRows({ names: {} }, MILK)
    expect(rows.units).toBeUndefined()
    expect(rows.consume).toBeUndefined()
  })
})

describe('defaultChoices: names', () => {
  it('checks an empty language, leaves a different one unchecked', () => {
    const choices = defaultChoices({ names: { tw: '鮮奶' } }, MILK)
    expect(choices.names).toEqual({ en: true, tw: false })
  })

  it('a "same" name is no choice', () => {
    const choices = defaultChoices({ names: { en: 'Milk' } }, MILK)
    expect(choices.names.en).toBe(false)
  })

  // Owner answer 2026-12-02: a name equal to the template's OTHER-language
  // name is a name in the wrong field, so its row starts checked
  it('checks a language whose name is the template name of the other language', () => {
    // Given 牛奶 typed into the EN field (a TW name in the wrong field)
    const choices = defaultChoices({ names: { en: ' 牛奶 ' } }, MILK)
    // Then the EN row is checked (Milk replaces 牛奶), and the empty TW row too
    expect(choices.names).toEqual({ en: true, tw: true })
  })

  it('the other-language check ignores case, and works for a TW field too', () => {
    // Given "MILK" in the TW field and a different EN name
    const choices = defaultChoices({ names: { en: 'Oat', tw: 'MILK' } }, MILK)
    expect(choices.names).toEqual({ en: false, tw: true })
  })
})

describe('the unit group (D15)', () => {
  it('is checked when each of the three fields is empty', () => {
    const current = item({})
    const rows = templateRows(current, MILK)
    expect(rows.units?.status).toBe('empty')
    expect(rows.units?.lines.map((l) => l.field)).toEqual([
      'packageUnit',
      'measurementUnit',
      'amountPerPackage',
    ])
    expect(defaultChoices(current, MILK).units).toBe(true)
  })

  it('is checked when a field already has the template value', () => {
    // 瓶 is the bottle; only its TW name is stored
    const current = item({}, { packageUnitNames: { tw: '瓶' } })
    expect(templateRows(current, MILK).units?.status).toBe('empty')
    expect(defaultChoices(current, MILK).units).toBe(true)
  })

  it('is unchecked when any field has a different value', () => {
    const current = item({}, { amountPerPackage: 1000 })
    expect(templateRows(current, MILK).units?.status).toBe('different')
    expect(defaultChoices(current, MILK).units).toBe(false)
  })

  it('is "same" when all three already have the template values', () => {
    const current = item(
      {},
      {
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 936,
      },
    )
    expect(templateRows(current, MILK).units?.status).toBe('same')
    expect(defaultChoices(current, MILK).units).toBe(false)
  })

  it('a picked unit writes both languages from the unit table', () => {
    const current = item({ en: 'Milk' })
    const next = applyChoices(current, MILK, defaultChoices(current, MILK))
    expect(next.settings?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(next.settings?.measurementUnitNames).toEqual({
      en: 'mL',
      tw: '毫升',
    })
    expect(next.settings?.amountPerPackage).toBe(936)
  })
})

describe('the consume row (D26)', () => {
  // Tofu: one box, consumed by the package
  const tofu = entry('item', 'tofu')

  it('an item with the create defaults (1 package) gets the row checked', () => {
    const current = item({})
    expect(templateRows(current, MILK).consume?.status).toBe('empty')
    expect(defaultChoices(current, MILK).consume).toBe(true)
  })

  it('an item with 2 packages gets the row unchecked', () => {
    const current = item({}, { consumeAmount: 2 })
    expect(templateRows(current, MILK).consume?.status).toBe('different')
    expect(defaultChoices(current, MILK).consume).toBe(false)
  })

  it('1 in the measurement unit is not the create default', () => {
    // consumeAmount 1 with targetUnit 'measurement' is a real choice
    const current = item(
      {},
      {
        consumeAmount: 1,
        targetUnit: 'measurement',
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 936,
      },
    )
    expect(templateRows(current, MILK).consume?.status).toBe('different')
    expect(defaultChoices(current, MILK).consume).toBe(false)
  })

  it('the template value already set is "same"', () => {
    const current = item(
      {},
      {
        consumeAmount: 250,
        targetUnit: 'measurement',
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 936,
      },
    )
    expect(templateRows(current, MILK).consume?.status).toBe('same')
  })

  it('applies the amount with its targetUnit', () => {
    const current = item({})
    const next = applyChoices(current, MILK, defaultChoices(current, MILK))
    expect(next.settings?.consumeAmount).toBe(250)
    expect(next.settings?.targetUnit).toBe('measurement')
  })

  it('a non-consumable item gets no consume row', () => {
    // A non-consumable item counts whole pieces; a consume amount does not
    // apply to it
    const current = item({}, { consumable: false })
    expect(templateRows(current, MILK).consume).toBeUndefined()
    const next = applyChoices(current, MILK, {
      ...defaultChoices(current, MILK),
      consume: true,
    })
    expect(next.settings?.targetUnit).toBe('package')
    expect(next.settings?.consumeAmount).toBe(1)
  })

  it('a package template is not linked to the unit group', () => {
    const rows = templateRows(item({}), tofu)
    expect(rows.consume?.linked).toBe(false)
    // Its template value is the create default, so the row is "same"
    expect(rows.consume?.status).toBe('same')
    // And its unit group has the package unit only
    expect(rows.units?.lines.map((l) => l.field)).toEqual(['packageUnit'])
  })
})

describe('the link between the consume row and the unit group (D26)', () => {
  it('a measurement template on an item with no measurement unit links the rows', () => {
    const current = item({})
    const rows = templateRows(current, MILK)
    expect(rows.consume?.linked).toBe(true)

    // Checking consume checks the unit group
    const off = {
      ...defaultChoices(current, MILK),
      units: false,
      consume: false,
    }
    const on = withConsumeChoice(off, rows, true)
    expect(on.consume).toBe(true)
    expect(on.units).toBe(true)

    // Unchecking the unit group unchecks consume
    const back = withUnitsChoice(on, rows, false)
    expect(back.units).toBe(false)
    expect(back.consume).toBe(false)
  })

  it('consume without the unit group is never applied when linked', () => {
    // The "consume without unit" case: a caller that hands in a broken
    // choice still gets no "consume 250 mL" with no measurement unit
    const current = item({})
    const choices = {
      ...defaultChoices(current, MILK),
      units: false,
      consume: true,
    }
    const next = applyChoices(current, MILK, choices)
    expect(next.settings?.consumeAmount).toBe(1)
    expect(next.settings?.targetUnit).toBe('package')
    expect(next.settings?.measurementUnitNames).toEqual({})
  })

  it('an item that already has the measurement unit and amount is not linked', () => {
    const current = item(
      {},
      {
        // A different package unit makes the group "different"
        packageUnitNames: { en: 'carton' },
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 936,
      },
    )
    const rows = templateRows(current, MILK)
    expect(rows.units?.status).toBe('different')
    expect(rows.consume?.linked).toBe(false)
    // So consume can be applied alone, and the package unit stays
    const next = applyChoices(current, MILK, {
      ...defaultChoices(current, MILK),
      units: false,
      consume: true,
    })
    expect(next.settings?.consumeAmount).toBe(250)
    expect(next.settings?.packageUnitNames).toEqual({ en: 'carton' })
  })

  it('an item with mL and 500 per package is not linked', () => {
    // The item has the unit (in one language) and its own amount per
    // package: "consume 250 mL" works without the units
    const current = item(
      {},
      { measurementUnitNames: { en: 'mL' }, amountPerPackage: 500 },
    )
    const rows = templateRows(current, MILK)
    expect(rows.units?.status).toBe('different')
    expect(rows.consume?.linked).toBe(false)
  })

  it('an item with mL but no amount per package is linked', () => {
    const current = item({}, { measurementUnitNames: { en: 'mL' } })
    expect(templateRows(current, MILK).consume?.linked).toBe(true)
  })

  it('an item with another measurement unit is linked', () => {
    const current = item(
      {},
      { measurementUnitNames: { en: 'g' }, amountPerPackage: 936 },
    )
    expect(templateRows(current, MILK).consume?.linked).toBe(true)
  })

  it('a linked consume row starts unchecked when the unit group does', () => {
    // The measurement unit differs, so the group is unchecked
    const current = item({}, { measurementUnitNames: { en: 'g' } })
    const choices = defaultChoices(current, MILK)
    expect(choices.units).toBe(false)
    expect(choices.consume).toBe(false)
  })
})

describe('applyChoices', () => {
  it('an unchecked row is not applied', () => {
    const current = item({ tw: '鮮奶' })
    const next = applyChoices(current, MILK, {
      names: { en: false, tw: false },
      tags: {},
      units: false,
      consume: false,
    })
    expect(next).toEqual(current)
  })

  it('a checked different name replaces the current one', () => {
    const current = item({ tw: '鮮奶' })
    const next = applyChoices(current, MILK, {
      ...defaultChoices(current, MILK),
      names: { en: true, tw: true },
    })
    expect(next.names).toEqual({ en: 'Milk', tw: '牛奶' })
  })

  it('an "already set" row is not applied, even when a choice says so', () => {
    // The stored name differs only in case: it counts as already set
    const current = item({ en: 'milk' })
    const next = applyChoices(current, MILK, {
      ...defaultChoices(current, MILK),
      names: { en: true, tw: true },
    })
    expect(next.names).toEqual({ en: 'milk', tw: '牛奶' })
  })

  it('does not change the object it was given', () => {
    const current = item({})
    const copy = structuredClone(current)
    applyChoices(current, MILK, defaultChoices(current, MILK))
    expect(current).toEqual(copy)
  })
})

describe('tags', () => {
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

  it('a tag the item has is "same", a missing one "missing", else "new"', () => {
    const matches = [
      { key: 'refrigerated', names: { en: 'R', tw: 'R' }, tagId: 't-1' },
      { key: 'drinks', names: { en: 'D', tw: 'D' }, tagId: 't-2' },
      { key: 'frozen', names: { en: 'F', tw: 'F' }, tagId: undefined },
    ]
    const current = { names: {}, tagIds: ['t-1'] }
    const rows = templateRows(current, MILK, matches)
    expect(rows.tags.map((t) => t.status)).toEqual(['same', 'new', 'missing'])
    // The new and the missing ones start checked (P.4: Apply asks to
    // create a missing one); the one the item has is no choice
    expect(defaultChoices(current, MILK, matches).tags).toEqual({
      refrigerated: false,
      drinks: true,
      frozen: true,
    })
  })

  it('chosenMissingTags gives the checked missing tags only', () => {
    const matches = [
      { key: 'drinks', names: { en: 'D', tw: 'D' }, tagId: 't-2' },
      { key: 'frozen', names: { en: 'F', tw: 'F' }, tagId: undefined },
      { key: 'refrigerated', names: { en: 'R', tw: 'R' }, tagId: undefined },
    ]
    const current = { names: {}, tagIds: [] }
    const choices = {
      names: {},
      tags: { drinks: true, frozen: true, refrigerated: false },
      units: false,
      consume: false,
    }
    expect(
      chosenMissingTags(current, MILK, choices, matches).map((t) => t.key),
    ).toEqual(['frozen'])
  })

  it('applies a checked new tag, never a missing one', () => {
    const matches = [
      { key: 'drinks', names: { en: 'D', tw: 'D' }, tagId: 't-2' },
      { key: 'frozen', names: { en: 'F', tw: 'F' }, tagId: undefined },
    ]
    const current = { names: {}, tagIds: ['t-1'] }
    const next = applyChoices(
      current,
      MILK,
      {
        names: {},
        tags: { drinks: true, frozen: true },
        units: false,
        consume: false,
      },
      matches,
    )
    expect(next.tagIds).toEqual(['t-1', 't-2'])
  })

  it('two template tags that match one household tag add it once', () => {
    const matches = [
      { key: 'refrigerated', names: { en: 'R', tw: 'R' }, tagId: 't-1' },
      { key: 'drinks', names: { en: 'D', tw: 'D' }, tagId: 't-1' },
    ]
    const current = { names: {}, tagIds: [] }
    const next = applyChoices(
      current,
      MILK,
      defaultChoices(current, MILK, matches),
      matches,
    )
    expect(next.tagIds).toEqual(['t-1'])
  })

  it('no tag rows when the caller gives no tag list', () => {
    expect(templateRows({ names: {} }, MILK).tags).toEqual([])
  })
})
