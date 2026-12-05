import { describe, expect, it } from 'vitest'
import {
  isFullscreenPage,
  isHouseholdSettingsPage,
  isSettingsPage,
  isSettingsRootPage,
} from './layoutRules'

const BOTH = [true, false] as const
const NO_SEARCH = {}

describe('isFullscreenPage', () => {
  describe.each(BOTH)('desktop: %s', (desktop) => {
    it.each([
      '/onboarding',
      '/items/abc',
      '/items/abc/',
      '/settings/household/tags/t1',
      '/settings/household/tags/t1/',
      '/settings/household/tags/t1/items',
      '/settings/household/vendors/v1/items',
      '/settings/household/recipes/r1',
      '/settings/household/shelves/s1/filters',
      '/join/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd',
    ])('%s is full-screen', (path) => {
      expect(isFullscreenPage(path, { desktop, search: NO_SEARCH })).toBe(true)
    })

    it.each([
      '/',
      '/shopping',
      '/cooking',
      '/settingsx',
      '/join',
      '/joined',
    ])('%s is not full-screen', (path) => {
      expect(isFullscreenPage(path, { desktop, search: NO_SEARCH })).toBe(false)
    })
  })

  // Owner request 2026-12-05: `/settings` is one of the four bottom bar tab
  // pages, so on a phone it shows the bottom bar and has no Back button.
  it.each(
    BOTH,
  )('/settings and /settings/ are not full-screen (desktop: %s)', (desktop) => {
    for (const path of ['/settings', '/settings/']) {
      expect(isFullscreenPage(path, { desktop, search: NO_SEARCH })).toBe(false)
    }
  })

  // Owner request 2026-11-23: on mobile every settings page below `/settings`
  // hides the bottom bar and shows its own Back button.
  const SETTINGS_LIST_PAGES = [
    '/settings/household',
    '/settings/household/',
    '/settings/household/locations',
    '/settings/household/locations/',
    '/settings/household/members',
    '/settings/household/activity',
  ]

  it.each(SETTINGS_LIST_PAGES)('%s is full-screen on mobile', (path) => {
    expect(isFullscreenPage(path, { desktop: false, search: NO_SEARCH })).toBe(
      true,
    )
  })

  it.each(SETTINGS_LIST_PAGES)('%s shows the sidebar on desktop', (path) => {
    expect(isFullscreenPage(path, { desktop: true, search: NO_SEARCH })).toBe(
      false,
    )
  })

  describe('household list pages', () => {
    it.each([
      '/settings/household/tags',
      '/settings/household/tags/',
      '/settings/household/vendors',
      '/settings/household/recipes',
      '/settings/household/shelves',
      '/settings/household/shelves/',
    ])('%s shows the sidebar on desktop', (path) => {
      expect(isFullscreenPage(path, { desktop: true, search: NO_SEARCH })).toBe(
        false,
      )
    })

    it.each([
      '/settings/household/tags',
      '/settings/household/tags/',
      '/settings/household/vendors',
      '/settings/household/recipes',
      '/settings/household/shelves',
      '/settings/household/shelves/',
    ])('%s stays full-screen on mobile', (path) => {
      expect(
        isFullscreenPage(path, { desktop: false, search: NO_SEARCH }),
      ).toBe(true)
    })
  })

  // Owner request 2026-12-05: on mobile a page with a Back button in its top
  // bar has no bottom bar. Desktop keeps the sidebar on these pages.
  describe('pages with a Back button in the top bar', () => {
    it.each([
      '/shopping/vendor-costco',
      '/shopping/vendor-costco/',
      '/shopping/no-vendor',
    ])('the cart page %s is full-screen on mobile', (path) => {
      expect(
        isFullscreenPage(path, { desktop: false, search: NO_SEARCH }),
      ).toBe(true)
    })

    it.each([
      '/shopping/vendor-costco',
      '/shopping/no-vendor',
    ])('the cart page %s shows the sidebar on desktop', (path) => {
      expect(isFullscreenPage(path, { desktop: true, search: NO_SEARCH })).toBe(
        false,
      )
    })

    it.each([
      '/shopping',
      '/shopping/',
    ])('the Shopping list %s is not full-screen on mobile', (path) => {
      expect(
        isFullscreenPage(path, { desktop: false, search: NO_SEARCH }),
      ).toBe(false)
    })

    it.each([
      'shelf',
      'vendor',
      'recipe',
    ])('the pantry %s view is full-screen on mobile', (groupBy) => {
      expect(
        isFullscreenPage('/', {
          desktop: false,
          search: { groupBy, id: 'abc' },
        }),
      ).toBe(true)
    })

    it.each([
      'shelf',
      'vendor',
      'recipe',
    ])('the pantry %s view shows the sidebar on desktop', (groupBy) => {
      expect(
        isFullscreenPage('/', {
          desktop: true,
          search: { groupBy, id: 'abc' },
        }),
      ).toBe(false)
    })

    it.each([
      'shelf',
      'vendor',
      'recipe',
    ])('the pantry %s group list (no id) is not full-screen on mobile', (groupBy) => {
      expect(
        isFullscreenPage('/', { desktop: false, search: { groupBy } }),
      ).toBe(false)
    })

    it.each([
      { groupBy: 'tag', id: 'abc' },
      { groupBy: 'shelf', id: '' },
      { id: 'abc' },
    ])('the pantry with search %o is not full-screen on mobile', (search) => {
      expect(isFullscreenPage('/', { desktop: false, search })).toBe(false)
    })

    it('a shelf search on another page is not full-screen on mobile', () => {
      expect(
        isFullscreenPage('/cooking', {
          desktop: false,
          search: { groupBy: 'shelf', id: 'abc' },
        }),
      ).toBe(false)
    })
  })
})

describe('isSettingsPage', () => {
  it.each([
    '/settings',
    '/settings/',
    '/settings/household/tags/t1',
  ])('%s is a settings page', (path) => {
    expect(isSettingsPage(path)).toBe(true)
  })

  it.each([
    '/',
    '/settingsx',
    '/shopping',
    '/items/settings',
  ])('%s is not a settings page', (path) => {
    expect(isSettingsPage(path)).toBe(false)
  })
})

describe('isSettingsRootPage', () => {
  it.each([
    '/settings',
    '/settings/',
  ])('%s is the settings root page', (path) => {
    expect(isSettingsRootPage(path)).toBe(true)
  })

  it.each([
    '/',
    '/settingsx',
    '/settings/household',
    '/settings/household/',
    '/settings/x',
    '/settings//',
  ])('%s is not the settings root page', (path) => {
    expect(isSettingsRootPage(path)).toBe(false)
  })
})

describe('isHouseholdSettingsPage', () => {
  it.each([
    '/settings/household',
    '/settings/household/',
    '/settings/household/locations',
    '/settings/household/tags',
    '/settings/household/tags/',
    '/settings/household/vendors',
    '/settings/household/recipes',
    '/settings/household/shelves',
  ])('%s is a household list page', (path) => {
    expect(isHouseholdSettingsPage(path)).toBe(true)
  })

  it.each([
    '/',
    '/settings',
    '/settings/',
    '/settings/householdx',
    '/settings/household/tags/t1',
    '/settings/household/tags/t1/',
    '/settings/household/vendors/v1/items',
    '/settings/household/shelves/s1/filters',
    '/items/abc',
  ])('%s is not a household list page', (path) => {
    expect(isHouseholdSettingsPage(path)).toBe(false)
  })
})
