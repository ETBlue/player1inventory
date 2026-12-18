import { BUILT_IN_NUTRIENTS } from '@p1i/types'
import { describe, expect, it } from 'vitest'
import { templateItems } from './template'
import { TEMPLATE_NUTRIENTS_VERSION } from './templateNutrientsVersion'

/** FNV-1a, 32 bits, as 8 hex digits. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

describe('TEMPLATE_NUTRIENTS_VERSION', () => {
  it('matches the template nutrients and the built-in limits', () => {
    const data = JSON.stringify({
      items: templateItems
        .filter((item) => item.nutrients)
        .map((item) => [item.key, item.nutrients]),
      limits: BUILT_IN_NUTRIENTS.map((n) => [n.key, n.limits, !!n.retired]),
    })
    // A change here means items that follow the template get new rows at
    // the next app start. Put the new value in templateNutrientsVersion.ts
    expect(TEMPLATE_NUTRIENTS_VERSION).toBe(hash(data))
  })
})
