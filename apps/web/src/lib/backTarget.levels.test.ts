import {
  createMemoryHistory,
  createRouter,
  rootRouteId,
} from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { type FileRoutesByFullPath, routeTree } from '@/routeTree.gen'
import { type PageLevel, pageLevel } from './backTarget'

// One row per route full path of the generated route tree. The type makes
// `tsc` (the test pass of `pnpm build`) fail with TS2741 when a route has no
// row, and the first test below fails too. So a new route file cannot be
// forgotten. A row says nothing about whether its level is RIGHT: read the
// level table in `lib/backTarget.ts` when you add one.
//
// `sample` is a real URL of that route, as the tracker stores it
// (pathname plus search). `null` means "never a Back target".
const ROUTES: Record<
  keyof FileRoutesByFullPath,
  { sample: string; level: PageLevel | null }
> = {
  '/': { sample: '/?q=milk', level: 1 },
  '/cooking': { sample: '/cooking', level: 1 },
  '/shopping': { sample: '/shopping?sort=recent&dir=desc', level: 1 },
  '/shopping/': { sample: '/shopping/', level: 1 },
  '/shopping/$vendorId': { sample: '/shopping/v1', level: 2 },
  '/items/$id': { sample: '/items/i1', level: 3 },
  '/items/$id/': { sample: '/items/i1/', level: 3 },
  '/items/$id/log': { sample: '/items/i1/log', level: 3 },
  '/items/$id/recipes': { sample: '/items/i1/recipes', level: 3 },
  '/items/$id/stock': { sample: '/items/i1/stock', level: 3 },
  '/items/$id/tags': { sample: '/items/i1/tags', level: 3 },
  '/items/$id/vendors': { sample: '/items/i1/vendors', level: 3 },
  '/items/$id/relation/': { sample: '/items/i1/relation/', level: 3 },
  '/items/$id/relation/$': { sample: '/items/i1/relation/tags', level: 3 },
  '/settings/': { sample: '/settings/', level: 4 },
  '/settings/household/': { sample: '/settings/household/', level: 5 },
  '/settings/access-tokens': { sample: '/settings/access-tokens', level: 5 },
  '/settings/access-tokens/': {
    sample: '/settings/access-tokens/',
    level: 5,
  },
  '/settings/access-tokens/revoked': {
    sample: '/settings/access-tokens/revoked',
    level: 5,
  },
  '/settings/household/activity': {
    sample: '/settings/household/activity',
    level: 5,
  },
  '/settings/household/names': {
    sample: '/settings/household/names',
    level: 5,
  },
  '/settings/household/link-suggestions': {
    sample: '/settings/household/link-suggestions?vendor=v1',
    level: 5,
  },
  '/settings/household/members': {
    sample: '/settings/household/members',
    level: 5,
  },
  '/settings/household/template': {
    sample: '/settings/household/template',
    level: 5,
  },
  '/settings/household/locations': {
    sample: '/settings/household/locations',
    level: 5,
  },
  '/settings/household/locations/': {
    sample: '/settings/household/locations/',
    level: 5,
  },
  '/settings/household/recipes': {
    sample: '/settings/household/recipes',
    level: 5,
  },
  '/settings/household/recipes/': {
    sample: '/settings/household/recipes/',
    level: 5,
  },
  '/settings/household/shelves': {
    sample: '/settings/household/shelves',
    level: 5,
  },
  '/settings/household/shelves/': {
    sample: '/settings/household/shelves/',
    level: 5,
  },
  '/settings/household/nutrients': {
    sample: '/settings/household/nutrients',
    level: 5,
  },
  '/settings/household/nutrients/': {
    sample: '/settings/household/nutrients/',
    level: 5,
  },
  '/settings/household/effects': {
    sample: '/settings/household/effects',
    level: 5,
  },
  '/settings/household/effects/': {
    sample: '/settings/household/effects/',
    level: 5,
  },
  '/settings/household/tags': {
    sample: '/settings/household/tags?q=dairy',
    level: 5,
  },
  '/settings/household/tags/': {
    sample: '/settings/household/tags/',
    level: 5,
  },
  '/settings/household/vendors': {
    sample: '/settings/household/vendors',
    level: 5,
  },
  '/settings/household/vendors/': {
    sample: '/settings/household/vendors/',
    level: 5,
  },
  '/settings/household/locations/$id': {
    sample: '/settings/household/locations/l1',
    level: 6,
  },
  '/settings/household/locations/$id/': {
    sample: '/settings/household/locations/l1/',
    level: 6,
  },
  '/settings/household/locations/$id/items': {
    sample: '/settings/household/locations/l1/items',
    level: 6,
  },
  '/settings/household/recipes/$id': {
    sample: '/settings/household/recipes/r1',
    level: 6,
  },
  '/settings/household/recipes/$id/': {
    sample: '/settings/household/recipes/r1/',
    level: 6,
  },
  '/settings/household/recipes/$id/items': {
    sample: '/settings/household/recipes/r1/items',
    level: 6,
  },
  '/settings/household/recipes/$id/notes': {
    sample: '/settings/household/recipes/r1/notes',
    level: 6,
  },
  '/settings/household/shelves/$shelfId': {
    sample: '/settings/household/shelves/s1',
    level: 6,
  },
  '/settings/household/shelves/$shelfId/': {
    sample: '/settings/household/shelves/s1/',
    level: 6,
  },
  '/settings/household/shelves/$shelfId/filters': {
    sample: '/settings/household/shelves/s1/filters',
    level: 6,
  },
  '/settings/household/shelves/$shelfId/items': {
    sample: '/settings/household/shelves/s1/items',
    level: 6,
  },
  '/settings/household/shelves/$shelfId/notes': {
    sample: '/settings/household/shelves/s1/notes',
    level: 6,
  },
  '/settings/household/nutrients/$ref': {
    sample: '/settings/household/nutrients/b:x',
    level: 6,
  },
  '/settings/household/nutrients/$ref/': {
    sample: '/settings/household/nutrients/b:x/',
    level: 6,
  },
  '/settings/household/nutrients/$ref/effects': {
    sample: '/settings/household/nutrients/b:x/effects',
    level: 6,
  },
  '/settings/household/effects/$ref': {
    sample: '/settings/household/effects/b:x',
    level: 6,
  },
  '/settings/household/effects/$ref/': {
    sample: '/settings/household/effects/b:x/',
    level: 6,
  },
  '/settings/household/effects/$ref/nutrients': {
    sample: '/settings/household/effects/b:x/nutrients',
    level: 6,
  },
  '/settings/household/tags/$id': {
    sample: '/settings/household/tags/t1',
    level: 6,
  },
  '/settings/household/tags/$id/': {
    sample: '/settings/household/tags/t1/',
    level: 6,
  },
  '/settings/household/tags/$id/items': {
    sample: '/settings/household/tags/t1/items',
    level: 6,
  },
  '/settings/household/vendors/$id': {
    sample: '/settings/household/vendors/v1',
    level: 6,
  },
  '/settings/household/vendors/$id/': {
    sample: '/settings/household/vendors/v1/',
    level: 6,
  },
  '/settings/household/vendors/$id/items': {
    sample: '/settings/household/vendors/v1/items',
    level: 6,
  },
  '/settings/household/vendors/$id/notes': {
    sample: '/settings/household/vendors/v1/notes',
    level: 6,
  },
  '/onboarding': { sample: '/onboarding', level: null },
  '/join/$token': { sample: '/join/abc123', level: null },
  '/sign-in': { sample: '/sign-in?redirect=%2Fjoin%2Fabc123', level: null },
  '/sign-up': { sample: '/sign-up', level: null },
}

describe('page levels', () => {
  it('every route full path has a row', () => {
    // Router 1.158 has no `flatRoutes` (it is undefined). `routesById` holds
    // every route once, plus the root route, whose full path is also `/`.
    const router = createRouter({ routeTree, history: createMemoryHistory() })
    const fullPaths = Object.values(router.routesById)
      .filter((route) => route.id !== rootRouteId)
      .map((route) => route.fullPath)

    expect([...fullPaths].sort()).toEqual(Object.keys(ROUTES).sort())
  })

  it('each route sample has its level', () => {
    for (const [fullPath, { sample, level }] of Object.entries(ROUTES)) {
      expect({ fullPath, level: pageLevel(sample) }).toEqual({
        fullPath,
        level,
      })
    }
  })

  it('a page outside the route tree has no level', () => {
    for (const path of [
      '/settingsx',
      '/items',
      '/items/',
      '/shopping/v1/extra',
      '/settings/user',
      '/nope',
      '/settings/household/tags/new',
      '/items/new',
    ]) {
      expect({ path, level: pageLevel(path) }).toEqual({ path, level: null })
    }
  })
})
