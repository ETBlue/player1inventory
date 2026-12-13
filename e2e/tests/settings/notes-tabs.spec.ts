import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../../constants'
import { AXE_OPTIONS } from '../../helpers/axe'
import { seedCloudFixture } from '../../helpers/cloudSeed'
import { cleanupCloudData } from '../../helpers/cloudTeardown'
import { addHouseholdMember } from '../../helpers/cloudUsers'
import type { Fixture } from '../../helpers/fixture'
import {
  connects,
  operationResponse,
  routeLiveSocket,
  warmUpLiveSocket,
} from '../../helpers/liveSocket'
import { seedLocalFixture } from '../../helpers/localSeed'
import { readRows } from '../../helpers/locationSeed'
import { newUserContext } from '../../helpers/userContext'
import { NotesPanel } from '../../pages/NotesPanel'
import { makeGql } from '../../utils/cloud'

// The Notes tab of the vendor, recipe and shelf Settings pages (notes
// descriptions plan PR A, task A.5; design
// docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md, 4.1).
// Runs in `local` and `cloud`; the role and the live tests are cloud only.
//
// | Test | What it proves |
// |---|---|
// | 1 | a vendor note written on the vendor Notes tab shows in the cart page notes |
// | 2 | a recipe note written on the recipe Notes tab shows on the Cooking recipe card |
// | 3 | a shelf note written on the shelf Notes tab shows in the Pantry shelf view notes |
// | 4 | a filter shelf and a selection shelf both have the Notes tab |
// | 5 | cloud: the vendor's notes of two locations; Edit only where the person is a participant |
// | 6 | cloud: a note written on the cart page in another browser shows on the vendor Notes tab, live |
// | 7, 8 | axe, light and dark, 390 x 844: the three Notes tabs |
// | 9 | an unsaved draft asks before a tab click and the browser's Back drops it; nothing is written (gap G4) |
// | 10 | an unsaved draft makes the browser ask before the page closes (beforeunload, gap G4) |
//
// Every note is read back from the BACKEND (IndexedDB or GraphQL).

const COSTCO = 'aaaaaaaa-0000-0000-0000-0000000a7ab1'
const MILK = 'bbbbbbbb-0000-0000-0000-0000000a7ab1'
const RICE = 'bbbbbbbb-0000-0000-0000-0000000a7ab2'
const CURRY = 'dddddddd-0000-0000-0000-0000000a7ab1'
const TOP_SHELF = 'eeeeeeee-0000-0000-0000-0000000a7ab1'
const SNACKS = 'eeeeeeee-0000-0000-0000-0000000a7ab2'

const FIXTURE: Fixture = {
  locations: [
    { key: 'HOME', name: 'My Home', isDefault: true },
    { key: 'CABIN', name: 'Cabin' },
  ],
  vendors: [{ id: COSTCO, name: 'Costco' }],
  items: [
    { id: MILK, name: 'Tabs Milk', vendorIds: [COSTCO] },
    { id: RICE, name: 'Tabs Rice' },
  ],
  stocks: [
    {
      itemId: MILK,
      location: 'HOME',
      packedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
    },
    {
      itemId: RICE,
      location: 'HOME',
      packedQuantity: 1,
      targetQuantity: 2,
      refillThreshold: 1,
    },
  ],
  shelves: [
    {
      id: TOP_SHELF,
      name: 'Top Shelf',
      type: 'selection',
      order: 0,
      itemIds: [RICE],
    },
    {
      id: SNACKS,
      name: 'Snacks',
      type: 'filter',
      order: 1,
      itemIds: [],
      filterConfig: {},
    },
  ],
  recipes: [
    {
      id: CURRY,
      name: 'Tabs Curry',
      items: [{ itemId: RICE, defaultAmount: 1 }],
    },
  ],
}

const NOTES_QUERY = `query ($locationId: ID!) {
  locationNotes(locationId: $locationId) { kind targetId text }
}`
const SET_NOTE = `mutation ($locationId: ID!, $target: NoteTargetInput!, $text: String!, $baseUpdatedAt: String) {
  setLocationNote(locationId: $locationId, target: $target, text: $text, baseUpdatedAt: $baseUpdatedAt) { updatedAt }
}`

type StoredNote = { targetKey: string; text: string }

/** Every note at `locationId`, as `{ targetKey, text }`, from the backend. */
async function readNotes(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  locationId: string,
): Promise<StoredNote[]> {
  if (baseURL === CLOUD_WEB_URL) {
    const { locationNotes } = await makeGql(request)<{
      locationNotes: { kind: string; targetId: string | null; text: string }[]
    }>(NOTES_QUERY, { locationId })
    return locationNotes
      .map((n) => ({
        targetKey:
          n.kind === 'LOCATION'
            ? 'location'
            : `${n.kind.toLowerCase()}:${n.targetId ?? 'none'}`,
        text: n.text,
      }))
      .sort((a, b) => a.targetKey.localeCompare(b.targetKey))
  }
  const rows = await readRows(page, 'locationNotes')
  return rows
    .filter((r) => r.locationId === locationId)
    .map((r) => ({ targetKey: String(r.targetKey), text: String(r.text) }))
    .sort((a, b) => a.targetKey.localeCompare(b.targetKey))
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

/**
 * Write the note of one card on a Notes tab. The card must show its Add or
 * Edit button first: `NotesPanel.write` reads `isVisible()` once, and a tab
 * opened by URL is still loading the notes at that moment.
 */
async function writeOnTab(page: Page, heading: string, text: string) {
  const notes = new NotesPanel(page)
  const card = notes.card(tabContent(page), heading)
  await expect(
    card.getByRole('button', { name: /^(Add a note|Edit note)$/ }),
  ).toBeVisible()
  await notes.write(tabContent(page), heading, text)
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

const SECOND_USER = `${E2E_SECOND_USER_ID}-notestabs`

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    await cleanupCloudData(request, [E2E_USER_ID, SECOND_USER])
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

test('user can write a vendor note on the vendor Notes tab and see it in the cart page notes', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // Given the vendor page; the user opens its Notes tab
  await page.goto(`/settings/household/vendors/${COSTCO}`)
  await page
    .getByRole('navigation', { name: 'Vendor sections' })
    .getByRole('link', { name: 'Notes' })
    .click()
  await expect(page).toHaveURL(
    new RegExp(`/settings/household/vendors/${COSTCO}/notes$`),
  )

  // When the user writes the note of Cabin (not the active location)
  await writeOnTab(page, 'Note for Costco at Cabin', 'Buy coffee')

  // Then it is stored for Cabin, about Costco, and nowhere else
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.CABIN))
    .toEqual([{ targetKey: `vendor:${COSTCO}`, text: 'Buy coffee' }])
  expect(await readNotes(page, request, baseURL, ids.HOME)).toEqual([])

  // And the My Home note written there shows in the cart page notes
  await writeOnTab(page, 'Note for Costco at My Home', 'Big bags')
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Tabs Milk').first()).toBeVisible()
  const panel = await notes.open()
  await expect(
    notes.card(panel, 'Note for Costco at My Home').getByText('Big bags'),
  ).toBeVisible()
})

test('user can write a recipe note on the recipe Notes tab and see it on the Cooking recipe card', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  await page.goto(`/settings/household/recipes/${CURRY}/notes`)
  await writeOnTab(page, 'Note for Tabs Curry at My Home', 'Use the big pot')
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([{ targetKey: `recipe:${CURRY}`, text: 'Use the big pot' }])

  await page.goto('/cooking')
  const card = await notes.open(notes.recipeButton('Tabs Curry'))
  await expect(card.getByText('Use the big pot')).toBeVisible()
})

test('user can write a shelf note on the shelf Notes tab and see it in the Pantry shelf view notes', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  await page.goto(`/settings/household/shelves/${TOP_SHELF}/notes`)
  await writeOnTab(page, 'Note for Top Shelf at My Home', 'Keep the jam here')
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([{ targetKey: `shelf:${TOP_SHELF}`, text: 'Keep the jam here' }])

  await page.goto(`/?groupBy=shelf&id=${TOP_SHELF}`)
  await expect(page.getByText('Tabs Rice').first()).toBeVisible()
  const panel = await notes.open()
  await expect(panel.getByText('Keep the jam here')).toBeVisible()
})

test('user sees the Notes tab on a filter shelf and a selection shelf', async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  for (const [id, tabs] of [
    [SNACKS, ['Info', 'Filters', 'Notes']],
    [TOP_SHELF, ['Info', 'Items', 'Notes']],
  ] as const) {
    await page.goto(`/settings/household/shelves/${id}`)
    const row = page.getByRole('navigation', { name: 'Shelf sections' })
    await expect(row.getByRole('link')).toHaveText([...tabs])
  }
})

test("user sees the vendor's notes of two locations, and edits only where they are a participant", async ({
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
    memberUserId: SECOND_USER,
    householdRole: 'member',
    locations: [
      { locationId: ids.HOME, role: 'participant' },
      { locationId: ids.CABIN, role: 'viewer' },
    ],
  })
  for (const [locationId, text] of [
    [ids.HOME, 'Home wants bags'],
    [ids.CABIN, 'Cabin wants coffee'],
  ] as const) {
    await makeGql(request)(SET_NOTE, {
      locationId,
      target: { kind: 'VENDOR', id: COSTCO },
      text,
      baseUpdatedAt: null,
    })
  }

  const context = await newUserContext(browser, SECOND_USER)
  try {
    const memberPage = await context.newPage()
    await memberPage.goto(`/settings/household/vendors/${COSTCO}/notes`)
    const notes = new NotesPanel(memberPage)
    const main = tabContent(memberPage)

    // My Home: the note and Edit
    const home = notes.card(main, 'Note for Costco at My Home')
    await expect(home.getByText('Home wants bags')).toBeVisible()
    await expect(home.getByRole('button', { name: 'Edit note' })).toBeVisible()

    // Cabin: the note, no Edit, and the read-only line
    const cabin = notes.card(main, 'Note for Costco at Cabin')
    await expect(cabin.getByText('Cabin wants coffee')).toBeVisible()
    await expect(cabin.getByRole('button', { name: 'Edit note' })).toHaveCount(
      0,
    )
    await expect(
      main.getByText('You can read this note, but not change it.'),
    ).toHaveCount(1)
  } finally {
    await context.close()
  }
})

test('user sees a note written on the cart page in another browser appear on the vendor Notes tab, live', async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'two people: cloud only')
  test.setTimeout(90_000)
  const ids = await seed(page, request, baseURL)
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: SECOND_USER,
    householdRole: 'member',
    locations: [{ locationId: ids.HOME, role: 'participant' }],
  })
  const beaGql = makeGql(request, SECOND_USER)

  // Given the owner's vendor Notes tab, with its live socket warmed up by a
  // shelf:none note of the other person (a NOTE event at My Home)
  const socket = await routeLiveSocket(page)
  await page.goto(`/settings/household/vendors/${COSTCO}/notes`)
  const main = tabContent(page)
  await expect(
    main.getByRole('article', { name: 'Note for Costco at My Home' }),
  ).toBeVisible()
  await expect.poll(() => connects(page), { timeout: 15_000 }).toBe(1)
  let warmAt: string | null = null
  await warmUpLiveSocket(socket, {
    key: ids.HOME,
    change: async (attempt) => {
      const { setLocationNote } = await beaGql<{
        setLocationNote: { updatedAt: string } | null
      }>(SET_NOTE, {
        locationId: ids.HOME,
        target: { kind: 'SHELF', id: null },
        text: `warm up ${attempt}`,
        baseUpdatedAt: warmAt,
      })
      warmAt = setLocationNote?.updatedAt ?? null
    },
    refetch: () => operationResponse(page, 'LocationNotes', 10_000),
  })

  // When the other person writes the Costco note on the cart page
  const context = await newUserContext(browser, SECOND_USER)
  try {
    const beaPage = await context.newPage()
    await beaPage.goto(`/shopping/${COSTCO}`)
    await expect(beaPage.getByText('Tabs Milk').first()).toBeVisible()
    const beaNotes = new NotesPanel(beaPage)
    const panel = await beaNotes.open()
    await beaNotes.write(panel, 'Note for Costco at My Home', 'Bea was here')
  } finally {
    await context.close()
  }

  // Then the owner's Notes tab shows it, with no reload
  await expect(
    new NotesPanel(page)
      .card(main, 'Note for Costco at My Home')
      .getByText('Bea was here'),
  ).toBeVisible({ timeout: 15_000 })
})

for (const theme of ['light', 'dark'] as const) {
  test(`user can use the Notes tabs without accessibility violations (${theme})`, async ({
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
    const notes = new NotesPanel(page)

    // The vendor Notes tab with a note and an open editor
    await page.goto(`/settings/household/vendors/${COSTCO}/notes`)
    await writeOnTab(page, 'Note for Costco at My Home', 'Bags')
    await notes
      .card(tabContent(page), 'Note for Costco at Cabin')
      .getByRole('button', { name: 'Add a note' })
      .click()
    await scanPage(page)

    // The recipe and the shelf Notes tabs, empty (Add a note)
    for (const path of [
      `/settings/household/recipes/${CURRY}/notes`,
      `/settings/household/shelves/${TOP_SHELF}/notes`,
    ]) {
      await page.goto(path)
      await expect(
        tabContent(page).getByRole('button', { name: 'Add a note' }).first(),
      ).toBeVisible()
      await scanPage(page)
    }
  })
}

test('user is asked before a tab click or the browser Back drops an unsaved note', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // Given the vendor Notes tab, opened IN the app from the vendor list (a
  // second page.goto would load a new document, and the browser's Back would
  // then leave the document instead of firing popstate), with a draft
  await page.goto('/settings/household/vendors')
  await page.getByRole('link', { name: 'Costco', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Vendor sections' })
    .getByRole('link', { name: 'Notes' })
    .click()
  await expect(page).toHaveURL(new RegExp(`/vendors/${COSTCO}/notes$`))
  const card = notes.card(tabContent(page), 'Note for Costco at My Home')
  await card.getByRole('button', { name: 'Add a note' }).click()
  await card.getByRole('textbox').fill('Typed, not saved')

  // When the user clicks the Items tab
  await page
    .getByRole('navigation', { name: 'Vendor sections' })
    .getByRole('link', { name: 'Items' })
    .click()

  // Then the dialog names the location; Cancel keeps the page and the draft
  const dialog = page.getByRole('alertdialog', { name: 'Unsaved note' })
  await expect(dialog).toContainText(
    'Your note at My Home is not saved. If you leave, it is lost.',
  )
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`/vendors/${COSTCO}/notes$`))
  await expect(card.getByRole('textbox')).toHaveValue('Typed, not saved')

  // When the user presses the browser's Back
  await page.evaluate(() => window.history.back())

  // Then the dialog asks again. (While it is open the address bar already
  // shows the previous URL: TanStack's browser history blocks a popstate
  // after it happened.) Cancel goes forward again and keeps the draft. (The
  // field is checked only after Cancel: the open dialog hides the page from
  // role queries.)
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(new RegExp(`/vendors/${COSTCO}/notes$`))
  await expect(card.getByRole('textbox')).toHaveValue('Typed, not saved')

  // When the user presses Back again and then Discard, the page goes one
  // step back: the vendor's Info tab
  await page.evaluate(() => window.history.back())
  await dialog.getByRole('button', { name: 'Discard' }).click()
  await expect(page).toHaveURL(new RegExp(`/vendors/${COSTCO}$`))
  await expect(card).toBeHidden()

  // And nothing was written
  expect(await readNotes(page, request, baseURL, ids.HOME)).toEqual([])
})

test('user is asked by the browser before closing a page with an unsaved note', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)

  // A second page of the same browser, so the test's own page stays open
  // for the teardown
  const second = await context.newPage()
  const notes = new NotesPanel(second)
  await second.goto(`/settings/household/vendors/${COSTCO}/notes`)
  const card = notes.card(tabContent(second), 'Note for Costco at My Home')
  await card.getByRole('button', { name: 'Add a note' }).click()
  // A real key press: a browser asks only after the person used the page
  await card.getByRole('textbox').pressSequentially('Typed')

  // When the page closes, the browser shows its own "leave site?" prompt
  const dialogs: string[] = []
  second.on('dialog', async (d) => {
    dialogs.push(d.type())
    await d.accept()
  })
  await second.close({ runBeforeUnload: true })
  await expect.poll(() => dialogs).toEqual(['beforeunload'])
})
