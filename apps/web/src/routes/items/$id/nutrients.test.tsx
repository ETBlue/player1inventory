import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { setItemNutrients } from '@/db/referenceOperations'
import { routeTree } from '@/routeTree.gen'

// The item Nutrients tab, local mode (catalog templates design 10.10; plan
// PR N3b, task N3.2). "Brown Rice" matches the template row `brown-rice`,
// which has 3.6 g fibre and 7.54 g protein per 100 g.

const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'

function renderTab(itemId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const history = createMemoryHistory({
    initialEntries: [`/items/${itemId}/nutrients`],
  })
  const router = createRouter({ routeTree, history })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return view
}

const saveButton = () => screen.getByRole('button', { name: /^save$/i })

async function suggestions() {
  const heading = await screen.findByRole('heading', {
    name: 'Suggestions from the template',
  })
  return within(heading.closest('section') as HTMLElement)
}

describe('item Nutrients tab (local)', { timeout: 15_000 }, () => {
  beforeEach(async () => {
    localStorage.removeItem('data-mode')
    await Promise.all(db.tables.map((table) => table.clear()))
  })

  it('user can accept a template suggestion; Save writes it with the amount and the source', async () => {
    const user = userEvent.setup()
    // Given an item the template knows, with no nutrients
    const item = await createItem({ name: 'Brown Rice', tagIds: [] })
    renderTab(item.id)

    // When the user accepts the fibre suggestion
    const list = await suggestions()
    expect(list.getByText('3.6 g per 100 g')).toBeInTheDocument()
    await user.click(
      list.getByRole('button', { name: /accept dietary fibre/i }),
    )

    // Then fibre is in the item's list at once, and its effects show
    const nutrientList = screen
      .getByRole('heading', { name: 'Nutrients' })
      .closest('section') as HTMLElement
    expect(within(nutrientList).getByText('Dietary fibre')).toBeInTheDocument()
    const effects = screen
      .getByRole('heading', { name: 'Effects (derived)' })
      .closest('section') as HTMLElement
    expect(within(effects).getByText('Blood lipids')).toBeInTheDocument()
    // But nothing is written before Save
    expect(await db.itemNutrients.count()).toBe(0)

    // When the user saves
    await user.click(saveButton())

    // Then one row is stored, with the level, the amount and the source
    await waitFor(async () => expect(await db.itemNutrients.count()).toBe(1))
    const [row] = await db.itemNutrients.toArray()
    expect(row).toMatchObject({
      nutrientRef: 'b:dietary-fibre',
      level: 'contains',
      amount: 3.6,
      unit: 'g',
      basis: '100g',
    })
    expect(row?.links?.map((l) => l.url)).toEqual([FDC])
  })

  it('user can decline a suggestion; it stays declined after a reload, and Restore shows it again', async () => {
    const user = userEvent.setup()
    // Given brown rice
    const item = await createItem({ name: 'Brown Rice', tagIds: [] })
    const first = renderTab(item.id)

    // When the user declines fibre and saves
    const list = await suggestions()
    await user.click(
      list.getByRole('button', { name: /decline dietary fibre/i }),
    )
    await user.click(saveButton())
    await waitFor(async () =>
      expect(
        (await db.itemNutrients.toArray()).map((r) => [r.nutrientRef, r.level]),
      ).toEqual([['b:dietary-fibre', 'declined']]),
    )
    first.unmount()

    // Then, on a new visit, fibre is not suggested again, and the declined
    // list is folded
    renderTab(item.id)
    const again = await suggestions()
    expect(
      again.getByRole('button', { name: /accept protein/i }),
    ).toBeInTheDocument()
    expect(again.queryByRole('button', { name: /dietary fibre/i })).toBeNull()
    // And a declined nutrient gives the item no effect
    expect(
      screen.getByText('No effect is linked to these nutrients.'),
    ).toBeInTheDocument()
    const fold = screen.getByRole('button', { name: '1 declined suggestion' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')

    // When the user opens the fold and restores fibre
    await user.click(fold)
    await user.click(
      screen.getByRole('button', { name: /restore dietary fibre/i }),
    )

    // Then the suggestion is back
    expect(
      (await suggestions()).getByRole('button', {
        name: /accept dietary fibre/i,
      }),
    ).toBeInTheDocument()
  })

  it('user can add a nutrient by search and remove one; Save writes the new list', async () => {
    const user = userEvent.setup()
    // Given an item the template does not know, with fibre added by hand
    const item = await createItem({ name: 'Mystery Snack', tagIds: [] })
    await setItemNutrients(item.id, [{ nutrientRef: 'b:dietary-fibre' }])
    renderTab(item.id)
    expect(await screen.findByText('Dietary fibre')).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Suggestions from the template' }),
    ).toBeNull()
    expect(screen.getByText('No source')).toBeInTheDocument()

    // When the user adds protein from the search and removes fibre
    await user.type(
      screen.getByRole('combobox', { name: 'Add nutrient' }),
      'prot',
    )
    await user.click(screen.getByRole('option', { name: 'Protein' }))
    await user.click(
      screen.getByRole('button', { name: /remove dietary fibre/i }),
    )
    await user.click(saveButton())

    // Then only protein is stored
    await waitFor(async () =>
      expect(
        (await db.itemNutrients.toArray()).map((r) => [r.nutrientRef, r.level]),
      ).toEqual([['b:protein', 'contains']]),
    )
  })
})
