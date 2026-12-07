import type { APIRequestContext, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { CLOUD_HOME_LOCATION_NAME } from '../../constants'
import {
  destinationDefaultLocationName,
  expectFixtureStockPerLocation,
  FIXTURE_DEFAULT_LOCATION_NAME,
  FIXTURE_NON_DEFAULT_LOCATION_NAMES,
  FIXTURE_STOCK_BY_LOCATION,
} from '../../helpers/backupAssertions'
import { seedCloudFixture } from '../../helpers/cloudSeed'
import { cleanupCloudData } from '../../helpers/cloudTeardown'
import type { Fixture } from '../../helpers/fixture'
import { seedLocalFixture } from '../../helpers/localSeed'
import { readRows } from '../../helpers/locationSeed'
import { SettingsPage } from '../../pages/SettingsPage'
import { makeGql } from '../../utils/cloud'

// THE SECOND PATH TO THE `clear` IMPORT STRATEGY, AND THE ONLY ONE A REAL USER
// TAKES WHEN MOVING OFF LOCAL MODE.
//
// `settings/import-strategies.spec.ts` reaches `clear` through `ImportCard`'s
// conflict dialog: a JSON file is chosen, the payload collides with what the
// account holds, and the user picks a strategy for the collision. This file
// reaches the same strategy through a different door, with NO file and NO
// conflict: Settings -> "Switch..." -> "Switch to cloud" -> "Yes, copy data" ->
// "Clear & import". `DataModeCard.doEnableSwitch('clear')` writes
// `migration-strategy` to localStorage, flips `data-mode` to cloud, and reloads;
// after that reload `usePostLoginMigration`'s auto-import branch runs the import
// on its own.
//
// UNTIL CLOUD-PARITY PR C TASK 1 THIS PATH COULD NOT BE DRIVEN AT ALL.
// `PostLoginMigrationDialog` is the only mount site of `usePostLoginMigration`,
// and `__root.tsx` mounted it behind `mode === 'cloud' && !isE2ETestMode`. So
// `DataModeCard` wrote the key and nothing in E2E ever read it. Task 1 dropped
// that gate and moved the Clerk `useAuth()` call into a component shim, so the
// hook needs no `ClerkProvider`. `CloudAuthGuard` is still gated off on purpose —
// it would send the run to /sign-in.
//
// CLOUD ONLY. This spec is in the `cloud` project's `testMatch` and the `local`
// project's `testIgnore`. It cannot run in `local`: that project's web server is
// started without `VITE_E2E_TEST_USER_ID` (`e2e/playwright.config.ts`), so
// `data-mode=cloud` there mounts the real `ClerkProvider` tree and
// `CloudAuthGuard` redirects to /sign-in, which E2E has no way to complete.

/** The one item the migration carries, stocked at all three locations. */
const ITEM_ID = 'aaaaaaaa-0000-0000-0000-000000000201'
const ITEM_NAME = 'Local Only Item'

/**
 * The local pantry this test copies up.
 *
 * NAMED AND NUMBERED TO MATCH `helpers/backupAssertions.ts`, so the readback can
 * reuse `expectFixtureStockPerLocation` instead of growing a fourth copy of the
 * same checks. Three locations with three DIFFERENT quantities is what makes
 * those checks able to fail: with one location, or with equal numbers, "each row
 * kept its own location" and "every row landed on the default" give the same
 * answer.
 *
 * The default is listed FIRST on purpose — `seedLocalFixture` assigns
 * `order: index` to every row, so moving it changes the page order in local mode
 * (see `e2e/CLAUDE.md`, "Location order is assigned differently in the two
 * modes").
 */
const LOCAL_PANTRY: Fixture = {
  locations: [
    { key: 'home', name: FIXTURE_DEFAULT_LOCATION_NAME, isDefault: true },
    { key: 'office', name: FIXTURE_NON_DEFAULT_LOCATION_NAMES[0] },
    { key: 'cabin', name: FIXTURE_NON_DEFAULT_LOCATION_NAMES[1] },
  ],
  vendors: [],
  items: [{ id: ITEM_ID, name: ITEM_NAME }],
  stocks: [
    { itemId: ITEM_ID, location: 'home', ...FIXTURE_STOCK_BY_LOCATION.DEFAULT },
    {
      itemId: ITEM_ID,
      location: 'office',
      ...FIXTURE_STOCK_BY_LOCATION[FIXTURE_NON_DEFAULT_LOCATION_NAMES[0]],
    },
    {
      itemId: ITEM_ID,
      location: 'cabin',
      ...FIXTURE_STOCK_BY_LOCATION[FIXTURE_NON_DEFAULT_LOCATION_NAMES[1]],
    },
  ],
  shelves: [],
  recipes: [],
}

/** The cloud rows `LOCAL_PANTRY` names nowhere. Only `clear` deletes them. */
const CLOUD_ONLY_ITEM_ID = 'bbbbbbbb-0000-0000-0000-000000000201'
const CLOUD_ONLY_ITEM_NAME = 'Cloud Only Item'
const CLOUD_ONLY_LOCATION_NAME = 'Cloud Only Shed'

/**
 * What the cloud account already holds when the migration starts.
 *
 * WITHOUT THIS SEED THE TEST CANNOT TELL `clear` FROM `replace`, and that was
 * measured rather than reasoned about. The first version of this file seeded
 * nothing in cloud, and the mutation check — press "Overwrite conflicts" instead
 * of "Clear & import" — PASSED in 17.5s. With an empty destination `clear`
 * deletes nothing and `replace` collides with nothing, so the two strategies
 * leave the same account behind and no assertion can separate them.
 *
 * The item and the location here are named by nothing in `LOCAL_PANTRY`, so:
 *
 *   - `clear` deletes both, and the account ends up holding only the payload;
 *   - `replace` and `skip` keep both, which gives an extra item and a FOURTH
 *     location.
 *
 * The home entry is named `CLOUD_HOME_LOCATION_NAME` ("Home") so
 * `seedCloudFixture` does not rename the household's first location: first
 * sign-in already calls it that.
 */
const CLOUD_DESTINATION: Fixture = {
  locations: [
    { key: 'home', name: CLOUD_HOME_LOCATION_NAME, isDefault: true },
    { key: 'shed', name: CLOUD_ONLY_LOCATION_NAME },
  ],
  vendors: [],
  items: [{ id: CLOUD_ONLY_ITEM_ID, name: CLOUD_ONLY_ITEM_NAME }],
  stocks: [
    {
      itemId: CLOUD_ONLY_ITEM_ID,
      location: 'shed',
      packedQuantity: 90,
      targetQuantity: 91,
      refillThreshold: 9,
    },
  ],
  shelves: [],
  recipes: [],
}

type ItemRow = { id: string; name: string }

/** `Record<itemId, itemName>` for every item the CLOUD account holds. */
async function readCloudItemNamesById(
  request: APIRequestContext,
): Promise<Record<string, string>> {
  const { items } = await makeGql(request)<{ items: ItemRow[] }>(
    `query { items { id name } }`,
  )
  const byId: Record<string, string> = {}
  for (const item of items) {
    if (byId[item.id] !== undefined) {
      throw new Error(`two cloud items share the id "${item.id}"`)
    }
    byId[item.id] = item.name
  }
  return byId
}

/** The three localStorage values this flow is steered by. */
function readMigrationKeys(page: Page) {
  return page.evaluate(() => ({
    mode: localStorage.getItem('data-mode'),
    // MIGRATION_STRATEGY_KEY / MIGRATION_PROMPTED_KEY in
    // apps/web/src/hooks/usePostLoginMigration.ts
    strategy: localStorage.getItem('migration-strategy'),
    prompted: localStorage.getItem('migration-prompted'),
  }))
}

test.beforeEach(async ({ page }) => {
  // `__root.tsx` sends an account with no items, tags or vendors to /onboarding,
  // which carries no settings card to click. The flag is read at
  // `__root.tsx` lines 77-79; `addInitScript` re-applies it on every document
  // load, including the reload `doEnableSwitch` triggers.
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
})

test.beforeEach(async ({ request }) => {
  await cleanupCloudData(request)
})

test.afterEach(async ({ page }) => {
  // Every test gets a fresh browser context, so nothing below can reach the next
  // test. It is cleared anyway: this branch made `PostLoginMigrationDialog` —
  // which can wipe a cloud account — mount in every cloud spec, and a leftover
  // `migration-strategy` key is the one thing that could then matter.
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(({ name }) => {
        return new Promise<void>((resolve, reject) => {
          if (!name) {
            resolve()
            return
          }
          const req = indexedDB.deleteDatabase(name)
          req.onsuccess = () => resolve()
          req.onerror = () => reject(req.error)
          req.onblocked = () => {
            console.warn(
              `[afterEach] IndexedDB delete blocked for "${name}" — data may persist`,
            )
            resolve()
          }
        })
      }),
    )
    // `clear()` covers `migration-strategy` and `migration-prompted` along with
    // `data-mode` and the onboarding flag — there is no key here worth keeping.
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can switch from offline to cloud mode and clear & import their local data', async ({
  page,
  request,
  baseURL,
}) => {
  // NO `test.setTimeout` HERE, AND THAT WAS MEASURED RATHER THAN ASSUMED. This
  // test does a cloud seed, two full document loads, a three-dialog UI walk, an
  // IndexedDB seed and a whole cloud import. Measured 2026-10-08 on this branch,
  // three consecutive runs at load average 2.3-4.8: 17.7s, 17.2s, 17.6s — inside
  // Playwright's default 30s budget. `settings/import-export-cloud.spec.ts`
  // raises it to 60000 on its one 36.5s round-trip test; this one does not need
  // that, and leaving the default in place is what lets a future slowdown report
  // itself.

  // ── Given a cloud account holding one row the local pantry does not name ────
  // Only `clear` deletes it. See `CLOUD_DESTINATION` above: without this seed
  // the mutation check that presses "Overwrite conflicts" instead passes.
  await seedCloudFixture(request, CLOUD_DESTINATION)
  expect(await readCloudItemNamesById(request)).toEqual({
    [CLOUD_ONLY_ITEM_ID]: CLOUD_ONLY_ITEM_NAME,
  })

  // ── And a local pantry on the SAME origin the cloud app runs on ──────────────
  // THE LOCAL-MODE BOOT MUST COME BEFORE THE SEED, AND THAT WAS MEASURED.
  // `main.tsx` line 107 calls `db.open()` only when the mode it read at line 27
  // is `local`, so in cloud mode Dexie has never created the schema. Measured
  // 2026-10-08 on the cloud origin: in cloud mode `indexedDB.databases()` lists
  // only `Player1InventoryCloudCache`, and after `data-mode=local` plus a reload
  // it lists `Player1Inventory` at IDB version 180 (Dexie v18) with all eleven
  // stores. Seeding before that boot would make `indexedDB.open` create an empty
  // database with no object stores, and `seedRows` would throw `NotFoundError`.
  await page.goto('/')
  await page.evaluate(() => {
    // DATA_MODE_STORAGE_KEY in apps/web/src/lib/dataMode.ts. `main.tsx` line 27
    // reads it once per document load, and the cloud project's `storageState`
    // applies at context creation only, so this write plus a reload sticks.
    localStorage.setItem('data-mode', 'local')
  })
  await page.reload()
  await page.waitForLoadState('load')
  await seedLocalFixture(page, LOCAL_PANTRY)

  // The local seed really landed. A seed that wrote nothing would make the `clear`
  // import copy an empty pantry up, and the final readback would fail several
  // steps later with no hint that the seed was the cause. These two assertions
  // make the failure name the seed.
  expect((await readRows(page, 'items')) as unknown as ItemRow[]).toEqual([
    expect.objectContaining({ id: ITEM_ID, name: ITEM_NAME }),
  ])
  expect(
    ((await readRows(page, 'locations')) as unknown as { name: string }[])
      .map((row) => row.name)
      .sort(),
  ).toEqual(
    [
      FIXTURE_DEFAULT_LOCATION_NAME,
      ...FIXTURE_NON_DEFAULT_LOCATION_NAMES,
    ].sort(),
  )

  // ── When the user walks the switch flow and picks "Clear & import" ───────────
  // SCOPED TO role="alertdialog" THROUGHOUT. `DataModeCard`'s three dialogs are
  // built on src/components/ui/alert-dialog.tsx (Radix `AlertDialog`), while
  // `ImportCard`'s conflict dialog on the same page is a Radix `Dialog` with
  // role="dialog". The role is what keeps "Clear & import" — the same visible
  // string in both — from matching the wrong one. Only one of the three
  // alertdialogs is open at a time.
  //
  // `DataModeCard` lives in the 👤 Account view of the desktop sidebar (since
  // H1; Account since MCP plan PR 3a). The old `/settings` page now redirects
  // to `/settings/household`, which has no
  // data mode card. `openAccountSidebar` opens the view on the pantry (`/`), so
  // the reload `doEnableSwitch` triggers lands on the pantry, and the
  // auto-import runs there.
  //
  // Running the copy ON THE PANTRY is what this test needs to keep doing. Until
  // 2026-10-31 a copy there failed with "The copy failed: The operation was
  // aborted." after every row was written: the cache refresh at the end of
  // `importCloudData` unmounted the pantry's views, and Apollo aborted their
  // refetches. The bug is older than H1 — a production sign-in also lands on
  // `/` — but before H1 this spec reloaded onto `/settings`, where no pantry
  // query is active, so it could not see it. See
  // docs/global/bugs/2026-10-31-bug-cloud-copy-aborted-on-pantry.md.
  await new SettingsPage(page).openAccountSidebar()
  const dialog = page.getByRole('alertdialog')

  // t('settings.dataMode.local.enableButton') = "Switch..."
  await page.getByRole('button', { name: 'Switch...' }).click()
  // t('settings.dataMode.enableDialog.enable') = "Switch to cloud"
  await dialog.getByRole('button', { name: /switch to cloud/i }).click()
  // t('settings.dataMode.enableCopyDialog.yes') = "Yes, copy data"
  await dialog.getByRole('button', { name: 'Yes, copy data' }).click()
  // t('settings.dataMode.enableStrategyDialog.clearAndImport') = "Clear & import"
  await dialog.getByRole('button', { name: 'Clear & import' }).click()

  // ── The stored copy asks first (owner decision O22-A) ───────────────────────
  // After the reload the copy does not start by itself any more. It asks
  // "Copy your offline data into {household}?", naming the E2E user's
  // household. The user owns it, so there is no "shared" line.
  // t('settings.postLoginMigration.confirmTitle')
  await expect(
    page.getByRole('heading', { name: /^Copy your offline data into / }),
  ).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/This household is shared/)).not.toBeVisible()
  // t('settings.postLoginMigration.copyHere') = "Copy into this household"
  await page.getByRole('button', { name: 'Copy into this household' }).click()

  // ── A `clear` copy asks for the household name (owner decision O40) ────────
  // Copy into this household opens a second confirm, `DeleteButton`'s typed-name mode in
  // `PostLoginMigrationDialog`. Its own "Copy into this household" stays disabled until the
  // household name is typed exactly, and nothing is cleared before.
  const { household } = await makeGql(request)<{
    household: { name: string }
  }>(`query { household { name } }`)
  const nameConfirm = page.getByRole('alertdialog')
  // t('settings.household.danger.typeName') = "Type {{name}} to confirm"
  await expect(
    nameConfirm.getByLabel(`Type ${household.name} to confirm`),
  ).toBeVisible()
  const copyConfirm = nameConfirm.getByRole('button', {
    name: 'Copy into this household',
  })
  await expect(copyConfirm).toBeDisabled()
  expect(await readCloudItemNamesById(request)).toEqual({
    [CLOUD_ONLY_ITEM_ID]: CLOUD_ONLY_ITEM_NAME,
  })
  await nameConfirm.getByRole('textbox').fill(household.name)
  await copyConfirm.click()

  // ── Then the auto-import branch runs, and it is SEEN running ─────────────────
  // ASSERTING THE MECHANISM, NOT ONLY THE OUTCOME. This dialog renders only
  // while `usePostLoginMigration`'s state is `auto-importing`
  // (PostLoginMigrationDialog.tsx), which only the stored-strategy branch of the
  // hook's effect can set. Data that arrived by any other route would leave this
  // dialog unrendered.
  // t('settings.postLoginMigration.autoImporting') = "Copying local data to cloud…"
  await expect(page.getByText('Copying local data to cloud…')).toBeVisible()

  // And the keys the flow is steered by end up consumed.
  //
  // THIS PAIR IS WHAT PROVES THE HOOK RAN TO COMPLETION, and neither half proves
  // it alone. `migration-strategy` is removed on both the success and the failure
  // path of the auto-import; `migration-prompted` is written on success, and also
  // by the hook's OTHER branch when there is no strategy and no local item. Only
  // a successful auto-import does both.
  await expect
    .poll(() => readMigrationKeys(page), { timeout: 60000, intervals: [500] })
    .toEqual({ mode: 'cloud', strategy: null, prompted: '1' })

  // And the user is not told the copy failed, nor asked to copy again.
  // These two are WEAK on their own: before the 2026-10-31 fix the error dialog
  // showed for about 100 ms and was then replaced by the prompt, so an absence
  // check can pass on timing alone. The key pair above is what proves success.
  // They follow it so the page has settled first.
  // t('settings.postLoginMigration.errorTitle') = "Copy failed"
  await expect(page.getByText('Copy failed')).not.toBeVisible()
  // Since 2026-11-19 the question with no stored strategy has the same title
  // as the stored copy's question, naming the household
  // (docs/global/bugs/2026-11-19-bug-manual-import-names-no-household.md).
  // t('settings.postLoginMigration.confirmTitle') = "Copy your offline data into {{household}}?"
  await expect(
    page.getByRole('heading', { name: /^Copy your offline data into / }),
  ).not.toBeVisible()

  // ── And the local pantry REPLACED the cloud account's contents ──────────────
  // EXACTLY the payload's one item. The absence of `Cloud Only Item` is what
  // only `clear` can produce — `replace` and `skip` both leave it where it is.
  expect(await readCloudItemNamesById(request)).toEqual({
    [ITEM_ID]: ITEM_NAME,
  })

  // All three locations, each holding its OWN quantities.
  //
  // The default's expected name is the DESTINATION's, not the fixture's.
  // `clearAllData` deletes every `Location` row and creates a fresh "Home" in
  // the same transaction (households H3a task 3.10). On `clear` the local
  // default row (`'local'`) is put on that new "Home" with no question
  // (households H4 decision O2), so it is not sent as a new location, and the
  // backup's "Fixture Home" name does not survive in cloud mode. Since that
  // "Home" now holds the default's rows, the empty-Home delete of decision 6
  // leaves it alone.
  await expectFixtureStockPerLocation(
    page,
    request,
    baseURL,
    ITEM_ID,
    destinationDefaultLocationName(baseURL),
  )
})

// THE OTHER DIRECTION: CLOUD → LOCAL (households H4 task E.5, decision T18).
//
// Settings → "Switch..." (cloud mode) → "Copy" → "Append" copies the cloud
// household into local IndexedDB and reloads in local mode
// (`DataModeCard.doSwitch`). The cloud ACTIVE location becomes local "My Home"
// (id `'local'`), and every other cloud location keeps its own id. Before E.5
// the cloud location FIRST by `order` went there, whichever one the user was
// on.
//
// THE FIXTURE MUST MAKE THE TWO RULES DISAGREE. "Home" is first by order and
// "Garage" is the active location. With the user on Home, "the active one" and
// "the first one" would be the same location, and the test could not fail.
// The two stock rows carry different quantities for the same reason.
//
// UNTIL TASK E.6 NO SPEC COULD DRIVE THIS. `DataModeCard` left its whole cloud
// section out in E2E mode, because its Sign Out flow calls `useClerk()` and the
// E2E build has no `ClerkProvider`. E.6 moved `useClerk()` into a wrapper, so
// the E2E build now renders the Switch button and its copy flow, without Sign
// Out. A production change made for a test, like `PostLoginMigrationDialog`'s
// (e2e/CLAUDE.md).
test('user switching from cloud to offline with a copy gets their current location as My Home', async ({
  page,
  request,
}) => {
  const gql = makeGql(request)

  // Given a cloud household with "Home" (first by order) and "Garage", and one
  // item with 2 packed at Home and 7 at Garage
  const { locations } = await gql<{ locations: { id: string }[] }>(
    `query { locations { id } }`,
  )
  const homeId = locations[0]?.id
  if (!homeId) throw new Error('no location after first sign-in')
  const { createLocation: garage } = await gql<{
    createLocation: { id: string }
  }>(`mutation ($name: String!) { createLocation(name: $name) { id } }`, {
    name: 'Garage',
  })
  const { createItem: item } = await gql<{ createItem: { id: string } }>(
    `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`,
    { input: { name: 'Copied Flour' } },
  )
  for (const [locationId, packedQuantity] of [
    [homeId, 2],
    [garage.id, 7],
  ] as const) {
    await gql(
      `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
        upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
      }`,
      {
        itemId: item.id,
        locationId,
        input: { packedQuantity, unpackedQuantity: 0, targetQuantity: 10 },
      },
    )
  }

  // And the user is on Garage
  await page.goto('/')
  const switcher = page
    .getByRole('navigation', { name: 'Sidebar navigation' })
    .getByRole('button', { name: /switch location/i })
  await switcher.click()
  await page.getByRole('menuitem', { name: 'Garage' }).click()
  await expect(switcher).toContainText('Garage')

  // When they switch to offline mode and copy their cloud data
  await new SettingsPage(page).openAccountSidebar()
  await page.getByRole('button', { name: 'Switch...' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(
    dialog.getByText('Copy your cloud data to local storage?'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Copy', exact: true }).click()
  await dialog.getByRole('button', { name: /Append — keep both/ }).click()

  // Then the app reloads in local mode with both stock rows copied. Read with
  // a poll: the page reloads under the reads, and a read during the reload
  // throws.
  const stockByLocation = async () => {
    try {
      const mode = await page.evaluate(() => localStorage.getItem('data-mode'))
      if (mode !== 'local') return null
      const rows = (await readRows(page, 'itemStocks')) as unknown as {
        itemId: string
        locationId: string
        packedQuantity: number
      }[]
      return Object.fromEntries(
        rows
          .filter((row) => row.itemId === item.id)
          .map((row) => [row.locationId, row.packedQuantity]),
      )
    } catch {
      return null
    }
  }
  // Garage's 7 is at local "My Home"; Home's 2 kept Home's cloud id
  await expect
    .poll(stockByLocation, { timeout: 30000 })
    .toEqual({ local: 7, [homeId]: 2 })

  // And no local location has Garage's cloud id: Garage BECAME "My Home"
  const localLocationIds = (
    (await readRows(page, 'locations')) as unknown as { id: string }[]
  )
    .map((row) => row.id)
    .sort()
  expect(localLocationIds).toEqual(['local', homeId].sort())
})
