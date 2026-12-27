import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { seedCloudFixture } from '../helpers/cloudSeed'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import type { Fixture } from '../helpers/fixture'
import {
  connects,
  operationResponse,
  routeLiveSocket,
  warmUpLiveSocket,
} from '../helpers/liveSocket'
import { seedLocalFixture } from '../helpers/localSeed'
import { readRows, seedRows } from '../helpers/locationSeed'
import { newUserContext } from '../helpers/userContext'
import { NotesPanel } from '../pages/NotesPanel'
import { makeGql } from '../utils/cloud'

// Location notes on the pages where people act (notes design 12.2; plan
// PR 7). Runs in `local` and `cloud`; the dot and the viewer tests are cloud
// only (local mode has one person and no roles).
//
// | Test | What it proves |
// |---|---|
// | 1 | a location note written on the Pantry list shows on Shopping and Cooking |
// | 1b | a location switch with an unsaved draft asks first: Cancel keeps the location and the draft; Discard switches, closes the panel and writes nothing (gap G4 follow-up, 2026-12-13) |
// | 1d | closing the panel or following a link with an unsaved draft asks first; Cancel keeps it, Discard drops it (gap G4) |
// | 1e | after Cancel on the cart page's Go back, an item opened from the cart still goes Back to the cart (gap G4 follow-up, docs/global/bugs/2026-12-13-bug-goback-after-cancel.md) |
// | 1c | the top bar panel lies over the list (it does not move; it is inert), a long one scrolls inside the screen; the button, Escape and a click on the dimmed page close it (follow-ups after #570) |
// | 2 | the cart note written on the cart page shows in the Pantry vendor view (L2) |
// | 3 | the checkout keeps the cart note by default, and clears it when ticked (L11) |
// | 4 | the recipe note shows on the Cooking card and on the Pantry recipe view (L6) |
// | 5 | the "none" notes: No vendor cart = Pantry No vendor view; Unsorted; Not added to recipe (L3) |
// | 6 | cloud: another person's change shows the dot, live, and opening clears it |
// | 7 | cloud: a location viewer reads the note and has no Edit |
// | 7b | cloud: a note at a location this browser never opened makes the delete confirms say "Its notes are deleted too." (gap G7) |
// | 8, 9 | axe, light and dark, 390 x 844: the panel, a card mark, a recipe card note, the checkout dialog, and (PR B) a cart page panel with a description and links |
// | 10 | PR B: the cart page notes show the notes, one separator, then the descriptions (owner order 2026-12-12) and the vendor's links; a link opens in a new tab; a map link shows "Map", not its address (vendor links plan V2a) |
// | 11 | PR B: the Cooking recipe card notes show the recipe's description |
// | 12 | PR B, cloud: a location viewer with no note sees the button and the vendor's description |
//
// Every note is read back from the BACKEND (IndexedDB or GraphQL), because a
// note shows on the page before its write lands too.

const COSTCO = 'aaaaaaaa-0000-0000-0000-00000000c0c0'
const MILK = 'bbbbbbbb-0000-0000-0000-0000000000f1'
const RICE = 'bbbbbbbb-0000-0000-0000-0000000000f2'
const SALT = 'bbbbbbbb-0000-0000-0000-0000000000f3'
const CURRY = 'dddddddd-0000-0000-0000-0000000000f1'

const FIXTURE: Fixture = {
  locations: [
    { key: 'HOME', name: 'My Home', isDefault: true },
    { key: 'CABIN', name: 'Cabin' },
  ],
  vendors: [{ id: COSTCO, name: 'Costco' }],
  items: [
    { id: MILK, name: 'Notes Milk', vendorIds: [COSTCO] },
    { id: RICE, name: 'Notes Rice' },
    { id: SALT, name: 'Notes Salt' },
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
    {
      itemId: SALT,
      location: 'HOME',
      packedQuantity: 1,
      targetQuantity: 2,
      refillThreshold: 1,
    },
  ],
  shelves: [],
  recipes: [
    {
      id: CURRY,
      name: 'Notes Curry',
      items: [{ itemId: RICE, defaultAmount: 1 }],
    },
  ],
}

const NOTES_QUERY = `query ($locationId: ID!) {
  locationNotes(locationId: $locationId) { kind targetId text updatedAt }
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

/**
 * A whole-page axe scan, nothing left out. It waits until the save toast
 * has gone: a toast fading in or out has half its contrast.
 */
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

async function seed(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
) {
  return baseURL === CLOUD_WEB_URL
    ? seedCloudFixture(request, FIXTURE)
    : seedLocalFixture(page, FIXTURE)
}

// What the household wrote about the places (notes descriptions PR B):
// written straight to IndexedDB in local mode, through GraphQL in cloud.
const HOME_DESCRIPTION = 'The kitchen and the hall cupboard.'
const COSTCO_DESCRIPTION = 'Bring the membership card.'
const COSTCO_SHOP = 'https://www.costco.com.tw/'
const COSTCO_MAP = 'https://maps.app.goo.gl/AbC123xyz'
const COSTCO_LINKS = [
  { url: COSTCO_SHOP, kind: 'online-shop' },
  {
    url: 'https://www.costco.com.tw/flyer',
    kind: 'website',
    title: 'Weekly flyer',
  },
  // A map link (vendor links plan V2a): read only, it shows "Map"
  { url: COSTCO_MAP, kind: 'map' },
]
const CURRY_DESCRIPTION = 'Use the mild curry blocks.'

async function writeDescriptions(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  ids: Record<string, string>,
) {
  if (baseURL === CLOUD_WEB_URL) {
    const gql = makeGql(request)
    await gql(
      `mutation ($id: ID!, $d: String) { updateLocation(id: $id, input: { description: $d }) { id } }`,
      { id: ids.HOME, d: HOME_DESCRIPTION },
    )
    await gql(
      `mutation ($id: ID!, $d: String, $l: [LinkInput!]) { updateVendor(id: $id, description: $d, links: $l) { id } }`,
      { id: COSTCO, d: COSTCO_DESCRIPTION, l: COSTCO_LINKS },
    )
    await gql(
      `mutation ($id: ID!, $d: String) { updateRecipe(id: $id, description: $d) { id } }`,
      { id: CURRY, d: CURRY_DESCRIPTION },
    )
    return
  }
  const merge = async (
    store: string,
    id: string | undefined,
    patch: Record<string, unknown>,
  ) => {
    const row = (await readRows(page, store)).find((r) => r.id === id)
    if (!row) throw new Error(`no ${store} row ${id}`)
    await seedRows(page, store, [{ ...row, ...patch }])
  }
  await merge('locations', ids.HOME, { description: HOME_DESCRIPTION })
  await merge('vendors', COSTCO, {
    description: COSTCO_DESCRIPTION,
    links: COSTCO_LINKS,
  })
  await merge('recipes', CURRY, { description: CURRY_DESCRIPTION })
}

test.beforeEach(async ({ page, request, baseURL }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  if (baseURL === CLOUD_WEB_URL) {
    await cleanupCloudData(request, [
      E2E_USER_ID,
      `${E2E_SECOND_USER_ID}-notes`,
    ])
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

test('user can add a location note on the Pantry list and see it on Shopping and Cooking', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // Given no note yet: the button is the outline icon, named "empty"
  await page.goto('/')
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  await expect(notes.button()).toHaveAccessibleName('Notes, empty')
  await expect(notes.button()).toHaveAttribute('data-note-state', 'empty')

  // When the user writes the location note on the Pantry list
  const panel = await notes.open()
  await notes.write(panel, 'Note for My Home', 'Freezer door sticks')

  // Then the button is the filled icon, and "empty" leaves its name
  await expect(notes.button()).toHaveAttribute('data-note-state', 'filled')
  await expect(notes.button()).toHaveAccessibleName('Notes')

  // Then it is stored for Home, and only there
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([{ targetKey: 'location', text: 'Freezer door sticks' }])
  expect(await readNotes(page, request, baseURL, ids.CABIN)).toEqual([])

  // And Shopping and Cooking show it
  for (const path of ['/shopping', '/cooking']) {
    await page.goto(path)
    const region = await notes.open()
    await expect(region.getByText('Freezer door sticks')).toBeVisible()
  }
})

test('user can save a note with Ctrl+Enter, and Enter alone adds a new line', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // Given the note editor of the location note
  await page.goto('/')
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  const panel = await notes.open()
  const card = notes.card(panel, 'Note for My Home')
  await card.getByRole('button', { name: 'Add a note' }).click()
  const field = card.getByRole('textbox')
  await expect(field).toHaveAttribute(
    'aria-keyshortcuts',
    'Control+Enter Meta+Enter',
  )

  // When the user types two lines (Enter is a new line) and presses Ctrl+Enter
  await field.pressSequentially('Freezer door')
  await field.press('Enter')
  await field.pressSequentially('sticks')
  await expect(field).toHaveValue('Freezer door\nsticks')
  await field.press('Control+Enter')

  // Then the editor closes and the note is stored, with its line break
  await expect(field).toBeHidden()
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([{ targetKey: 'location', text: 'Freezer door\nsticks' }])
})

test('user is asked before a location switch drops an unsaved draft, and nothing is written at either location', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  const switcher = (name: string) =>
    page.getByRole('button', {
      name: new RegExp(`^Switch location \\(current: ${name}`),
    })

  // Given a draft typed for My Home (desktop: the sidebar switcher)
  await page.goto('/')
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  const panel = await notes.open()
  const card = notes.card(panel, 'Note for My Home')
  await card.getByRole('button', { name: 'Add a note' }).click()
  await card.getByRole('textbox').fill('Typed at home')

  // When the user switches to Cabin
  await switcher('My Home').click()
  await page.getByRole('menuitem', { name: /Cabin/ }).click()

  // Then the dialog names My Home; Cancel keeps the location and the draft
  const dialog = page.getByRole('alertdialog', { name: 'Unsaved note' })
  await expect(dialog).toContainText('Your note at My Home is not saved.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(switcher('My Home')).toBeVisible()
  await expect(card.getByRole('textbox')).toHaveValue('Typed at home')

  // When the user switches again and presses Discard
  await switcher('My Home').click()
  await page.getByRole('menuitem', { name: /Cabin/ }).click()
  await dialog.getByRole('button', { name: 'Discard' }).click()

  // Then Cabin is active, the panel is closed, and no note was written
  await expect(switcher('Cabin')).toBeVisible()
  await expect(panel).toBeHidden()
  expect(await readNotes(page, request, baseURL, ids.CABIN)).toEqual([])
  expect(await readNotes(page, request, baseURL, ids.HOME)).toEqual([])
})

test('user is asked before the notes panel or a link drops an unsaved note', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // Given a draft for the My Home note on the Pantry list
  await page.goto('/')
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  const panel = await notes.open()
  const card = notes.card(panel, 'Note for My Home')
  await card.getByRole('button', { name: 'Add a note' }).click()
  await card.getByRole('textbox').fill('Typed at home')

  // When the user presses the notes button to close the panel
  await notes.button().click()

  // Then the dialog names the location; Cancel keeps the panel and the draft
  const dialog = page.getByRole('alertdialog', { name: 'Unsaved note' })
  await expect(dialog).toContainText('Your note at My Home is not saved.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(card.getByRole('textbox')).toHaveValue('Typed at home')

  // When the user follows the Shopping link (desktop sidebar), then Discard
  // (getByRole skips the hidden bottom bar copy of the link)
  await page.getByRole('link', { name: 'Shopping', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
  await dialog.getByRole('button', { name: 'Discard' }).click()

  // Then the page leaves, and nothing was written
  // (Shopping adds its sort to the URL)
  await expect(page).toHaveURL(/\/shopping(\?|$)/)
  expect(await readNotes(page, request, baseURL, ids.HOME)).toEqual([])
})

test("user who cancels the cart page's Go back on an unsaved note still gets back to the cart from an item", async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // Given the Costco cart, opened in the app from the Shopping list, with a
  // draft of the cart note
  await page.goto('/shopping')
  // (A cart card is a button: src/routes/shopping/index.tsx)
  await page
    .getByRole('main')
    .getByRole('button', { name: /Costco/ })
    .first()
    .click()
  await expect(page).toHaveURL(new RegExp(`/shopping/${COSTCO}$`))
  const panel = await notes.open()
  const card = notes.card(panel, 'Note for Costco at My Home')
  await card.getByRole('button', { name: 'Add a note' }).click()
  await card.getByRole('textbox').fill('Typed, not saved')

  // When the user presses Go back, then Cancel in the dialog
  await page.getByRole('button', { name: 'Go back' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Unsaved note' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`/shopping/${COSTCO}$`))

  // And drops the draft, closes the notes, and opens Milk from the cart
  await card.getByRole('button', { name: 'Cancel' }).click()
  await expect(card.getByRole('textbox')).toBeHidden()
  await notes.button().click()
  await expect(panel).toBeHidden()
  await page
    .getByRole('main')
    .getByRole('link', { name: /Notes Milk/ })
    .first()
    .click()
  await expect(page).toHaveURL(new RegExp(`/items/${MILK}`))

  // When the user presses Go back on the item
  await page.getByRole('button', { name: 'Go back' }).click()

  // Then the cart shows again (the page the item was opened from), not the
  // Shopping list
  await expect(page).toHaveURL(new RegExp(`/shopping/${COSTCO}$`))
})

test('user sees the top bar notes panel lie over the list, and closes it with the same button', async ({
  page,
  request,
  baseURL,
}) => {
  await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  await page.setViewportSize({ width: 390, height: 844 })

  // Given the Pantry list
  await page.goto('/')
  const milk = page.getByText('Notes Milk').first()
  await expect(milk).toBeVisible()
  const before = await milk.boundingBox()

  // A click on the dimmed page under a short panel closes it
  const first = await notes.open()
  const firstBox = await first.boundingBox()
  await page
    .getByTestId('notes-backdrop')
    .click({ position: { x: 20, y: (firstBox?.height ?? 0) + 40 } })
  await expect(first).toBeHidden()

  // Escape closes it too, and gives the focus back to the button
  const second = await notes.open()
  await second.press('Escape')
  await expect(second).toBeHidden()
  await expect(notes.button()).toBeFocused()

  // When the user opens the notes from the top bar and writes a long note
  const panel = await notes.open()
  await notes.write(
    panel,
    'Note for My Home',
    Array.from({ length: 40 }, (_, i) => `Line ${i + 1}`).join('\n'),
  )

  // Then the list did not move: the panel lies over it
  expect(await milk.boundingBox()).toEqual(before)
  // And the list behind it is inert, so it takes no click and no Tab
  expect(await milk.evaluate((el) => el.closest('[inert]') !== null)).toBe(true)
  // And the long panel scrolls on its own, and ends above the bottom of the
  // screen
  const box = await panel.boundingBox()
  expect(box).not.toBeNull()
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844)
  expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  )

  // When the user presses the notes button again
  await notes.close(panel)

  // Then the list is usable again
  expect(await milk.evaluate((el) => el.closest('[inert]') !== null)).toBe(
    false,
  )
})

test('user can write a note on the cart page and see the same note in the Pantry vendor view', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  const panel = await notes.open()
  await notes.write(panel, 'Note for Costco at My Home', 'Use the member card')
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([{ targetKey: `vendor:${COSTCO}`, text: 'Use the member card' }])

  await page.goto(`/?groupBy=vendor&id=${COSTCO}`)
  const vendorPanel = await notes.open()
  await expect(
    notes
      .card(vendorPanel, 'Note for Costco at My Home')
      .getByText('Use the member card'),
  ).toBeVisible()
})

test('user keeps the cart note at checkout by default, and can clear it by ticking the box', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)
  await page.goto(`/shopping/${COSTCO}`)
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  const panel = await notes.open()
  await notes.write(panel, 'Note for Costco at My Home', 'Big bags')
  await notes.close(panel)

  // Checkout 1: the box is unchecked, the note stays
  await page.getByLabel('Add Notes Milk').click()
  await expect(page.getByLabel('Remove Notes Milk')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('Big bags')).toBeVisible()
  await expect(
    dialog.getByRole('checkbox', { name: 'Clear the note' }),
  ).not.toBeChecked()
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(/\/shopping\?/)
  expect(await readNotes(page, request, baseURL, ids.HOME)).toEqual([
    { targetKey: `vendor:${COSTCO}`, text: 'Big bags' },
  ])

  // Checkout 2: ticked, the note goes with the checkout
  await page.goto(`/shopping/${COSTCO}`)
  await page.getByLabel('Add Notes Milk').click()
  await expect(page.getByLabel('Remove Notes Milk')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await dialog.getByRole('checkbox', { name: 'Clear the note' }).click()
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(/\/shopping\?/)
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([])
})

test('user sees the recipe note on the Cooking recipe card and on the Pantry recipe view', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  await page.goto('/cooking')
  const card = await notes.open(notes.recipeButton('Notes Curry'))
  await notes.write(card, 'Note for Notes Curry at My Home', 'Use the big pot')
  // The items stay collapsed
  await expect(
    page.getByRole('button', { name: 'Expand Notes Curry' }),
  ).toHaveAttribute('aria-expanded', 'false')
  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([{ targetKey: `recipe:${CURRY}`, text: 'Use the big pot' }])

  await page.goto(`/?groupBy=recipe&id=${CURRY}`)
  const panel = await notes.open()
  await expect(panel.getByText('Use the big pot')).toBeVisible()
})

test('user sees the "none" notes where they belong', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  const notes = new NotesPanel(page)

  // The No vendor cart page and the Pantry "No vendor" view share a note
  await page.goto('/shopping/no-vendor')
  await expect(page.getByText('Notes Rice').first()).toBeVisible()
  let panel = await notes.open()
  await notes.write(
    panel,
    'Note for items with no vendor at My Home',
    'No vendor note',
  )
  await page.goto('/?groupBy=vendor&id=unsorted')
  panel = await notes.open()
  await expect(panel.getByText('No vendor note')).toBeVisible()

  // Unsorted (no shelf) and Not added to recipe have their own notes
  await page.goto('/?groupBy=shelf&id=unsorted')
  panel = await notes.open()
  await notes.write(
    panel,
    'Note for unsorted items at My Home',
    'Unsorted note',
  )
  await page.goto('/?groupBy=recipe&id=unsorted')
  panel = await notes.open()
  await notes.write(
    panel,
    'Note for items not in a recipe at My Home',
    'No recipe note',
  )

  await expect
    .poll(() => readNotes(page, request, baseURL, ids.HOME))
    .toEqual([
      { targetKey: 'recipe:none', text: 'No recipe note' },
      { targetKey: 'shelf:none', text: 'Unsorted note' },
      { targetKey: 'vendor:none', text: 'No vendor note' },
    ])

  // The group cards show the mark (the none cards too)
  await page.goto('/?groupBy=vendor')
  await expect(
    page.getByRole('button', { name: 'No vendor', exact: true }),
  ).toHaveAccessibleDescription(/Has a note/)
})

test('user sees the dot when another person changes a note, live, and it goes when opened', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'two people: cloud only')
  test.setTimeout(90_000)
  const ids = await seed(page, request, baseURL)
  const bea = `${E2E_SECOND_USER_ID}-notes`
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: bea,
    householdRole: 'member',
    locations: [{ locationId: ids.HOME, role: 'participant' }],
  })
  const beaGql = makeGql(request, bea)
  const notes = new NotesPanel(page)

  // Given the owner's Pantry list, with its live socket warmed up by Bea's
  // shelf:none note (a NOTE event; the list reads the notes again)
  const socket = await routeLiveSocket(page)
  await page.goto('/')
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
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
  // No location note yet: the owner (a participant) sees the empty button
  await expect(
    page.getByRole('button', { name: 'Notes, empty', exact: true }),
  ).toBeVisible()

  // When Bea writes the location note
  const refetched = operationResponse(page, 'LocationNotes', 15_000)
  await beaGql(SET_NOTE, {
    locationId: ids.HOME,
    target: { kind: 'LOCATION', id: null },
    text: 'Bea was here',
    baseUpdatedAt: null,
  })
  await refetched

  // Then the owner's button says "new", with no reload
  await expect(page.getByRole('button', { name: 'Notes, new' })).toBeVisible()
  const panel = await notes.open()
  await expect(panel.getByText('Bea was here')).toBeVisible()
  // The author and the time show under the note
  await expect(panel.locator('time')).toBeVisible()
  await notes.close(panel)
  await expect(
    page.getByRole('button', { name: 'Notes', exact: true }),
  ).toBeVisible()

  // And after a reload it is still seen on this device
  await page.reload()
  await expect(page.getByText('Notes Milk').first()).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Notes', exact: true }),
  ).toBeVisible()
})

test('location viewer reads the note but has no Edit', async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'roles: cloud only')
  test.setTimeout(60_000)
  const ids = await seed(page, request, baseURL)
  const vic = `${E2E_SECOND_USER_ID}-notes`
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: vic,
    householdRole: 'member',
    locations: [{ locationId: ids.HOME, role: 'viewer' }],
  })
  await makeGql(request)(SET_NOTE, {
    locationId: ids.HOME,
    target: { kind: 'LOCATION', id: null },
    text: 'Owner note',
    baseUpdatedAt: null,
  })

  const context = await newUserContext(browser, vic)
  try {
    const viewerPage = await context.newPage()
    await viewerPage.goto('/')
    await expect(viewerPage.getByText('Notes Milk').first()).toBeVisible()
    const notes = new NotesPanel(viewerPage)
    const panel = await notes.open()
    await expect(panel.getByText('Owner note')).toBeVisible()
    await expect(
      panel.getByText('You can read this note, but not change it.'),
    ).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Edit note' })).toHaveCount(
      0,
    )
    await expect(panel.getByRole('button', { name: 'Add a note' })).toHaveCount(
      0,
    )

    // On the cart page (no cart note), the viewer sees the location note only
    await viewerPage.goto(`/shopping/${COSTCO}`)
    const cartPanel = await notes.open()
    await expect(cartPanel.getByText('Owner note')).toBeVisible()
    await expect(
      cartPanel.getByRole('heading', { name: 'Note for Costco at My Home' }),
    ).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('user is told the notes go too when the only note is at a location they never opened', async ({
  page,
  request,
  baseURL,
}) => {
  // Gap G7: before, the cloud confirm read only the notes this device had
  // loaded, so a note at Cabin (never opened here) was missed.
  test.skip(baseURL !== CLOUD_WEB_URL, 'the server count: cloud only')
  test.setTimeout(60_000)
  const ids = await seed(page, request, baseURL)
  const DELETED_TOO = 'Its notes are deleted too.'

  // Given a note about Costco, and a location note, at Cabin, written on
  // another device. This browser opens only My Home
  await makeGql(request)(SET_NOTE, {
    locationId: ids.CABIN,
    target: { kind: 'VENDOR', id: COSTCO },
    text: 'Cabin needs bags',
    baseUpdatedAt: null,
  })
  await makeGql(request)(SET_NOTE, {
    locationId: ids.CABIN,
    target: { kind: 'LOCATION', id: null },
    text: 'Cabin key under the mat',
    baseUpdatedAt: null,
  })
  await page.goto('/')
  await expect(page.getByText('Notes Milk').first()).toBeVisible()

  // When the user opens the delete confirm of Costco
  await page.goto('/settings/household/vendors')
  await page.getByRole('button', { name: 'Delete "Costco"' }).click()
  const vendorConfirm = page.getByRole('alertdialog')

  // Then it says the notes go too, once the server counted them
  await expect(vendorConfirm).toContainText(DELETED_TOO)
  await vendorConfirm.getByRole('button', { name: 'Cancel' }).click()

  // And the same for the Cabin location, but not for My Home (no note there).
  // Delete is on the location's Info tab (owner review round 4 of #729).
  // The settings location page reads no notes, so opening Cabin's page does
  // not load its notes on this device.
  await page.goto(`/settings/household/locations/${ids.HOME}`)
  const homeCount = operationResponse(page, 'NotesDeletedWith', 15_000)
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Delete My Home' })
    .click()
  const homeConfirm = page.getByRole('alertdialog')
  await expect(homeConfirm).toContainText('My Home will be removed.')
  await homeCount
  await expect(homeConfirm).not.toContainText(DELETED_TOO)
  await homeConfirm.getByRole('button', { name: 'Cancel' }).click()

  await page.goto(`/settings/household/locations/${ids.CABIN}`)
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Delete Cabin' })
    .click()
  await expect(page.getByRole('alertdialog')).toContainText(DELETED_TOO)
})

test('user sees the vendor description and links in the cart page notes, and a link opens in a new tab', async ({
  page,
  request,
  baseURL,
}) => {
  // Given Costco has a description and three links (one a map link), and My Home one too
  const ids = await seed(page, request, baseURL)
  await writeDescriptions(page, request, baseURL, ids)
  const notes = new NotesPanel(page)

  // When the user opens the notes on the Costco cart page
  await page.goto(`/shopping/${COSTCO}`)
  const panel = await notes.open()

  // Then the notes come first, then one separator, then the descriptions
  // (owner order, 2026-12-12). A participant sees both note cards (Add a
  // note) even with no note yet. Wait for the whole order, not one read
  // (bug #724): the vendor's block can show before the location and the
  // roles have loaded, and the note cards and My Home come after them.
  await expect(notes.about(panel, 'Costco')).toBeVisible()
  await expect
    .poll(() => notes.order(panel))
    .toEqual([
      'Note for My Home',
      'Note for Costco at My Home',
      '---',
      'About My Home',
      'About Costco',
    ])
  // And My Home's description
  await expect(notes.about(panel, 'My Home')).toContainText(HOME_DESCRIPTION)
  // And Costco's description and its links
  const card = notes.about(panel, 'Costco')
  await expect(card).toContainText(COSTCO_DESCRIPTION)
  const links = card.getByRole('list', { name: 'Links of Costco' })
  await expect(links.getByRole('listitem')).toHaveCount(3)
  await expect(links).toContainText('Online shop')
  await expect(links).toContainText('Weekly flyer')
  // And a map link shows "Map", never its address
  await expect(
    links.getByRole('link', { name: 'Map (opens in a new tab)' }),
  ).toHaveAttribute('href', COSTCO_MAP)
  await expect(links.getByText(COSTCO_MAP)).toHaveCount(0)
  // And the kind is a real link that opens in a new tab (not followed); the
  // address is not shown as text (owner review of #664, round 2)
  const shop = links.getByRole('link', {
    name: 'Online shop (opens in a new tab)',
  })
  await expect(shop).toHaveAttribute('href', COSTCO_SHOP)
  await expect(shop).toHaveAttribute('target', '_blank')
  await expect(shop).toHaveAttribute('rel', 'noopener noreferrer')
  // And a description alone does not fill the notes icon
  await expect(notes.button()).toHaveAttribute('data-note-state', 'empty')
})

test('user sees the recipe description on the Cooking recipe card notes', async ({
  page,
  request,
  baseURL,
}) => {
  const ids = await seed(page, request, baseURL)
  await writeDescriptions(page, request, baseURL, ids)
  const notes = new NotesPanel(page)

  await page.goto('/cooking')
  const card = await notes.open(notes.recipeButton('Notes Curry'))
  await expect(notes.about(card, 'Notes Curry')).toContainText(
    CURRY_DESCRIPTION,
  )
})

test('location viewer with no note sees the vendor description in the notes', async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  test.skip(baseURL !== CLOUD_WEB_URL, 'roles: cloud only')
  test.setTimeout(60_000)
  // Given a viewer of My Home, no note anywhere, and Costco's description
  const ids = await seed(page, request, baseURL)
  await writeDescriptions(page, request, baseURL, ids)
  const vic = `${E2E_SECOND_USER_ID}-notes`
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: vic,
    householdRole: 'member',
    locations: [{ locationId: ids.HOME as string, role: 'viewer' }],
  })

  const context = await newUserContext(browser, vic)
  try {
    const viewerPage = await context.newPage()
    await viewerPage.goto(`/shopping/${COSTCO}`)
    await expect(viewerPage.getByText('Notes Milk').first()).toBeVisible()
    const notes = new NotesPanel(viewerPage)

    // Then the viewer gets the button, still empty: a description is not
    // a note
    await expect(notes.button()).toHaveAttribute('data-note-state', 'empty')
    const panel = await notes.open()
    // And reads Costco's description and links, with no Add or Edit
    const card = notes.about(panel, 'Costco')
    await expect(card).toContainText(COSTCO_DESCRIPTION)
    // No note shows, so there is no note card and no separator: only the
    // two descriptions
    await expect
      .poll(() => notes.order(panel))
      .toEqual(['About My Home', 'About Costco'])
    await expect(card.getByRole('link').first()).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Add a note' })).toHaveCount(
      0,
    )
    await expect(
      panel.getByText('You can read this note, but not change it.'),
    ).toHaveCount(0)
  } finally {
    await context.close()
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`user can use the notes without accessibility violations (${theme})`, async ({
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
    const ids = await seed(page, request, baseURL)
    const notes = new NotesPanel(page)

    // The Pantry list with the panel open and a note in it
    await page.goto('/')
    await expect(page.getByText('Notes Milk').first()).toBeVisible()
    let panel = await notes.open()
    await notes.write(panel, 'Note for My Home', 'Freezer door sticks')
    await scanPage(page)

    // A group view with a card mark
    await page.goto(`/shopping/${COSTCO}`)
    panel = await notes.open()
    await notes.write(panel, 'Note for Costco at My Home', 'Big bags')
    await page.goto('/?groupBy=vendor')
    await expect(
      page.getByRole('button', { name: 'Costco', exact: true }),
    ).toHaveAccessibleDescription(/Has a note/)
    await scanPage(page)

    // A Cooking card with its note open
    await page.goto('/cooking')
    const card = await notes.open(notes.recipeButton('Notes Curry'))
    await notes.write(card, 'Note for Notes Curry at My Home', 'Big pot')
    await scanPage(page)

    // (PR B) The cart page panel with the location's and the vendor's
    // descriptions and the vendor's links
    await writeDescriptions(page, request, baseURL, ids)
    await page.goto(`/shopping/${COSTCO}`)
    panel = await notes.open()
    await expect(panel.getByText(COSTCO_DESCRIPTION)).toBeVisible()
    await expect(panel.getByRole('link').first()).toBeVisible()
    await scanPage(page)

    // The checkout dialog with the cart note
    await page.goto(`/shopping/${COSTCO}`)
    await page.getByLabel('Add Notes Milk').click()
    await expect(page.getByLabel('Remove Notes Milk')).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(
      page.getByRole('alertdialog').getByText('Big bags'),
    ).toBeVisible()
    await injectAxe(page)
    await checkDialogA11y(page, '[role="alertdialog"]')
  })
}
