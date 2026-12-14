import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

import type { APIRequestContext, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { CLOUD_WEB_URL } from '../../constants'
import {
  destinationDefaultLocationName,
  expectFixtureStockPerLocation,
  FIXTURE_DEFAULT_LOCATION_NAME,
  FIXTURE_STOCK_BY_LOCATION,
} from '../../helpers/backupAssertions'
import { seedCloudFixture } from '../../helpers/cloudSeed'
import { cleanupCloudData } from '../../helpers/cloudTeardown'
import type { Fixture } from '../../helpers/fixture'
import { seedLocalFixture } from '../../helpers/localSeed'
import { readRows } from '../../helpers/locationSeed'
import { readStockAt, readStocksForItem } from '../../helpers/stockReadback'
import { SettingsPage } from '../../pages/SettingsPage'
import { makeGql } from '../../utils/cloud'

// THE FIRST E2E COVERAGE OF THE `clear` AND `replace` IMPORT STRATEGIES.
//
// Until this file, only `skip` had ever run end to end. Both older import specs
// (`import-export-local.spec.ts`, `import-export-cloud.spec.ts`) start from an
// empty destination, so their payload raises no conflict, `ImportCard` never
// shows its conflict dialog, and `ImportCard.tsx`'s own no-conflict branch runs
// `skip` every time. `clear` matters most: it is the only strategy that calls
// `clearAllData` (cloud) / eleven `db.<table>.clear()` calls (local), and
// nothing had ever executed that.
//
// WHAT MAKES THE DIALOG APPEAR. `detectConflicts` (apps/web/src/lib/importData.ts)
// matches items by id OR by lowercased name. The destination seed below holds the
// backup's first item id under a DIFFERENT name, so the two match by id and
// `hasConflicts` is true. Nothing else in the seed is named by the backup, so
// `items` is the only entity type that conflicts — which is what makes the
// `replace` test's passes mixed in a way this file can describe exactly.
//
// THIS FILE RUNS IN BOTH PROJECTS. The flow is mode-neutral, and `importLocalData`
// has its own `clear` and `replace` branches, so the `local` run is the only thing
// that exercises the Dexie write path against a real IndexedDB. Every cloud-only
// call (`cleanupCloudData`, `seedCloudFixture`, `makeGql`) is guarded on
// `baseURL === CLOUD_WEB_URL`.

const FIXTURE_PATH = path.resolve(
  __dirname,
  '../../fixtures/strategy-backup.json',
)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backup = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf-8')) as any

/** The backup item that MATCHES a row the destination already holds, by id. */
const COLLIDING_ITEM_ID = 'aaaaaaaa-0000-0000-0000-000000000004'
const COLLIDING_ITEM_BACKUP_NAME = 'Fixture Item'
/**
 * The name the DESTINATION gives that same id.
 *
 * It MUST differ from `COLLIDING_ITEM_BACKUP_NAME`. Were the two equal, "the
 * backup's row was written" and "the destination's row was left alone" would
 * give the same answer, and no name assertion below could fail.
 */
const COLLIDING_ITEM_SEED_NAME = 'Stale Name'

/**
 * The backup item the destination does NOT hold.
 *
 * ITS WHOLE PURPOSE IS TO MAKE THE `replace` FIXTURE MIXED. `partitionPayload`
 * sends a non-conflicting row to `toCreate` and a conflicting one to `toUpsert`,
 * so with this item present the `items` entity type has rows on BOTH passes.
 * A fixture where every item collides leaves `toCreate.items` empty, and then
 * issue #330 — `runBulkBatches` built its batch key as `${spec.entityType}:${i}`
 * with no mode term, so the two passes shared one key space — cannot show at
 * all. The key is now `${mode}:${spec.entityType}:${i}`, and this item is what
 * keeps the guard able to fail.
 */
const NEW_ITEM_ID = 'aaaaaaaa-0000-0000-0000-000000000104'
const NEW_ITEM_NAME = 'Backup New Item'

/**
 * The destination item the backup does not name at all.
 *
 * This row is what tells the three strategies apart: `clear` deletes it,
 * `replace` and `skip` keep it.
 */
const SEED_ONLY_ITEM_ID = 'bbbbbbbb-0000-0000-0000-000000000001'
const SEED_ONLY_ITEM_NAME = 'Seed Only Item'

/**
 * The destination's own quantities for the colliding item.
 *
 * NOTHING LIKE THE BACKUP'S (which are 2 / 4 / 1 at the default location — see
 * `FIXTURE_STOCK_BY_LOCATION` in helpers/backupAssertions.ts). Equal numbers
 * would make "the backup's quantities won" and "the destination's were kept"
 * the same answer.
 */
const SEED_COLLIDING_STOCK = {
  packedQuantity: 90,
  targetQuantity: 91,
  refillThreshold: 9,
}

/** The destination's own quantities for the row no strategy should rewrite. */
const SEED_ONLY_STOCK = {
  packedQuantity: 1,
  targetQuantity: 2,
  refillThreshold: 0,
}

/**
 * The destination, written the same way in both modes (helpers/fixture.ts).
 *
 * ONE LOCATION ONLY, named like the destination's own home location ("My Home"
 * in local, "Home" in cloud), so `seedCloudFixture` does not rename it. The
 * backup brings
 * three locations of its own: its default (`'local'`) lands on this one (in
 * cloud the user picks it in "Import into which location?"), and
 * "Fixture Office" / "Fixture Cabin" are created with the backup's own ids. That
 * is the shape `helpers/backupAssertions.ts` was written for, and it is also the
 * only shape a static backup file can assert in cloud mode — `seedCloudFixture`
 * creates a non-default location through `createLocation`, which assigns a
 * server cuid that no fixture file can name in advance.
 */
const destination = (baseURL: string | undefined): Fixture => ({
  locations: [
    {
      key: 'home',
      name: destinationDefaultLocationName(baseURL),
      isDefault: true,
    },
  ],
  vendors: [],
  items: [
    { id: COLLIDING_ITEM_ID, name: COLLIDING_ITEM_SEED_NAME },
    { id: SEED_ONLY_ITEM_ID, name: SEED_ONLY_ITEM_NAME },
  ],
  stocks: [
    { itemId: COLLIDING_ITEM_ID, location: 'home', ...SEED_COLLIDING_STOCK },
    { itemId: SEED_ONLY_ITEM_ID, location: 'home', ...SEED_ONLY_STOCK },
  ],
  shelves: [],
  recipes: [],
})

const isCloud = (baseURL: string | undefined) => baseURL === CLOUD_WEB_URL

/**
 * The name the default location answers to after a `clear` or `replace` import.
 * It is NOT the same in the two modes, and both answers are correct.
 *
 * `importLocations` (importData.ts) `bulkPut`s the whole location list for any
 * strategy that is not `skip`, so the LOCAL default row — the `'local'`
 * sentinel — takes the backup's name, "Fixture Home". In CLOUD the backup's
 * `'local'` row is put on an existing location: the new "Home" on `clear`
 * (households H4 decision O2), the location picked in "Import into which
 * location?" on `replace`. That location keeps its own name, "Home".
 */
function expectedDefaultLocationName(baseURL: string | undefined): string {
  return isCloud(baseURL)
    ? destinationDefaultLocationName(baseURL)
    : FIXTURE_DEFAULT_LOCATION_NAME
}

type ItemRow = { id: string; name: string }

/**
 * `Record<itemId, itemName>` for every item the current backend holds.
 *
 * Mode-aware for the reason `helpers/stockReadback.ts` is: a cloud run has no
 * IndexedDB, so `readRows(page, 'items')` returns `[]` there and every assertion
 * built on it would pass against any implementation at all.
 */
async function readItemNamesById(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<Record<string, string>> {
  const rows: ItemRow[] = isCloud(baseURL)
    ? (
        await makeGql(request)<{ items: ItemRow[] }>(
          `query { items { id name } }`,
        )
      ).items
    : ((await readRows(page, 'items')) as unknown as ItemRow[])

  const byId: Record<string, string> = {}
  for (const row of rows) {
    if (byId[row.id] !== undefined) {
      throw new Error(`two items share the id "${row.id}"`)
    }
    byId[row.id] = row.name
  }
  return byId
}

/** Write `destination(baseURL)` into whichever backend this project runs against. */
async function seedDestination(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
): Promise<string> {
  const locationIds = isCloud(baseURL)
    ? await seedCloudFixture(request, destination(baseURL))
    : await seedLocalFixture(page, destination(baseURL))
  return locationIds.home
}

/**
 * The backup file still says what these tests assume.
 *
 * Checked inside the tests rather than at module scope, because `expect` throws
 * outside a test. Without this, editing `strategy-backup.json` could make both
 * tests assert something they no longer describe.
 */
function expectBackupPreconditions() {
  expect(
    (backup.items as ItemRow[]).map((item) => [item.id, item.name]),
  ).toEqual([
    [COLLIDING_ITEM_ID, COLLIDING_ITEM_BACKUP_NAME],
    [NEW_ITEM_ID, NEW_ITEM_NAME],
  ])
  // The backup must carry `itemStocks`, or `upgradeLegacyPayload` treats it as a
  // pre-v15 payload — it branches on `payload.itemStocks !== undefined`, NOT on
  // `version` — and synthesises one stock row per item. Every quantity asserted
  // below would then be measuring the synthesiser, not the import.
  expect(Array.isArray(backup.itemStocks)).toBe(true)
  expect(Array.isArray(backup.locations)).toBe(true)
  // And neither of the two items the backup brings may be the seed-only row.
  expect(backup.items.map((item: ItemRow) => item.id)).not.toContain(
    SEED_ONLY_ITEM_ID,
  )
}

test.beforeEach(async ({ page }) => {
  // `__root.tsx` redirects an empty account to /onboarding, which would hide
  // the import card the moment the seed is cleared.
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
})

test.beforeEach(async ({ request, baseURL }) => {
  if (isCloud(baseURL)) await cleanupCloudData(request)
})

test.afterEach(async ({ page, baseURL }) => {
  // Cloud mode: nothing to clean here. Each test cleans up in its own
  // beforeEach (E2E speed plan, decision D7).
  if (isCloud(baseURL)) return
  await page.goto('/')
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
    localStorage.clear()
    sessionStorage.clear()
  })
})

test('user can clear existing data and import a backup over it', async ({
  page,
  request,
  baseURL,
}) => {
  // 60s, measured. On 2026-10-08 this test took 18.1s in `cloud` and had no
  // `test.setTimeout`, so that a slowdown would report itself. It did: on
  // 2026-11-18 (households H5b) it failed the 30s budget in one run of the
  // full gate, and took 30.4s when its file ran alone at load average 1.9.
  // A trace that day: the import alone took 15.0s (`importCheck` 1.4s,
  // `clearAllData` 1.9s, then 12 bulk mutations of 0.6 to 1.8s each against
  // the shared Neon test database). `importCheck` and the per-batch role
  // checks arrived with households H4. The whole file takes 7.3s in `local`.
  test.setTimeout(60000)
  const settings = new SettingsPage(page)
  const mode = isCloud(baseURL) ? 'cloud' : 'local'
  expectBackupPreconditions()

  // Given a destination holding one id the backup names and one it does not
  const defaultLocationId = await seedDestination(page, request, baseURL)
  expect(await readItemNamesById(page, request, baseURL)).toEqual({
    [COLLIDING_ITEM_ID]: COLLIDING_ITEM_SEED_NAME,
    [SEED_ONLY_ITEM_ID]: SEED_ONLY_ITEM_NAME,
  })
  expect(
    await readStockAt(
      page,
      request,
      baseURL,
      COLLIDING_ITEM_ID,
      defaultLocationId,
    ),
  ).toMatchObject(SEED_COLLIDING_STOCK)

  // When the backup is chosen, the conflict dialog reports the item match.
  // ASSERTING THE MECHANISM, not only the outcome: a dialog that never opened,
  // or one that found a conflict in some other entity type, would change which
  // passes `partitionPayload` fills and so change what this test proves.
  await settings.navigateTo()
  await settings.triggerImport(FIXTURE_PATH)
  const dialog = settings.getConflictDialog()
  // t('settings.import.conflictDialog.title') = "Conflicts detected"
  await expect(
    dialog.getByRole('heading', { name: 'Conflicts detected' }),
  ).toBeVisible()
  await expect(dialog).toContainText('Items (1):')
  await expect(dialog).toContainText(COLLIDING_ITEM_BACKUP_NAME)

  // And "Clear & import" is pressed. In cloud it asks for the household
  // name first, typed exactly (owner decision O40, households H6 task K.0):
  // its confirm is disabled until then, and nothing is cleared before. Local
  // mode has no household, so the first press runs the import.
  const householdName = isCloud(baseURL)
    ? (
        await makeGql(request)<{ household: { name: string } }>(
          `query { household { name } }`,
        )
      ).household.name
    : null
  await settings.chooseClearAndImport(householdName, async () => {
    // While the confirm waits for the name, the seed is still all there
    expect(await readItemNamesById(page, request, baseURL)).toEqual({
      [COLLIDING_ITEM_ID]: COLLIDING_ITEM_SEED_NAME,
      [SEED_ONLY_ITEM_ID]: SEED_ONLY_ITEM_NAME,
    })
  })
  await settings.waitForImportDone(mode)

  // Then the account holds EXACTLY the backup's two items. This is the whole
  // proof: `skip` and `replace` both leave "Seed Only Item" where it is, so the
  // absence of that key here is what only `clear` can produce.
  expect(await readItemNamesById(page, request, baseURL)).toEqual({
    [COLLIDING_ITEM_ID]: COLLIDING_ITEM_BACKUP_NAME,
    [NEW_ITEM_ID]: NEW_ITEM_NAME,
  })

  // And its stock row went with it. Read by item rather than by location id,
  // because cloud's `clearAllData` deletes every Location row and creates a
  // new "Home" with a NEW cuid in the same transaction, so the id the seed
  // returned above no longer exists.
  expect(
    await readStocksForItem(page, request, baseURL, SEED_ONLY_ITEM_ID),
  ).toEqual([])

  // And the backup's three locations are back, each holding its own quantities
  await expectFixtureStockPerLocation(
    page,
    request,
    baseURL,
    COLLIDING_ITEM_ID,
    expectedDefaultLocationName(baseURL),
  )
})

test('user can replace the matching rows and keep everything else', async ({
  page,
  request,
  baseURL,
}) => {
  // 60s for the reason on the `clear` test above. Measured 13.5s in `cloud`
  // on 2026-10-08; 31.3s on 2026-11-18, when its file ran alone at load
  // average 1.9, and it failed the 30s budget in one run of the full gate.
  test.setTimeout(60000)
  const settings = new SettingsPage(page)
  const mode = isCloud(baseURL) ? 'cloud' : 'local'
  expectBackupPreconditions()

  // Given the same destination: one colliding id with the wrong name and wrong
  // quantities, and one row the backup does not mention
  const defaultLocationId = await seedDestination(page, request, baseURL)
  expect(
    await readStockAt(
      page,
      request,
      baseURL,
      COLLIDING_ITEM_ID,
      defaultLocationId,
    ),
  ).toMatchObject(SEED_COLLIDING_STOCK)

  // When the backup is chosen and "Replace matches" pressed
  await settings.navigateTo()
  await settings.triggerImport(FIXTURE_PATH)
  const dialog = settings.getConflictDialog()
  await expect(
    dialog.getByRole('heading', { name: 'Conflicts detected' }),
  ).toBeVisible()
  // Exactly one item conflicts, so `items` has rows on BOTH of `replace`'s
  // passes — the colliding one on upsert, "Backup New Item" on create.
  await expect(dialog).toContainText('Items (1):')
  await settings.chooseConflictStrategy('Replace matches')

  // And, in CLOUD only, the backup's default location (`'local'`) needs a
  // place: "Import into which location?" opens with the destination's home
  // location checked, and the user keeps it (households H4 decisions O3 and
  // T16). `clear` does not ask (O2), and local mode has no such dialog: there
  // `'local'` is local "My Home" already. Picking the seeded home keeps every
  // assertion below about `defaultLocationId` true.
  if (isCloud(baseURL)) {
    await expect(
      settings
        .getImportLocationDialog()
        .getByRole('radio', { name: destinationDefaultLocationName(baseURL) }),
    ).toBeChecked()
    await settings.chooseImportLocation(destinationDefaultLocationName(baseURL))
  }
  await settings.waitForImportDone(mode)

  const names = await readItemNamesById(page, request, baseURL)

  // Then nothing was deleted — this is what separates `replace` from `clear`
  expect(names[SEED_ONLY_ITEM_ID]).toBe(SEED_ONLY_ITEM_NAME)
  // And the backup's new item was created, on the create pass
  expect(names[NEW_ITEM_ID]).toBe(NEW_ITEM_NAME)
  // And those three are all there is
  expect(Object.keys(names).sort()).toEqual(
    [COLLIDING_ITEM_ID, NEW_ITEM_ID, SEED_ONLY_ITEM_ID].sort(),
  )

  // And the colliding item's own stock row was OVERWRITTEN by the backup's.
  //
  // THIS IS THE REAL COVERAGE OF `replace`, AND IT IS ASSERTED HERE, ON ITS OWN,
  // BEFORE THE SHARED HELPER BELOW. `partitionPayload` puts every stock row on
  // the UPSERT pass under `replace` and none on the create pass, so
  // `bulkUpsertItemStocks` (cloud) / `importItemStocks` (local) really runs: each
  // deletes the destination's row for the same `(itemId, locationId)` pair and
  // writes the backup's. Under `skip` that row is left alone —
  // `stocksForItems(payload, itemIdsOf(itemsToCreate))` excludes a conflicting
  // item's stock — so this reads the seeded 90 instead of the backup's 2.
  //
  // Written as its own assertion because `expectFixtureStockPerLocation` checks
  // the LOCATION NAMES first and fails there under `skip`, which would leave this
  // quantity claim unproven. Root CLAUDE.md asks for exactly that distinction: an
  // assertion no mutation can single out is not evidence.
  expect(
    await readStockAt(
      page,
      request,
      baseURL,
      COLLIDING_ITEM_ID,
      defaultLocationId,
    ),
  ).toMatchObject(FIXTURE_STOCK_BY_LOCATION.DEFAULT)

  // And every location holds its own numbers, with exactly one default
  await expectFixtureStockPerLocation(
    page,
    request,
    baseURL,
    COLLIDING_ITEM_ID,
    expectedDefaultLocationName(baseURL),
  )

  // And the row the backup never mentioned kept its own numbers. `replace` must
  // not touch it: it is on neither pass. The default location's id is still the
  // one the seed returned, because `replace` deletes no Location row.
  expect(
    await readStockAt(
      page,
      request,
      baseURL,
      SEED_ONLY_ITEM_ID,
      defaultLocationId,
    ),
  ).toMatchObject(SEED_ONLY_STOCK)

  // And the colliding item's own NAME.
  //
  // THE TWO MODES NOW AGREE, AND THIS IS THE REGRESSION GUARD FOR ISSUE #330,
  // fixed by PR "fix(import): put the pass in the batch key" on 2026-10-12.
  //
  // Both write "Fixture Item". Local mode always did: `importLocalData`'s
  // `replace` branch calls `db.items.bulkPut(toUpsert.items)` directly, with no
  // batch bookkeeping. Cloud mode used to keep "Stale Name", because
  // `runBulkBatches` (apps/web/src/lib/importData.ts) built its resume key as
  // `${spec.entityType}:${i}` with NO term for the pass, while `bulkCreate` and
  // `bulkUpsert` share one `ImportSession`. The create pass sent "Backup New
  // Item" as batch `items:0` and recorded that key; the upsert pass then found
  // `items:0` already present and SKIPPED its own batch, so `bulkUpsertItems`
  // was never called and the destination's row was never overwritten. The key
  // now carries the pass, so the two batches no longer collide.
  //
  // Dropping `mode` from that key again makes this line fail in `cloud` with
  // `Expected: "Fixture Item" / Received: "Stale Name"`. Measured 2026-10-12.
  //
  // The stock assertion above was never affected, and that is still true:
  // `partitionPayload` gives `itemStocks` zero batches on the create pass
  // (`toCreate.itemStocks` is a literal `[]` under `replace`), so the upsert
  // pass's `itemStocks:0` key was free even before the fix.
  expect(names[COLLIDING_ITEM_ID]).toBe(COLLIDING_ITEM_BACKUP_NAME)
})

test.describe('cart descriptions', () => {
  // Cloud only. A stored cart must reach `bulkUpsertShoppingCarts`:
  // `bulkCreateShoppingCarts` skips it. Local mode has no such choice, and
  // `lib/importData.carts.test.ts` tests it on IndexedDB.
  test.skip(({ baseURL }) => !isCloud(baseURL), 'cloud only')

  const COSTCO_ID = 'bbbbbbbb-0000-0000-0000-000000000011'
  const ALDI_ID = 'bbbbbbbb-0000-0000-0000-000000000012'

  type CartLink = { url: string; kind: string | null; title: string | null }
  type CartText = { description: string | null; links: CartLink[] }

  const textOf = (name: string): CartText => ({
    description: `${name} branch`,
    links: [
      {
        url: `https://${name.toLowerCase()}.example.com/`,
        kind: 'website',
        title: `${name} map`,
      },
    ],
  })

  // Three different texts, so each result below names where it came from
  const IN_FILE = textOf('File')
  const STORED_COSTCO = textOf('StoredCostco')
  const STORED_ALDI = textOf('StoredAldi')

  async function setCartText(
    request: APIRequestContext,
    locationId: string,
    vendorId: string,
    text: CartText,
  ) {
    await makeGql(request)(
      `mutation ($locationId: ID!, $vendorId: ID!, $description: String, $links: [LinkInput!]) {
        setCartDescription(locationId: $locationId, vendorId: $vendorId, description: $description, links: $links) { id }
      }`,
      { locationId, vendorId, ...text },
    )
  }

  /** The text of one cart as the SERVER has it, or undefined for no cart. */
  async function readCartText(
    request: APIRequestContext,
    cartId: string,
  ): Promise<CartText | undefined> {
    const { allCarts } = await makeGql(request)<{
      allCarts: (CartText & { id: string })[]
    }>(`query { allCarts { id description links { url kind title } } }`)
    const cart = allCarts.find((row) => row.id === cartId)
    return cart && { description: cart.description, links: cart.links }
  }

  test('user can replace with a backup and get its cart descriptions back', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    // Two page loads, an export and an import, as the tests above
    test.setTimeout(60000)
    const settings = new SettingsPage(page)

    // Given two vendors, each with a cart at Home, and a backup of Costco's text
    const { home } = await seedCloudFixture(request, {
      ...destination(baseURL),
      vendors: [
        { id: COSTCO_ID, name: 'Costco' },
        { id: ALDI_ID, name: 'Aldi' },
      ],
    })
    const costcoCart = `${home}:${COSTCO_ID}`
    const aldiCart = `${home}:${ALDI_ID}`
    await setCartText(request, home, COSTCO_ID, IN_FILE)
    await setCartText(request, home, ALDI_ID, STORED_ALDI)
    await settings.navigateTo()
    const downloadPath = await (await settings.triggerExport()).path()
    const file = JSON.parse(fs.readFileSync(downloadPath, 'utf-8')) as {
      shoppingCarts: (Partial<CartText> & { id: string })[]
    }
    expect(
      file.shoppingCarts.find((cart) => cart.id === costcoCart),
    ).toMatchObject({ description: IN_FILE.description })

    // And Aldi's row is as in a file from before cart descriptions: no keys
    const aldiRow = file.shoppingCarts.find((cart) => cart.id === aldiCart)
    if (!aldiRow) throw new Error('The backup has no cart of Aldi')
    delete aldiRow.description
    delete aldiRow.links
    const filePath = testInfo.outputPath('backup.json')
    fs.writeFileSync(filePath, JSON.stringify(file))

    // And Costco's text is changed after the backup
    await setCartText(request, home, COSTCO_ID, STORED_COSTCO)
    expect(await readCartText(request, costcoCart)).toEqual(STORED_COSTCO)

    // When the user imports the file with "Replace matches"
    await settings.triggerImport(filePath)
    await expect(
      settings
        .getConflictDialog()
        .getByRole('heading', { name: 'Conflicts detected' }),
    ).toBeVisible()
    await settings.chooseConflictStrategy('Replace matches')
    await settings.waitForImportDone('cloud')

    // Then Costco's cart has the text and links of the file
    await expect.poll(() => readCartText(request, costcoCart)).toEqual(IN_FILE)
    // And Aldi's cart, with no text keys in the file, keeps its stored ones
    expect(await readCartText(request, aldiCart)).toEqual(STORED_ALDI)
  })
})
