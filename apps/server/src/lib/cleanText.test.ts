import { describe, expect, it } from 'vitest'
import {
  cleanText,
  TEXT_MAX_LENGTH,
  TextTooLongError,
  textLength,
} from '@p1i/types'

// The shared text rule in `packages/types/src/longText.ts` (design
// 2026-12-07, descriptions and notes, decision C2). The package has no test
// runner, so its tests run here, from the server.

describe('cleanText', () => {
  it('turns \\r\\n and \\r into \\n', () => {
    expect(cleanText('a\r\nb')).toBe('a\nb')
    expect(cleanText('a\rb')).toBe('a\nb')
  })

  it('trims both ends and keeps the inner lines', () => {
    expect(cleanText('  \n a \n\n b \n ')).toBe('a \n\n b')
  })

  it('answers null for an empty text', () => {
    expect(cleanText('   ')).toBeNull()
    expect(cleanText('')).toBeNull()
    expect(cleanText(null)).toBeNull()
    expect(cleanText(undefined)).toBeNull()
  })

  it('counts code points, not UTF-16 units', () => {
    // 1000 emoji are 2000 UTF-16 units but 1000 code points.
    const emoji = '😀'.repeat(TEXT_MAX_LENGTH)
    expect(textLength(emoji)).toBe(1000)
    expect(cleanText(emoji)).toBe(emoji)
  })

  it('throws TextTooLongError over 1000 code points', () => {
    expect(TEXT_MAX_LENGTH).toBe(1000)
    expect(() => cleanText('a'.repeat(1001))).toThrow(TextTooLongError)
    expect(cleanText('a'.repeat(1000))).toHaveLength(1000)
  })

  it('checks the length after the trim', () => {
    expect(cleanText(` ${'a'.repeat(1000)} `)).toHaveLength(1000)
  })
})
