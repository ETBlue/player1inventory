// The description as a muted second line in the Settings lists (notes plan
// PR 6, task 6.3; design 2026-12-07, D7, D9). Local mode, real route tree.
// Each list has one row WITH a description and one WITHOUT: the first shows
// the line, the second shows no empty line. The Pantry list is the negative
// control: it never shows a description (D9).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const LINE = 'Line one\nline two'
const SHOWN = 'Line one line two'

/** The description lines on the page, as text. */
function lines() {
  return Array.from(document.querySelectorAll('[data-description-line]')).map(
    (el) => el.textContent,
  )
}

/** The row (closest list item or card) that holds `text`. */
function rowOf(text: string) {
  const el = screen.getAllByText(text)[0]
  const row = el?.closest('li, [data-slot="card"], .grid')
  if (!row) throw new Error(`no row for ${text}`)
  return row
}

describe('description lines in the Settings lists', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.vendors.clear(),
      db.recipes.clear(),
      db.shelves.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
    ])
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
    sessionStorage.clear()
  })

  it('user sees a vendor description under its name in Settings › Vendors', async () => {
    const costco = await createVendor('Costco')
    await db.vendors.update(costco.id, { description: LINE })
    await createVendor('iHerb')
    renderAt('/settings/household/vendors')

    expect(await screen.findByText(SHOWN, {}, APP_LOAD_WAIT)).toHaveClass(
      'truncate',
      'text-foreground-muted',
    )
    expect(lines()).toEqual([SHOWN])
    expect(rowOf('iHerb').querySelector('[data-description-line]')).toBeNull()
  })

  it('user sees a recipe description under its name in Settings › Recipes', async () => {
    const r = await createRecipe({ name: 'Pancakes' })
    await db.recipes.update(r.id, { description: LINE })
    await createRecipe({ name: 'Latte' })
    renderAt('/settings/household/recipes')

    expect(await screen.findByText(SHOWN, {}, APP_LOAD_WAIT)).toBeVisible()
    expect(lines()).toEqual([SHOWN])
  })

  it('user sees a shelf description under its name in Settings › Shelves', async () => {
    const s = await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    await db.shelves.update(s.id, { description: LINE })
    await createShelf({
      name: 'Pantry',
      type: 'selection',
      order: 1,
      itemIds: [],
    })
    renderAt('/settings/household/shelves')

    expect(await screen.findByText(SHOWN, {}, APP_LOAD_WAIT)).toBeVisible()
    expect(lines()).toEqual([SHOWN])
  })

  it('user sees a tag type description under its heading in Settings › Tags', async () => {
    const t = await createTagType({ name: 'Storage' })
    await db.tagTypes.update(t.id, { description: LINE })
    await createTagType({ name: 'Category' })
    renderAt('/settings/household/tags')

    const line = await screen.findByText(SHOWN, {}, APP_LOAD_WAIT)
    // Not capitalized like the heading above it
    expect(line).toHaveClass('normal-case')
    expect(lines()).toEqual([SHOWN])
  })

  it('user sees a location description under its name in Settings › Locations', async () => {
    const garage = await createLocation('Garage')
    await db.locations.update(garage.id, { description: LINE })
    renderAt('/settings/household/locations')

    expect(await screen.findByText(SHOWN, {}, APP_LOAD_WAIT)).toBeVisible()
    // "My Home" has none: one line only
    expect(lines()).toEqual([SHOWN])
  })

  it('user sees an item description on a Settings Items tab', async () => {
    const vendor = await createVendor('Costco')
    await createItem({
      name: 'Milk',
      description: LINE,
      vendorIds: [vendor.id],
      tagIds: [],
      targetUnit: 'package',
    })
    await createItem({
      name: 'Bread',
      vendorIds: [vendor.id],
      tagIds: [],
      targetUnit: 'package',
    })
    renderAt(`/settings/household/vendors/${vendor.id}/items`)

    expect(await screen.findByText(SHOWN, {}, APP_LOAD_WAIT)).toBeVisible()
    expect(lines()).toEqual([SHOWN])
  })

  it('user sees no item description on the Pantry list (negative control)', async () => {
    await createItem({
      name: 'Milk',
      description: LINE,
      tagIds: [],
      targetUnit: 'package',
    })
    renderAt('/')

    // The card shows first, so the list has loaded
    expect(
      await screen.findByRole('heading', { name: /milk/i }, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(lines()).toEqual([])
    expect(screen.queryByText(SHOWN)).toBeNull()
  })
})
