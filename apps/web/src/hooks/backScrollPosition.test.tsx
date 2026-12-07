// Bug 2026-12-06 (docs/global/bugs/2026-12-06-bug-back-scroll-position.md):
// Back from a shelf, vendor or recipe view, or from a cart page, put the list
// it came from back at the top.
//
// jsdom has no layout, so `scrollTop` is a plain stored number here: the
// setter below stores what it is given, and `scrollTo` writes through it. A
// real browser test of the same flow is in e2e/tests/back-scroll-position.spec.ts.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

const scrollTops = new WeakMap<Element, number>()
const originalScrollTop = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'scrollTop',
)
const originalScrollTo = Element.prototype.scrollTo

// The list's scroll container: the `overflow-y-auto` box around the cards.
// Found from a card, so it resolves with or without the fix.
const scrollerOf = (el: HTMLElement): HTMLElement => {
  const scroller = el.closest<HTMLElement>('.overflow-y-auto')
  if (!scroller) throw new Error('no overflow-y-auto ancestor')
  return scroller
}

const stockItem = (name: string, vendorIds: string[] = []) =>
  createItem(
    {
      name,
      tagIds: [],
      vendorIds,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    DEFAULT_LOCATION_ID,
  )

describe('Back keeps the list scroll position', APP_TEST_TIMEOUT, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    Object.defineProperty(Element.prototype, 'scrollTop', {
      configurable: true,
      get(this: Element) {
        return scrollTops.get(this) ?? 0
      },
      set(this: Element, v: number) {
        scrollTops.set(this, v)
      },
    })
    Element.prototype.scrollTo = function (
      this: Element,
      opts?: ScrollToOptions | number,
    ) {
      if (typeof opts === 'object' && opts?.top !== undefined)
        this.scrollTop = opts.top
    } as typeof Element.prototype.scrollTo

    await db.items.clear()
    await db.itemStocks.clear()
    await db.shelves.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.locations.clear()
    await ensureDefaultLocationRow()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.inventoryLogs.clear()
    sessionStorage.clear()
    localStorage.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    if (originalScrollTop)
      Object.defineProperty(Element.prototype, 'scrollTop', originalScrollTop)
    Element.prototype.scrollTo = originalScrollTo
  })

  const renderAt = (url: string) => {
    const history = createMemoryHistory({ initialEntries: [url] })
    const router = createRouter({
      routeTree,
      history,
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    return router
  }

  // Scroll the list, open a row's page, go back, and read the list's scroll.
  const scrollOpenAndGoBack = async (
    router: ReturnType<typeof renderAt>,
    cardName: RegExp,
    open: () => Promise<void>,
    leftList: () => boolean,
  ) => {
    const card = await screen.findByRole(
      'button',
      { name: cardName },
      APP_LOAD_WAIT,
    )
    // When the person scrolls the list down to 240 px
    const scroller = scrollerOf(card)
    scroller.scrollTop = 240
    fireEvent.scroll(scroller)

    // And opens a row's page
    await open()
    await waitFor(() => expect(leftList()).toBe(true))

    // And goes back
    router.history.back()
    await waitFor(() => expect(leftList()).toBe(false))

    // Then the list comes back scrolled to 240 px, not to the top
    const cardAgain = await screen.findByRole(
      'button',
      { name: cardName },
      APP_LOAD_WAIT,
    )
    await waitFor(() => expect(scrollerOf(cardAgain).scrollTop).toBe(240))
  }

  it('user can go back from a shelf view to the shelf list at the same scroll position', async () => {
    const milk = await stockItem('Milk')
    const shelf = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [milk.id],
    })
    const router = renderAt('/?groupBy=shelf')
    await scrollOpenAndGoBack(
      router,
      /^Fridge/,
      () =>
        router.navigate({
          to: '/',
          search: { groupBy: 'shelf', id: shelf.id },
        }),
      () => router.state.location.searchStr.includes('id='),
    )
  })

  it('user can go back from a vendor view to the vendor list at the same scroll position', async () => {
    const vendor = await createVendor('Costco')
    await stockItem('Milk', [vendor.id])
    const router = renderAt('/?groupBy=vendor')
    await scrollOpenAndGoBack(
      router,
      /^Costco/,
      () =>
        router.navigate({
          to: '/',
          search: { groupBy: 'vendor', id: vendor.id },
        }),
      () => router.state.location.searchStr.includes('id='),
    )
  })

  it('user can go back from a recipe view to the recipe list at the same scroll position', async () => {
    const milk = await stockItem('Milk')
    const recipe = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: milk.id, defaultAmount: 1 }],
    })
    const router = renderAt('/?groupBy=recipe')
    await scrollOpenAndGoBack(
      router,
      /^Pancakes/,
      () =>
        router.navigate({
          to: '/',
          search: { groupBy: 'recipe', id: recipe.id },
        }),
      () => router.state.location.searchStr.includes('id='),
    )
  })

  it('user can go back from a cart page to the shopping list at the same scroll position', async () => {
    const vendor = await createVendor('Costco')
    await stockItem('Milk', [vendor.id])
    const router = renderAt('/shopping')
    await scrollOpenAndGoBack(
      router,
      /^Costco/,
      () =>
        router.navigate({
          to: '/shopping/$vendorId',
          params: { vendorId: vendor.id },
        }),
      () => router.state.location.pathname !== '/shopping',
    )
  })
})
