import { screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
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

  it('user sees a "both ways" item apart, under a heading, with both sides named', async () => {
    // Given the three items
    await seed()

    // When the user filters by "Inflammatory markers ↓"
    await renderWithRouter(<PantryListView />, { path: LOWERS })

    // Then the section heading is a real heading
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Both ways: 1 item also raises inflammatory markers',
    })
    const section = heading.closest('section') as HTMLElement
    // And the cheese is in it; its info bubble names both sides
    expect(within(section).getByText('Aged Cheese')).toBeInTheDocument()
    await userEvent.setup().click(
      within(section).getByRole('button', {
        name: 'Which nutrients lower it and which raise it',
      }),
    )
    expect(
      await screen.findByText(
        'Lowers: Carotenoids (systematic review). Raises: Histamine (added by the household, Own).',
      ),
    ).toBeVisible()
    expect(
      within(section).getByRole('button', {
        name: 'Inflammatory markers, raises, evidence: added by the household',
      }),
    ).toBeInTheDocument()
    // And the salmon is in the main list, before the section
    const salmon = screen.getByText('Salmon')
    expect(section.contains(salmon)).toBe(false)
    expect(
      salmon.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And the rice, with no nutrient, is not shown
    expect(screen.queryByText('White Rice')).not.toBeInTheDocument()
  })

  it('user sees the count per strongest level and the caution line', async () => {
    await seed()
    await renderWithRouter(<PantryListView />, { path: LOWERS })
    expect(
      await screen.findByText('Inflammatory markers ↓: 2 items.'),
    ).toBeInTheDocument()
    // Kale counts once, under its STRONGEST level
    expect(
      screen.getByRole('button', {
        name: 'Strongest evidence systematic review: 2 items',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Strongest evidence mixed or weak evidence: 0 items',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Both ways: 1 item (see below)' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/This is not medical advice/)).toBeInTheDocument()
  })

  it('user can count only systematic reviews, which moves the cheese to the main list', async () => {
    // Given the filter with "systematic review or better": the household's
    // own histamine link (no reviewed source) no longer counts
    await seed()
    await renderWithRouter(<PantryListView />, {
      path: `${LOWERS}&f_evidence=review`,
    })

    // Then both items are in the main list and there is no section
    expect(
      await screen.findByText('Inflammatory markers ↓: 3 items.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Aged Cheese')).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: /Both ways/ }),
    ).not.toBeInTheDocument()
  })

  it('user can move the focus to the "Both ways" section from the count line', async () => {
    await seed()
    const user = userEvent.setup()
    await renderWithRouter(<PantryListView />, { path: LOWERS })
    await user.click(
      await screen.findByRole('button', {
        name: 'Both ways: 1 item (see below)',
      }),
    )
    expect(screen.getByRole('heading', { name: /^Both ways/ })).toHaveFocus()
  })
})
