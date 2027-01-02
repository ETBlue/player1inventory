import {
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import {
  createCloudUser,
  createInvite,
  joinHousehold,
} from '../helpers/cloudUsers'
import {
  connects,
  HOUSEHOLD_EVENT_KEY,
  routeLiveSocket,
  warmUpLiveSocket,
} from '../helpers/liveSocket'
import { newUserContext } from '../helpers/userContext'
import { LocationsPage } from '../pages/settings/LocationsPage'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS (sub-locations plan PR W1b) ────────────────────────
//
// The cloud flows of the location tree, on real SQL:
//
// | # | Test | What must be true |
// |---|------|-------------------|
// | 1 | a move between trees (the Info form's Parent location and Save) | the confirm opens from Save and lists who loses access; Move moves; the person who lost access gets the live LOCATION event, leaves Go bag and sees one toast; axe scans of the open field and the confirm |
// | 2 | a bag's People | read only, from the top location, with a link to it; a viewer's Parent location field is off |
// | 3 | the Pantry total view (PR W2) | House shows the total of House and Go bag; OWNER's "House only" is OWNER's own choice: CLEO still sees the default total |
// | 4 | the `!` mark, live (PR W3) | OWNER's stock write in Go bag (Low stock on) gives House a `!` in CLEO's open tab, with no reload |
//
// ── THE FIXTURE ──────────────────────────────────────────────────────────────
//
// OWNER (household owner) makes House and Car, so OWNER organizes both, and
// Go bag inside House. CLEO (household member) is a viewer of House, so
// CLEO sees Go bag, and has no role on Car. A move of Go bag into Car takes
// CLEO's access away.

const OWNER = `${E2E_SECOND_USER_ID}-tree-owner`
const CLEO = `${E2E_SECOND_USER_ID}-tree-cleo`
const NAMES = { [OWNER]: 'Olga Owner', [CLEO]: 'Cleo Viewer' } as const

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }

const LOCATIONS = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!, $parentId: ID) {
  createLocation(name: $name, parentId: $parentId) { id }
}`
const SET_LOCATION_ROLE = `mutation ($locationId: ID!, $userId: ID!, $role: LocationRole!) {
  setLocationRole(locationId: $locationId, userId: $userId, role: $role) { userId role }
}`
const LOCATION_ROWS = `query { householdLocations { id parentId topLocationId } }`
const CREATE_TAG_TYPE = `mutation ($name: String!, $color: String!) {
  createTagType(name: $name, color: $color) { id }
}`

const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`

const UPDATE_LOCATION = `mutation ($id: ID!, $input: UpdateLocationInput!) {
  updateLocation(id: $id, input: $input) { id }
}`

type Seed = { owner: Gql; house: string; car: string; bag: string }

async function seedHousehold(request: APIRequestContext): Promise<Seed> {
  for (const [id, name] of Object.entries(NAMES))
    await createCloudUser(request, id, name)
  const owner = makeGql(request, OWNER)
  // OWNER's first request makes the household and "Home"
  await owner<{ locations: Row[] }>(LOCATIONS)
  const create = async (name: string, parentId?: string) =>
    (
      await owner<{ createLocation: Row }>(CREATE_LOCATION, {
        name,
        ...(parentId ? { parentId } : {}),
      })
    ).createLocation.id
  const house = await create('House')
  const car = await create('Car')
  const bag = await create('Go bag', house)
  await joinHousehold(
    request,
    CLEO,
    await createInvite(request, OWNER, 'member', []),
  )
  await owner(SET_LOCATION_ROLE, {
    locationId: house,
    userId: CLEO,
    role: 'viewer',
  })
  return { owner, house, car, bag }
}

const contexts: BrowserContext[] = []

async function openAs(
  browser: Browser,
  userId: string,
  extra: { name: string; value: string }[] = [],
): Promise<Page> {
  const context = await newUserContext(browser, userId, extra)
  contexts.push(context)
  return context.newPage()
}

/** The location switcher in the sidebar ("Switch location (current: …)"). */
function switcher(page: Page) {
  return page
    .getByRole('navigation', { name: 'Sidebar navigation' })
    .getByRole('button', { name: /^Switch location/ })
}

test.beforeEach(async ({ request, baseURL }) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'cloud mode only')
  await cleanupCloudData(request, [CLEO, OWNER, E2E_USER_ID])
})

test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close()
})

test('user who moves a bag to another tree confirms who loses access, and that person is moved off it', async ({
  browser,
  request,
}) => {
  test.setTimeout(90_000)
  // Given CLEO looks at Go bag in another browser, with a working socket
  const seed = await seedHousehold(request)
  const cleoPage = await openAs(browser, CLEO, [
    { name: 'active-location-id:cloud', value: seed.bag },
  ])
  const cleoSocket = await routeLiveSocket(cleoPage)
  await cleoPage.goto('/')
  await expect(switcher(cleoPage)).toContainText('Go bag')
  await expect.poll(() => connects(cleoPage), { timeout: 15_000 }).toBe(1)
  await warmUpLiveSocket(cleoSocket, {
    key: HOUSEHOLD_EVENT_KEY,
    change: (attempt) =>
      seed.owner(CREATE_TAG_TYPE, {
        name: `Tree Warm-up ${attempt}`,
        color: 'blue',
      }),
  })

  // When OWNER opens Go bag's page, picks Car as the parent, and presses
  // Save
  const page = await openAs(browser, OWNER)
  await page.goto(`/settings/household/locations/${seed.bag}`)
  const locations = new LocationsPage(page)
  await expect(locations.parentField()).toHaveText('House')
  // The open field passes axe (scanned alone, light mode)
  await locations.parentField().click()
  await expect(page.getByRole('option', { name: /^Car/ })).toBeVisible()
  await injectAxe(page)
  await checkA11y(page, '[role="listbox"]', AXE_OPTIONS)
  await page.keyboard.press('Escape')
  await locations.pickParentAndSave('Car')

  // Then the confirm lists CLEO under "Lose access to Go bag"
  const confirm = page.getByRole('dialog', { name: 'Move Go bag into Car?' })
  await expect(confirm).toBeVisible()
  await expect(
    confirm
      .getByRole('heading', { name: 'Lose access to Go bag' })
      .locator('xpath=..'),
  ).toContainText(NAMES[CLEO])
  // And the confirm passes axe (scanned alone, light mode)
  await checkDialogA11y(page, '[role="dialog"]')

  // When OWNER presses Move
  await confirm.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(confirm).toHaveCount(0)
  await expect(locations.parentField()).toHaveText('Car')

  // Then the server has Go bag in Car's tree
  await expect
    .poll(async () => {
      const { householdLocations } = await seed.owner<{
        householdLocations: {
          id: string
          parentId: string | null
          topLocationId: string
        }[]
      }>(LOCATION_ROWS)
      return householdLocations.find((l) => l.id === seed.bag)?.topLocationId
    })
    .toBe(seed.car)

  // And CLEO's tab moved off Go bag by itself, with one toast
  await expect(
    cleoPage.getByText('You no longer have access to Go bag.', { exact: true }),
  ).toBeVisible()
  await expect(switcher(cleoPage)).not.toContainText('Go bag')
})

test("user sees a bag's people read only, from its top location", async ({
  browser,
  request,
}) => {
  const seed = await seedHousehold(request)
  const page = await openAs(browser, CLEO)
  await page.goto(`/settings/household/locations/${seed.bag}`)
  const main = page.getByRole('main')

  // The people of House are listed, read only
  await expect(main.getByText(NAMES[OWNER], { exact: true })).toBeVisible()
  await expect(main).toContainText('People come from House.')
  await expect(main.getByRole('link', { name: 'Open House' })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Add person' })).toHaveCount(0)
  await expect(main.getByRole('button', { name: /^Leave/ })).toHaveCount(0)
  // A viewer sees the parent field, turned off
  await expect(new LocationsPage(page).parentField()).toBeDisabled()
  await expect(new LocationsPage(page).parentField()).toHaveText('House')
})

test('user sees the total of House and Go bag, and "House only" is their own choice', async ({
  browser,
  request,
}) => {
  // Given Water at House (1 of 2) and in Go bag (3 of 2)
  const seed = await seedHousehold(request)
  const { createItem } = await seed.owner<{ createItem: Row }>(CREATE_ITEM, {
    input: { name: 'Water', packageUnit: 'bottle' },
  })
  for (const [locationId, packedQuantity] of [
    [seed.house, 1],
    [seed.bag, 3],
  ] as const) {
    await seed.owner(UPSERT_STOCK, {
      itemId: createItem.id,
      locationId,
      input: { targetQuantity: 2, refillThreshold: 1, packedQuantity },
    })
  }
  const atHouse = [
    { name: 'active-location-id:cloud', value: seed.house },
    { name: 'pantryViewPreference', value: 'list' },
  ]

  // When OWNER opens the Pantry of House
  const ownerPage = await openAs(browser, OWNER, atHouse)
  await ownerPage.goto('/')
  const ownerMain = ownerPage.getByRole('main')

  // Then Water shows the total of House and Go bag
  await expect(
    ownerMain.getByRole('link', { name: /^Water 4 \/ 4 bottle/ }),
  ).toBeVisible()

  // When OWNER turns "Include sub-locations" off (aria-label
  // "Sub-locations", components/location/SubLocationViewMenu; the menu stays
  // open after the switch, so Escape closes it)
  await ownerMain.getByRole('button', { name: 'Sub-locations' }).click()
  await ownerPage
    .getByRole('menuitemcheckbox', { name: 'Include sub-locations' })
    .click()
  await ownerPage.keyboard.press('Escape')
  await expect(
    ownerMain.getByRole('link', { name: /^Water 1 \/ 2 bottle/ }),
  ).toBeVisible()

  // Then the choice is kept for OWNER after a reload
  await ownerPage.reload()
  await expect(
    ownerMain.getByRole('link', { name: /^Water 1 \/ 2 bottle/ }),
  ).toBeVisible()

  // And CLEO, a viewer of House, still sees the default: the total
  const cleoPage = await openAs(browser, CLEO, atHouse)
  await cleoPage.goto('/')
  await expect(
    cleoPage
      .getByRole('main')
      .getByRole('link', { name: /^Water 4 \/ 4 bottle/ }),
  ).toBeVisible()
})

test("user sees a parent's ! appear by itself when someone else's stock write in its bag makes an item low", async ({
  browser,
  request,
}) => {
  test.setTimeout(90_000)
  // Given Water in Go bag (3 of 2, not low), "Low stock" on for Go bag, and
  // CLEO looking at House's Pantry with a working socket
  const seed = await seedHousehold(request)
  const { createItem } = await seed.owner<{ createItem: Row }>(CREATE_ITEM, {
    input: { name: 'Water', packageUnit: 'bottle' },
  })
  const stockInBag = (packedQuantity: number) =>
    seed.owner(UPSERT_STOCK, {
      itemId: createItem.id,
      locationId: seed.bag,
      input: { targetQuantity: 2, refillThreshold: 1, packedQuantity },
    })
  await stockInBag(3)
  await seed.owner(UPDATE_LOCATION, {
    id: seed.bag,
    input: { warnLowStock: true },
  })
  const cleoPage = await openAs(browser, CLEO, [
    { name: 'active-location-id:cloud', value: seed.house },
  ])
  const cleoSocket = await routeLiveSocket(cleoPage)
  await cleoPage.goto('/')
  await expect(switcher(cleoPage)).toContainText('House')
  await expect.poll(() => connects(cleoPage), { timeout: 15_000 }).toBe(1)
  await warmUpLiveSocket(cleoSocket, {
    key: HOUSEHOLD_EVENT_KEY,
    change: (attempt) =>
      seed.owner(CREATE_TAG_TYPE, {
        name: `Warning Warm-up ${attempt}`,
        color: 'blue',
      }),
  })
  const locations = new LocationsPage(cleoPage)
  // Nothing is low yet: no mark
  await expect(locations.warningMark(switcher(cleoPage))).toHaveCount(0)

  // When OWNER sets Water in Go bag to 0 in another browser (through the
  // API, so CLEO's tab does not navigate)
  await stockInBag(0)

  // Then CLEO's switcher shows the mark on House by itself, with its name
  await expect(
    locations.warningMark(switcher(cleoPage), 'Needs attention: 1 low'),
  ).toBeVisible({ timeout: 15_000 })
  // And House's row in the menu has it too
  await switcher(cleoPage).click()
  await expect(
    locations.warningMark(
      cleoPage.getByRole('menu').getByRole('menuitem', { name: /^House/ }),
      'Needs attention: 1 low',
    ),
  ).toBeVisible()
})
