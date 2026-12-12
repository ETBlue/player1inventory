// The Links field on the item Info tab (catalog templates plan task L2.4,
// design 2026-12-10, 5.1 and 5.3 step S2). Local mode: the cloud write is
// the same `useUpdateItem` (`hooks/useItems.test.ts`, `toUpdateItemInput`).
//
// `updateItem` is wrapped in a spy (it still writes), so a test can read the
// `updates` the Info tab sent. In local mode the same list writes the same
// row, so only the sent keys show whether the tab sent `links` at all.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, updateItem } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { DEFAULT_LOCATION_ID } from '@/types'

vi.mock('@/db/operations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/operations')>()
  return { ...actual, updateItem: vi.fn(actual.updateItem) }
})

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const FDC = 'https://fdc.nal.usda.gov/food-details/1/nutrients'
const FUTURE = { url: 'https://example.com/future', kind: 'future-kind' }

async function stored(id: string): Promise<Record<string, unknown>> {
  const row = (await db.items.get(id)) as Record<string, unknown> | undefined
  if (!row) throw new Error(`no item ${id}`)
  return row
}

describe('Item Info tab - links', { timeout: 15_000 }, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
    vi.mocked(updateItem).mockClear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  function renderPage(path: string) {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/', path] }),
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  async function newItem(extra: Record<string, unknown> = {}) {
    return createItem({
      name: 'Milk',
      targetUnit: 'package',
      consumeAmount: 1,
      tagIds: [],
      ...extra,
    })
  }

  it('user can add two links and save them, with the Wikidata mirror', async () => {
    const user = userEvent.setup()
    // Given an item with no link
    const item = await newItem()
    renderPage(`/items/${item.id}`)
    await screen.findByRole('group', { name: 'Links' })

    // When the user adds a FoodData Central link and a Wikidata link
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.type(screen.getByRole('textbox', { name: 'URL of link 1' }), FDC)
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 2' }),
      WIKI,
    )
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then both are stored in order, and the mirror is the Wikidata link
    await waitFor(async () => {
      const row = await stored(item.id)
      expect(row.links).toEqual([{ url: FDC }, { url: WIKI }])
      expect(row.wikidataUrl).toBe(WIKI)
    })
  })

  it('user can remove a link', async () => {
    const user = userEvent.setup()
    const item = await newItem({ links: [{ url: FDC }, { url: WIKI }] })
    renderPage(`/items/${item.id}`)
    await screen.findByRole('textbox', { name: 'URL of link 2' })

    await user.click(screen.getByRole('button', { name: 'Remove link 2' }))
    await user.click(screen.getByRole('button', { name: /save/i }))

    await waitFor(async () => {
      const row = await stored(item.id)
      expect(row.links).toEqual([{ url: FDC }])
      expect(Object.keys(row)).not.toContain('wikidataUrl')
    })
  })

  it('a save of another field keeps a link kind this app does not know', async () => {
    const user = userEvent.setup()
    // Given an item whose list holds a kind a newer app added
    const item = await newItem()
    await db.items.update(item.id, { links: [{ url: FDC }, FUTURE] })
    renderPage(`/items/${item.id}`)

    // When the user changes the description only
    const field = await screen.findByRole('textbox', { name: /^description$/i })
    await user.type(field, 'Whole milk')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the list is as it was
    await waitFor(async () => {
      expect((await stored(item.id)).description).toBe('Whole milk')
    })
    expect((await stored(item.id)).links).toEqual([{ url: FDC }, FUTURE])
  })

  it('a save of another field sends no links, so a newer list on the server stays', async () => {
    const user = userEvent.setup()
    // Given an item with two links
    const item = await newItem({ links: [{ url: FDC }, { url: WIKI }] })
    renderPage(`/items/${item.id}`)
    await screen.findByRole('textbox', { name: 'URL of link 2' })

    // When the user changes the description only
    const field = await screen.findByRole('textbox', { name: /^description$/i })
    await user.type(field, 'Whole milk')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the save sends the description and no `links` key
    await waitFor(() => expect(updateItem).toHaveBeenCalledOnce())
    const updates = vi.mocked(updateItem).mock.calls[0]?.[1] ?? {}
    expect(updates).toMatchObject({ description: 'Whole milk' })
    expect(Object.keys(updates)).not.toContain('links')
  })

  it('a save after a link change sends the whole list', async () => {
    const user = userEvent.setup()
    // Given an item with two links
    const item = await newItem({ links: [{ url: FDC }, { url: WIKI }] })
    renderPage(`/items/${item.id}`)
    await screen.findByRole('textbox', { name: 'URL of link 2' })

    // When the user removes the first one
    await user.click(screen.getByRole('button', { name: 'Remove link 1' }))
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the save sends the new list
    await waitFor(() => expect(updateItem).toHaveBeenCalledOnce())
    const updates = vi.mocked(updateItem).mock.calls[0]?.[1] ?? {}
    expect(updates).toMatchObject({ links: [{ url: WIKI }] })
  })

  it('a save after a link change keeps the title of a link that stays (plan PR L1b)', async () => {
    const user = userEvent.setup()
    // Given an item whose FoodData Central link has a title (written by a
    // backup, or by this page since plan PR L2c)
    const item = await newItem()
    await db.items.update(item.id, {
      links: [{ url: FDC, title: 'Raw values' }, { url: WIKI }],
    })
    renderPage(`/items/${item.id}`)
    await screen.findByRole('textbox', { name: 'URL of link 2' })

    // When the user removes the other link and saves
    await user.click(screen.getByRole('button', { name: 'Remove link 2' }))
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the stored link keeps its title
    await waitFor(async () => {
      expect((await stored(item.id)).links).toEqual([
        { url: FDC, title: 'Raw values' },
      ])
    })
  })

  it('user can make a link Custom and type its title, and the title edit alone turns Save on (plan PRs L2c, L2d)', async () => {
    const user = userEvent.setup()
    // Given an item with one link and no title
    const item = await newItem({ links: [{ url: FDC }] })
    renderPage(`/items/${item.id}`)
    await screen.findByRole('textbox', { name: 'URL of link 1' })
    const save = screen.getByRole('button', { name: /save/i })
    expect(save).toBeDisabled()

    // When the user picks Custom in the kind dropdown
    await user.click(screen.getByRole('combobox', { name: 'Title of link 1' }))
    await user.click(await screen.findByRole('option', { name: 'Custom' }))
    // A blank title is an error, so Save stays off
    expect(save).toBeDisabled()
    await user.type(
      screen.getByRole('textbox', { name: 'Custom title of link 1' }),
      '  Whole milk, per 100 g ',
    )

    // Then Save is on, and Save stores the title, trimmed
    expect(save).toBeEnabled()
    await user.click(save)
    await waitFor(async () => {
      expect((await stored(item.id)).links).toEqual([
        { url: FDC, title: 'Whole milk, per 100 g' },
      ])
    })
  })

  it('Save is off while a link title is over 100 characters', async () => {
    const user = userEvent.setup()
    const item = await newItem({
      links: [{ url: FDC, title: 'a'.repeat(100) }],
    })
    renderPage(`/items/${item.id}`)
    const title = await screen.findByRole('textbox', {
      name: 'Custom title of link 1',
    })
    await user.type(title, 'b')
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
    // 99 characters: a real change, and within the limit
    await user.type(title, '{Backspace}{Backspace}')
    expect(screen.getByRole('button', { name: /save/i })).toBeEnabled()
  })
})
