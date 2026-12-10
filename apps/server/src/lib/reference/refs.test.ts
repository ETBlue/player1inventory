import { describe, expect, it } from 'vitest'
import { parseRef, refOf } from '@p1i/types'

// The reference refs in `packages/types/src/reference/types.ts` (catalog
// templates design, sections 10.2 and 10.8): `b:<key>` names a built-in row,
// `h:<id>` a household's own row. The package has no test runner, so its
// tests run here, from the server.

describe('refOf and parseRef', () => {
  it('round trips a built-in key', () => {
    expect(refOf({ origin: 'builtIn', key: 'vitamin-c' })).toBe('b:vitamin-c')
    expect(parseRef('b:vitamin-c')).toEqual({
      origin: 'builtIn',
      key: 'vitamin-c',
    })
  })

  it('round trips an own id', () => {
    expect(refOf({ origin: 'own', id: 'ckx1' })).toBe('h:ckx1')
    expect(parseRef('h:ckx1')).toEqual({ origin: 'own', id: 'ckx1' })
  })

  it('keeps a built-in nutrient effect key, which holds a ">"', () => {
    expect(parseRef('b:epa-dha>inflammation')).toEqual({
      origin: 'builtIn',
      key: 'epa-dha>inflammation',
    })
  })

  it.each([
    'x:1',
    'B:vitamin-c',
    'b:',
    'h:',
    '',
    'vitamin-c',
    ':vitamin-c',
    ' b:vitamin-c',
  ])('refuses %j', (text) => {
    expect(parseRef(text)).toBeNull()
  })
})
