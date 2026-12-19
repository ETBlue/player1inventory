import { expect, type Page, test } from '@playwright/test'
import { injectAxe } from 'axe-playwright'
import {
  CLIENT_API_LEVEL,
  CLIENT_API_LEVEL_HEADER,
  CLIENT_API_LEVEL_PARAM,
  CLIENT_TOO_OLD,
  CLOUD_GRAPHQL_URL,
  CLOUD_GRAPHQL_WS_URL,
  E2E_USER_ID,
} from '../constants'
import { checkDialogA11y } from '../helpers/axe'
import { cleanupCloudData } from '../helpers/cloudTeardown'

// ── WHAT THIS FILE PROVES ────────────────────────────────────────────────────
//
// The client version check (design
// docs/global/pwa/2026-12-10-client-version-check-design.md), on the real
// server. The cloud E2E server runs with `E2E_MIN_CLIENT_API_LEVEL=2`
// (`playwright.config.ts`), so a request or socket below level 2 is refused.
//
// | Test | What                                                              |
// |------|-------------------------------------------------------------------|
// | 1    | API: no header and level 0 get `CLIENT_TOO_OLD`, even for a query |
// |      | that selects a field the schema does not have; the web's level    |
// |      | gets data                                                         |
// | 2    | a page whose HTTP requests say level 0 shows "A new version of    |
// |      | the app is ready", reloads by itself ONCE, and then waits for the |
// |      | button. A press on Reload reloads once more                       |
// | 3    | the same for the live socket alone: HTTP sends the real level,    |
// |      | `connection_init` says 0, the server closes with 4426             |
// | 4, 5 | axe, light and dark, of the screen                                |
//
// Every cloud spec also proves the web sends the level: with the minimum at
// 1, a web that sent nothing would fail them all.
//
// ── COUNTING PAGE LOADS ──────────────────────────────────────────────────────
//
// An init script adds 1 to `sessionStorage['e2e-page-loads']` at the start of
// every load. The E2E web has no service worker, so `reloadToNewVersion` only
// calls `location.reload()`. The first refusal reloads (load 2), the second
// does not, because the tab's marker holds this level.

const LOADS_KEY = 'e2e-page-loads'
const HEADING = 'A new version of the app is ready'

async function countLoads(page: Page) {
  await page.addInitScript((key) => {
    const n = Number(sessionStorage.getItem(key) ?? '0') + 1
    sessionStorage.setItem(key, String(n))
  }, LOADS_KEY)
}

/**
 * The page-load count, or -1 while a reload is between two documents (the
 * old document is gone, so `evaluate` throws; `expect.poll` tries again).
 */
async function loads(page: Page) {
  try {
    return await page.evaluate(
      (key) => Number(sessionStorage.getItem(key) ?? '0'),
      LOADS_KEY,
    )
  } catch {
    return -1
  }
}

/** Every `/graphql` HTTP request of the page says level 0, like an old web. */
async function sendOldLevelOverHttp(page: Page) {
  await page.route(CLOUD_GRAPHQL_URL, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.continue({
      headers: { ...route.request().headers(), [CLIENT_API_LEVEL_HEADER]: '0' },
    })
  })
}

/** The page's socket says level 0 in `connection_init`; the rest passes. */
async function sendOldLevelOverSocket(page: Page) {
  await page.routeWebSocket(CLOUD_GRAPHQL_WS_URL, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((message) => {
      const text = typeof message === 'string' ? message : message.toString()
      const parsed = JSON.parse(text) as {
        type?: string
        payload?: Record<string, unknown>
      }
      if (parsed.type === 'connection_init') {
        parsed.payload = { ...parsed.payload, [CLIENT_API_LEVEL_PARAM]: 0 }
        server.send(JSON.stringify(parsed))
        return
      }
      server.send(message)
    })
  })
}

async function expectScreenAfterOneReload(page: Page) {
  // Then the screen shows, after exactly one reload by itself
  await expect(
    page.getByRole('heading', { level: 1, name: HEADING }),
  ).toBeVisible()
  await expect.poll(() => loads(page)).toBe(2)
  await expect(page.getByRole('button', { name: 'Reload' })).toBeEnabled()

  // And a press on Reload reloads once more, and the screen shows again
  // ("Reload": t('clientTooOld.reload'))
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => loads(page)).toBe(3)
  await expect(
    page.getByRole('heading', { level: 1, name: HEADING }),
  ).toBeVisible()
  // The tab's marker is this web's level: the reason it did not loop
  expect(
    await page.evaluate(() => sessionStorage.getItem('client-too-old-reload')),
  ).toBe(String(CLIENT_API_LEVEL))
}

test.beforeEach(async ({ page, request }) => {
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
  await cleanupCloudData(request)
})

test('server refuses a request below the minimum with CLIENT_TOO_OLD, before it validates the query', async ({
  request,
}) => {
  // A field the schema does not have, like `Item.note` after notes PR 8
  const OLD_QUERY = '{ items { id removedFieldOfAnOldWeb } }'
  const NEW_QUERY = '{ items { id } }'

  async function send(query: string, level?: string) {
    const response = await request.post(CLOUD_GRAPHQL_URL, {
      headers: {
        'x-e2e-user-id': E2E_USER_ID,
        'Content-Type': 'application/json',
        ...(level === undefined ? {} : { [CLIENT_API_LEVEL_HEADER]: level }),
      },
      data: { query },
    })
    return {
      status: response.status(),
      ...((await response.json()) as {
        data?: unknown
        errors?: { extensions?: { code?: string } }[]
      }),
    }
  }

  // No header (a web from before the check), level 0, and level 1 (a web
  // from before plan PR L3 removed `Item.wikidataUrl`): refused
  for (const level of [undefined, '0', '1']) {
    const answer = await send(OLD_QUERY, level)
    expect(answer.errors?.[0]?.extensions?.code).toBe(CLIENT_TOO_OLD)
    // 200, so Apollo Client reads it as a GraphQL error (design D4)
    expect(answer.status).toBe(200)
  }

  // The web's level, with a field the schema does not have: a validation
  // error (HTTP 400), not CLIENT_TOO_OLD (a negative control for the level
  // check)
  const invalid = await send(OLD_QUERY, String(CLIENT_API_LEVEL))
  expect(invalid.errors?.[0]?.extensions?.code).toBe(
    'GRAPHQL_VALIDATION_FAILED',
  )
  expect(invalid.status).toBe(400)

  // The web's level with a valid query: data
  const ok = await send(NEW_QUERY, String(CLIENT_API_LEVEL))
  expect(ok.status).toBe(200)
  expect(ok.errors).toBeUndefined()
  expect(ok.data).toEqual({ items: [] })
})

test('user sees the new-version screen when the server refuses the page, and the page reloads by itself only once', async ({
  page,
}) => {
  // Given the page's HTTP requests say level 0, like an old web
  await countLoads(page)
  await sendOldLevelOverHttp(page)

  // When the page opens
  await page.goto('/')

  await expectScreenAfterOneReload(page)
})

test('user sees the new-version screen when the server closes the live socket as too old', async ({
  page,
}) => {
  // Given HTTP sends the real level, and only the socket says level 0
  await countLoads(page)
  await sendOldLevelOverSocket(page)

  // When the page opens (its live socket connects at once)
  await page.goto('/')

  await expectScreenAfterOneReload(page)
})

for (const theme of ['light', 'dark'] as const) {
  test(`new-version screen passes axe (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    if (theme === 'dark') {
      await page.addInitScript(() => {
        localStorage.setItem('theme-preference', 'dark')
      })
    }
    await countLoads(page)
    await sendOldLevelOverHttp(page)
    await page.goto('/')
    // Wait for the one reload by itself, so axe runs on the page that stays
    await expect.poll(() => loads(page)).toBe(2)
    await expect(
      page.getByRole('heading', { level: 1, name: HEADING }),
    ).toBeVisible()
    await injectAxe(page)
    // The screen covers the window (`fixed inset-0`), like a dialog. In dark
    // mode axe then measures the Reload button at 4.01:1 (#434343 on
    // #00b7bf): the KNOWN `opacity-90` defect of filled buttons
    // (`KNOWN_FILLED_BUTTON_CONTRAST`, e2e/helpers/axe.ts). So this scan
    // leaves the filled button out of `color-contrast` only; every other
    // rule, and contrast on every other element, still runs.
    await checkDialogA11y(page, 'main')
  })
}
