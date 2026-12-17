import { describe, expect, it } from 'vitest'
import { referenceViews } from '@/test/referenceFixtures'
import { derivedEffectLines } from './itemEffects'

const { nutrients } = referenceViews()

describe('derivedEffectLines', () => {
  it('user sees one line per effect and direction, with the nutrients that reach it', () => {
    // Given brown rice with fibre and protein
    const lines = derivedEffectLines(
      [
        { nutrientRef: 'b:dietary-fibre', level: 'contains' },
        { nutrientRef: 'b:protein', level: 'high' },
      ],
      nutrients,
    )

    // Then the lowering lines come first, each with its strongest evidence
    expect(
      lines.map((l) => [l.effectRef, l.direction, l.evidence, l.viaRefs]),
    ).toEqual([
      ['b:blood-lipids', 'lowers', 'authorised', ['b:dietary-fibre']],
      ['b:inflammation', 'lowers', 'mixed', ['b:dietary-fibre']],
      ['b:bones', 'raises', 'authorised', ['b:protein']],
      ['b:bowel-regularity', 'raises', 'authorised', ['b:dietary-fibre']],
    ])
    expect(lines[0]?.sources.length).toBeGreaterThan(0)
  })

  it('a declined nutrient gives no effect', () => {
    expect(
      derivedEffectLines(
        [{ nutrientRef: 'b:dietary-fibre', level: 'declined' }],
        nutrients,
      ),
    ).toEqual([])
  })
})
