// Cleaning, kitchen and household supplies (catalog templates plan PR T1a).
//
// Any row may be changed or removed
// (catalog templates design 6.3, the content guideline). The one-time name fill
// keeps its own frozen copy (`data/catalogNameFillPairs.ts`), so it does not
// depend on these rows.

import type { TemplateItem } from '../types'

export const householdItems: TemplateItem[] = [
  {
    key: 'dish-soap',
    names: { en: 'Dish Soap', tw: '洗碗精' },
    tagKeys: ['room-temperature', 'cleaning-and-sanitizing'],
    shopping: 'household',
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'toilet-paper',
    names: { en: 'Toilet Paper', tw: '衛生紙' },
    tagKeys: ['room-temperature', 'kitchen-supplies'],
    shopping: 'household',
    packageUnit: 'bag',
    measurementUnit: 'roll',
    amountPerPackage: 12,
    targetUnit: 'measurement',
    consumeAmount: 1,
    // Emergency supplies batch (addendum 3)
    emergency: {
      packs: {
        'go-bag': { in: 'package' },
        'home-stockpile': { in: 'package' },
      },
      sources: ['mnd'],
    },
  },
  {
    key: 'alcohol-75',
    names: { en: 'Alcohol (75%)', tw: '酒精（75%）' },
    tagKeys: ['room-temperature', 'cleaning-and-sanitizing'],
    shopping: 'household',
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 500,
    targetUnit: 'package',
    consumeAmount: 0.25,
    // Emergency supplies batch (addendum 3)
    emergency: {
      packs: {
        'go-bag': { in: 'package' },
        'home-stockpile': { in: 'package' },
      },
      sources: ['mnd'],
    },
  },
  {
    key: 'aaa-batteries',
    names: { en: 'Batteries (AAA)', tw: '電池（4號）' },
    tagKeys: ['room-temperature', 'household-supplies'],
    shopping: 'household',
    packageUnit: 'pack',
    measurementUnit: 'piece-ke',
    amountPerPackage: 4,
    targetUnit: 'measurement',
    consumeAmount: 1,
    // Emergency supplies batch (addendum 3)
    emergency: {
      packs: {
        'go-bag': { in: 'package' },
        'home-stockpile': { in: 'package' },
      },
      sources: ['mnd', 'nfa', 'ready-gov'],
    },
  },
  {
    key: 'zipper-bags',
    names: { en: 'Zipper Bags', tw: '夾鏈袋' },
    tagKeys: ['room-temperature', 'kitchen-supplies'],
    shopping: 'household',
    packageUnit: 'box',
    measurementUnit: 'piece-ge',
    amountPerPackage: 25,
    targetUnit: 'measurement',
    consumeAmount: 1,
    // Emergency supplies batch (addendum 3)
    emergency: { packs: { 'go-bag': { in: 'package' } }, sources: ['mnd'] },
  },
]
