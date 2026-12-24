import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { CLOUD_WEB_URL } from '../constants'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { seedRows } from '../helpers/locationSeed'
import { EffectFilterPage } from '../pages/EffectFilterPage'
import { makeGql } from '../utils/cloud'

// The effect filter (catalog templates plan PR N5, design 10.11). RUNS IN
// BOTH PROJECTS: in cloud the sorting is the server's `itemsByEffect` on
// real SQL rows; in local it is the same pure function on Dexie.
//
// - Salmon has EPA and DHA: lowers inflammatory markers (systematic review).
// - Aged Cheese has carotenoids (lowers, systematic review) AND histamine,
//   which the household's OWN link says raises them: "both ways".
// - White Rice has no nutrient: an effect pick never shows it.

const VENDOR = 'vendor-fish-market'
const FIXTURE: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: [{ id: VENDOR, name: 'Fish Market' }],
  tagTypes: [],
  tags: [],
  items: [
    { id: 'item-salmon', name: 'Salmon', vendorIds: [VENDOR] },
    { id: 'item-aged-cheese', name: 'Aged Cheese', vendorIds: [VENDOR] },
    { id: 'item-white-rice', name: 'White Rice', vendorIds: [VENDOR] },
  ],
  stocks: [
    { itemId: 'item-salmon', location: 'HOME' },
    { itemId: 'item-aged-cheese', location: 'HOME' },
    { itemId: 'item-white-rice', location: 'HOME' },
  ],
  shelves: [],
  recipes: [],
}

const NUTRIENTS: Record<string, string[]> = {
  'item-salmon': ['b:epa-dha'],
  'item-aged-cheese': ['b:carotenoids', 'b:histamine'],
}

async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  if (baseURL === CLOUD_WEB_URL) {
    await seedCloudFixture(request, FIXTURE)
    const gql = makeGql(request)
    for (const [itemId, refs] of Object.entries(NUTRIENTS)) {
      await gql(
        `mutation ($id: ID!, $n: [ItemNutrientInput!]!) {
          setItemNutrients(itemId: $id, nutrients: $n) { id }
        }`,
        { id: itemId, n: refs.map((nutrientRef) => ({ nutrientRef })) },
      )
    }
    await gql(
      `mutation ($input: NutrientEffectInput!) {
        setNutrientEffect(input: $input) { ref }
      }`,
      {
        input: {
          nutrientRef: 'b:histamine',
          effectRef: 'b:inflammation',
          direction: 'raises',
        },
      },
    )
    return
  }
  await seedLocalFixture(page, FIXTURE)
  await seedRows(
    page,
    'itemNutrients',
    Object.entries(NUTRIENTS).flatMap(([itemId, refs]) =>
      refs.map((nutrientRef) => ({
        id: `${itemId}:${nutrientRef}`,
        itemId,
        nutrientRef,
        level: 'contains',
        links: [],
      })),
    ),
  )
  await seedRows(page, 'nutrientEffects', [
    {
      id: 'own-histamine-inflammation',
      nutrientRef: 'b:histamine',
      effectRef: 'b:inflammation',
      direction: 'raises',
      links: [],
      updatedAt: new Date(),
    },
  ])
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
    localStorage.setItem('i18n-language', 'en')
  })
  if (baseURL === CLOUD_WEB_URL) await cleanupCloudData(request)
})

test.afterEach(async ({ page, baseURL }) => {
  if (baseURL === CLOUD_WEB_URL) return
  await page.goto('/')
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(
        ({ name }) =>
          new Promise<void>((resolve) => {
            if (!name) return resolve()
            const req = indexedDB.deleteDatabase(name)
            req.onsuccess = () => resolve()
            req.onerror = () => resolve()
            req.onblocked = () => resolve()
          }),
      ),
    )
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can filter the pantry by "Inflammatory markers ↓" and see a "both ways" item apart', async ({
  page,
  request,
  baseURL,
}) => {
  const effects = new EffectFilterPage(page)

  // Given the three items, stocked at home
  await seed(page, request, baseURL)
  await page.goto('/')
  await expect(effects.itemName('White Rice')).toBeVisible()

  // When the user opens the Effects menu
  await effects.openFilters()
  await effects.openEffectsMenu()

  // Then each choice counts its items: the salmon and the cheese lower
  // inflammatory markers, the cheese also raises them
  await expect(
    effects.effectChoice('Inflammatory markers', 'lowers', 2),
  ).toBeVisible()
  await expect(
    effects.effectChoice('Inflammatory markers', 'raises', 1),
  ).toBeVisible()
  await page.keyboard.press('Escape')

  // When the user picks "Inflammatory markers, lowers"
  await effects.pickEffect('Inflammatory markers', 'lowers')

  // Then the salmon is in the main list, the rice is hidden, and the
  // cheese is in the "Both ways" section with the line that names both sides
  await expect(effects.bothWaysHeading()).toHaveText(
    'Both ways: 1 item also raises inflammatory markers',
  )
  await expect(effects.itemName('Salmon')).toBeVisible()
  await expect(effects.itemName('White Rice')).toHaveCount(0)
  const section = effects.bothWaysSection()
  await expect(
    section.getByRole('heading', { name: 'Aged Cheese' }),
  ).toBeVisible()
  // The line that names both sides is in the card's info bubble
  await effects.openBothWaysLine()
  await expect(
    page
      .getByRole('dialog')
      .getByText(
        'Lowers: Carotenoids (systematic review). Raises: Histamine (added by the household, Own).',
      ),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(effects.summary()).toContainText(
    'Inflammatory markers ↓: 1 item.',
  )

  // When the user counts only systematic reviews or better
  await effects.chooseEvidence('Systematic review or better')

  // Then the household's own link no longer counts: the cheese moves to the
  // main list, and the section is gone
  await expect(effects.summary()).toContainText(
    'Inflammatory markers ↓: 2 items.',
  )
  await expect(effects.bothWaysHeading()).toHaveCount(0)
  await expect(effects.itemName('Aged Cheese')).toBeVisible()
  await expect(effects.itemName('White Rice')).toHaveCount(0)
})

test('user sees the "both ways" section at the end of a vendor\'s cart page', async ({
  page,
  request,
  baseURL,
}) => {
  const effects = new EffectFilterPage(page)

  // Given the three items at the fish market
  await seed(page, request, baseURL)

  // When the user opens the cart page filtered by "Inflammatory markers ↓"
  await page.goto(`/shopping/${VENDOR}?f_effects=b%3Ainflammation%3Alowers`)

  // Then the cheese is in the section, after the salmon
  await expect(effects.bothWaysHeading()).toHaveText(
    'Both ways: 1 item also raises inflammatory markers',
  )
  await expect(effects.itemName('Salmon')).toBeVisible()
  await expect(
    effects.bothWaysSection().getByRole('heading', { name: 'Aged Cheese' }),
  ).toBeVisible()
  await expect(effects.itemName('White Rice')).toHaveCount(0)
})
