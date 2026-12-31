import { describe, expect, it } from 'vitest'
import { buildNameCollator, compareNames, nameCollator } from './nameCollator'

const sortTw = (names: string[]) =>
  [...names].sort((a, b) => compareNames(a, b, 'tw'))
const sortEn = (names: string[]) =>
  [...names].sort((a, b) => compareNames(a, b, 'en'))

describe('nameCollator', () => {
  it('uses Zhuyin order for tw when the runtime has it', () => {
    // Node 22's full ICU has the zhuyin collation.
    expect(nameCollator('tw').resolvedOptions().collation).toBe('zhuyin')
  })

  it('sorts tw names in Zhuyin order, not stroke order', () => {
    // 米 (ㄇ, 6 strokes), 牛奶 (ㄋ, 牛 has 4 strokes), 雞蛋 (ㄐ).
    // Stroke order would put 牛奶 first. Zhuyin puts 米 first.
    expect(sortTw(['雞蛋', '牛奶', '米'])).toEqual(['米', '牛奶', '雞蛋'])
  })

  it('puts Latin names after TW Mandarin names in a tw app', () => {
    expect(sortTw(['Milk', '牛奶', 'apple', '米'])).toEqual([
      '米',
      '牛奶',
      'apple',
      'Milk',
    ])
  })

  it('ignores case and sorts numbers by value', () => {
    expect(sortEn(['milk', 'Apple', '10 eggs', '2 eggs'])).toEqual([
      '2 eggs',
      '10 eggs',
      'Apple',
      'milk',
    ])
    expect(compareNames('Milk', 'milk', 'en')).toBe(0)
  })

  it('builds one collator per language and reuses it', () => {
    expect(nameCollator('tw')).toBe(nameCollator('tw'))
    expect(nameCollator('en')).toBe(nameCollator('en'))
    expect(nameCollator('en')).not.toBe(nameCollator('tw'))
  })

  it('still sorts when the browser has no Zhuyin collation', () => {
    // Given a runtime that ignores the `-u-co-zhuyin` request, like a browser
    // without that ICU data: it gives the default zh-TW (stroke) order.
    // A class, not a function: `buildNameCollator` calls it with `new`.
    class NoZhuyin extends Intl.Collator {
      constructor(locale: string, options?: Intl.CollatorOptions) {
        super(locale.replace('-u-co-zhuyin', ''), options)
      }
    }
    const collator = buildNameCollator('tw', NoZhuyin as typeof Intl.Collator)

    // Then the collation is not zhuyin, and the sort still works: stroke order.
    expect(collator.resolvedOptions().collation).not.toBe('zhuyin')
    expect(['雞蛋', '米', '牛奶'].sort(collator.compare)).toEqual([
      '牛奶',
      '米',
      '雞蛋',
    ])
  })
})
