import { expect, type Page, test } from '@playwright/test'
import { CLOUD_WEB_URL, E2E_USER_ID } from '../constants'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows } from '../helpers/locationSeed'
import {
  byName,
  readLocations,
  readStocksForItem,
} from '../helpers/stockReadback'
import { makeGql } from '../utils/cloud'

// "Add from template", catalog templates plan PR T2 (design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// sections 6.4, 7.2, 7.3).
//
// RUNS IN BOTH PROJECTS. In cloud the add goes through the bulk imports and
// `updateVendor`, so this is the spec that runs them against real SQL with
// client-made ids.
//
// Every write is read back from the BACKEND (IndexedDB in local, GraphQL in
// cloud). What lets each test fail:
// - Test 1: the household's "PX Mart" has NO links before, so only the
//   link path for an existing store (owner request 2026-12-12) gives it
//   some. The household tag "‼️Grains" only matches the template's
//   "Grains" through `templateMatchKey` (the leading emoji): a plain match
//   would make a second Grains tag. Milk is in the household, so a page
//   that let it be picked again, or a second run, would make a second Milk.
// - Test 2: the item is new, so it has no stock row anywhere before; the
//   box writes one at My Home, with nothing on hand.

const HOME = 'HOME'
const PX = 'vendor-px'
const GRAINS = 'tag-grains'
const MILK = 'item-milk'

const FIXTURE: Fixture = {
  locations: [{ key: HOME, name: 'My Home', isDefault: true }],
  vendors: [{ id: PX, name: 'PX Mart' }],
  tagTypes: [{ id: 'tagtype-usage', name: 'Usage', color: 'green' }],
  tags: [{ id: GRAINS, name: '‼️Grains', typeId: 'tagtype-usage' }],
  items: [{ id: MILK, name: 'Milk' }],
  stocks: [{ itemId: MILK, location: HOME }],
  shelves: [],
  recipes: [],
}

type ItemRow = {
  id: string
  name: string
  tagIds: string[]
  vendorIds?: string[] | null
}
type VendorRow = { id: string; name: string; links?: { url: string }[] | null }
type TagRow = { id: string; name: string }

const isCloud = (baseURL: string | undefined) => baseURL === CLOUD_WEB_URL

async function readBack(
  page: Page,
  request: Parameters<typeof makeGql>[0],
  baseURL: string | undefined,
): Promise<{ items: ItemRow[]; vendors: VendorRow[]; tags: TagRow[] }> {
  if (isCloud(baseURL)) {
    return makeGql(request)<{
      items: ItemRow[]
      vendors: VendorRow[]
      tags: TagRow[]
    }>(
      `query {
        items { id name tagIds vendorIds }
        vendors { id name links { url } }
        tags { id name }
      }`,
    )
  }
  return {
    items: (await readRows(page, 'items')) as unknown as ItemRow[],
    vendors: (await readRows(page, 'vendors')) as unknown as VendorRow[],
    tags: (await readRows(page, 'tags')) as unknown as TagRow[],
  }
}

/** IMPORT rows of the cloud activity log (the cost of one "Add") */
async function importRows(request: Parameters<typeof makeGql>[0]) {
  const { householdActivity } = await makeGql(request)<{
    householdActivity: { action: string }[]
  }>('query { householdActivity(first: 50) { action } }')
  return householdActivity.filter((row) => row.action === 'IMPORT').length
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (isCloud(baseURL)) await cleanupCloudData(request, [E2E_USER_ID])
})

test.afterEach(async ({ page, baseURL }) => {
  if (isCloud(baseURL)) return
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

async function seed(
  page: Page,
  request: Parameters<typeof seedCloudFixture>[0],
  baseURL: string | undefined,
) {
  if (isCloud(baseURL)) await seedCloudFixture(request, FIXTURE)
  else await seedLocalFixture(page, FIXTURE)
}

async function pickItem(page: Page, name: string) {
  // TemplateOverview rows (components/onboarding/TemplateOverview)
  await page.getByRole('button', { name: /^\d+ items/i }).click()
  // TemplateItemRow: aria-label "Add <name>"
  await page.getByRole('checkbox', { name: `Add ${name}`, exact: true }).click()
  await page
    .locator('#main-content')
    .getByRole('button', { name: 'Back', exact: true })
    .click()
}

test('user can give an existing store the template links and add an item, with no duplicates', async ({
  page,
  request,
  baseURL,
}) => {
  // Given PX Mart with no links, the tag "‼️Grains", and Milk
  await seed(page, request, baseURL)
  const before = await readBack(page, request, baseURL)
  expect(before.vendors.find((v) => v.id === PX)?.links ?? []).toEqual([])
  const importsBefore = isCloud(baseURL) ? await importRows(request) : 0

  await page.goto('/settings/household/template')

  // The stock box is off by default
  await expect(
    page.getByRole('checkbox', { name: /Also stock them at My Home/ }),
  ).not.toBeChecked()

  // PX Mart starts ticked, and shows its template links
  await page.getByRole('button', { name: /^\d+ vendors/i }).click()
  await expect(
    page.getByRole('checkbox', { name: 'Remove PX Mart' }),
  ).toBeChecked()
  await page
    .locator('#main-content')
    .getByRole('button', { name: 'Back', exact: true })
    .click()

  // Milk is "Already added"; pick Rice
  await page.getByRole('button', { name: /^\d+ items/i }).click()
  await expect(
    page.getByRole('checkbox', { name: 'Add Milk', exact: true }),
  ).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Add Rice', exact: true }).click()
  await page
    .locator('#main-content')
    .getByRole('button', { name: 'Back', exact: true })
    .click()

  // The preview: 1 new item, PX Mart gets the template links, no stock,
  // Grains is a tag the household has
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByText('1 new item', { exact: true })).toBeVisible()
  await expect(
    page.getByTestId('preview-vendor-links').getByText('PX Mart'),
  ).toBeVisible()
  await expect(page.getByText(/No item will be stocked/)).toBeVisible()

  // When the user presses Add
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Added from the template' }),
  ).toBeVisible()

  // Then the backend holds it
  await expect
    .poll(async () => {
      const after = await readBack(page, request, baseURL)
      return after.vendors.find((v) => v.id === PX)?.links?.map((l) => l.url)
    })
    .toContain('https://www.pxmart.com.tw')
  const after = await readBack(page, request, baseURL)
  const rice = after.items.filter((item) => item.name === 'Rice')
  expect(rice).toHaveLength(1)
  // The emoji tag was used, not copied
  expect(rice[0]?.tagIds).toContain(GRAINS)
  expect(after.tags.filter((tag) => tag.name === 'Grains')).toHaveLength(0)
  // Rice is linked to the household's PX Mart, and no store was made twice
  expect(rice[0]?.vendorIds ?? []).toContain(PX)
  expect(after.vendors).toHaveLength(1)
  expect(after.items.filter((item) => item.name === 'Milk')).toHaveLength(1)
  // Catalog only: Rice has no stock row
  const riceId = rice[0]?.id ?? ''
  expect(await readStocksForItem(page, request, baseURL, riceId)).toEqual([])

  if (isCloud(baseURL)) {
    // The cost of one Add in the activity log. Measured in the T2 gate: 0.
    // The bulk imports record no activity row themselves (the backup import
    // calls `recordImport` for that), and `updateVendor` records none.
    // Design 7.3 expected one IMPORT row per import; it fails above 5
    const added = (await importRows(request)) - importsBefore
    console.log(`catalog-templates: IMPORT rows for one Add = ${added}`)
    expect(added).toBeLessThanOrEqual(5)
  }

  // When the user opens the page again, Rice is "Already added" too
  await page.goto('/settings/household/template')
  await page.getByRole('button', { name: /^\d+ items/i }).click()
  await expect(
    page.getByRole('checkbox', { name: 'Add Rice', exact: true }),
  ).toBeDisabled()
})

test('user can stock the new items at the active location with the box on', async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  const home = byName(await readLocations(page, request, baseURL))['My Home']
  await page.goto('/settings/household/template')
  await pickItem(page, 'Eggs')

  // When the user turns the box on and adds
  await page
    .getByRole('checkbox', { name: /Also stock them at My Home/ })
    .click()
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(
    page.getByText('1 item will be stocked at My Home, with nothing on hand.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Added from the template' }),
  ).toBeVisible()

  // Then Eggs has one stock row, at My Home, with nothing on hand
  const eggs = (await readBack(page, request, baseURL)).items.find(
    (item) => item.name === 'Eggs',
  )
  expect(eggs).toBeDefined()
  await expect
    .poll(async () =>
      (await readStocksForItem(page, request, baseURL, eggs?.id ?? '')).map(
        (row) => [row.locationId, row.packedQuantity, row.unpackedQuantity],
      ),
    )
    .toEqual([[home, 0, 0]])
})

// The Nutrients step (plan PR N3b, task N3.3, design 10.3.5): nothing is
// accepted by default, and Add writes only the decided rows, in one call.
test('user can accept one nutrient suggestion for a picked item; Add links only that one', async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  await page.goto('/settings/household/template')

  // Given brown rice is picked
  await pickItem(page, 'Brown Rice')

  // When the user opens the Nutrients step and accepts fibre only
  await page.getByRole('button', { name: /nutrient suggestions/i }).click()
  const rice = page.getByRole('region', { name: 'Brown Rice' })
  await rice.getByRole('button', { name: 'Accept Dietary fibre' }).click()
  await expect(
    rice.getByRole('button', { name: 'Accept Dietary fibre' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page
    .locator('#main-content')
    .getByRole('button', { name: 'Back', exact: true })
    .click()

  // And adds
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(
    page.getByText('Nutrients: 1 accepted, 0 declined.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Added from the template' }),
  ).toBeVisible()

  // Then the new brown rice has fibre, and nothing else
  await expect
    .poll(async () => {
      const after = await readBack(page, request, baseURL)
      const id = after.items.find((item) => item.name === 'Brown Rice')?.id
      if (!id) return 'no item'
      if (isCloud(baseURL)) {
        const { items } = await makeGql(request)<{
          items: {
            id: string
            nutrients: { nutrientRef: string; level: string }[]
          }[]
        }>('query { items { id nutrients { nutrientRef level } } }')
        return items
          .find((item) => item.id === id)
          ?.nutrients.map((n) => `${n.nutrientRef} ${n.level}`)
      }
      return (await readRows(page, 'itemNutrients'))
        .filter((row) => row.itemId === id)
        .map((row) => `${row.nutrientRef} ${row.level}`)
    })
    .toEqual(['b:dietary-fibre contains'])
})
