// The item Description field on the Info tab (notes plan PR 6, task 6.2;
// design 2026-12-07, D4, D5, D6). Local mode: the cloud write is the same
// `useUpdateItem`, tested in `hooks/useItems.test.tsx`.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, getItem } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { DEFAULT_LOCATION_ID } from '@/types'

describe('Item Info tab - description', { timeout: 15_000 }, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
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

  it('user can save a description', async () => {
    const user = userEvent.setup()
    // Given an item with no description
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      consumeAmount: 1,
      tagIds: [],
    })
    renderPage(`/items/${item.id}`)

    // When the user writes a description and saves
    const field = await screen.findByRole('textbox', { name: /^description$/i })
    await user.type(field, 'Whole milk, 1 L')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the item stores it as its description
    await waitFor(async () => {
      expect((await getItem(item.id))?.description).toBe('Whole milk, 1 L')
    })
  })

  it('user can clear a description', async () => {
    const user = userEvent.setup()
    // Given an item with a description
    const item = await createItem({
      name: 'Milk',
      description: 'Whole milk',
      targetUnit: 'package',
      consumeAmount: 1,
      tagIds: [],
    })
    renderPage(`/items/${item.id}`)

    // When the user empties the field and saves
    const field = await screen.findByRole('textbox', { name: /^description$/i })
    expect(field).toHaveValue('Whole milk')
    await user.clear(field)
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the description is gone
    await waitFor(async () => {
      expect((await getItem(item.id))?.description).toBeUndefined()
    })
  })

  it('user sees Save off while an old long note is over 1000 characters, until it is shortened (D5)', async () => {
    const user = userEvent.setup()
    // Given an item whose old note became a 1500-character description
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      consumeAmount: 1,
      tagIds: [],
    })
    await db.items.update(item.id, { description: 'a'.repeat(1500) })
    renderPage(`/items/${item.id}`)
    const field = await screen.findByRole('textbox', { name: /^description$/i })

    // When the user changes another field
    const name = screen.getByRole('combobox', { name: /^name$/i })
    await user.clear(name)
    await user.type(name, 'Oat milk')

    // Then the length error shows and Save stays off
    expect(
      screen.getByText('At most 1000 characters. Please shorten it to save.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()

    // When the user shortens the text to 1000
    await user.clear(field)
    await user.click(field)
    await user.paste('b'.repeat(1000))

    // Then Save works, and both changes are stored
    const save = screen.getByRole('button', { name: /save/i })
    expect(save).toBeEnabled()
    await user.click(save)
    await waitFor(async () => {
      const stored = await getItem(item.id)
      expect(stored?.name).toBe('Oat milk')
      expect(stored?.description).toBe('b'.repeat(1000))
    })
  })
})
