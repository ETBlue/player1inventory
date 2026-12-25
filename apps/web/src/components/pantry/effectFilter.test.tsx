import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { renderWithRouter } from '@/test/utils'
import { DEFAULT_LOCATION_ID } from '@/types'
import { PantryListView } from './PantryListView'

// The effect filter on the pantry list (catalog templates plan PR N5,
// design 10.11). Local mode: the sorting runs `effectGroupsOf` over Dexie.
//
// - Salmon has EPA and DHA: it lowers inflammatory markers (review).
// - Aged Cheese has carotenoids (lower, review) AND histamine, which the
//   household's own link says raises them (household): "both ways".
// - Kale has carotenoids (review) and vitamin C (mixed): its strongest
//   level is "systematic review".
// - White Rice has no nutrient: never shown by an effect pick.

const LOWERS = '/?f_effects=b%3Ainflammation%3Alowers'

// One list, in the normal order: no "Both ways" section, no count line and
// no explaining text (owner review of PR #707, round 2).

/** The card of an item name: the nearest box that holds its badges. */
function cardOf(name: HTMLElement): HTMLElement {
  let node: HTMLElement | null = name
  while (node && !node.querySelector('[data-effect-badges]')) {
    node = node.parentElement
  }
  if (!node) throw new Error('no card with badges')
  return node
}

async function stock(name: string) {
  return createItem(
    {
      name,
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
      targetQuantity: 4,
      refillThreshold: 1,
      isActive: true,
    },
    DEFAULT_LOCATION_ID,
  )
}

async function seed() {
  const salmon = await stock('Salmon')
  const cheese = await stock('Aged Cheese')
  const kale = await stock('Kale')
  await stock('White Rice')
  await db.itemNutrients.bulkAdd([
    {
      id: 'n1',
      itemId: salmon.id,
      nutrientRef: 'b:epa-dha',
      level: 'contains',
      links: [],
    },
    {
      id: 'n2',
      itemId: cheese.id,
      nutrientRef: 'b:carotenoids',
      level: 'contains',
      links: [],
    },
    {
      id: 'n3',
      itemId: cheese.id,
      nutrientRef: 'b:histamine',
      level: 'contains',
      links: [],
    },
    {
      id: 'n4',
      itemId: kale.id,
      nutrientRef: 'b:carotenoids',
      level: 'contains',
      links: [],
    },
    {
      id: 'n5',
      itemId: kale.id,
      nutrientRef: 'b:vitamin-c',
      level: 'high',
      links: [],
    },
  ])
  await db.nutrientEffects.add({
    id: 'own-link',
    nutrientRef: 'b:histamine',
    effectRef: 'b:inflammation',
    direction: 'raises',
    links: [],
    updatedAt: new Date(),
  })
}

describe('PantryListView effect filter', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.itemNutrients.clear()
    await db.nutrientEffects.clear()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('user sees an item with links in both directions in the one list, with both badges', async () => {
    // Given the four items
    await seed()

    // When the user filters by "Inflammatory markers ↓"
    await renderWithRouter(<PantryListView />, { path: LOWERS })

    // Then the cheese is in the same list as the salmon and the kale, with
    // a badge for each direction (owner review of PR #707, round 2)
    const card = cardOf(await screen.findByText('Aged Cheese'))
    expect(
      await within(card).findByRole('button', {
        name: 'Inflammatory markers, lowers, evidence: systematic review',
      }),
    ).toBeInTheDocument()
    expect(
      within(card).getByRole('button', {
        name: 'Inflammatory markers, raises, evidence: added by the household',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('Salmon')).toBeInTheDocument()
    expect(screen.getByText('Kale')).toBeInTheDocument()
    // And there is no "Both ways" section
    expect(
      screen.queryByRole('heading', { name: /Both ways/ }),
    ).not.toBeInTheDocument()
    // And the rice, with no nutrient, is not shown
    expect(screen.queryByText('White Rice')).not.toBeInTheDocument()
  })

  it('user sees no count line and no explaining text above the list', async () => {
    await seed()
    await renderWithRouter(<PantryListView />, { path: LOWERS })
    // Something present first: the list has loaded
    expect(await screen.findByText('Salmon')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Strongest evidence/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/This is not medical advice/)).toBeNull()
    expect(
      screen.queryByRole('button', { name: /About these counts/ }),
    ).not.toBeInTheDocument()
  })

  it('user can count only systematic reviews: the household link no longer shows', async () => {
    // Given the filter with "systematic review or better": the household's
    // own histamine link (no reviewed source) no longer counts
    await seed()
    await renderWithRouter(<PantryListView />, {
      path: `${LOWERS}&f_evidence=review`,
    })

    // Then the cheese is shown with only the lowering badge
    const card = cardOf(await screen.findByText('Aged Cheese'))
    expect(
      await within(card).findByRole('button', {
        name: 'Inflammatory markers, lowers, evidence: systematic review',
      }),
    ).toBeInTheDocument()
    expect(
      within(card).queryByRole('button', { name: /raises/ }),
    ).not.toBeInTheDocument()
  })
})
