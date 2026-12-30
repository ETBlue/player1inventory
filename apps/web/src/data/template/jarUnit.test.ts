import { describe, expect, it } from 'vitest'
import { templateItems } from '.'

// "jar" became a unit of its own on 2026-12-31 (owner request): 罐 is a can
// AND a jar. "jar" is the shape: a wide mouth with a screw or push lid, in
// any material. "can" is a sealed metal container or a tin. Each template
// item that used `can` was checked by hand (owner review of #766, round 1). The two
// lists below pin the result, so an item that moves back to `can` (or a new
// item on either unit) fails here and must be checked again.
// Docs: docs/global/catalog-templates/2026-12-19-emergency-batch-sources.md,
// *Units: "jar" is its own unit*.

function keysOn(unit: string): string[] {
  return templateItems
    .filter(
      (item) => item.packageUnit === unit || item.measurementUnit === unit,
    )
    .map((item) => item.key)
    .sort()
}

describe('template items on the can and jar units', () => {
  it('puts the items sold in a jar on the jar unit', () => {
    expect(keysOn('jar')).toEqual(
      [
        'chicken-powder',
        'chili-bean-paste',
        'face-cream',
        'gochujang',
        'lard',
        'fermented-tofu',
        'fried-shallot-oil',
        'hair-mask',
        'hair-wax',
        'instant-coffee',
        'mentholatum',
        'mushroom-seasoning',
        'pasta-sauce-tomato',
        'peanut-butter',
        'pesto',
        'petroleum-jelly',
        'pickled-cucumbers',
        'pickled-chili-peppers',
        'pickled-cordia',
        'seaweed-crisp',
        'sesame-paste',
        'sweet-bean-sauce',
        'toona-sauce',
        'white-sauce',
      ].sort(),
    )
  })

  it('keeps real cans, tins and spray cans (and the unclear rows) on the can unit', () => {
    expect(keysOn('can')).toEqual(
      [
        // Cans and tins
        'canned-cat-food',
        'canned-dog-food',
        'canned-food',
        'canned-gluten',
        'canned-tuna',
        'gas-canisters',
        'growing-up-milk',
        'infant-formula',
        'milk-powder',
        'tomato-juice-unsalted',
        'tomato-paste',
        // Spray cans
        'insecticide-spray',
        'lubricant-spray',
        'shaving-foam',
        // Metal containers (owner review of #766, 2026-12-31)
        'fish-floss',
        'pork-floss',
        // Unclear: sold in a tin and in a jar, so kept
        'baking-powder',
        'shacha-sauce',
      ].sort(),
    )
  })
})
