import { expect, type Locator, type Page, test } from '@playwright/test'
import { checkA11y, getViolations, injectAxe } from 'axe-playwright'
import { CLOUD_WEB_URL, PWA_WEB_URL } from '../constants'
import {
  AXE_OPTIONS,
  AXE_RUN_OPTIONS,
  checkA11yAllowingKnownTagBadgeDefects,
  checkDialogA11y,
  KNOWN_SECONDARY_OUTLINE_BADGE_CONTRAST,
} from '../helpers/axe'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { seedLocalFixture } from '../helpers/localSeed'
import { seedRows } from '../helpers/locationSeed'
import { PantryPage } from '../pages/PantryPage'
import { StockPagerPage } from '../pages/StockPagerPage'
import { AddFromTemplatePage } from '../pages/settings/AddFromTemplatePage'
import { TagConversionPage } from '../pages/settings/TagConversionPage'

// The axe rule set (`WCAG_AA_TAGS`, `AXE_RUN_OPTIONS`, `AXE_OPTIONS`) lives in
// `e2e/helpers/axe.ts`, with the history of why it is exactly those four tags.
// It moved there in households H5 task F.4, so a cloud spec can scan with the
// SAME rules (`location-switcher.spec.ts`, the View only badge): this file
// does not run in the `cloud` project.

// KNOWN PRE-EXISTING DEFECT — the filled destructive button (`variant="destructive"`,
// used for the confirm action inside the SHARED `DeleteButton`) fails contrast.
//
//   Criterion: WCAG 2.1 SC 1.4.3 Contrast (Minimum), Level AA — 4.5:1 for NORMAL text.
//              The button is `text-sm` (14px) `font-medium` (500), which is normal
//              text, not large (large = 18pt/24px, or 14pt/18.66px bold), so the 3:1
//              large-text allowance does not apply.
//              NOT SC 1.4.11 (non-text contrast): the button against the dialog
//              surface measures 3.78:1 light / 5.28:1 dark, both clearing that 3:1
//              bar. Do not cite 1.4.11 for this.
//   Measured:  3.92:1 light (axe: #f7f1f4 on #ac6185) · ~4.09:1 dark (modelled).
//
// ROOT CAUSE IS **`opacity-90`** ON THE `buttonVariants` BASE CLASS
// (`apps/web/src/components/ui/button.tsx:13`) — not the colour token. Every button
// in the app renders at 90%, so background AND label composite over the dialog
// surface; #f7f1f4 is simply white at 90% over #ac6185. The token itself PASSES as
// authored — `--importance-destructive-background` gives 5.20:1 light and 4.71:1
// dark — so re-darkening it would be the wrong repair and would restyle every
// destructive surface in the app. The button also passes on `hover:opacity-100`; it
// fails only at rest. (`disabled:opacity-50` is fine — disabled controls are exempt
// from 1.4.3.)
//
// Pre-existing and app-wide, not introduced here: reproduced identically on the
// Settings › Locations delete dialog, which predates the Stock-tab pager. It went
// unreported because no a11y test in the repo had ever opened a delete confirmation.
// The user has ruled the fix a follow-up on its own branch with its own visual review.
//
// SCOPE: this excludes the element from the **`color-contrast` rule only** (see
// `checkA11yAllowingKnownConfirmContrast` below), not from every rule. `button-name`,
// `target-size` and the aria rules still police that button. Excluding it outright
// would also hide any FUTURE violation on it.
//
// `target-size` in that list was FALSE until 2026-10-11. Axe ships it
// `enabled: false`, and both scans below ran with axe's defaults, so nothing was
// checking it. It runs now, because both scans name `wcag22aa` through
// `AXE_RUN_OPTIONS`.
//
// REMOVAL CONDITION — checkable: once `opacity-90` is removed/raised on the
// `buttonVariants` base class (or the confirm button opts out of it), delete this
// constant, delete `checkA11yAllowingKnownConfirmContrast`, and change both call
// sites back to `checkA11y(page, undefined, AXE_OPTIONS)`; the two dialog tests pass
// unaided once the composite clears 4.5:1. Note an `exclude` is silent — it will not
// announce the fix, so this has to be revisited deliberately.
const KNOWN_CONFIRM_CONTRAST_EXCLUSION = {
  exclude: [['.bg-importance-destructive-background']],
}

// Two scans instead of one, so a known defect is excluded from a single RULE
// rather than from every rule on that element.
//
// These use `getViolations`, not `checkA11y`. `checkA11y`'s third parameter is
// axe-playwright's own `AxeOptions` WRAPPER and it forwards only
// `axeOptions.axeOptions` to axe, while `getViolations(page, context, runOptions)`
// takes a bare axe `RunOptions`. So the two take DIFFERENT shapes: `AXE_OPTIONS`
// here, `AXE_RUN_OPTIONS` there. Both are built from `WCAG_AA_TAGS`, so the scans
// below cover the same effective rule set as the other 63 in this file, minus one
// rule on the given elements.
//
// Until 2026-10-11 the 63 siblings handed the bare `RunOptions` to `checkA11y`,
// which dropped it, and the two scans below passed no `runOnly` at all — so all 65
// ran with axe's defaults. They agreed by accident. Now they agree on purpose.
async function checkA11yExcludingContrastOn(
  page: import('@playwright/test').Page,
  exclude: string[][],
  label: string,
) {
  // 1. Every WCAG AA rule EXCEPT color-contrast, with nothing excluded — the
  //    excluded element(s) are still policed for accessible name, target size,
  //    aria validity and the rest.
  //
  //    `rules` beats `runOnly` for a named rule: axe checks
  //    `rules[id].enabled` BEFORE the tag filter (`ruleShouldRun` in
  //    axe.js:19856-19869), so color-contrast is off here even though
  //    `AXE_RUN_OPTIONS` selects it by tag.
  const nonContrast = await getViolations(page, undefined, {
    ...AXE_RUN_OPTIONS,
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(
    nonContrast.map((v) => v.id),
    'non-contrast a11y violations',
  ).toEqual([])

  // 2. color-contrast alone, excluding only the known-bad element(s) — so a
  //    contrast regression anywhere else on the page still fails the test.
  //    `runOnly.type === 'rule'` names one rule outright, so it needs no tag
  //    filter; color-contrast is a WCAG AA rule either way.
  const contrast = await getViolations(
    page,
    { exclude },
    { runOnly: { type: 'rule', values: ['color-contrast'] } },
  )
  expect(
    contrast.flatMap((v) => v.nodes.map((n) => n.target.join(' '))),
    label,
  ).toEqual([])
}

async function checkA11yAllowingKnownConfirmContrast(
  page: import('@playwright/test').Page,
) {
  await checkA11yExcludingContrastOn(
    page,
    KNOWN_CONFIRM_CONTRAST_EXCLUSION.exclude,
    'color-contrast violations outside the known destructive confirm button',
  )
}

// Prevent the empty-data redirect to /onboarding so tests can navigate to any
// page without being intercepted. Onboarding tests set this key themselves.
test.beforeEach(async ({ page, request, baseURL }) => {
  // Cloud mode: start from a clean account. The cleanup runs here only, not
  // in afterEach (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) await cleanupCloudData(request)
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
  })
})

test.afterEach(async ({ page, baseURL }) => {
  // Cloud mode: nothing to clean here. Each test cleans up in its own
  // beforeEach (E2E speed plan, decision D7).
  if (baseURL === CLOUD_WEB_URL) return
  // Local mode: clear IndexedDB, localStorage, and sessionStorage.
  // Navigate to the app origin so IndexedDB API is accessible, then clear all databases.
  // We must stay on the same origin to call indexedDB.databases().
  // Use onblocked to force-close any lingering connections before the delete proceeds.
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
          // If existing connections block deletion, the blocked event fires.
          // We resolve anyway since the app will be reset on next navigation.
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

// Pantry page (/)
test('user can view pantry page without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the pantry (home) page
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Desktop sidebar LocationSwitcher (variant="full").
// Every desktop scan in this file runs at 1280×720 and so already includes the
// sidebar switcher — but none of them *proves* it was on screen, so a regression
// that dropped it would leave them all green. This test asserts the trigger is
// visible first, then scans, pinning the coverage.
//
// It deliberately does NOT scan with the dropdown open: Radix's modal portal
// marks the rest of the page `aria-hidden` and renders the menu outside every
// landmark, which trips `aria-hidden-focus`, `landmark-one-main`, `region` and
// `page-has-heading-one`. Those are Radix `DropdownMenu` artifacts shared by
// every menu in the app, not anything specific to this component, and chasing
// them here would just add a fifth known failure to this file.
test('user can view the desktop sidebar location switcher without accessibility violations', async ({
  page,
}) => {
  // Given the pantry page at a desktop viewport, where the sidebar switcher shows
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await expect(
    page
      .getByRole('navigation', { name: 'Sidebar navigation' })
      .getByRole('button', { name: /switch location/i }),
  ).toBeVisible()

  // When axe scans the page with the switcher present
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Shopping page (/shopping)
test('user can view shopping page without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the shopping page
  await page.goto('/shopping')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Shopping > Vendor cart page (/shopping/:vendorId)
test('user can view vendor cart page without accessibility violations', async ({
  page,
}) => {
  // Given a seeded vendor
  const vendorId = await seedVendor(page)

  // Navigate to the vendor's cart page
  await page.goto(`/shopping/${vendorId}`)
  await page.waitForLoadState('networkidle')
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Cooking page (/cooking)
test('user can view cooking page without accessibility violations', async ({
  page,
}) => {
  // Given seeded recipe cards covering both stock-status states
  await seedCookingFixture(page)

  // Navigate to the cooking page, waiting until the unavailable card has
  // rendered so a seeding failure fails here rather than silently scanning
  // an empty page
  await page.goto('/cooking')
  await page.waitForLoadState('networkidle')
  await expect(page.getByText('0 / 2 at My Home')).toBeVisible()

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// A search that finds nothing (design guide, Patterns › Search, When nothing
// matches): the message names the query and has a Clear the search button.
// Cooking shows it like every item list, so one page scans the component.
for (const theme of ['light', 'dark'] as const) {
  test(`user can view a search that found nothing without accessibility violations (${theme})`, async ({
    page,
  }) => {
    // Given recipes, and a search for a name nothing has
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await seedCookingFixture(page)
    await page.goto('/cooking?q=pizza')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Nothing matches “pizza”')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Clear the search' }),
    ).toBeVisible()

    // When axe scans the page
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

// Household config page (/settings/household) with the household sidebar.
// It replaced the desktop `/settings` page in households H1: on desktop
// `/settings` only redirects here, so a scan of `/settings` would scan this
// page anyway, without saying so.
test('user can view household config page without accessibility violations', async ({
  page,
}) => {
  // Given the user opens the household config page
  await page.goto('/settings/household')
  await page.waitForLoadState('networkidle')
  // The page title and the household sidebar's Back are both on screen, so
  // the scan covers the page AND the household view of the sidebar
  await expect(
    page.getByRole('heading', { name: 'General', level: 1 }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('navigation', { name: 'Sidebar navigation' })
      .getByRole('button', { name: 'Back' }),
  ).toBeVisible()

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// "Add from template" (/settings/household/template, catalog templates plan
// PR T2): the overview with the stock box, the item picker, the preview and
// the summary, each scanned. Shared by the light and dark tests.
async function scanAddFromTemplate(page: Page) {
  await page.goto('/settings/household/template')
  await expect(
    page.getByRole('checkbox', { name: /Also stock them at/ }),
  ).toBeVisible()
  await injectAxe(page)
  await checkA11y(page, undefined, AXE_OPTIONS)

  await page.getByRole('button', { name: /^\d+ items/i }).click()
  await page.getByRole('checkbox', { name: 'Add Rice', exact: true }).click()
  // The item rows show template tags as tag badges. In light mode they hit
  // the known tag palette contrast defect (`KNOWN_TAG_BADGE_DEFECTS` in
  // helpers/axe.ts; the onboarding picker has the same rows). So every rule
  // runs on the whole page, and color-contrast runs without the tag badges.
  const other = await getViolations(page, undefined, {
    ...AXE_RUN_OPTIONS,
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(
    other.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
  ).toEqual([])
  const contrast = await getViolations(
    page,
    { include: [['body']], exclude: [['[class*="bg-tag-"]']] },
    { runOnly: { type: 'rule', values: ['color-contrast'] } },
  )
  expect(
    contrast.flatMap((v) =>
      v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`),
    ),
  ).toEqual([])
  await page
    .locator('#main-content')
    .getByRole('button', { name: 'Back', exact: true })
    .click()

  await page.getByRole('checkbox', { name: /Also stock them at/ }).click()
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByText('1 new item', { exact: true })).toBeVisible()
  await checkA11y(page, undefined, AXE_OPTIONS)

  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Added from the template' }),
  ).toBeVisible()
  await checkA11y(page, undefined, AXE_OPTIONS)
}

test('user can add from the template without accessibility violations', async ({
  page,
}) => {
  await scanAddFromTemplate(page)
})

// The emergency packs of "Add from template" (catalog templates plan PR T4):
// the Emergency packs view, the pack settings of the home stockpile (the
// place buttons, the number fields, "Also for"), the pack box in that view,
// the overview menu with the pack row, and the preview with the target
// lines. Light and dark.
for (const theme of ['light', 'dark'] as const) {
  test(`user can set up an emergency pack without accessibility violations (${theme})`, async ({
    page,
  }) => {
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    // Given the Emergency packs view of Add from template
    const template = new AddFromTemplatePage(page)
    await template.navigateTo()
    await template.openEmergencyPacks()
    if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The pack settings of the home stockpile
    await page.getByRole('button', { name: 'Home stockpile' }).click()
    await expect(page.getByLabel('Number of days')).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The pack box in the Emergency packs view, at the active location
    await page.getByRole('button', { name: 'My Home' }).click()
    await page.getByRole('button', { name: 'Next' }).click()
    await expect(
      page.getByRole('region', { name: 'Home stockpile' }),
    ).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The overview menu with the pack row, then the preview with the targets
    await template.back()
    await expect(template.row('Emergency packs')).toContainText(
      'Home stockpile',
    )
    await checkA11y(page, undefined, AXE_OPTIONS)
    await page.getByRole('button', { name: 'Preview' }).click()
    await expect(page.getByTestId('preview-pack-targets')).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

// The 👤 Account view of the desktop sidebar (UserSidebar.tsx). It has no
// route, so it is opened by pressing the button.
test('user can view the open account sidebar without accessibility violations', async ({
  page,
}) => {
  // Given the pantry page with the 👤 "Account" view of the sidebar open
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const sidebar = page.getByRole('navigation', { name: 'Sidebar navigation' })
  await sidebar.getByRole('button', { name: 'Account', exact: true }).click()
  // The view shows Back and the data mode card, the only card Account holds
  // in local mode
  await expect(sidebar.getByRole('button', { name: 'Back' })).toBeVisible()
  await expect(sidebar.getByText('Offline Mode', { exact: true })).toBeVisible()

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// The ⚙ Preferences view of the desktop sidebar (UserSidebar.tsx)
test('user can view the open preferences sidebar without accessibility violations', async ({
  page,
}) => {
  // Given the pantry page with the ⚙ "Preferences" view of the sidebar open
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const sidebar = page.getByRole('navigation', { name: 'Sidebar navigation' })
  await sidebar.getByRole('button', { name: 'Preferences' }).click()
  // The view shows Back and the theme and language cards. The language is a
  // group of buttons (since 2026-12-10), one of them pressed
  await expect(sidebar.getByRole('button', { name: 'Back' })).toBeVisible()
  await expect(sidebar.getByText('Theme', { exact: true })).toBeVisible()
  await expectLanguageButtons(sidebar)

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// The same view in dark mode: the pressed and the plain language buttons
// have their own colours there
test('user can view the open preferences sidebar without accessibility violations in dark mode', async ({
  page,
}) => {
  // Given dark mode, and the ⚙ "Preferences" view of the sidebar open
  await page.addInitScript(() =>
    localStorage.setItem('theme-preference', 'dark'),
  )
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('html')).toHaveClass(/dark/)
  const sidebar = page.getByRole('navigation', { name: 'Sidebar navigation' })
  await sidebar.getByRole('button', { name: 'Preferences' }).click()
  await expectLanguageButtons(sidebar)

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

/**
 * The Language card's buttons (`LanguageCard.tsx`): Auto, English and
 * 台灣華語 in one group, exactly one of them pressed.
 */
async function expectLanguageButtons(scope: Locator) {
  const group = scope.getByRole('group', { name: 'Language' })
  await expect(group.getByRole('button')).toHaveText([
    'Auto',
    'English',
    '台灣華語',
  ])
  await expect(group.locator('button[aria-pressed="true"]')).toHaveCount(1)
}

// Settings > Tags list (/settings/household/tags)
test('user can view settings tags list without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the tags settings page
  await page.goto('/settings/household/tags')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Settings > Vendors list (/settings/household/vendors)
test('user can view settings vendors list without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the vendors settings page
  await page.goto('/settings/household/vendors')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Settings > Missing names (/settings/household/names, catalog templates
// plan PR T3), at phone width, light and dark. Milk has an EN name only, so
// the page shows a line with a field, the template proposal 牛奶 and the
// Approve and Reject buttons.
for (const theme of ['light', 'dark'] as const) {
  test(`user can view the missing names page without accessibility violations (${theme})`, async ({
    page,
  }) => {
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await seedLocalFixture(page, {
      locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
      vendors: [],
      items: [
        {
          id: 'aaaaaaaa-a11e-0000-0000-000000000001',
          name: 'Milk',
          names: { en: 'Milk' },
        },
      ],
      stocks: [],
      shelves: [],
      recipes: [],
    })
    await page.goto('/settings/household/names')
    await expect(
      page.getByLabel('TW name of Milk', { exact: true }),
    ).toHaveValue('牛奶')

    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

// Settings > Nutrients and Settings > Effects (catalog templates plan PR
// N3, design 10.9), at phone width, light and dark: the two lists, one
// nutrient page (built in, with its limits), and the Nutrients tab of one
// effect (the link list under the caution line). Each scan waits for a row
// of the page first, so it never scans the loading state.
const REFERENCE_PAGES = [
  { path: '/settings/household/nutrients', ready: 'Calcium', open: false },
  {
    path: '/settings/household/nutrients/b:calcium',
    ready: 'Make a household version',
    open: false,
  },
  // The same page with every source list open (owner review of #664, round 2)
  {
    path: '/settings/household/nutrients/b:calcium',
    ready: 'Make a household version',
    open: true,
  },
  {
    path: '/settings/household/effects',
    ready: 'Inflammatory markers',
    open: false,
  },
  {
    path: '/settings/household/effects/b:inflammation/nutrients',
    ready: 'Nutrients that lower it',
    open: false,
  },
  {
    path: '/settings/household/effects/b:inflammation/nutrients',
    ready: 'Nutrients that lower it',
    open: true,
  },
] as const
for (const theme of ['light', 'dark'] as const) {
  for (const { path, ready, open } of REFERENCE_PAGES) {
    const state = open ? ', sources open' : ''
    test(`user can view ${path} without accessibility violations (${theme}${state})`, async ({
      page,
    }) => {
      await page.addInitScript((dark) => {
        localStorage.setItem('e2e-skip-onboarding', 'true')
        if (dark) localStorage.setItem('theme-preference', 'dark')
      }, theme === 'dark')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(path)
      await expect(page.getByText(ready, { exact: true }).first()).toBeVisible()
      if (open) {
        // Open every folded source list ("3 sources", SourceList.tsx)
        const folded = page.locator(
          'button[aria-expanded="false"][aria-controls]',
          { hasText: /^\d+ sources?$/ },
        )
        await expect(folded.first()).toBeVisible()
        const count = await folded.count()
        for (let i = 0; i < count; i++) await folded.first().click()
        await expect(folded).toHaveCount(0)
        await expect(page.locator('[data-source-list] a').first()).toBeVisible()
      }
      if (path === '/settings/household/effects') {
        // The notes about the effect filter are open, with the icon legend
        // (EffectFilterAbout.tsx, owner review of PR #707, round 4)
        await expect(
          page.getByRole('heading', { name: 'About the effect filter' }),
        ).toBeVisible()
        await expect(page.getByText('What the icons mean')).toBeVisible()
      }

      await injectAxe(page)
      await checkA11y(page, undefined, AXE_OPTIONS)
    })
  }
}

// The effect filter (catalog templates plan PR N5, design 10.11): the
// pantry filtered by "Inflammatory markers ↓", with the badges (the cheese
// has one for each direction); then the Effects menu alone and an open
// badge popover alone. Phone width, light and dark.
for (const theme of ['light', 'dark'] as const) {
  test(`user can filter the pantry by an effect without accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((dark) => {
      localStorage.setItem('e2e-skip-onboarding', 'true')
      localStorage.setItem('i18n-language', 'en')
      if (dark) localStorage.setItem('theme-preference', 'dark')
    }, theme === 'dark')
    await page.setViewportSize({ width: 390, height: 844 })
    // Given a salmon (lowers) and an aged cheese (lowers, and raises by the
    // household's own histamine link)
    await seedLocalFixture(page, {
      locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
      vendors: [],
      tagTypes: [],
      tags: [],
      items: [
        { id: 'item-salmon', name: 'Salmon' },
        { id: 'item-aged-cheese', name: 'Aged Cheese' },
      ],
      stocks: [
        { itemId: 'item-salmon', location: 'HOME' },
        { itemId: 'item-aged-cheese', location: 'HOME' },
      ],
      shelves: [],
      recipes: [],
    })
    await seedRows(page, 'itemNutrients', [
      {
        id: 'n1',
        itemId: 'item-salmon',
        nutrientRef: 'b:epa-dha',
        level: 'contains',
        links: [],
      },
      {
        id: 'n2',
        itemId: 'item-aged-cheese',
        nutrientRef: 'b:carotenoids',
        level: 'contains',
        links: [],
      },
      {
        id: 'n3',
        itemId: 'item-aged-cheese',
        nutrientRef: 'b:histamine',
        level: 'contains',
        links: [],
      },
    ])
    await seedRows(page, 'nutrientEffects', [
      {
        id: 'own-link',
        nutrientRef: 'b:histamine',
        effectRef: 'b:inflammation',
        direction: 'raises',
        links: [],
        updatedAt: new Date(),
      },
    ])

    // When the pantry opens with the filter row and the pick
    await page.goto('/?filters=1&f_effects=b%3Ainflammation%3Alowers')
    await expect(
      page.getByRole('button', {
        name: 'Inflammatory markers, raises, evidence: added by the household',
      }),
    ).toBeVisible()

    // Then the page, the open menu and the open popover have no violations
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    await page.getByRole('button', { name: /^Effects/ }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await checkA11y(page, '[role="menu"]', AXE_OPTIONS)
    await page.keyboard.press('Escape')

    await page
      .getByRole('button', {
        name: 'Inflammatory markers, raises, evidence: added by the household',
      })
      .click()
    await expect(page.getByRole('dialog')).toBeVisible()
    // The popover shows the household evidence badge: a known token
    // contrast defect (`KNOWN_SECONDARY_OUTLINE_BADGE_CONTRAST`, axe.ts)
    await checkDialogA11y(
      page,
      '[role="dialog"]',
      KNOWN_SECONDARY_OUTLINE_BADGE_CONTRAST,
    )
    await page.keyboard.press('Escape')
  })
}

// The tag conversion of Add from template (catalog templates plan PR N4,
// design 10.8): the section, the step with its row dropdowns, and the
// preview, at phone width, light and dark.
for (const theme of ['light', 'dark'] as const) {
  test(`user can convert composition tags without accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((dark) => {
      localStorage.setItem('e2e-skip-onboarding', 'true')
      if (dark) localStorage.setItem('theme-preference', 'dark')
    }, theme === 'dark')
    await page.setViewportSize({ width: 390, height: 844 })
    await seedLocalFixture(page, {
      locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
      vendors: [],
      tagTypes: [
        { id: 'type-composition', name: 'Composition', color: 'green' },
      ],
      tags: [
        { id: 'tag-omega-3', name: 'Omega-3', typeId: 'type-composition' },
        {
          id: 'tag-refined',
          name: 'Refined Carbs',
          typeId: 'type-composition',
        },
      ],
      items: [
        {
          id: 'item-salmon',
          name: 'Salmon',
          tagIds: ['tag-omega-3', 'tag-refined'],
        },
      ],
      stocks: [{ itemId: 'item-salmon', location: 'HOME' }],
      shelves: [],
      recipes: [],
    })
    const conversion = new TagConversionPage(page)

    // The section on the overview
    await conversion.navigateTo()
    await expect(conversion.section()).toContainText(
      '1 tag matches a nutrient.',
    )
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The step: one row per tag, with its dropdowns
    await conversion.reviewTags()
    await expect(conversion.actionSelect('Refined Carbs')).toHaveText(
      'Keep as a tag',
    )
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The preview
    await conversion.openPreview()
    await expect(conversion.previewRow('tag-omega-3')).toContainText(
      'Omega-3 fatty acids',
    )
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

// The item Info tab with its Nutrients section open, and Add from template
// with "Add nutrients" (owner change of 2026-12-17), at phone width, light
// and dark. "Brown Rice" matches the template row with fibre and protein.
for (const theme of ['light', 'dark'] as const) {
  test(`user can view template nutrients without accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((dark) => {
      localStorage.setItem('e2e-skip-onboarding', 'true')
      if (dark) localStorage.setItem('theme-preference', 'dark')
    }, theme === 'dark')
    await page.setViewportSize({ width: 390, height: 844 })
    await seedLocalFixture(page, {
      locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
      vendors: [],
      tagTypes: [],
      tags: [],
      items: [{ id: 'item-brown-rice', name: 'Brown Rice' }],
      stocks: [{ itemId: 'item-brown-rice', location: 'HOME' }],
      shelves: [],
      recipes: [],
    })

    // Add from template, its Nutrients view, with "Add nutrients"
    const template = new AddFromTemplatePage(page)
    await template.navigateTo()
    await template.openNutrients()
    const section = page.getByRole('region', {
      name: 'Nutrients for items you have',
    })
    await expect(section.getByText('Brown Rice')).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    // The item Info tab, the section and every source list open
    await section.getByRole('button', { name: 'Add nutrients' }).click()
    await expect(section).toHaveCount(0)
    await page.goto('/items/item-brown-rice')
    await page.getByRole('button', { name: 'Nutrients (2)' }).click()
    const folded = page.locator(
      'button[aria-expanded="false"][aria-controls]',
      { hasText: /^\d+ sources?$/ },
    )
    await expect(folded.first()).toBeVisible()
    const count = await folded.count()
    for (let i = 0; i < count; i++) await folded.first().click()
    await expect(folded).toHaveCount(0)
    await expect(page.getByText('Blood Lipids')).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

// Settings > Recipes list (/settings/household/recipes)
test('user can view settings recipes list without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the recipes settings page
  await page.goto('/settings/household/recipes')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Shelves group-by view (/?groupBy=shelf)
test('user can view shelves page without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the pantry page in shelf group-by mode
  await page.goto('/?groupBy=shelf')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Vendor group-by view (/?groupBy=vendor)
test('user can view vendor group-by page without accessibility violations', async ({
  page,
}) => {
  // Given a seeded vendor with an item linked to it
  const vendorId = await seedVendor(page)
  await page.evaluate(async (vId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const id = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('items', 'readwrite')
      tx.objectStore('items').add({
        id,
        name: 'vendor item',
        tagIds: [],
        vendorIds: [vId],
        recipeIds: [],
        targetQuantity: 1,
        refillThreshold: 0,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }, vendorId)

  // When the user navigates to the vendor group-by view
  await page.goto('/?groupBy=vendor')
  await page.waitForLoadState('networkidle')
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Recipe group-by view (/?groupBy=recipe)
test('user can view recipe group-by page without accessibility violations', async ({
  page,
}) => {
  // Given a seeded recipe with an item linked to it
  const recipeId = await seedRecipe(page)
  await page.evaluate(async (rId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const itemId = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['items', 'recipes'], 'readwrite')
      tx.objectStore('items').add({
        id: itemId,
        name: 'recipe item',
        tagIds: [],
        vendorIds: [],
        recipeIds: [rId],
        targetQuantity: 1,
        refillThreshold: 0,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      const recipeStore = tx.objectStore('recipes')
      const getReq = recipeStore.get(rId)
      getReq.onsuccess = () => {
        const recipe = getReq.result
        recipe.items = [{ itemId, defaultAmount: 1, consumeAmount: 1 }]
        recipeStore.put(recipe)
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }, recipeId)

  // When the user navigates to the recipe group-by view
  await page.goto('/?groupBy=recipe')
  await page.waitForLoadState('networkidle')
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Settings > Shelves list (/settings/household/shelves)
test('user can view settings shelves list without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the shelves settings page
  await page.goto('/settings/household/shelves')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Settings > Locations list (/settings/household/locations)
test('user can view settings locations list without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates to the locations settings page
  await page.goto('/settings/household/locations')
  await page.waitForLoadState('networkidle')

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// The location page in local mode (/settings/household/locations/local):
// the name field and Save in the top bar (since 2026-12-07)
test('user can view the location page without accessibility violations', async ({
  page,
}) => {
  // Given the page of the default location, with the name changed so Save
  // is on
  await page.goto('/settings/household/locations/local')
  const field = page
    .getByRole('main')
    .getByRole('textbox', { name: 'Name', exact: true })
  await expect(field).toHaveValue('My Home')
  await field.fill('My flat')
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Save', exact: true }),
  ).toBeEnabled()

  // When axe scans the page
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// The location Items tab (location items tab plan, PR W2): Milk stocked at
// My Home, Rice only at the Cabin. The page is the Cabin's Items tab with
// Milk ticked in the draft, so Save is on.
async function openLocationItemsWithDraft(page: Page) {
  const ids = await seedLocalFixture(page, {
    locations: [
      { key: 'HOME', name: 'My Home', isDefault: true },
      { key: 'CABIN', name: 'Cabin' },
    ],
    vendors: [],
    items: [
      { id: 'a11y-li-milk', name: 'Milk' },
      { id: 'a11y-li-rice', name: 'Rice' },
    ],
    stocks: [
      { itemId: 'a11y-li-milk', location: 'HOME' },
      { itemId: 'a11y-li-rice', location: 'CABIN' },
    ],
    shelves: [],
    recipes: [],
  })
  await page.goto(`/settings/household/locations/${ids.CABIN}/items`)
  await page.getByRole('checkbox', { name: 'Add Milk' }).click()
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeEnabled()
}

test('user can view the location Items tab without accessibility violations', async ({
  page,
}) => {
  // Given the Cabin's Items tab with a draft
  await openLocationItemsWithDraft(page)

  // When axe scans the page
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

test('user can view the remove-from-location confirm of the Items tab without accessibility violations', async ({
  page,
}) => {
  // Given Rice unticked and Save pressed, so the confirm is open
  await openLocationItemsWithDraft(page)
  await page.getByRole('checkbox', { name: 'Remove Rice' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Rice')

  // Then the dialog has no violations
  await injectAxe(page)
  await checkDialogA11y(page, '[role="alertdialog"]')
})

// Onboarding page (/onboarding)
test('user can view onboarding page without accessibility violations', async ({
  page,
}) => {
  // Given the user navigates directly to the onboarding page
  // Use a seeded item to prevent the empty-data redirect intercepting /onboarding
  // and sending us back to pantry. The skip flag prevents the redirect but we also
  // need data so the onboarding page doesn't auto-redirect itself.
  await page.goto('/onboarding')
  // Wait for the URL and a unique onboarding element to confirm the page rendered
  await page.waitForURL('**/onboarding', { timeout: 10000 })
  await page
    .getByRole('button', { name: 'Choose from a template...' })
    .waitFor({ timeout: 10000 })

  // When axe scans the page for accessibility violations
  await injectAxe(page)

  // Then there should be no violations
  await checkA11y(page, undefined, AXE_OPTIONS)
})

// Helper: seed an item into IndexedDB and return its ID
async function seedItem(
  page: import('@playwright/test').Page,
): Promise<string> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const id = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('items', 'readwrite')
      tx.objectStore('items').add({
        id,
        name: 'test item',
        tagIds: [],
        vendorIds: [],
        recipeIds: [],
        targetQuantity: 1,
        refillThreshold: 0,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return id
  })
}

// Helper: seed a tag type + tag into IndexedDB and return the tag ID
async function seedTag(page: import('@playwright/test').Page): Promise<string> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const typeId = crypto.randomUUID()
    const tagId = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['tagTypes', 'tags'], 'readwrite')
      tx.objectStore('tagTypes').add({
        id: typeId,
        name: 'test type',
        color: 'blue',
        createdAt: new Date(),
      })
      tx.objectStore('tags').add({
        id: tagId,
        name: 'test tag',
        // `typeId`, the field `Tag` has (packages/types/src/index.ts). This
        // was `tagTypeId` until 2026-11-28, a field nothing reads, so the tag
        // belonged to no type and the item Tags tab never showed it.
        typeId,
        createdAt: new Date(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return tagId
  })
}

// Helper: seed a vendor into IndexedDB and return its ID
async function seedVendor(
  page: import('@playwright/test').Page,
): Promise<string> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const id = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('vendors', 'readwrite')
      tx.objectStore('vendors').add({
        id,
        name: 'test vendor',
        createdAt: new Date(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return id
  })
}

// Helper: seed a shelf into IndexedDB and return its ID
async function seedShelf(
  page: import('@playwright/test').Page,
): Promise<string> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const id = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('shelves', 'readwrite')
      tx.objectStore('shelves').add({
        id,
        name: 'test shelf',
        type: 'filter',
        order: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return id
  })
}

// Helper: seed a second location plus an item stocked in the default one, so
// the item-detail Stock tab renders its all-locations PAGER (chrome only shows
// with more than one location). Returns the item ID.
//
// Note for future readers: axe's colour-contrast rule is text-only, so a green
// run here says nothing about the pager DOTS. Their styling is judged by eye in
// LocationPager.stories.tsx. What these tests do cover is the tablist/tabpanel
// wiring, the accessible names, and the dialog semantics.
const A11Y_PAGER_ITEM = 'a11y-pager-item'
const A11Y_OTHER_LOCATION = 'a11y-other-location'

async function seedStockPagerFixture(
  page: import('@playwright/test').Page,
): Promise<string> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const now = new Date()

  await seedRows(page, 'locations', [
    {
      id: A11Y_OTHER_LOCATION,
      name: 'Office',
      order: 1,
      createdAt: now,
      updatedAt: now,
    },
  ])
  await seedRows(page, 'items', [
    {
      id: A11Y_PAGER_ITEM,
      name: 'pager item',
      tagIds: [],
      vendorIds: [],
      createdAt: now,
      updatedAt: now,
    },
  ])
  await seedRows(page, 'itemStocks', [
    {
      id: 'a11y-pager-stock',
      itemId: A11Y_PAGER_ITEM,
      locationId: 'local',
      // Global configuration lives on the Item since v16.
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      createdAt: now,
      updatedAt: now,
    },
  ])
  return A11Y_PAGER_ITEM
}

// Helper: seed a recipe into IndexedDB and return its ID
async function seedRecipe(
  page: import('@playwright/test').Page,
): Promise<string> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('Player1Inventory')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const id = crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('recipes', 'readwrite')
      tx.objectStore('recipes').add({
        id,
        name: 'test recipe',
        items: [],
        createdAt: new Date(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return id
  })
}

// Helper: open an item relation tab (Tags, Vendors or Recipes) and press its
// one badge, the name each seed helper above writes. A press changes only the
// screen and turns the top bar Save on (item relations Save, design
// docs/features/items/2026-11-27-item-relations-save-design.md), so the scan
// sees both states that exist only before a Save.
const RELATION_BADGE_NAMES = {
  tags: 'test tag',
  vendors: 'test vendor',
  recipes: 'test recipe',
} as const

// The gear link in the item top bar, right of Save (the last control), on
// these three tabs only (`items.detail.manage.*`, src/routes/items/$id.tsx).
// Each scan checks it is on screen first: a scan of a page without it would
// pass and prove nothing about it.
const MANAGE_LINK_NAMES = {
  tags: 'Manage tags',
  vendors: 'Manage vendors',
  recipes: 'Manage recipes',
} as const

async function openItemTabWithPress(
  page: import('@playwright/test').Page,
  itemId: string,
  tab: keyof typeof RELATION_BADGE_NAMES,
): Promise<void> {
  await page.goto(`/items/${itemId}/${tab}`)
  await page
    .getByRole('button', {
      name: RELATION_BADGE_NAMES[tab],
      exact: true,
      pressed: false,
    })
    .click()
  await expect(
    page.getByRole('button', {
      name: RELATION_BADGE_NAMES[tab],
      exact: true,
      pressed: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeEnabled()
  await expect(
    page.getByRole('link', { name: MANAGE_LINK_NAMES[tab], exact: true }),
  ).toBeVisible()
  await page.waitForLoadState('networkidle')
}

// Seeds the two recipe-card states the cooking page's Row 3 stock status can be
// in, so axe scans real cards rather than an empty page:
//
//   Pasta Carbonara  →  "3 / 3 here · 1 empty · 1 low stock"  (healthy card;
//                       exercises text-status-error-foreground and
//                       text-status-warning-foreground)
//   Thai Curry       →  "0 / 2 here"  (nothing stocked here: disabled checkbox
//                       on an opacity-80 dimmed card, so the dim's composited
//                       text is scanned for contrast)
//
// Without this the /cooking scans below pass against a page with no recipes on
// it, which proves nothing about either state.
async function seedCookingFixture(
  page: import('@playwright/test').Page,
): Promise<void> {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const now = new Date()

  // A second location, so "stocked elsewhere" refers to somewhere real.
  await seedRows(page, 'locations', [
    {
      id: A11Y_OTHER_LOCATION,
      name: 'Office',
      order: 1,
      createdAt: now,
      updatedAt: now,
    },
  ])

  const item = (id: string, name: string) => ({
    id,
    name,
    tagIds: [],
    vendorIds: [],
    createdAt: now,
    updatedAt: now,
  })
  const stock = (
    itemId: string,
    locationId: string,
    targetQuantity: number,
    refillThreshold: number,
    packedQuantity: number,
  ) => ({
    id: `a11y-cooking-stock-${itemId}`,
    itemId,
    locationId,
    // Global configuration lives on the Item since v16.
    targetQuantity,
    refillThreshold,
    packedQuantity,
    unpackedQuantity: 0,
    createdAt: now,
    updatedAt: now,
  })

  await seedRows(page, 'items', [
    item('a11y-cooking-flour', 'flour'),
    item('a11y-cooking-butter', 'butter'),
    item('a11y-cooking-cream', 'cream'),
    item('a11y-cooking-paste', 'curry paste'),
    item('a11y-cooking-coconut', 'coconut milk'),
  ])
  await seedRows(page, 'itemStocks', [
    // Stocked in the active location: healthy, empty, low stock.
    stock('a11y-cooking-flour', 'local', 4, 2, 5),
    stock('a11y-cooking-butter', 'local', 4, 2, 0),
    stock('a11y-cooking-cream', 'local', 4, 2, 2),
    // Stocked ONLY in the other location — unavailable on /cooking.
    stock('a11y-cooking-paste', A11Y_OTHER_LOCATION, 4, 1, 3),
    stock('a11y-cooking-coconut', A11Y_OTHER_LOCATION, 4, 1, 3),
  ])
  await seedRows(page, 'recipes', [
    {
      id: 'a11y-cooking-recipe-ok',
      name: 'pasta carbonara',
      items: [
        { itemId: 'a11y-cooking-flour', defaultAmount: 1 },
        { itemId: 'a11y-cooking-butter', defaultAmount: 1 },
        { itemId: 'a11y-cooking-cream', defaultAmount: 1 },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'a11y-cooking-recipe-unavailable',
      name: 'thai curry',
      items: [
        { itemId: 'a11y-cooking-paste', defaultAmount: 1 },
        { itemId: 'a11y-cooking-coconut', defaultAmount: 1 },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ])
}

// Catalog names PR 5 (task F.5): open the "Other languages" fold of one name
// field (`LocalizedNameField`, a `<details>`). The fold is found by the id of
// the input inside it (`${fieldId}-tw` in an EN app), because the item Info
// tab has three folds.
async function openNameFold(
  page: import('@playwright/test').Page,
  fieldId: string,
) {
  const fold = page
    .locator('details')
    .filter({ has: page.locator(`#${fieldId}-tw`) })
  await fold.locator('summary').click()
  await expect(fold).toHaveAttribute('open', '')
}

// Open the item Info tab with the name fold open AND the unit list open
// (`UnitSuggestions`, the shared `SuggestionList`, in the page flow under the
// field since 2026-12-02, so a whole-page scan covers it). The list opens on typing; a click outside it
// closes it, so the fold is opened first.
async function openInfoTabWithFoldAndUnitList(
  page: import('@playwright/test').Page,
  baseURL: string | undefined,
  itemId: string,
) {
  await page.goto(`${baseURL}/items/${itemId}/`)
  await page.waitForURL(`**/items/${itemId}/`)
  await page.waitForLoadState('networkidle')
  await openNameFold(page, 'name')
  await page.locator('#packageUnit').fill('b')
  await expect(
    page.getByRole('listbox', { name: 'Suggested units' }),
  ).toBeVisible()
}

// Catalog names PR 6 (task P.5): the template suggestions. A CSS selector
// for one open dialog, found by its accessible name (Radix ids hold `:`, so
// an attribute selector, not `#id`).
async function dialogSelector(
  page: import('@playwright/test').Page,
  name: string,
): Promise<string> {
  const id = await page
    .getByRole('dialog', { name, exact: true })
    .getAttribute('id')
  if (!id) throw new Error(`dialog "${name}" has no id`)
  return `[id="${id}"]`
}

// Scan the template fill form (template fill form task F.12), in a
// household with one item and no tags:
// 1. Add Item with "milk" typed (its inline list shows the "Suggested names"
//    group);
// 2. Add Item after the Milk pick: the name fold open, two NEW tag types
//    as tag menus (one per type, design B14), and the note; then the
//    Category menu open, scanned alone (while a Radix menu is open, the
//    rest of the page is aria-hidden);
// 3. the seeded item's Info tab after a pick, with its "Was" line.
// Add Item has a filled primary button, so `checkDialogA11y` (the known
// `opacity-90` contrast defect).
async function scanTemplateFill(page: import('@playwright/test').Page) {
  const itemId = await seedItem(page)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  // The seeded item has no stock row, so the pantry is empty and its empty
  // state has a second "Add item" button
  await new PantryPage(page).clickAddItem()
  const addDialog = page.getByRole('dialog')
  await new PantryPage(page).getAddItemNameInput().fill('milk')
  await expect(
    page.getByRole('group', { name: 'Suggested names' }),
  ).toBeVisible()
  await injectAxe(page)
  await checkDialogA11y(page, await dialogSelector(page, 'Add Item'))

  await page.getByRole('option', { name: 'Milk · 牛奶', exact: true }).click()
  const categoryMenu = addDialog.getByRole('button', {
    name: 'Category (new): Drinks (new)',
    exact: true,
  })
  await expect(categoryMenu).toBeVisible()
  await expect(
    addDialog.getByText(
      'When you press Create, these are added to the household too:',
    ),
  ).toBeVisible()
  await expect(addDialog.locator('details').first()).toHaveAttribute('open', '')
  await checkDialogA11y(page, await dialogSelector(page, 'Add Item'))

  // The Category menu open: Food & Dining (new) off, Drinks (new) on
  await categoryMenu.click()
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Drinks new', exact: true }),
  ).toHaveAttribute('aria-checked', 'true')
  await checkA11y(page, '[role="menu"]', AXE_OPTIONS)
  // Escape closes the menu only, and the focus goes back to its button
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(categoryMenu).toBeFocused()

  await page.keyboard.press('Escape')
  await page.goto(`/items/${itemId}/`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('combobox', { name: /^name$/i }).fill('Soy')
  await page
    .getByRole('listbox', { name: 'Suggested names' })
    .getByRole('option', { name: 'Soy Milk · 豆漿', exact: true })
    .click()
  await expect(page.locator('#name-was')).toHaveText('Was: test item')
  await expect(page.locator('#name')).toHaveValue('Soy Milk')
  await injectAxe(page)
  await checkA11y(page, undefined, AXE_OPTIONS)
}

// The move stock dialog (move stock plan M2.7), opened from quick edit, with
// a new place picked, so the target and refill fields show. It has a filled
// primary button (Move), so `checkDialogA11y`.
async function scanMoveStock(page: import('@playwright/test').Page) {
  await page.goto('/')
  await seedLocalFixture(page, {
    locations: [
      { key: 'HOME', name: 'My Home', isDefault: true },
      { key: 'OFFICE', name: 'Office' },
    ],
    vendors: [],
    items: [{ id: 'item-water', name: 'Water' }],
    stocks: [
      {
        itemId: 'item-water',
        location: 'HOME',
        packedQuantity: 4,
        isActive: true,
      },
    ],
    shelves: [],
    recipes: [],
  })
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await pantry.clickQuickUpdate('Water')
  await page.getByRole('button', { name: 'Move Water from My Home' }).click()
  const dialog = page.getByRole('dialog', { name: 'Move Water', exact: true })
  await dialog.getByRole('combobox', { name: 'Move to' }).click()
  await page.getByRole('option', { name: 'Office', exact: true }).click()
  await expect(
    dialog.getByText(
      'Water is new at Office. Set its target and refill level.',
    ),
  ).toBeVisible()
  await injectAxe(page)
  // The pressed direction button ("Out of My Home") is a FILLED `neutral`
  // button. It has the same known defect as the filled buttons in
  // `KNOWN_FILLED_BUTTON_CONTRAST` (e2e/helpers/axe.ts): `opacity-90` inside
  // a dialog. The same variant on a page passes (the Theme and Language
  // buttons). Excluded from the contrast rule only; every other rule still
  // checks it. Remove with the `opacity-90` fix.
  await checkDialogA11y(page, await dialogSelector(page, 'Move Water'), [
    ['button.bg-importance-neutral-background[aria-pressed="true"]'],
  ])
}

// The template list of a plain name field (`TemplateSuggestions`, in the page
// flow under the field): the tag detail page, "froz" typed in the name.
async function openTagNameSuggestions(
  page: import('@playwright/test').Page,
  tagId: string,
) {
  await page.goto(`/settings/household/tags/${tagId}/`)
  await page.waitForLoadState('networkidle')
  await page.locator('#tag-name').fill('froz')
  await expect(
    page.getByRole('listbox', { name: 'Suggested names' }),
  ).toBeVisible()
}

// Bulk edit items, task B.9: Select mode with two picks, the bulk edit
// dialog with Mixed fields, the converted amounts step and the confirm. Jam
// and Rice have different targets, so Target and Refill show Mixed; Rice
// has opened stock and a fractional target, so turning Consumable off opens
// the converted amounts step. Jam has one tag and one vendor that Rice does
// not have, so the tag and vendor tick lists (issue #715) show a dash, a
// tick and an empty box. Each dialog has a filled primary button, so
// `checkDialogA11y` (the known `opacity-90` contrast defect). The cloud
// member view is scanned in `bulk-edit-items.spec.ts`: this file does not run
// in `cloud`.
async function scanBulkEdit(page: import('@playwright/test').Page) {
  await seedLocalFixture(page, {
    locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
    vendors: [{ id: 'a11y-bulk-costco', name: 'Costco' }],
    tagTypes: [{ id: 'a11y-bulk-kind', name: 'Kind', color: 'blue' }],
    tags: [
      { id: 'a11y-bulk-sweet', name: 'Sweet', typeId: 'a11y-bulk-kind' },
      { id: 'a11y-bulk-food', name: 'Food', typeId: 'a11y-bulk-kind' },
      { id: 'a11y-bulk-grain', name: 'Grain', typeId: 'a11y-bulk-kind' },
    ],
    items: [
      {
        id: 'a11y-bulk-jam',
        name: 'Jam',
        tagIds: ['a11y-bulk-sweet', 'a11y-bulk-food'],
        vendorIds: ['a11y-bulk-costco'],
      },
      { id: 'a11y-bulk-rice', name: 'Rice', tagIds: ['a11y-bulk-food'] },
    ],
    stocks: [
      {
        itemId: 'a11y-bulk-jam',
        location: 'HOME',
        packedQuantity: 2,
        targetQuantity: 4,
        refillThreshold: 1,
        isActive: true,
      },
      {
        itemId: 'a11y-bulk-rice',
        location: 'HOME',
        packedQuantity: 2,
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 1.5,
        isActive: true,
      },
    ],
    shelves: [],
    recipes: [],
  })
  const pantry = new PantryPage(page)
  await pantry.navigateTo()
  await page.waitForLoadState('networkidle')

  // 1. Select mode with two picks: the whole page, with the Select bar
  await pantry.getSelectButton().click()
  await pantry.getSelectCheckbox('Jam').check()
  await pantry.getSelectCheckbox('Rice').check()
  await expect(pantry.getSelectBar()).toContainText('2 selected')
  await injectAxe(page)
  await checkA11y(page, undefined, AXE_OPTIONS)

  // 2. The dialog, with Target and Refill Mixed, and the Packed and
  // Unpacked rows on top (bulk edit polish PR C; Unpacked is Mixed: 0 and 0.5)
  await pantry.getBulkEditButton().click()
  const dialog = pantry.getBulkEditDialog()
  await expect(
    dialog.getByRole('spinbutton', { name: /^Target quantity/ }),
  ).toHaveAccessibleDescription(/Mixed/)
  await expect(
    dialog.getByRole('spinbutton', { name: /^Packed/ }),
  ).toBeVisible()
  await expect(
    dialog.getByRole('spinbutton', { name: /^Unpacked/ }),
  ).toHaveAccessibleDescription(/Mixed/)
  // The tag and vendor rows: a summary and an Edit button each
  await expect(
    dialog.getByRole('button', { name: 'Edit tags' }),
  ).toHaveAccessibleDescription('No changes')
  await checkDialogA11y(page, '[role="dialog"]')

  // 2a. The tags child dialog over the bulk edit dialog: a dash, a tick, an
  // empty box. Grain ticked and Done, so the confirms below list "Add tags"
  await dialog.getByRole('button', { name: 'Edit tags' }).click()
  const tags = page.getByRole('dialog', { name: 'Edit tags' })
  await expect(tags.getByRole('checkbox', { name: 'Sweet' })).toHaveAttribute(
    'aria-checked',
    'mixed',
  )
  await expect(tags.getByRole('checkbox', { name: 'Food' })).toBeChecked()
  await tags.getByRole('checkbox', { name: 'Grain' }).click()
  const tagsId = await tags.getAttribute('id')
  await checkDialogA11y(page, `[id="${tagsId}"]`)
  await tags.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(tags).toHaveCount(0)

  // 2b. Packed changed, Update: the confirm with the log note. Cancel goes
  // back to the dialog; the Consumable change below drops the typed Packed.
  await dialog.getByRole('spinbutton', { name: /^Packed/ }).fill('3')
  await pantry.submitBulkEdit()
  await expect(pantry.getBulkConfirmDialog()).toContainText('Add tags')
  await expect(pantry.getBulkConfirmDialog()).toContainText(
    'stock count entry in its log',
  )
  await checkDialogA11y(page, '[role="alertdialog"]')
  await pantry
    .getBulkConfirmDialog()
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  await expect(pantry.getBulkConfirmDialog()).toHaveCount(0)

  // 3. Consumable off, Update: the converted amounts step
  await dialog.getByRole('switch', { name: 'Consumable' }).click()
  await pantry.submitBulkEdit()
  await expect(pantry.getBulkConversionsDialog()).toBeVisible()
  await checkDialogA11y(page, '[role="alertdialog"]')

  // 4. Next: the confirm
  await pantry
    .getBulkConversionsDialog()
    .getByRole('button', { name: 'Next', exact: true })
    .click()
  await expect(pantry.getBulkConfirmDialog()).toBeVisible()
  await checkDialogA11y(page, '[role="alertdialog"]')
}

test.describe('detail page a11y', () => {
  // Item detail page (/items/:id)
  test('user can view item detail page without accessibility violations', async ({
    page,
    baseURL,
  }) => {
    // Given a seeded item
    const itemId = await seedItem(page)

    // When the user navigates to the item detail page (use absolute URL to ensure SPA navigation works)
    await page.goto(`${baseURL}/items/${itemId}/`)
    await page.waitForURL(`**/items/${itemId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab (/items/:id/stock)
  test('user can view item detail stock tab without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded item
    const itemId = await seedItem(page)

    // When the user navigates to the item stock tab
    await page.goto(`/items/${itemId}/stock`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab, stocked page WITH the all-locations pager
  test('user can view the stock pager on a stocked location without accessibility violations', async ({
    page,
  }) => {
    // Given an item stocked in the active location, with a second location so
    // the pager chrome renders
    const itemId = await seedStockPagerFixture(page)
    const stockTab = new StockPagerPage(page)

    // When the user opens the Stock tab
    await stockTab.navigateTo(itemId)
    await stockTab.getStockForm().waitFor({ state: 'visible' })
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations. This fixture's item has no
    // packageUnit configured, so the stock preview renders the literal "unit"
    // fallback — which used to need a contrast exclusion while that text lived
    // in an `opacity-75` UnitBadge. It is now a trailing word in the row's own
    // full-opacity muted text, so the scan runs unaided (issue #257).
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab, NOT-stocked page (empty state + "Add to location")
  test('user can view the stock pager on a not-stocked location without accessibility violations', async ({
    page,
  }) => {
    // Given the same fixture, paged to the location the item is not stocked in
    const itemId = await seedStockPagerFixture(page)
    const stockTab = new StockPagerPage(page)
    await stockTab.navigateTo(itemId)
    await stockTab.goToNext()
    await stockTab.getAddToLocationButton().waitFor({ state: 'visible' })
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab, remove-from-location confirmation dialog
  test('user can view the remove-from-location dialog without accessibility violations', async ({
    page,
  }) => {
    // Given the stocked page with its remove confirmation open
    const itemId = await seedStockPagerFixture(page)
    const stockTab = new StockPagerPage(page)
    await stockTab.navigateTo(itemId)
    await stockTab.openRemoveDialog()
    // The affected-counts line renders only once both count queries resolve —
    // scan the dialog in its final state, not mid-load
    await stockTab.getAffectedCounts().waitFor({ state: 'visible' })
    await injectAxe(page)

    // Then there should be no violations beyond the destructive confirm
    // button (see KNOWN_CONFIRM_CONTRAST_EXCLUSION). The Stock tab's preview
    // behind the dialog still renders the literal "unit" fallback for this
    // unconfigured fixture, but that text no longer needs an exclusion of its
    // own — the UnitBadge it used to sit in is gone (issue #257).
    await checkA11yAllowingKnownConfirmContrast(page)
  })

  // Item detail tags tab (/items/:id/tags)
  test('user can view item detail tags tab without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded item and one tag it does not have
    const itemId = await seedItem(page)
    await seedTag(page)

    // When the user opens the item tags tab and presses that badge, so the
    // scan sees a pressed badge and the top bar Save turned on
    await openItemTabWithPress(page, itemId, 'tags')
    await injectAxe(page)

    // Then there should be no violations beyond the known tag badge
    // contrast defect (KNOWN_TAG_BADGE_DEFECTS in e2e/helpers/axe.ts)
    await checkA11yAllowingKnownTagBadgeDefects(page)
  })

  // Item detail vendors tab (/items/:id/vendors)
  test('user can view item detail vendors tab without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded item and one vendor it does not have
    const itemId = await seedItem(page)
    await seedVendor(page)

    // When the user opens the item vendors tab and presses that badge, so the
    // scan sees a pressed badge and the top bar Save turned on
    await openItemTabWithPress(page, itemId, 'vendors')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail recipes tab (/items/:id/recipes)
  test('user can view item detail recipes tab without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded item and one recipe it does not have
    const itemId = await seedItem(page)
    await seedRecipe(page)

    // When the user opens the item recipes tab and presses that badge, so the
    // scan sees a pressed badge and the top bar Save turned on
    await openItemTabWithPress(page, itemId, 'recipes')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Tag detail (/settings/household/tags/:id)
  test('user can view settings tag detail page without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded tag
    const tagId = await seedTag(page)

    // When the user navigates to the tag detail page (trailing slash required for TanStack Router index child)
    await page.goto(`/settings/household/tags/${tagId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Vendor detail (/settings/household/vendors/:id)
  test('user can view settings vendor detail page without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded vendor
    const vendorId = await seedVendor(page)

    // When the user navigates to the vendor detail page (trailing slash required for TanStack Router index child)
    await page.goto(`/settings/household/vendors/${vendorId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Recipe detail (/settings/household/recipes/:id)
  test('user can view settings recipe detail page without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded recipe
    const recipeId = await seedRecipe(page)

    // When the user navigates to the recipe detail page (trailing slash required for TanStack Router index child)
    await page.goto(`/settings/household/recipes/${recipeId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Shelf detail view (/?groupBy=shelf&id=:shelfId)
  test('user can view shelf detail page without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded shelf
    const shelfId = await seedShelf(page)

    // When the user navigates to the shelf detail view
    await page.goto(`/?groupBy=shelf&id=${shelfId}`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Shelf detail (/settings/household/shelves/:id)
  test('user can view settings shelf detail page without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded shelf
    const shelfId = await seedShelf(page)

    // When the user navigates to the shelf settings detail page
    await page.goto(`/settings/household/shelves/${shelfId}/`)
    await page.waitForURL(`**/settings/household/shelves/${shelfId}/**`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Catalog names PR 5 (task F.5): the fold and the unit list
  test('user can view the item name fold and the unit list without accessibility violations', async ({
    page,
    baseURL,
  }) => {
    // Given a seeded item, with the name fold and the unit list open
    const itemId = await seedItem(page)
    await openInfoTabWithFoldAndUnitList(page, baseURL, itemId)
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view the tag name fold without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded tag, on its detail page with the name fold open
    const tagId = await seedTag(page)
    await page.goto(`/settings/household/tags/${tagId}/`)
    await page.waitForLoadState('networkidle')
    await openNameFold(page, 'tag-name')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Catalog names PR 6 (task P.5), rewritten for the template fill form
  // (task F.12): the template list, the filled Add Item and the Info tab
  test('user can bulk edit items without accessibility violations', async ({
    page,
  }) => {
    test.setTimeout(60000)
    await scanBulkEdit(page)
  })

  test('user can view the template fill without accessibility violations', async ({
    page,
  }) => {
    // Given a household with one item and no tags: Add Item with the list,
    // Add Item after the pick and the Info tab with a "Was" line, scanned in
    // turn, have no violations
    await scanTemplateFill(page)
  })

  test('user can move stock without accessibility violations', async ({
    page,
  }) => {
    // Given the move stock dialog with a new place picked, it has no violations
    await scanMoveStock(page)
  })

  test('user can view the tag name suggestion list without accessibility violations', async ({
    page,
  }) => {
    // Given a seeded tag, with "froz" typed in its name so the list is open
    const tagId = await seedTag(page)
    await openTagNameSuggestions(page, tagId)
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
})

test.describe('dark mode a11y', () => {
  test.beforeEach(async ({ page }) => {
    // Set dark mode preference before page load so the inline script picks it up
    await page.addInitScript(() => {
      localStorage.setItem('theme-preference', 'dark')
    })
  })

  // Pantry page (/) in dark mode
  test('user can view pantry page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the pantry (home) page with dark mode enabled
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Shopping page (/shopping) in dark mode
  test('user can view shopping page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the shopping page with dark mode enabled
    await page.goto('/shopping')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Shopping > Vendor cart page (/shopping/:vendorId) in dark mode
  test('user can view vendor cart page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded vendor (dark mode enabled)
    const vendorId = await seedVendor(page)

    // Navigate to the vendor's cart page
    await page.goto(`/shopping/${vendorId}`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Cooking page (/cooking) in dark mode
  test('user can view cooking page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given seeded recipe cards covering both stock-status states
    await seedCookingFixture(page)

    // Navigate to the cooking page with dark mode enabled, waiting until the
    // unavailable card has rendered
    await page.goto('/cooking')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('0 / 2 at My Home')).toBeVisible()

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Household config page (/settings/household) in dark mode
  test('user can view household config page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user opens the household config page with dark mode enabled
    await page.goto('/settings/household')
    await page.waitForLoadState('networkidle')
    await expect(
      page.getByRole('heading', { name: 'General', level: 1 }),
    ).toBeVisible()
    await expect(
      page
        .getByRole('navigation', { name: 'Sidebar navigation' })
        .getByRole('button', { name: 'Back' }),
    ).toBeVisible()

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // "Add from template" in dark mode, at phone width
  test('user can add from the template without accessibility violations in dark mode', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await scanAddFromTemplate(page)
  })

  // The 👤 Account view of the desktop sidebar in dark mode
  test('user can view the open account sidebar without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the pantry page with the 👤 Account view open and dark mode
    // enabled
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    const sidebar = page.getByRole('navigation', {
      name: 'Sidebar navigation',
    })
    await sidebar.getByRole('button', { name: 'Account', exact: true }).click()
    await expect(sidebar.getByRole('button', { name: 'Back' })).toBeVisible()
    await expect(
      sidebar.getByText('Offline Mode', { exact: true }),
    ).toBeVisible()

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // The ⚙ Preferences view of the desktop sidebar in dark mode
  test('user can view the open preferences sidebar without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the pantry page with the ⚙ Preferences view open and dark mode
    // enabled
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    const sidebar = page.getByRole('navigation', {
      name: 'Sidebar navigation',
    })
    await sidebar.getByRole('button', { name: 'Preferences' }).click()
    await expect(sidebar.getByRole('button', { name: 'Back' })).toBeVisible()
    await expect(sidebar.getByText('Theme', { exact: true })).toBeVisible()

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Tags list (/settings/household/tags) in dark mode
  test('user can view settings tags list without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the tags settings page with dark mode enabled
    await page.goto('/settings/household/tags')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Vendors list (/settings/household/vendors) in dark mode
  test('user can view settings vendors list without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the vendors settings page with dark mode enabled
    await page.goto('/settings/household/vendors')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Recipes list (/settings/household/recipes) in dark mode
  test('user can view settings recipes list without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the recipes settings page with dark mode enabled
    await page.goto('/settings/household/recipes')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Shelves group-by view (/?groupBy=shelf) in dark mode
  test('user can view shelves page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the pantry page in shelf group-by mode with dark mode enabled
    await page.goto('/?groupBy=shelf')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Vendor group-by view (/?groupBy=vendor) in dark mode
  test('user can view vendor group-by page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded vendor with an item linked to it (dark mode enabled)
    const vendorId = await seedVendor(page)
    await page.evaluate(async (vId) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const id = crypto.randomUUID()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('items', 'readwrite')
        tx.objectStore('items').add({
          id,
          name: 'vendor item',
          tagIds: [],
          vendorIds: [vId],
          recipeIds: [],
          targetQuantity: 1,
          refillThreshold: 0,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    }, vendorId)

    // When the user navigates to the vendor group-by view
    await page.goto('/?groupBy=vendor')
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Recipe group-by view (/?groupBy=recipe) in dark mode
  test('user can view recipe group-by page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded recipe with an item linked to it (dark mode enabled)
    const recipeId = await seedRecipe(page)
    await page.evaluate(async (rId) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const itemId = crypto.randomUUID()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['items', 'recipes'], 'readwrite')
        tx.objectStore('items').add({
          id: itemId,
          name: 'recipe item',
          tagIds: [],
          vendorIds: [],
          recipeIds: [rId],
          targetQuantity: 1,
          refillThreshold: 0,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        const recipeStore = tx.objectStore('recipes')
        const getReq = recipeStore.get(rId)
        getReq.onsuccess = () => {
          const recipe = getReq.result
          recipe.items = [{ itemId, defaultAmount: 1, consumeAmount: 1 }]
          recipeStore.put(recipe)
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    }, recipeId)

    // When the user navigates to the recipe group-by view
    await page.goto('/?groupBy=recipe')
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Shelves list (/settings/household/shelves) in dark mode
  test('user can view settings shelves list without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the shelves settings page with dark mode enabled
    await page.goto('/settings/household/shelves')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Locations list (/settings/household/locations) in dark mode
  test('user can view settings locations list without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates to the locations settings page with dark mode enabled
    await page.goto('/settings/household/locations')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // The location page in local mode, in dark mode, with an empty name (the
  // field error shows)
  test('user can view the location page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the page of the default location, with the name emptied
    await page.goto('/settings/household/locations/local')
    const field = page
      .getByRole('main')
      .getByRole('textbox', { name: 'Name', exact: true })
    await expect(field).toHaveValue('My Home')
    await field.fill('')
    await expect(
      page.getByRole('main').getByText('This field is required.'),
    ).toBeVisible()

    // When axe scans the page
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view the location Items tab without accessibility violations in dark mode', async ({
    page,
  }) => {
    await openLocationItemsWithDraft(page)
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Onboarding page (/onboarding) in dark mode
  test('user can view onboarding page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the user navigates directly to the onboarding page with dark mode enabled
    await page.goto('/onboarding')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail page (/items/:id) in dark mode
  test('user can view item detail page without accessibility violations in dark mode', async ({
    page,
    baseURL,
  }) => {
    // Given a seeded item
    const itemId = await seedItem(page)

    // When the user navigates to the item detail page (use absolute URL to ensure SPA navigation works)
    await page.goto(`${baseURL}/items/${itemId}/`)
    await page.waitForURL(`**/items/${itemId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab (/items/:id/stock) in dark mode
  test('user can view item detail stock tab without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded item
    const itemId = await seedItem(page)

    // When the user navigates to the item stock tab
    await page.goto(`/items/${itemId}/stock`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab, stocked page WITH the all-locations pager, in dark mode
  test('user can view the stock pager on a stocked location without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given an item stocked in the active location, with a second location so
    // the pager chrome renders (dark mode enabled)
    const itemId = await seedStockPagerFixture(page)
    const stockTab = new StockPagerPage(page)

    // When the user opens the Stock tab
    await stockTab.navigateTo(itemId)
    await stockTab.getStockForm().waitFor({ state: 'visible' })
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab, NOT-stocked page, in dark mode
  test('user can view the stock pager on a not-stocked location without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the same fixture, paged to the location the item is not stocked in
    const itemId = await seedStockPagerFixture(page)
    const stockTab = new StockPagerPage(page)
    await stockTab.navigateTo(itemId)
    await stockTab.goToNext()
    await stockTab.getAddToLocationButton().waitFor({ state: 'visible' })
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail stock tab, remove-from-location confirmation dialog, in dark mode
  test('user can view the remove-from-location dialog without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given the stocked page with its remove confirmation open
    const itemId = await seedStockPagerFixture(page)
    const stockTab = new StockPagerPage(page)
    await stockTab.navigateTo(itemId)
    await stockTab.openRemoveDialog()
    await stockTab.getAffectedCounts().waitFor({ state: 'visible' })
    await injectAxe(page)

    // Then there should be no violations (see KNOWN_CONFIRM_CONTRAST_EXCLUSION)
    await checkA11yAllowingKnownConfirmContrast(page)
  })

  // Item detail tags tab (/items/:id/tags) in dark mode
  test('user can view item detail tags tab without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded item and one tag it does not have
    const itemId = await seedItem(page)
    await seedTag(page)

    // When the user opens the item tags tab and presses that badge, so the
    // scan sees a pressed badge and the top bar Save turned on
    await openItemTabWithPress(page, itemId, 'tags')
    await injectAxe(page)

    // Then there should be no violations beyond the known tag badge
    // contrast defect (KNOWN_TAG_BADGE_DEFECTS in e2e/helpers/axe.ts)
    await checkA11yAllowingKnownTagBadgeDefects(page)
  })

  // Item detail vendors tab (/items/:id/vendors) in dark mode
  test('user can view item detail vendors tab without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded item and one vendor it does not have
    const itemId = await seedItem(page)
    await seedVendor(page)

    // When the user opens the item vendors tab and presses that badge, so the
    // scan sees a pressed badge and the top bar Save turned on
    await openItemTabWithPress(page, itemId, 'vendors')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Item detail recipes tab (/items/:id/recipes) in dark mode
  test('user can view item detail recipes tab without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded item and one recipe it does not have
    const itemId = await seedItem(page)
    await seedRecipe(page)

    // When the user opens the item recipes tab and presses that badge, so the
    // scan sees a pressed badge and the top bar Save turned on
    await openItemTabWithPress(page, itemId, 'recipes')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Tag detail (/settings/household/tags/:id) in dark mode
  test('user can view settings tag detail page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded tag
    const tagId = await seedTag(page)

    // When the user navigates to the tag detail page (trailing slash required for TanStack Router index child)
    await page.goto(`/settings/household/tags/${tagId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Vendor detail (/settings/household/vendors/:id) in dark mode
  test('user can view settings vendor detail page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded vendor
    const vendorId = await seedVendor(page)

    // When the user navigates to the vendor detail page (trailing slash required for TanStack Router index child)
    await page.goto(`/settings/household/vendors/${vendorId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Recipe detail (/settings/household/recipes/:id) in dark mode
  test('user can view settings recipe detail page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded recipe
    const recipeId = await seedRecipe(page)

    // When the user navigates to the recipe detail page (trailing slash required for TanStack Router index child)
    await page.goto(`/settings/household/recipes/${recipeId}/`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Shelf detail view (/?groupBy=shelf&id=:shelfId) in dark mode
  test('user can view shelf detail page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded shelf with dark mode enabled
    const shelfId = await seedShelf(page)

    // When the user navigates to the shelf detail view
    await page.goto(`/?groupBy=shelf&id=${shelfId}`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Settings > Shelf detail (/settings/household/shelves/:id) in dark mode
  test('user can view settings shelf detail page without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded shelf with dark mode enabled
    const shelfId = await seedShelf(page)

    // When the user navigates to the shelf settings detail page
    await page.goto(`/settings/household/shelves/${shelfId}/`)
    await page.waitForURL(`**/settings/household/shelves/${shelfId}/**`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view the item name fold and the unit list without accessibility violations in dark mode', async ({
    page,
    baseURL,
  }) => {
    // Given a seeded item with dark mode, the name fold and the unit list open
    const itemId = await seedItem(page)
    await openInfoTabWithFoldAndUnitList(page, baseURL, itemId)
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view the tag name fold without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given a seeded tag with dark mode, on its detail page with the fold open
    const tagId = await seedTag(page)
    await page.goto(`/settings/household/tags/${tagId}/`)
    await page.waitForLoadState('networkidle')
    await openNameFold(page, 'tag-name')
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view the template fill without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given dark mode: Add Item with the list, Add Item after the pick and
    // the Info tab with a "Was" line have no violations
    await scanTemplateFill(page)
  })

  test('user can move stock without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given dark mode: the move stock dialog with a new place picked has no
    // violations
    await scanMoveStock(page)
  })

  test('user can bulk edit items without accessibility violations in dark mode', async ({
    page,
  }) => {
    test.setTimeout(60000)
    await scanBulkEdit(page)
  })

  test('user can view the tag name suggestion list without accessibility violations in dark mode', async ({
    page,
  }) => {
    // Given dark mode and a seeded tag, with "froz" typed in its name
    const tagId = await seedTag(page)
    await openTagNameSuggestions(page, tagId)
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
})

test.describe('mobile viewport a11y', () => {
  test.use({ viewport: { width: 390, height: 844 } }) // iPhone 14 Pro

  test('user can bulk edit items without accessibility violations on mobile', async ({
    page,
  }) => {
    test.setTimeout(60000)
    await scanBulkEdit(page)
  })

  // Bulk edit polish, task B.9: the shelf view in Select mode, with the
  // Select mode bar in place of row 1 (BP7) and row 2 under it.
  test('user can use Select mode on a shelf view without accessibility violations on mobile', async ({
    page,
  }) => {
    await seedLocalFixture(page, {
      locations: [{ key: 'HOME', name: 'My Home', isDefault: true }],
      vendors: [],
      items: [
        { id: 'a11y-shelf-jam', name: 'Jam' },
        { id: 'a11y-shelf-tea', name: 'Tea' },
      ],
      stocks: [
        {
          itemId: 'a11y-shelf-jam',
          location: 'HOME',
          packedQuantity: 2,
          targetQuantity: 4,
          refillThreshold: 1,
          isActive: true,
        },
        {
          itemId: 'a11y-shelf-tea',
          location: 'HOME',
          packedQuantity: 1,
          targetQuantity: 3,
          refillThreshold: 1,
          isActive: true,
        },
      ],
      shelves: [
        {
          id: 'a11y-shelf-breakfast',
          name: 'Breakfast',
          type: 'selection',
          order: 0,
          itemIds: ['a11y-shelf-jam', 'a11y-shelf-tea'],
        },
      ],
      recipes: [],
    })
    const pantry = new PantryPage(page)
    await page.goto('/?groupBy=shelf&id=a11y-shelf-breakfast')
    await page.waitForLoadState('networkidle')
    await pantry.getSelectButton().click()
    await pantry.getSelectCheckbox('Jam').check()
    await expect(pantry.getSelectBar()).toContainText('1 selected')
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view pantry page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the user navigates to the pantry (home) page on a mobile viewport
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view shopping page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the user navigates to the shopping page on a mobile viewport
    await page.goto('/shopping')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view cooking page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given seeded recipe cards covering both stock-status states
    await seedCookingFixture(page)

    // Navigate to the cooking page on a mobile viewport, waiting until the
    // unavailable card has rendered
    await page.goto('/cooking')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('0 / 2 at My Home')).toBeVisible()

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // Shopping > Vendor cart page (/shopping/:vendorId) on mobile
  test('user can view vendor cart page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given a seeded vendor on a mobile viewport
    const vendorId = await seedVendor(page)

    // Navigate to the vendor's cart page, exercising the toolbar (LocationSwitcher,
    // back button, vendor name, cart count, cancel/done) at 390px width
    await page.goto(`/shopping/${vendorId}`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations, including no toolbar-crowding contrast/overlap issues
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view settings page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the user navigates to the settings page on a mobile viewport
    await page.goto('/settings')
    await page.waitForLoadState('networkidle')
    // On mobile `/settings` is the accordion (it redirects only on desktop).
    // All three items start open (owner request, 2026-12-04): 🏠 "My data"
    // lists its links, 👤 "Account" shows the data mode card, ⚙ "Preferences"
    // shows the theme and language
    await expect(page).toHaveURL(/\/settings$/)
    await expect(page.getByRole('button', { name: 'My data' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    await expect(page.getByRole('link', { name: /Locations/ })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Account', exact: true }),
    ).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByText('Offline Mode', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Preferences' }),
    ).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByText('Theme', { exact: true })).toBeVisible()
    // On a phone `/settings` is a bottom bar tab page (owner request,
    // 2026-12-05): it shows the bottom bar, with Settings active, and has no
    // Back. The scan covers the bar.
    await expect(
      page.getByRole('navigation', { name: 'Bottom navigation' }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0)

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view the settings page with all sections closed without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the settings accordion on a mobile viewport. All three items
    // start open (the scan above covers that), so the user closes them all
    await page.goto('/settings')
    await page.waitForLoadState('networkidle')
    const myData = page.getByRole('button', { name: 'My data' })
    const account = page.getByRole('button', { name: 'Account', exact: true })
    const preferences = page.getByRole('button', { name: 'Preferences' })
    await myData.click()
    await account.click()
    await preferences.click()
    await expect(myData).toHaveAttribute('aria-expanded', 'false')
    await expect(account).toHaveAttribute('aria-expanded', 'false')
    await expect(preferences).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByText('Offline Mode', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Theme', { exact: true })).toHaveCount(0)

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view household config page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the household config page on a mobile viewport. Since
    // 2026-11-23 it has no bottom bar on mobile (layoutRules.ts) and a Go
    // back icon in its top bar, so the scan covers that button.
    await page.goto('/settings/household')
    await page.waitForLoadState('networkidle')
    await expect(
      page.getByRole('heading', { name: 'General', level: 1 }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Bottom navigation' }),
    ).toHaveCount(0)

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view shelves page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the user navigates to the pantry page in shelf group-by mode on a mobile viewport
    await page.goto('/?groupBy=shelf')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // 2026-12-09: below `lg` the tag type card's Edit button showed only its
  // icon, and its text (`hidden lg:inline`) was its only name, so axe's
  // `button-name` failed. The desktop scan above could not see it.
  test('user can view settings tags list without accessibility violations on mobile', async ({
    page,
  }) => {
    await seedTag(page)
    await page.goto('/settings/household/tags')
    await expect(
      page.getByRole('button', { name: 'Edit test type' }),
    ).toBeVisible()

    // The tag badge fails colour contrast in light mode: the known tag palette
    // defect (`KNOWN_TAG_BADGE_DEFECTS`, axe.ts). Here the badge is not a
    // `role="button"`, so it is matched by its tag colour class. Every other
    // rule, `button-name` included, still checks the whole page
    await injectAxe(page)
    await checkDialogA11y(page, 'body', [['[class*="bg-tag-"]']])
  })

  test('user can view settings shelves list without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given the user navigates to the shelves settings page on a mobile viewport
    await page.goto('/settings/household/shelves')
    await page.waitForLoadState('networkidle')

    // When axe scans the page for accessibility violations
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view shelf detail page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given a seeded shelf on a mobile viewport
    const shelfId = await seedShelf(page)

    // When the user navigates to the shelf detail view
    await page.goto(`/?groupBy=shelf&id=${shelfId}`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  test('user can view settings shelf detail page without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given a seeded shelf on a mobile viewport
    const shelfId = await seedShelf(page)

    // When the user navigates to the shelf settings detail page
    await page.goto(`/settings/household/shelves/${shelfId}/`)
    await page.waitForURL(`**/settings/household/shelves/${shelfId}/**`)
    await page.waitForLoadState('networkidle')
    await injectAxe(page)

    // Then there should be no violations (including the bottom Navigation component)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })

  // The item Tags tab on a phone: the gear link and Save share the top bar
  // with the item name (design 2026-11-30, settings link and Back levels)
  test('user can view the item tags tab with its settings link without accessibility violations on mobile', async ({
    page,
  }) => {
    // Given a seeded item and one tag it does not have
    const itemId = await seedItem(page)
    await seedTag(page)

    // When the user opens the item tags tab and presses that badge. The
    // helper checks the Manage tags link and Save are on screen.
    await openItemTabWithPress(page, itemId, 'tags')
    await injectAxe(page)

    // Then there should be no violations beyond the known tag badge
    // contrast defect (KNOWN_TAG_BADGE_DEFECTS in e2e/helpers/axe.ts)
    await checkA11yAllowingKnownTagBadgeDefects(page)
  })

  test('user can view the item tags tab with its settings link without accessibility violations on mobile in dark mode', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme-preference', 'dark')
    })
    // Given a seeded item and one tag it does not have
    const itemId = await seedItem(page)
    await seedTag(page)

    // When the user opens the item tags tab and presses that badge
    await openItemTabWithPress(page, itemId, 'tags')
    await injectAxe(page)

    // Then there should be no violations beyond the known tag badge
    // contrast defect
    await checkA11yAllowingKnownTagBadgeDefects(page)
  })
})

// The item page's tab row (Info · Stock · Tags · Vendors · Recipes · Log,
// design docs/features/items/2026-11-24-item-tabs-flat-design.md, part B).
// Below `sm` the tabs show icons only and keep their names as visually hidden
// text; from `sm` up they show icon and text. So the row is scanned at both
// widths, in light and dark mode. Each test first checks the six tabs are
// there by name, so a scan of a page without the row cannot pass.
//
// Since 2026-11-25 row 1 (the top bar) also holds the Info and Stock tabs'
// Save (owner decision). So each test also checks that Save is in the top
// bar, fits the width with the item name, and is scanned twice: disabled
// (a clean form) and enabled (after an edit). A disabled button is exempt
// from the contrast rule, so only the second scan checks Save's contrast.
const ITEM_TAB_NAMES = ['Info', 'Stock', 'Tags', 'Vendors', 'Recipes', 'Log']

for (const { label, viewport } of [
  { label: 'on a phone', viewport: { width: 390, height: 844 } },
  { label: 'on a desktop', viewport: { width: 1280, height: 800 } },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`item tab row a11y ${label}, ${theme} mode`, () => {
      test.use({ viewport })

      test(`user can use the item tab row ${label} in ${theme} mode without accessibility violations`, async ({
        page,
      }) => {
        if (theme === 'dark') {
          await page.addInitScript(() => {
            localStorage.setItem('theme-preference', 'dark')
          })
        }
        // Given a seeded item, opened on its Info tab
        const itemId = await seedItem(page)
        await page.goto(`/items/${itemId}`)
        await page.waitForLoadState('networkidle')

        // Then the tab row lists the six tabs by name, with Info marked
        const row = page.getByRole('navigation', { name: 'Item sections' })
        await expect(row.getByRole('link')).toHaveCount(ITEM_TAB_NAMES.length)
        for (const name of ITEM_TAB_NAMES) {
          await expect(
            row.getByRole('link', { name, exact: true }),
          ).toBeVisible()
        }
        await expect(
          row.getByRole('link', { name: 'Info', exact: true }),
        ).toHaveAttribute('aria-current', 'page')

        // And Save is in the top bar, beside the item name, disabled while
        // the form is clean (routes/items/$id.tsx, ItemForm's submitSlot)
        const heading = page.getByRole('heading', { level: 1 })
        const save = page.getByRole('button', { name: 'Save', exact: true })
        await expect(save).toBeVisible()
        await expect(save).toBeDisabled()
        await expect(
          page.locator('form').getByRole('button', { name: 'Save' }),
        ).toHaveCount(0)
        // It fits: inside the window, to the right of the name, on the same
        // row, and the page does not scroll sideways
        const saveBox = await save.boundingBox()
        const headingBox = await heading.boundingBox()
        expect(saveBox).not.toBeNull()
        expect(headingBox).not.toBeNull()
        if (saveBox && headingBox) {
          expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(viewport.width)
          expect(saveBox.x).toBeGreaterThanOrEqual(
            headingBox.x + headingBox.width,
          )
          expect(
            Math.abs(
              saveBox.y +
                saveBox.height / 2 -
                (headingBox.y + headingBox.height / 2),
            ),
          ).toBeLessThan(8)
        }
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        )
        expect(overflow).toBeLessThanOrEqual(0)

        // And axe finds no violations on the page
        await injectAxe(page)
        await checkA11y(page, undefined, AXE_OPTIONS)

        // When the user edits the name, Save is enabled. The seeded row has
        // no consume amount, which the form shows as 0 and refuses ("Must be
        // greater than 0."), so it is set too, or Save would stay disabled.
        await page.locator('#name').fill('Renamed item')
        await page.locator('#consumeAmount').fill('1')
        await expect(save).toBeEnabled()

        // Then axe still finds no violations, Save's contrast included
        await checkA11y(page, undefined, AXE_OPTIONS)
      })
    })
  }
}

test.describe('offline banner a11y', () => {
  // These two tests need a real service worker, so they point at the PWA preview
  // server (PWA_WEB_URL) instead of the project's own baseURL. This file runs in
  // BOTH the `local` and the `pwa` project, so without the skip below the two
  // tests run twice against the same server with the same code — an exact
  // duplicate. Running them only under `pwa` also lets `--project=local` start
  // one server instead of also building and starting the PWA preview; see the
  // webServer mapping in e2e/playwright.config.ts.
  //
  // If a11y.spec.ts is ever dropped from the `pwa` project's testMatch, these two
  // tests stop running anywhere. Move them into pwa-offline.spec.ts at that point.
  test.use({ baseURL: PWA_WEB_URL })
  // The skip must sit at describe level, not inside the test body: this file's
  // top-level beforeEach also calls page.goto('/'), so a body-level skip runs
  // too late and the hook still hits port 5176.
  test.skip(
    () => test.info().project.name !== 'pwa',
    'the pwa project runs this against the PWA preview server',
  )

  for (const theme of ['light', 'dark'] as const) {
    test(`offline banner passes axe in ${theme} mode`, async ({
      page,
      context,
    }) => {
      // Given the app is in cloud mode with the chosen theme
      await page.addInitScript((value) => {
        localStorage.setItem('theme-preference', value)
        localStorage.setItem('data-mode', 'cloud')
      }, theme)
      await page.goto('/')
      // Wait for the service worker to activate before going offline. A
      // reload issued before it is active is a real network request, which
      // fails outright (ERR_INTERNET_DISCONNECTED) instead of being served
      // from the precache — see pwa-offline.spec.ts's own offline test.
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))

      // When the network goes away and the banner appears
      await context.setOffline(true)
      await page.reload()
      // Filtered by its text: while the pantry loads, LoadingSpinner is a
      // status region too (since 2026-12-03)
      await expect(
        page.getByRole('status').filter({ hasText: 'Offline' }),
      ).toBeVisible()

      // Then the banner has no accessibility violations
      await injectAxe(page)
      await checkA11y(page, undefined, AXE_OPTIONS)
    })
  }
})

// The Links field (catalog templates plan PR L2): the item Info tab with two
// links and a row with an error, and the vendor Info tab with one link of
// each kind and an "Other links" row. Phone width, light and dark.
test.describe('links field a11y', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  async function seedLinks(page: import('@playwright/test').Page) {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('Player1Inventory')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['items', 'vendors'], 'readwrite')
        tx.objectStore('items').put({
          id: 'a11y-links-item',
          name: 'Milk',
          names: { en: 'Milk' },
          tagIds: [],
          vendorIds: [],
          targetUnit: 'package',
          consumeAmount: 1,
          links: [
            {
              url: 'https://fdc.nal.usda.gov/food-details/746782/nutrients',
              title: 'Whole milk, per 100 g',
            },
            { url: 'https://www.wikidata.org/wiki/Q8495' },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        tx.objectStore('vendors').put({
          id: 'a11y-links-vendor',
          name: 'Costco',
          names: { en: 'Costco' },
          links: [
            {
              url: 'https://www.costco.com.tw/',
              kind: 'website',
              title: 'Taiwan site',
            },
            {
              url: 'https://www.costco.com.tw/c/hot-buys',
              kind: 'online-shop',
            },
            {
              url: 'https://www.costco.com.tw/store-finder',
              kind: 'store-list',
            },
            {
              url: 'https://example.com/costco-coupons',
              kind: 'coupon-page',
              title: 'Coupons',
            },
          ],
          createdAt: new Date(),
        })
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
    })
  }

  for (const theme of ['light', 'dark'] as const) {
    test(`user can view the item links field without accessibility violations (${theme})`, async ({
      page,
    }) => {
      await page.addInitScript((value) => {
        localStorage.setItem('theme-preference', value)
      }, theme)
      await seedLinks(page)

      // Given the item Info tab with two links (the first with a title, plan
      // PR L2c), and a third row with an error
      await page.goto('/items/a11y-links-item')
      await expect(
        page.getByRole('link', { name: 'Open Wikidata' }),
      ).toBeVisible()
      await expect(
        page.getByRole('textbox', {
          name: 'Custom title of link 1',
          exact: true,
        }),
      ).toHaveValue('Whole milk, per 100 g')
      await page.getByRole('button', { name: 'Add link' }).click()
      await page
        .getByRole('textbox', { name: 'URL of link 3', exact: true })
        .fill('http://example.com/')
      await expect(
        page.getByText('Enter a full address that starts with https://'),
      ).toBeVisible()
      // And link 2 set to Custom (plan PR L2d) with a title over 100
      // characters: the counter and the error show
      await page
        .getByRole('combobox', { name: 'Title of link 2', exact: true })
        .click()
      await page.getByRole('option', { name: 'Custom', exact: true }).click()
      await page
        .getByRole('textbox', { name: 'Custom title of link 2', exact: true })
        .fill('a'.repeat(101))
      await expect(page.getByText('101 / 100')).toBeVisible()
      await expect(
        page.getByText('At most 100 characters. Please shorten it to save.'),
      ).toBeVisible()

      // Then there should be no violations
      await injectAxe(page)
      await checkA11y(page, undefined, AXE_OPTIONS)

      // And the open item kind dropdown has none either (plan PR L2d). It is
      // a portal, so it is scanned on its own
      await page
        .getByRole('combobox', { name: 'Title of link 1', exact: true })
        .click()
      await expect(
        page.getByRole('option', { name: 'Custom', exact: true }),
      ).toBeVisible()
      await checkA11y(page, '[role="listbox"]', AXE_OPTIONS)
    })

    test(`user can view the vendor links field without accessibility violations (${theme})`, async ({
      page,
    }) => {
      await page.addInitScript((value) => {
        localStorage.setItem('theme-preference', value)
      }, theme)
      await seedLinks(page)

      // Given the vendor Info tab with three kinds and an "Other links" row,
      // a titled website link and a titled other link (plan PR L2c)
      await page.goto('/settings/household/vendors/a11y-links-vendor/')
      await expect(
        page.getByRole('list', { name: 'Other links' }),
      ).toBeVisible()
      await expect(
        page.getByRole('textbox', {
          name: 'Custom title of link 1',
          exact: true,
        }),
      ).toHaveValue('Taiwan site')
      // The Other link's title is the link (owner review of #664, round 2)
      await expect(
        page.getByRole('link', {
          name: 'Coupons (opens in a new tab)',
          exact: true,
        }),
      ).toBeVisible()

      // Then there should be no violations
      await injectAxe(page)
      await checkA11y(page, undefined, AXE_OPTIONS)

      // And the open kind dropdown has none either (plan PR L2b). It is a
      // portal, so it is scanned on its own
      await page.getByRole('combobox', { name: 'Title of link 1' }).click()
      await expect(
        page.getByRole('option', { name: 'Store list' }),
      ).toBeVisible()
      await checkA11y(page, '[role="listbox"]', AXE_OPTIONS)
    })
  }
})

// The Pantry total view (sub-locations plan PR W2): a location with a
// sub-location, an item in both, and the quick edit dialog with its places.
for (const theme of ['light', 'dark'] as const) {
  test(`user can view the pantry total view of a location with sub-locations without accessibility violations (${theme})`, async ({
    page,
    baseURL,
  }) => {
    test.skip(baseURL === CLOUD_WEB_URL, 'local seed')
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    // Given House › Go bag, and Water in both
    await page.goto('/')
    const now = new Date()
    await seedRows(page, 'locations', [
      {
        id: 'house',
        name: 'House',
        order: 1,
        isDefault: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'bag',
        name: 'Go bag',
        order: 2,
        isDefault: false,
        parentId: 'house',
        createdAt: now,
        updatedAt: now,
      },
    ])
    await seedRows(page, 'items', [
      {
        id: 'water',
        name: 'Water',
        tagIds: [],
        vendorIds: [],
        targetUnit: 'package',
        packageUnit: 'bottle',
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      },
    ])
    await seedRows(
      page,
      'itemStocks',
      ['house', 'bag'].map((locationId, index) => ({
        id: `water@${locationId}`,
        itemId: 'water',
        locationId,
        isActive: true,
        packedQuantity: index,
        unpackedQuantity: 0,
        targetQuantity: 2,
        refillThreshold: 1,
        createdAt: now,
        updatedAt: now,
      })),
    )
    await page.evaluate(() => {
      localStorage.setItem('active-location-id:local', 'house')
      localStorage.setItem('pantryViewPreference', 'list')
    })
    await page.goto('/')
    const main = page.getByRole('main')
    await expect(main.getByText('In House, Go bag')).toBeVisible()
    await expect(
      main.getByRole('button', { name: 'Include sub-locations' }),
    ).toBeVisible()

    // When axe scans the page, then the open quick edit dialog
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
    await main.getByRole('button', { name: 'Update quantity of Water' }).click()
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /^Go bag/ }),
    ).toBeVisible()

    // Then there are no violations
    await checkDialogA11y(page, '[role="dialog"]')
  })
}

// Sub-locations (plan PR W2b): House › Go bag, and Water at both, the Go
// bag stock with the earlier date. Local seed, after `page.goto('/')`.
async function seedWaterTree(page: Page) {
  const now = new Date()
  await seedRows(page, 'locations', [
    {
      id: 'house',
      name: 'House',
      order: 1,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'bag',
      name: 'Go bag',
      order: 2,
      isDefault: false,
      parentId: 'house',
      createdAt: now,
      updatedAt: now,
    },
  ])
  await seedRows(page, 'items', [
    {
      id: 'water',
      name: 'Water',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      packageUnit: 'bottle',
      consumeAmount: 1,
      createdAt: now,
      updatedAt: now,
    },
  ])
  await seedRows(
    page,
    'itemStocks',
    ['house', 'bag'].map((locationId) => ({
      id: `water@${locationId}`,
      itemId: 'water',
      locationId,
      isActive: true,
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
      ...(locationId === 'bag' ? { dueDate: new Date('2027-03-01') } : {}),
      createdAt: now,
      updatedAt: now,
    })),
  )
}

// Shopping on the total view (sub-locations plan PR W2b): a cart that lists
// the items of the tree, with the Include sub-locations button in row 2, and the
// checkout confirm that says where the new stock goes.
for (const theme of ['light', 'dark'] as const) {
  test(`user can check out on the total view without accessibility violations (${theme})`, async ({
    page,
    baseURL,
  }) => {
    test.skip(baseURL === CLOUD_WEB_URL, 'local seed')
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    // Given House › Go bag, Water in both, and Water in the cart
    await page.goto('/')
    await seedWaterTree(page)
    await seedRows(page, 'shoppingCarts', [{ id: 'house:no-vendor' }])
    await seedRows(page, 'cartItems', [
      {
        id: 'ci-water',
        cartId: 'house:no-vendor',
        itemId: 'water',
        quantity: 1,
      },
    ])
    await page.evaluate(() => {
      localStorage.setItem('active-location-id:local', 'house')
    })
    await page.goto('/shopping/no-vendor')
    const main = page.getByRole('main')
    await expect(main.getByText('In House, Go bag')).toBeVisible()

    // When axe scans the page, then the open checkout confirm
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
    await main.getByRole('button', { name: 'Done' }).click()
    await expect(
      page.getByRole('alertdialog').getByText(/New stock goes to House/),
    ).toBeVisible()

    // Then there are no violations
    await checkDialogA11y(page, '[role="alertdialog"]')
  })
}

// Cooking on the total view (sub-locations plan PR W2b): the Done confirm
// with the "Take from" checkboxes.
for (const theme of ['light', 'dark'] as const) {
  test(`user can choose where a cook takes from without accessibility violations (${theme})`, async ({
    page,
    baseURL,
  }) => {
    test.skip(baseURL === CLOUD_WEB_URL, 'local seed')
    if (theme === 'dark') {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    // Given House › Go bag, Water in both, and a recipe that uses Water
    await page.goto('/')
    await seedWaterTree(page)
    const now = new Date()
    await seedRows(page, 'recipes', [
      {
        id: 'soup',
        name: 'Soup',
        items: [{ itemId: 'water', defaultAmount: 1 }],
        createdAt: now,
        updatedAt: now,
      },
    ])
    await page.evaluate(() => {
      localStorage.setItem('active-location-id:local', 'house')
    })
    await page.goto('/cooking')
    const main = page.getByRole('main')
    await expect(
      main.getByText('1 / 1 in House and its sub-locations'),
    ).toBeVisible()

    // When axe scans the page, then the open Done confirm
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
    await main.getByRole('checkbox', { name: 'Soup' }).click()
    await main.getByRole('button', { name: 'Done' }).click()
    await expect(
      page
        .getByRole('alertdialog')
        .getByRole('group', { name: 'Water' })
        .getByRole('checkbox', { name: 'Go bag' }),
    ).toBeChecked()

    // Then there are no violations
    await checkDialogA11y(page, '[role="alertdialog"]')
  })
}
