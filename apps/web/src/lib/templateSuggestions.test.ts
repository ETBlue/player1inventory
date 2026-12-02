import { describe, expect, it } from 'vitest'
import {
  templateItems,
  templateTags,
  templateTagTypes,
  templateVendors,
} from '@/data/template'
import { suggest, suggestionText } from './templateSuggestions'

const keys = (rows: readonly { key: string }[]) => rows.map((row) => row.key)

describe('suggest', () => {
  it('suggests no tag in an item field: "Snacks" is a tag, not an item', () => {
    // Given the template tag "Snacks" (零食), and no item with that name
    expect(keys(templateTags)).toContain('snacks')

    // When the person types "Snacks" in an item name field
    const rows = suggest('item', 'Snacks')

    // Then nothing is suggested: the list holds item templates only
    expect(rows).toEqual([])
    // But a tag name field offers the tag
    expect(keys(suggest('tag', 'Snacks'))).toEqual(['snacks'])
  })

  it('suggests 牛奶 for "milk", with both names', () => {
    const rows = suggest('item', 'milk')
    const milk = rows.find((row) => row.key === 'milk')
    expect(milk?.kind).toBe('item')
    expect(milk?.names).toEqual({ en: 'Milk', tw: '牛奶' })
    // The whole template row comes with it, for the apply dialog (P.3)
    expect(milk?.template).toBe(templateItems.find((i) => i.key === 'milk'))
  })

  it('matches the other language too: 牛奶 finds Milk', () => {
    expect(keys(suggest('item', '牛奶'))).toContain('milk')
  })

  it('ignores case and spaces at the ends', () => {
    expect(keys(suggest('item', '  MILK '))).toContain('milk')
  })

  it('suggests nothing for an empty or blank text', () => {
    expect(suggest('item', '')).toEqual([])
    expect(suggest('vendor', '   ')).toEqual([])
  })

  it('keeps each kind to its own rows', () => {
    // A vendor name never shows in an item or tag field
    expect(suggest('item', 'Costco')).toEqual([])
    expect(suggest('tag', 'Costco')).toEqual([])
    expect(keys(suggest('vendor', 'Costco'))).toEqual(['costco'])
    // A tag type name only in a tag type field
    expect(keys(suggest('tagType', '保存'))).toEqual(['preservation'])
    expect(suggest('tag', '保存方式')).toEqual([])
  })

  it('lists the matches in template order', () => {
    const rows = suggest('tag', 'e')
    const expected = templateTags.filter((tag) =>
      Object.values(tag.names).some((n) => n.toLowerCase().includes('e')),
    )
    expect(keys(rows)).toEqual(keys(expected))
    expect(rows.length).toBeGreaterThan(1)
  })

  it('covers every template row of each kind', () => {
    // Every row can be found by its own EN and TW name
    for (const [kind, rows] of [
      ['item', templateItems],
      ['tag', templateTags],
      ['tagType', templateTagTypes],
      ['vendor', templateVendors],
    ] as const) {
      for (const row of rows) {
        expect(keys(suggest(kind, row.names.en))).toContain(row.key)
        expect(keys(suggest(kind, row.names.tw))).toContain(row.key)
      }
    }
  })

  it('builds the index once: the same entry comes back each time', () => {
    const first = suggest('vendor', 'Costco')[0]
    const second = suggest('vendor', 'costco')[0]
    expect(first).toBeDefined()
    expect(second).toBe(first)
  })
})

describe('suggestionText', () => {
  it('shows the app-language name first, then the other name', () => {
    expect(suggestionText({ en: 'Milk', tw: '牛奶' }, 'tw')).toBe('牛奶 · Milk')
    expect(suggestionText({ en: 'Milk', tw: '牛奶' }, 'en')).toBe('Milk · 牛奶')
  })

  it('shows one name when both languages hold the same name', () => {
    expect(suggestionText({ en: 'IKEA', tw: 'IKEA' }, 'tw')).toBe('IKEA')
  })
})
