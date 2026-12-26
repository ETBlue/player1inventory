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
