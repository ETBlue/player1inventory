import { describe, expect, it } from 'vitest'
import { searchMatchRange } from './searchMatchRange'

// The part of `text` to mark for `query` must be the part the search found.
// The search compares through `searchText` (NFKC, trim, lower case), and NFKC
// can change the length of a text, so the range is mapped back to the
// characters of the ORIGINAL text.
function marked(text: string, query: string): string | null {
  const range = searchMatchRange(text, query)
  return range ? text.slice(range[0], range[1]) : null
}

describe('searchMatchRange', () => {
  it('finds a plain match, ignoring case', () => {
    expect(searchMatchRange('Pasta Dinner', 'dinner')).toEqual([6, 12])
  })

  it('ignores spaces at the ends of the query', () => {
    expect(marked('Pasta Dinner', ' pasta ')).toBe('Pasta')
  })

  it('marks a half-width name for a full-width query', () => {
    expect(marked('Milk Tea', 'ｍｉｌｋ')).toBe('Milk')
    expect(marked('Milk Tea', 'ｔｅａ ')).toBe('Tea')
  })

  it('marks the full-width characters of a full-width name', () => {
    // The name has a prefix, so the offsets must come from the original text
    expect(marked('全脂ＭＩＬＫ', 'milk')).toBe('ＭＩＬＫ')
  })

  it('maps back when NFKC makes one character longer', () => {
    // ㍿ (U+337F) is 株式会社 after NFKC: one character becomes four
    expect(marked('ABC㍿ Milk', 'milk')).toBe('Milk')
    expect(marked('ABC㍿ Milk', '会社')).toBe('㍿')
  })

  it('maps back when NFKC makes two characters into one', () => {
    // "e" + a combining acute accent is é (one character) after NFKC
    expect(marked('Café Latte', 'café')).toBe('Café')
    expect(marked('Café Latte', 'latte')).toBe('Latte')
  })

  it('finds nothing for no match, or for a blank query', () => {
    expect(searchMatchRange('Milk', 'eggs')).toBeNull()
    expect(searchMatchRange('Milk', '   ')).toBeNull()
  })
})
