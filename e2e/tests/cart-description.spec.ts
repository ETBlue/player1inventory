import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture } from '../helpers/fixture'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows, seedRows } from '../helpers/locationSeed'
import { newUserContext } from '../helpers/userContext'
import { LinksField } from '../pages/LinksField'
import { NotesPanel } from '../pages/NotesPanel'
import { makeGql } from '../utils/cloud'

// The description and links of a cart (one vendor at one location), cart
// description plan PR 3, task 3.5 (design
// docs/global/notes/2026-12-14-cart-description-design.md, 6.3 and 8).
// Runs in `local` and `cloud`; the viewer test is cloud only.
//
// | Test | What it proves |
// |---|---|
// | 1 | a description and a Custom link "Map", written on the vendor Notes tab, show in the cart's notes panel on Shopping |
// | 1b | vendor links plan V2a: a pasted Google Maps address picks the Map kind; it is stored as `map` and the cart notes show "Map", not the address |
// | 2 | checkout does not show the description in its confirm, and does not clear it |
// | 3 | two locations: the Notes tab shows both notes, one line, then both descriptions; each cart page shows its own location's text |
// | 4 | cloud: a location viewer who is a plain household member reads it and has no Edit or Add |
// | 5, 6 | axe, light and dark, 390 x 844: the Notes tab with the open editor |
//
// Every description is read back from the BACKEND (IndexedDB or GraphQL).

const COSTCO = 'aaaaaaaa-0000-0000-0000-0000000ca47d'
const MILK = 'bbbbbbbb-0000-0000-0000-0000000ca47d'

const FIXTURE: Fixture = {
  locations: [
    { key: 'HOME', name: 'My Home', isDefault: true },
    { key: 'CABIN', name: 'Cabin' },
  ],
  vendors: [{ id: COSTCO, name: 'Costco' }],
  items: [{ id: MILK, name: 'Cart Milk', vendorIds: [COSTCO] }],
  // Stocked at BOTH locations, so both cart pages list the item
  stocks: [
    {
      itemId: MILK,
      location: 'HOME',
      packedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
    },
    {
      itemId: MILK,
      location: 'CABIN',
      packedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
    },
  ],
  shelves: [],
  recipes: [],
}

const HOME_TEXT = 'Home branch, 1 Main Street'
const CABIN_TEXT = 'Cabin branch, 9 Lake Road'
const MAP_URL = 'https://example.com/map'
const GOOGLE_MAPS_URL = 'https://maps.app.goo.gl/AbC123xyz'

const CARTS_QUERY = `query {
  allCarts { id description links { url kind title } }
}`
const SET_CART_DESCRIPTION = `mutation ($locationId: ID!, $vendorId: ID!, $description: String) {
  setCartDescription(locationId: $locationId, vendorId: $vendorId, description: $description) { id }
}`

type StoredCart = {
  description: string | null
  links: { url: string; kind: string | null; title: string | null }[]
}

/** The stored description and links of the Costco cart at `locationId`. */
async function readCart(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  locationId: string,
): Promise<StoredCart | null> {
  const cartId = `${locationId}:${COSTCO}`
  if (baseURL === CLOUD_WEB_URL) {
    const { allCarts } = await makeGql(request)<{
      allCarts: {
        id: string
        description: string | null
        links: { url: string; kind?: string | null; title?: string | null }[]
      }[]
    }>(CARTS_QUERY)
    const cart = allCarts.find((c) => c.id === cartId)
    if (!cart) return null
    return {
      description: cart.description,
      links: cart.links.map((l) => ({
        url: l.url,
        kind: l.kind ?? null,
        title: l.title ?? null,
      })),
    }
  }
  const cart = (await readRows(page, 'shoppingCarts')).find(
    (c) => c.id === cartId,
  ) as
    | {
        description?: string
        links?: { url: string; kind?: string; title?: string }[]
      }
    | undefined
  if (!cart) return null
  return {
    description: cart.description ?? null,
    links: (cart.links ?? []).map((l) => ({
      url: l.url,
      kind: l.kind ?? null,
      title: l.title ?? null,
    })),
  }
}

/** Write a description straight to the backend (a seed, not the UI). */
async function seedDescription(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  locationId: string,
  description: string,
  asUser?: string,
) {
  if (baseURL === CLOUD_WEB_URL) {
    await makeGql(request, asUser)(SET_CART_DESCRIPTION, {
      locationId,
      vendorId: COSTCO,
      description,
    })
    return
  }
  // The app database exists after the first load (`seedLocalFixture` did it)
  await seedRows(page, 'shoppingCarts', [
    { id: `${locationId}:${COSTCO}`, description },
  ])
}

async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  return baseURL === CLOUD_WEB_URL
    ? seedCloudFixture(request, FIXTURE)
    : seedLocalFixture(page, FIXTURE)
}

/** The Notes tab's content: the page `<main>`. */
function tabContent(page: Page): Locator {
  return page.getByRole('main')
}

/** The editor form of one cart on the vendor Notes tab. */
function editor(page: Page, location: string): Locator {
  return page.getByRole('form', {
    name: `About Costco at ${location}`,
  })
}

/** Make `locationId` the active location of the next page load. */
async function setActiveLocation(
  page: Page,
  baseURL: string | undefined,
  locationId: string,
) {
  const key = `active-location-id:${baseURL === CLOUD_WEB_URL ? 'cloud' : 'local'}`
  await page.evaluate(
    ([k, v]) => localStorage.setItem(k as string, v as string),
    [key, locationId],
  )
}

/** A whole-page axe scan, after the save toast has gone. */
async function scanPage(page: Page) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, {
    timeout: 10_000,
  })
  await injectAxe(page)
  await checkA11y(page, undefined, {
    ...AXE_OPTIONS,
    detailedReport: true,
    detailedReportOptions: { html: true },
  })
}

const MEMBER = `${E2E_SECOND_USER_ID}-cartdesc`

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    await cleanupCloudData(request, [E2E_USER_ID, MEMBER])
  }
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

test('user can write a description and a Map link on the vendor Notes tab and see both in the cart notes', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  const links = new LinksField(page)

  // Given the vendor Notes tab
  await page.goto(`/settings/household/vendors/${COSTCO}/notes`)
  const add = page.getByRole('button', {
    name: 'Add a description of Costco at My Home',
  })
  await expect(add).toBeVisible()

  // When the user writes a description and a Custom link titled "Map"
  await add.click()
  const form = editor(page, 'My Home')
  await form.getByRole('textbox', { name: 'Description' }).fill(HOME_TEXT)
  await page.getByRole('button', { name: 'Add link' }).click()
  await links.setCustomTitle(1, 'Map')
  await links.getLinkInput(1).fill(MAP_URL)
  await form.getByRole('button', { name: /^Save/ }).click()
  await expect(form).toBeHidden()

  // Then both are stored for My Home, and Cabin has none
  await expect
    .poll(() => readCart(page, request, baseURL, ids.HOME))
    .toEqual({
      description: HOME_TEXT,
      links: [{ url: MAP_URL, kind: 'website', title: 'Map' }],
    })
  expect(await readCart(page, request, baseURL, ids.CABIN)).toBeNull()

  // And both show in the notes panel of the cart page
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Cart Milk').first()).toBeVisible()
  const panel = await notes.open()
  const about = notes.about(panel, 'Costco at My Home')
  await expect(about.getByText(HOME_TEXT)).toBeVisible()
  // The title is the link; the address is not shown as text (owner review
  // of #664, round 2), and the host shows under it
  await expect(
    about.getByRole('link', { name: 'Map (opens in a new tab)', exact: true }),
  ).toHaveAttribute('href', MAP_URL)
  await expect(about.getByText('example.com', { exact: true })).toBeVisible()
})

test('user can paste a Google Maps address for a cart and the link becomes a Map link', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  const links = new LinksField(page)

  // Given the vendor Notes tab, with the cart editor open and a new link row
  await page.goto(`/settings/household/vendors/${COSTCO}/notes`)
  const add = page.getByRole('button', {
    name: 'Add a description of Costco at My Home',
  })
  await expect(add).toBeVisible()
  await add.click()
  const form = editor(page, 'My Home')
  await page.getByRole('button', { name: 'Add link' }).click()
  await expect(links.getKindSelect(1)).toHaveText('Website')

  // When the user pastes a Google Maps address
  await links.getLinkInput(1).fill(GOOGLE_MAPS_URL)

  // Then the form picks Map, and Save stores the kind `map`
  await expect(links.getKindSelect(1)).toHaveText('Map')
  await form.getByRole('button', { name: /^Save/ }).click()
  await expect(form).toBeHidden()
  await expect
    .poll(() => readCart(page, request, baseURL, ids.HOME))
    .toEqual({
      description: null,
      links: [{ url: GOOGLE_MAPS_URL, kind: 'map', title: null }],
    })

  // And the cart notes show the link as "Map", not its address
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Cart Milk').first()).toBeVisible()
  const panel = await notes.open()
  const about = notes.about(panel, 'Costco at My Home')
  await expect(
    about.getByRole('link', { name: 'Map (opens in a new tab)', exact: true }),
  ).toHaveAttribute('href', GOOGLE_MAPS_URL)
  await expect(about.getByText(GOOGLE_MAPS_URL)).toHaveCount(0)
})

test('user keeps the cart description at checkout and does not see it in the confirm', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  await seedDescription(page, request, baseURL, ids.HOME, HOME_TEXT)

  // Given a cart with a note and a description, and one item in it
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Cart Milk').first()).toBeVisible()
  const panel = await notes.open()
  await expect(
    notes.about(panel, 'Costco at My Home').getByText(HOME_TEXT),
  ).toBeVisible()
  await notes.write(panel, 'Note for Costco at My Home', 'Big bags')
  await notes.close(panel)
  await page.getByLabel('Add Cart Milk').click()
  await expect(page.getByLabel('Remove Cart Milk')).toBeVisible()

  // When the user opens the checkout confirm
  await page.getByRole('button', { name: 'Done' }).click()
  const dialog = page.getByRole('alertdialog')

  // Then the confirm shows the note (so it has loaded), not the description
  await expect(dialog.getByText('Big bags')).toBeVisible()
  await expect(dialog.getByText(HOME_TEXT)).toHaveCount(0)

  // When the user confirms
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(/\/shopping\?/)

  // Then the description is still stored
  await expect
    .poll(() => readCart(page, request, baseURL, ids.HOME))
    .toMatchObject({ description: HOME_TEXT })
})

test('user sees each location its own description on the Notes tab and on the cart page', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  await seedDescription(page, request, baseURL, ids.HOME, HOME_TEXT)
  await seedDescription(page, request, baseURL, ids.CABIN, CABIN_TEXT)

  // Given the vendor Notes tab, which lists both locations
  await page.goto(`/settings/household/vendors/${COSTCO}/notes`)
  const main = tabContent(page)
  const homeAbout = notes.about(main, 'Costco at My Home')
  const cabinAbout = notes.about(main, 'Costco at Cabin')

  // Then each block shows its own text and not the other one
  await expect(homeAbout.getByText(HOME_TEXT)).toBeVisible()
  await expect(homeAbout.getByText(CABIN_TEXT)).toHaveCount(0)
  await expect(cabinAbout.getByText(CABIN_TEXT)).toBeVisible()
  await expect(cabinAbout.getByText(HOME_TEXT)).toHaveCount(0)
  // And the notes of all locations come first, then the descriptions
  await expect
    .poll(() => notes.order(main))
    .toEqual([
      'Note for Costco at My Home',
      'Note for Costco at Cabin',
      '---',
      'About Costco at My Home',
      'About Costco at Cabin',
    ])

  // And the cart page of My Home (the active location) shows its text only
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Cart Milk').first()).toBeVisible()
  let panel = await notes.open()
  await expect(panel.getByText(HOME_TEXT)).toBeVisible()
  await expect(panel.getByText(CABIN_TEXT)).toHaveCount(0)

  // When Cabin is the active location, its cart page shows its text only
  await setActiveLocation(page, baseURL, ids.CABIN)
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Cart Milk').first()).toBeVisible()
  panel = await notes.open()
  await expect(
    notes.about(panel, 'Costco at Cabin').getByText(CABIN_TEXT),
  ).toBeVisible()
  await expect(panel.getByText(HOME_TEXT)).toHaveCount(0)
})

test('user sees a description as a location viewer, with no Edit and no Add', async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'roles: cloud only')
  test.setTimeout(60_000)
  const ids = await seed(page, request, baseURL)
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: ids.HOME, role: 'viewer' }],
  })
  await seedDescription(page, request, baseURL, ids.HOME, HOME_TEXT)

  const context = await newUserContext(browser, MEMBER)
  try {
    const memberPage = await context.newPage()
    const notes = new NotesPanel(memberPage)

    // The cart page panel shows the text
    await memberPage.goto(`/shopping/${COSTCO}`)
    await expect(memberPage.getByText('Cart Milk').first()).toBeVisible()
    const panel = await notes.open()
    await expect(
      notes.about(panel, 'Costco at My Home').getByText(HOME_TEXT),
    ).toBeVisible()
    await expect(
      panel.getByRole('button', { name: /description/i }),
    ).toHaveCount(0)

    // The vendor Notes tab shows the text, after it is visible: no Edit, no Add
    await memberPage.goto(`/settings/household/vendors/${COSTCO}/notes`)
    const main = tabContent(memberPage)
    await expect(
      notes.about(main, 'Costco at My Home').getByText(HOME_TEXT),
    ).toBeVisible()
    await expect(
      main.getByRole('button', { name: /description of Costco/i }),
    ).toHaveCount(0)
    await expect(
      main.getByRole('button', { name: /Add a description/i }),
    ).toHaveCount(0)
  } finally {
    await context.close()
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`user can use the vendor Notes tab with the cart description editor without accessibility violations (${theme})`, async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 390, height: 844 })
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await seed(page, request, baseURL)

    // Given the Notes tab with the editor open and one link row
    await page.goto(`/settings/household/vendors/${COSTCO}/notes`)
    const add = page.getByRole('button', {
      name: 'Add a description of Costco at My Home',
    })
    await expect(add).toBeVisible()
    await add.click()
    const form = editor(page, 'My Home')
    await form.getByRole('textbox', { name: 'Description' }).fill(HOME_TEXT)
    await page.getByRole('button', { name: 'Add link' }).click()
    await expect(new LinksField(page).getLinkInput(1)).toBeVisible()
    // The scan is of the right theme: the app puts `dark` on <html> (useTheme.ts)
    const html = page.locator('html')
    if (theme === 'dark') await expect(html).toHaveClass(/(^|\s)dark(\s|$)/)
    else await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/)

    // Then axe finds no violation
    await scanPage(page)
  })
}
