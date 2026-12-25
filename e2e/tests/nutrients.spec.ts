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
import { readRows } from '../helpers/locationSeed'
import { AddFromTemplatePage } from '../pages/settings/AddFromTemplatePage'
import { NutrientDetailPage } from '../pages/settings/NutrientDetailPage'
import { TagConversionPage } from '../pages/settings/TagConversionPage'
import { makeGql } from '../utils/cloud'

// Settings › Nutrients (catalog templates plan PR N3, design 10.2.3 and
// 10.9). RUNS IN BOTH PROJECTS: in cloud the household version goes
// through `setReferenceOverride` and `restoreReference` to real SQL.
// Every write is read back from the BACKEND (IndexedDB `referenceOverrides`
// in local, the `nutrients` query in cloud), never from the page.

/** The origin of the calcium nutrient, read from the backend. */
async function calciumOrigin(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string> {
  if (baseURL === CLOUD_WEB_URL) {
    const { nutrients } = await makeGql(request)<{
      nutrients: { ref: string; origin: string }[]
    }>('query { nutrients { ref origin } }')
    return nutrients.find((n) => n.ref === 'b:calcium')?.origin ?? 'missing'
  }
  const rows = await readRows(page, 'referenceOverrides')
  return rows.some((r) => r.kind === 'nutrient' && r.key === 'calcium')
    ? 'household'
    : 'builtIn'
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

test('user can make a household version of a built-in nutrient and restore the built-in value', async ({
  page,
  request,
  baseURL,
}) => {
  const nutrient = new NutrientDetailPage(page)

  // Given the built-in calcium nutrient
  await nutrient.navigateTo('b:calcium')
  await expect(nutrient.makeVersionButton()).toBeVisible()
  expect(await calciumOrigin(page, request, baseURL)).toBe('builtIn')

  // When the user makes a household version with its own description
  await nutrient.makeVersionButton().click()
  await nutrient.fillDescription('We follow the advice of our dietitian.')
  await nutrient.save()

  // Then the backend holds a household version, and the page compares
  await expect(nutrient.householdVersionRegion()).toContainText(
    'We follow the advice of our dietitian.',
  )
  await expect
    .poll(() => calciumOrigin(page, request, baseURL))
    .toBe('household')

  // When the user restores the built-in value
  await nutrient.restoreBuiltIn()

  // Then the version is gone in the backend, and the page is built in again
  await expect(nutrient.makeVersionButton()).toBeVisible()
  await expect.poll(() => calciumOrigin(page, request, baseURL)).toBe('builtIn')
})

/** The good direction of inflammatory markers, read from the backend. */
async function inflammationGoodDirection(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string | null> {
  if (baseURL === CLOUD_WEB_URL) {
    const { effects } = await makeGql(request)<{
      effects: { ref: string; goodDirection: string | null }[]
    }>('query { effects { ref goodDirection } }')
    return (
      effects.find((e) => e.ref === 'b:inflammation')?.goodDirection ?? null
    )
  }
  const rows = await readRows(page, 'referenceOverrides')
  const row = rows.find((r) => r.kind === 'effect' && r.key === 'inflammation')
  const data = row?.data as { goodDirection?: string } | undefined
  return data?.goodDirection ?? 'lowers'
}

// The good direction of an effect (server PR #708, web PR N5). A household
// version of a built-in effect may turn it around, but not remove it.
test('user can turn the good direction of a built-in effect around for the household', async ({
  page,
  request,
  baseURL,
}) => {
  const effect = new NutrientDetailPage(page)

  // Given the built-in effect "Inflammatory markers", good when it lowers
  await effect.navigateToEffect('b:inflammation')
  await expect(effect.makeVersionButton()).toBeVisible()
  expect(await inflammationGoodDirection(page, request, baseURL)).toBe('lowers')

  // When the user makes a household version and chooses Raises
  await effect.makeVersionButton().click()
  await expect(effect.goodDirectionChoice('Lowers')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // A version cannot remove the built-in good direction: no "None"
  await expect(effect.goodDirectionChoice('None')).toHaveCount(0)
  await effect.chooseGoodDirection('Raises')
  await effect.save()

  // Then the backend gives the household value
  await expect
    .poll(() => inflammationGoodDirection(page, request, baseURL))
    .toBe('raises')
})

// Item nutrients come from the template (owner change of 2026-12-17). A
// household's Brown Rice has none; "Add nutrients" in Add from template
// gives it the template's fibre and protein (per 100 g) in one write. The
// item Info tab then shows them, folded and read only.
const RICE = 'item-brown-rice'
const RICE_FIXTURE: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: [],
  tagTypes: [],
  tags: [],
  items: [{ id: RICE, name: 'Brown Rice' }],
  stocks: [{ itemId: RICE, location: 'HOME' }],
  shelves: [],
  recipes: [],
}

/** The rice's nutrient rows, read from the backend, sorted by ref. */
async function riceNutrients(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string[][]> {
  let rows: { nutrientRef: string; level: string; amount?: number | null }[]
  if (baseURL === CLOUD_WEB_URL) {
    const { items } = await makeGql(request)<{
      items: {
        id: string
        nutrients: {
          nutrientRef: string
          level: string
          amount: number | null
        }[]
      }[]
    }>('query { items { id nutrients { nutrientRef level amount } } }')
    rows = items.find((item) => item.id === RICE)?.nutrients ?? []
  } else {
    rows = (await readRows(page, 'itemNutrients')).filter(
      (r) => r.itemId === RICE,
    ) as unknown as typeof rows
  }
  return rows
    .map((r) => [r.nutrientRef, r.level, String(r.amount ?? '')])
    .sort((a, b) => (a[0] ?? '').localeCompare(b[0] ?? ''))
}

test('user can add template nutrients to an item they have, and sees them on its Info tab', async ({
  page,
  request,
  baseURL,
}) => {
  // Given brown rice, with no nutrients
  if (baseURL === CLOUD_WEB_URL) await seedCloudFixture(request, RICE_FIXTURE)
  else await seedLocalFixture(page, RICE_FIXTURE)

  // When the user presses "Add nutrients" in the Nutrients view of Add from
  // template
  const template = new AddFromTemplatePage(page)
  await template.navigateTo()
  await template.openNutrients()
  const section = page.getByRole('region', {
    name: 'Nutrients for items you have',
  })
  await expect(section.getByText('Brown Rice')).toBeVisible()
  expect(await riceNutrients(page, request, baseURL)).toEqual([])
  await section.getByRole('button', { name: 'Add nutrients' }).click()

  // Then the backend holds the template rows, as a whole
  await expect
    .poll(() => riceNutrients(page, request, baseURL))
    .toEqual([
      ['b:dietary-fibre', 'contains', '3.6'],
      ['b:protein', 'contains', '7.54'],
    ])
  await expect(section).toHaveCount(0)

  // And the item Info tab shows them folded; opened, read only
  await page.goto(`/items/${RICE}`)
  const toggle = page.getByRole('button', { name: 'Nutrients (2)' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  const nutrients = page.getByRole('region', { name: 'Nutrients' })
  await expect(nutrients.getByText('3.6 g per 100 g')).toBeVisible()
  await expect(nutrients.getByText('Blood Lipids')).toBeVisible()
  await expect(
    nutrients.getByRole('button', { name: /remove|accept|decline/i }),
  ).toHaveCount(0)
})

// The tag conversion (plan PR N4, design 10.8). A Composition type with
// three tags: vitamin E on Almonds, polyphenols on Green Tea, and a judgment
// tag that stays. In cloud the ONE `convertTagsToNutrients` call reaches
// real SQL. Read back from the backend: the tags, the item nutrients and
// the household version that "Keep my name" writes.
const ALMONDS = 'item-almonds'
const TEA = 'item-green-tea'
const TAG_E = 'tag-vitamin-e'
const TAG_POLY = 'tag-polyphenols'
const TAG_KEPT = 'tag-whole-food'
const CONVERSION_FIXTURE: Fixture = {
  locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
  vendors: [],
  tagTypes: [{ id: 'type-composition', name: 'Composition', color: 'green' }],
  tags: [
    { id: TAG_E, name: 'Tocopherols (Vitamin E)', typeId: 'type-composition' },
    {
      id: TAG_POLY,
      name: 'polyphenols & Flavonoids',
      typeId: 'type-composition',
    },
    {
      id: TAG_KEPT,
      name: 'Whole-Food Plant Carbohydrates',
      typeId: 'type-composition',
    },
  ],
  items: [
    { id: ALMONDS, name: 'Almonds', tagIds: [TAG_E] },
    { id: TEA, name: 'Green Tea', tagIds: [TAG_POLY, TAG_KEPT] },
  ],
  stocks: [
    { itemId: ALMONDS, location: 'HOME' },
    { itemId: TEA, location: 'HOME' },
  ],
  shelves: [],
  recipes: [],
}

interface ConversionState {
  tagIds: string[]
  /** [item id, nutrient ref, level], sorted */
  itemNutrients: string[][]
  /** The EN and TW names of vitamin E, and its origin */
  vitaminE: [string, string, string]
}

/** What the conversion changed, read from the backend. */
async function conversionState(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<ConversionState> {
  const sort = (rows: string[][]) =>
    rows.sort((a, b) => a.join().localeCompare(b.join()))
  if (baseURL === CLOUD_WEB_URL) {
    const data = await makeGql(request)<{
      tags: { id: string }[]
      items: {
        id: string
        nutrients: { nutrientRef: string; level: string }[]
      }[]
      nutrients: {
        ref: string
        origin: string
        names: { lang: string; value: string }[]
      }[]
    }>(
      `query {
        tags { id }
        items { id nutrients { nutrientRef level } }
        nutrients { ref origin names { lang value } }
      }`,
    )
    const e = data.nutrients.find((n) => n.ref === 'b:vitamin-e')
    return {
      tagIds: data.tags.map((t) => t.id).sort(),
      itemNutrients: sort(
        data.items.flatMap((item) =>
          item.nutrients.map((n) => [item.id, n.nutrientRef, n.level]),
        ),
      ),
      vitaminE: [
        e?.names.find((n) => n.lang === 'en')?.value ?? '',
        e?.names.find((n) => n.lang === 'tw')?.value ?? '',
        e?.origin ?? 'missing',
      ],
    }
  }
  const tags = await readRows(page, 'tags')
  const links = await readRows(page, 'itemNutrients')
  const versions = await readRows(page, 'referenceOverrides')
  const version = versions.find(
    (v) => v.kind === 'nutrient' && v.key === 'vitamin-e',
  ) as { data?: { names?: { en?: string; tw?: string } } } | undefined
  return {
    tagIds: tags.map((t) => String(t.id)).sort(),
    itemNutrients: sort(
      links.map((r) => [
        String(r.itemId),
        String(r.nutrientRef),
        String(r.level),
      ]),
    ),
    vitaminE: version
      ? [
          version.data?.names?.en ?? '',
          version.data?.names?.tw ?? '',
          'household',
        ]
      : ['Vitamin E', '維生素E', 'builtIn'],
  }
}

test('user can turn composition tags into nutrients, keeping one tag name', async ({
  page,
  request,
  baseURL,
}) => {
  // Given the Composition tags on Almonds and Green Tea
  if (baseURL === CLOUD_WEB_URL)
    await seedCloudFixture(request, CONVERSION_FIXTURE)
  else await seedLocalFixture(page, CONVERSION_FIXTURE)
  const conversion = new TagConversionPage(page)

  // When the user reviews the tags and keeps the vitamin E tag's name
  await conversion.navigateTo()
  await expect(conversion.section()).toContainText('2 tags match a nutrient.')
  await conversion.reviewTags()
  await expect(
    conversion.actionSelect('Whole-Food Plant Carbohydrates'),
  ).toHaveText('Keep as a tag')
  await conversion.keepMyName('Tocopherols (Vitamin E)')
  await conversion.openPreview()

  // Then the preview shows what each tag becomes, and nothing is written yet
  await expect(conversion.previewRow(TAG_E)).toContainText('Vitamin E')
  await expect(conversion.previewRow(TAG_POLY)).toContainText('Polyphenols')
  const before = await conversionState(page, request, baseURL)
  expect(before.tagIds).toEqual([TAG_POLY, TAG_E, TAG_KEPT].sort())
  expect(before.itemNutrients).toEqual([])

  // When the user confirms
  await conversion.confirm()

  // Then the backend holds the nutrients, the kept tag and the kept name
  await expect
    .poll(() => conversionState(page, request, baseURL))
    .toEqual({
      tagIds: [TAG_KEPT],
      itemNutrients: [
        [ALMONDS, 'b:vitamin-e', 'contains'],
        [TEA, 'b:polyphenols', 'contains'],
      ].sort((a, b) => a.join().localeCompare(b.join())),
      // The tag has only an EN name: the built-in TW name stays (owner
      // answer on PR #706)
      vitaminE: ['Tocopherols (Vitamin E)', '維生素E', 'household'],
    })

  // And a second run finds only the kept tag
  await expect(conversion.section()).toContainText('No tag matches a nutrient')
})
