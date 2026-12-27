import { describe, expect, it } from 'vitest'
import { backTarget, isSamePage, pageLevel } from './backTarget'
import { entriesFromUrls, type NavigationEntry } from './navigationHistory'

// The history as plain URLs, oldest first. Index and key do not matter to
// `backTarget`, so every entry has `null` for both.
function history(...urls: string[]): NavigationEntry[] {
  return entriesFromUrls(urls)
}

function urlsOf(entries: readonly NavigationEntry[]): string[] {
  return entries.map((entry) => entry.url)
}

// Presses Back again and again, as a user would: after each Back the target
// is the current page, and the history is the cut one. (The tracker updates
// the target entry in place, rule R6, so it adds nothing.) Returns the URL
// of each Back.
function pressBack(
  start: NavigationEntry[],
  times: number,
  fallback = '/',
): string[] {
  let entries = start
  let current = elementLast(start)
  const targets: string[] = []
  for (let i = 0; i < times; i++) {
    const result = backTarget(entries, current, fallback)
    targets.push(result.to)
    entries = result.history
    current = result.to
  }
  return targets
}

function elementLast(entries: readonly NavigationEntry[]): string {
  const last = entries[entries.length - 1]
  if (!last) throw new Error('pressBack needs a history with a current page')
  return last.url
}

// Moved from `hooks/useAppNavigation.test.ts` unchanged (plan task B.4).
describe('isSamePage', () => {
  it('counts the two tabs of the Access tokens page as one page', () => {
    expect(
      isSamePage('/settings/access-tokens', '/settings/access-tokens/revoked'),
    ).toBe(true)
    expect(isSamePage('/settings/access-tokens', '/settings')).toBe(false)
  })

  it('treats item detail tabs as same page', () => {
    expect(isSamePage('/items/123', '/items/123/tags')).toBe(true)
    expect(isSamePage('/items/123/tags', '/items/123/vendors')).toBe(true)
    expect(isSamePage('/items/123/vendors', '/items/123/log')).toBe(true)
    expect(isSamePage('/items/123', '/items/123')).toBe(true)
  })

  it('treats vendor detail tabs as same page', () => {
    expect(
      isSamePage(
        '/settings/household/vendors/abc',
        '/settings/household/vendors/abc/items',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/vendors/abc/items',
        '/settings/household/vendors/abc',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/vendors/abc',
        '/settings/household/vendors/abc',
      ),
    ).toBe(true)
  })

  it('treats tag detail tabs as same page', () => {
    expect(
      isSamePage(
        '/settings/household/tags/xyz',
        '/settings/household/tags/xyz/items',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/tags/xyz/items',
        '/settings/household/tags/xyz',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/tags/xyz',
        '/settings/household/tags/xyz',
      ),
    ).toBe(true)
  })

  it('treats different item IDs as different pages', () => {
    expect(isSamePage('/items/123', '/items/456')).toBe(false)
    expect(isSamePage('/items/123/tags', '/items/456/tags')).toBe(false)
  })

  it('treats different vendor IDs as different pages', () => {
    expect(
      isSamePage(
        '/settings/household/vendors/abc',
        '/settings/household/vendors/xyz',
      ),
    ).toBe(false)
    expect(
      isSamePage(
        '/settings/household/vendors/abc/items',
        '/settings/household/vendors/xyz/items',
      ),
    ).toBe(false)
  })

  it('treats different tag IDs as different pages', () => {
    expect(
      isSamePage(
        '/settings/household/tags/abc',
        '/settings/household/tags/xyz',
      ),
    ).toBe(false)
    expect(
      isSamePage(
        '/settings/household/tags/abc/items',
        '/settings/household/tags/xyz/items',
      ),
    ).toBe(false)
  })

  it('treats recipe detail tabs as same page', () => {
    expect(
      isSamePage(
        '/settings/household/recipes/abc',
        '/settings/household/recipes/abc/items',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/recipes/abc/items',
        '/settings/household/recipes/abc',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/recipes/abc',
        '/settings/household/recipes/abc',
      ),
    ).toBe(true)
  })

  it('treats different recipe IDs as different pages', () => {
    expect(
      isSamePage(
        '/settings/household/recipes/abc',
        '/settings/household/recipes/xyz',
      ),
    ).toBe(false)
    expect(
      isSamePage(
        '/settings/household/recipes/abc/items',
        '/settings/household/recipes/xyz/items',
      ),
    ).toBe(false)
  })

  it('treats completely different routes as different pages', () => {
    expect(isSamePage('/', '/shopping')).toBe(false)
    expect(isSamePage('/items/123', '/shopping')).toBe(false)
    expect(
      isSamePage('/settings/household/vendors', '/settings/household/tags'),
    ).toBe(false)
  })

  it('does not treat /new pages as same page as detail pages', () => {
    expect(
      isSamePage(
        '/settings/household/recipes/new',
        '/settings/household/recipes/abc',
      ),
    ).toBe(false)
    expect(
      isSamePage(
        '/settings/household/vendors/new',
        '/settings/household/vendors/abc',
      ),
    ).toBe(false)
  })

  it('treats full URLs with matching pathnames as same page regardless of search params', () => {
    expect(isSamePage('/items/123?tab=tags', '/items/123?tab=vendors')).toBe(
      true,
    )
    expect(
      isSamePage(
        '/settings/household/vendors/abc?q=foo',
        '/settings/household/vendors/abc/items',
      ),
    ).toBe(true)
  })

  it('treats full URLs with different pathnames as different pages', () => {
    expect(isSamePage('/?q=milk', '/shopping?q=milk')).toBe(false)
    expect(isSamePage('/items/123?tab=tags', '/items/456?tab=tags')).toBe(false)
  })
})

describe('isSamePage, new cases', () => {
  it('all tabs of one item are one page', () => {
    expect(isSamePage('/items/i1', '/items/i1/tags')).toBe(true)
    expect(isSamePage('/items/i1/', '/items/i1/stock')).toBe(true)
    expect(isSamePage('/items/i1/relation/tags', '/items/i1/log')).toBe(true)
    expect(isSamePage('/items/i1/tags', '/items/i2/tags')).toBe(false)
  })

  it('all tabs of one tag, vendor, recipe, shelf or location are one page', () => {
    for (const section of ['tags', 'vendors', 'recipes', 'shelves']) {
      const base = `/settings/household/${section}/x1`
      expect(isSamePage(base, `${base}/items`)).toBe(true)
      expect(isSamePage(`${base}/`, `${base}/items`)).toBe(true)
      expect(isSamePage(base, `/settings/household/${section}/x2`)).toBe(false)
    }
    expect(
      isSamePage(
        '/settings/household/shelves/s1/filters',
        '/settings/household/shelves/s1/items',
      ),
    ).toBe(true)
    // The location page is new in this list (plan task B.4). It has no
    // tabs today, so a made-up sub-path stands for a future tab. (With the
    // same pathname the plain path check would answer `true` on its own.)
    expect(
      isSamePage(
        '/settings/household/locations/l1',
        '/settings/household/locations/l1/people',
      ),
    ).toBe(true)
    expect(
      isSamePage(
        '/settings/household/locations/l1',
        '/settings/household/locations/l2',
      ),
    ).toBe(false)
  })

  it('a list with and without the trailing slash is one page and one level', () => {
    expect(
      isSamePage('/settings/household/tags', '/settings/household/tags/'),
    ).toBe(true)
    expect(isSamePage('/shopping', '/shopping/')).toBe(true)
    expect(isSamePage('/settings', '/settings/')).toBe(true)
    expect(pageLevel('/settings/household/tags/')).toBe(5)
    expect(pageLevel('/settings/household/tags')).toBe(5)
    expect(pageLevel('/settings/')).toBe(4)
    expect(pageLevel('/shopping/')).toBe(1)
    // The same list twice, once with the slash: Back skips both, as one
    // page, and goes to the item.
    expect(
      backTarget(
        history(
          '/items/i1/tags',
          '/settings/household/tags',
          '/settings/household/tags/',
        ),
        '/settings/household/tags/',
        '/settings',
      ).to,
    ).toBe('/items/i1/tags')
  })
})

describe('backTarget: the examples of the design', () => {
  it('user goes from the Tags list back to the item Tags tab, then to Pantry', () => {
    // Given Pantry → item Tags tab → gear → Tags list
    const start = history(
      '/?q=milk',
      '/items/i1/tags',
      '/settings/household/tags/',
    )

    // When the user presses Back twice
    // Then Back goes to the item tab, then to Pantry with its search
    expect(pressBack(start, 2)).toEqual(['/items/i1/tags', '/?q=milk'])
  })

  it('user goes from a tag back to the Tags list, then the item, then Pantry', () => {
    // Given Pantry → item → gear → Tags list → tag "Dairy"
    const start = history(
      '/',
      '/items/i1/tags',
      '/settings/household/tags/',
      '/settings/household/tags/dairy',
    )

    // When the user presses Back three times
    // Then Back goes to the list, then the item, then Pantry
    expect(pressBack(start, 3)).toEqual([
      '/settings/household/tags/',
      '/items/i1/tags',
      '/',
    ])
  })

  it('user goes from an item back to the cart it was opened from', () => {
    // Given Shopping → cart → item (the item is lower than the cart)
    const start = history('/shopping', '/shopping/v1', '/items/i1')

    // When the user presses Back twice
    // Then Back goes to the cart, then to Shopping
    expect(pressBack(start, 2)).toEqual(['/shopping/v1', '/shopping'])
  })

  it('user goes from the Vendors list back to the item, skipping the Tags list at the same level', () => {
    // Given Pantry → item → gear → Tags list → Vendors list (sidebar)
    const start = history(
      '/',
      '/items/i1/tags',
      '/settings/household/tags/',
      '/settings/household/vendors/',
    )

    // When the user presses Back twice
    // Then the Tags list (the same level) is skipped
    expect(pressBack(start, 2)).toEqual(['/items/i1/tags', '/'])
  })

  it('user who goes back to the Tags list through the sidebar returns to the item, not to an older tag', () => {
    // Given a real desktop path: Pantry → item Tags tab → gear → Tags list →
    // tag "Dairy" → Vendors list (sidebar) → Tags list (sidebar)
    const start = history(
      '/',
      '/items/m/tags',
      '/settings/household/tags/',
      '/settings/household/tags/dairy',
      '/settings/household/vendors/',
      '/settings/household/tags/',
    )

    // When the user presses Back on the Tags list
    const result = backTarget(start, '/settings/household/tags/', '/settings')

    // Then Back goes to the item. The Dairy tag is LOWER than the list, but
    // it is not the opener (the Vendors list is), so the exception does not
    // apply to it.
    expect(result.to).toBe('/items/m/tags')
  })

  it('user on mobile goes from the Tags list back to the settings menu, then to Shopping', () => {
    // Given Shopping → the mobile menu → Tags list
    const start = history('/shopping', '/settings', '/settings/household/tags/')

    // When the user presses Back twice
    // Then Back goes to the menu, then to Shopping
    expect(pressBack(start, 2, '/settings')).toEqual(['/settings', '/shopping'])
  })

  it("user goes from an item opened on a tag's Items tab back to that tag (the opener exception)", () => {
    // Given Pantry → Tags list → tag "Dairy" → its Items tab → item "Milk"
    const start = history(
      '/',
      '/settings/household/tags/',
      '/settings/household/tags/dairy',
      '/settings/household/tags/dairy/items',
      '/items/milk',
    )

    // When the user presses Back three times
    // Then Back goes to the tag (a LOWER opener), then the list, then Pantry
    expect(pressBack(start, 3)).toEqual([
      '/settings/household/tags/dairy/items',
      '/settings/household/tags/',
      '/',
    ])
  })

  it('user who opened a tag page from a link goes to the fallback', () => {
    // Given a link opened straight into a tag page, with no history
    const start = history('/settings/household/tags/dairy')

    // When the user presses Back
    const result = backTarget(
      start,
      '/settings/household/tags/dairy',
      '/settings/household/tags',
    )

    // Then Back goes to the Tags list, the fallback
    expect(result.to).toBe('/settings/household/tags')
  })
})

describe('backTarget: the cut and the fallback', () => {
  it('the cut keeps the entries up to the target', () => {
    // Given Pantry → item → Tags list → Vendors list
    const start = history(
      '/',
      '/items/i1/tags',
      '/settings/household/tags/',
      '/settings/household/vendors/',
    )

    // When the user presses Back on the Vendors list
    const result = backTarget(start, '/settings/household/vendors/', '/')

    // Then the history ends at the item: the lists after it are gone
    expect(result.to).toBe('/items/i1/tags')
    expect(urlsOf(result.history)).toEqual(['/', '/items/i1/tags'])
  })

  it('the cut keeps the index and key of each entry it keeps', () => {
    const start: NavigationEntry[] = [
      { url: '/', index: 0, key: 'a' },
      { url: '/items/i1', index: 1, key: 'b' },
      { url: '/settings/household/tags/', index: 2, key: 'c' },
    ]
    expect(
      backTarget(start, '/settings/household/tags/', '/settings').history,
    ).toEqual([
      { url: '/', index: 0, key: 'a' },
      { url: '/items/i1', index: 1, key: 'b' },
    ])
  })

  it('the fallback empties the history', () => {
    // Given only pages at the same level as the current page
    const start = history(
      '/settings/household/vendors/',
      '/settings/household/tags/',
    )

    // When the user presses Back on the Tags list
    const result = backTarget(start, '/settings/household/tags/', '/settings')

    // Then Back goes to the fallback, and the history is empty
    expect(result).toEqual({ to: '/settings', history: [] })
  })

  it('an empty history goes to the fallback', () => {
    expect(backTarget([], '/items/i1', '/')).toEqual({ to: '/', history: [] })
  })

  it('backTarget does not change the history it is given', () => {
    const start = history('/', '/items/i1', '/settings/household/tags/')
    const copy = structuredClone(start)
    backTarget(start, '/settings/household/tags/', '/settings')
    expect(start).toEqual(copy)
  })

  it('a page ending in /new is never a target', () => {
    // Given Pantry → Tags list → a made-up "new tag" page → a tag
    // (no `/new` route exists today; the rule is a guard)
    const start = history(
      '/',
      '/settings/household/tags/',
      '/settings/household/tags/new',
      '/settings/household/tags/t1',
    )
    expect(pageLevel('/settings/household/tags/new')).toBeNull()

    // When the user presses Back on the tag
    // Then the "new" page is skipped, and Back goes to the list
    expect(backTarget(start, '/settings/household/tags/t1', '/').to).toBe(
      '/settings/household/tags/',
    )
  })

  it('onboarding, join, sign-in and sign-up are never a target', () => {
    for (const page of [
      '/onboarding',
      '/join/abc',
      '/sign-in',
      '/sign-up',
      '/sign-in?redirect=%2Fjoin%2Fabc',
    ]) {
      // Given Pantry → that page → an item
      const start = history('/?q=milk', page, '/items/i1')

      // Then Back from the item skips that page, and goes to Pantry
      expect(backTarget(start, '/items/i1', '/').to).toBe('/?q=milk')
    }
  })

  it('a page with no level goes to the newest page that has one', () => {
    // Given an item, then a settings list, then an unknown page
    const start = history('/items/i1', '/settings/household/tags/', '/sign-in')

    // When the user presses Back on the unknown page
    // Then Back goes to the newest page with a level, even a low one
    expect(backTarget(start, '/sign-in', '/').to).toBe(
      '/settings/household/tags/',
    )
  })

  it('a page with no level goes back to an opener at level 1', () => {
    // Given Cooking → the sign-in page
    const start = history('/cooking', '/sign-in')

    // When the user presses Back on the sign-in page
    // Then Back goes to Cooking: a page with no level is below every level,
    // so even a level 1 opener is higher
    expect(backTarget(start, '/sign-in', '/').to).toBe('/cooking')
  })

  it('a hash is not part of the page', () => {
    // A skip link (`#main-content`) adds a hash to the URL
    expect(pageLevel('/settings/household/tags/#main-content')).toBe(5)
    expect(pageLevel('/#main-content')).toBe(1)
    expect(pageLevel('/items/i1/tags?x=1#main-content')).toBe(3)
    expect(
      isSamePage(
        '/settings/household/tags/#main-content',
        '/settings/household/tags',
      ),
    ).toBe(true)
  })

  it('the current page entries are skipped, with every tab and search', () => {
    // Given Pantry → item Info → item Tags tab → item Tags tab with a search
    const start = history(
      '/',
      '/items/i1',
      '/items/i1/tags',
      '/items/i1/tags?x=1',
    )
    const result = backTarget(start, '/items/i1/tags?x=1', '/')
    expect(result).toEqual({ to: '/', history: history('/') })
  })
})
