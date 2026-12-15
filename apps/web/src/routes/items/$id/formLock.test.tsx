// The item page tabs lock while their save runs (form lock plan, task 3).
// Rule: design guide, *Patterns › Forms*, *While a save runs*. Design:
// docs/global/design-system/2026-12-15-form-lock-design.md, rows 1, 2, 3, 9
// and 10.
//
// Local mode. Every save of these tabs runs one Dexie transaction, so the
// tests hold or refuse `db.transaction` once, right before the press.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  addItemToLocation,
  createItem,
  createLocation,
  createRecipe,
  createTag,
  createTagType,
  createVendor,
  getItem,
  getRecipes,
  upsertItemStock,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { DEFAULT_LOCATION_ID, TagColor } from '@/types'

const SAVE_FAILED = 'Could not save the change. Please try again.'

function deferred() {
  let resolve!: () => void
  let reject!: (err: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/**
 * Holds the next `db.transaction` until the test settles it. `release` runs
 * the real transaction; `refuse` rejects it.
 */
function holdNextTransaction() {
  const gate = deferred()
  const original = db.transaction.bind(db) as (...args: unknown[]) => unknown
  const spy = vi
    .spyOn(db, 'transaction')
    .mockImplementationOnce(((...args: unknown[]) =>
      gate.promise.then(() => original(...args))) as never)
  return {
    spy,
    release: async () => {
      await act(async () => {
        gate.resolve()
        await gate.promise
      })
    },
    refuse: async () => {
      await act(async () => {
        gate.reject(new Error('refused'))
        await gate.promise.catch(() => {})
      })
    },
  }
}

/**
 * A browser drops the focus to the page body when the focused Save turns
 * disabled. jsdom does not, so the test drops it through a removed field
 * (the same trick as `FormLock.test.tsx`).
 */
function dropFocusToBody() {
  act(() => {
    const spare = document.createElement('input')
    document.body.appendChild(spare)
    spare.focus()
    spare.remove()
  })
  expect(document.body).toHaveFocus()
}

const spins = (button: HTMLElement) =>
  button.querySelector('.animate-spin') !== null

const saveButton = () => screen.getByRole('button', { name: /^save$/i })

describe('Item page tabs - the form lock (local)', { timeout: 15_000 }, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.vendors.clear()
    await db.inventoryLogs.clear()
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.setItem('app-navigation-history', JSON.stringify(['/']))
  })

  afterEach(() => {
    vi.restoreAllMocks()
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
    return router
  }

  const milk = () =>
    createItem({
      name: 'Milk',
      packageUnit: 'bottle',
      targetUnit: 'package',
      consumeAmount: 1,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
      tagIds: [],
    })

  const nameField = () => screen.getByRole('combobox', { name: /^name$/i })

  describe('Info tab', () => {
    it('user sees the fields read only while the save waits', async () => {
      const user = userEvent.setup()
      // Given an item with a changed name, and a write that waits
      const item = await milk()
      renderPage(`/items/${item.id}`)
      const name = await screen.findByRole('combobox', { name: /^name$/i })
      await user.type(name, 'X')
      const held = holdNextTransaction()

      // When the user presses Save
      await user.click(saveButton())

      // Then the text fields are read only, the switches are off and Save
      // spins
      expect(name).toHaveAttribute('readonly')
      expect(
        screen.getByRole('textbox', { name: /description/i }),
      ).toHaveAttribute('readonly')
      expect(screen.getByLabelText(/amount per consume/i)).toHaveAttribute(
        'readonly',
      )
      expect(screen.getByRole('switch', { name: /consumable/i })).toBeDisabled()
      expect(spins(saveButton())).toBe(true)
      // And Delete is off too: only navigation stays on
      expect(screen.getByRole('button', { name: /^delete$/i })).toBeDisabled()
      // And typing and a second Enter change nothing
      await user.type(name, 'Y{Enter}')
      expect(name).toHaveValue('MilkX')
      expect(held.spy).toHaveBeenCalledTimes(1)
      // And the page tabs are not part of the form (owner, design D2)
      expect(
        screen.getByRole('link', { name: /^stock$/i }),
      ).not.toHaveAttribute('aria-disabled')
    })

    it('user whose save is refused can fix the text and save again', async () => {
      const user = userEvent.setup()
      // Given an item with a changed name, and a write that will be refused
      const item = await milk()
      renderPage(`/items/${item.id}`)
      const name = await screen.findByRole('combobox', { name: /^name$/i })
      await user.type(name, 'X')
      const held = holdNextTransaction()
      await user.click(saveButton())
      dropFocusToBody()

      // When the write is refused
      await held.refuse()

      // Then the error shows, the text is kept and editable, and the focus
      // is back on Save
      expect(await screen.findByText(SAVE_FAILED)).toBeInTheDocument()
      expect(name).toHaveValue('MilkX')
      expect(name).not.toHaveAttribute('readonly')
      expect(saveButton()).toHaveFocus()
      // And the user can fix the text and save again
      await user.type(name, 'Y')
      await user.click(saveButton())
      await waitFor(async () =>
        expect((await getItem(item.id))?.name).toBe('MilkXY'),
      )
    })

    it('user who types while the save waits keeps the saved text as the clean state', async () => {
      const user = userEvent.setup()
      // Given an item with a changed name, and a write that waits
      const item = await milk()
      renderPage(`/items/${item.id}`)
      const name = await screen.findByRole('combobox', { name: /^name$/i })
      await user.type(name, 'X')
      const held = holdNextTransaction()
      await user.click(saveButton())

      // When the user types while the save waits, the text is refused
      await user.type(name, 'Y')
      expect(name).toHaveValue('MilkX')
      // And then the save works
      await held.release()

      // Then the saved name is the one sent, the field shows it, and the
      // form is clean: no unsaved text hides behind a clean form
      // (`ItemForm`'s `savedAt` takes the CURRENT values as saved)
      await waitFor(async () =>
        expect((await getItem(item.id))?.name).toBe('MilkX'),
      )
      expect(await screen.findByText('Saved')).toBeInTheDocument()
      expect(nameField()).toHaveValue('MilkX')
      expect(saveButton()).toBeDisabled()
    })

    it('user sees the form lock only once the converted amounts are confirmed', async () => {
      const user = userEvent.setup()
      // Given an item used by a recipe, with a new amount per consume, so
      // Save asks about the recipe amounts first
      const item = await milk()
      await createRecipe({
        name: 'Pancakes',
        items: [{ itemId: item.id, defaultAmount: 1 }],
      })
      renderPage(`/items/${item.id}`)
      const consume = await screen.findByLabelText(/amount per consume/i)
      await waitFor(() => expect(consume).toHaveValue(1))
      await user.clear(consume)
      await user.type(consume, '2')

      // When the user presses Save
      const save = saveButton()
      await user.click(save)
      const confirm = await screen.findByRole('alertdialog', {
        name: 'Update recipe amounts?',
      })

      // Then the dialog asks first, and nothing is locked yet (trap T10)
      expect(consume).not.toHaveAttribute('readonly')
      expect(spins(save)).toBe(false)

      // When the user confirms, and the write waits
      const held = holdNextTransaction()
      await user.click(
        within(confirm).getByRole('button', { name: /update & save/i }),
      )

      // Then the form is locked while the write runs
      expect(consume).toHaveAttribute('readonly')
      expect(nameField()).toHaveAttribute('readonly')
      expect(spins(saveButton())).toBe(true)

      // And it unlocks once the write has worked
      await held.release()
      await waitFor(async () =>
        expect((await getItem(item.id))?.consumeAmount).toBe(2),
      )
      expect(await screen.findByText('Saved')).toBeInTheDocument()
      expect(consume).not.toHaveAttribute('readonly')
      expect((await getRecipes())[0]?.items[0]?.defaultAmount).toBe(2)
    })
  })

  describe('Stock tab', () => {
    async function stockedInTwoPlaces() {
      const cabin = await createLocation('Cabin')
      const item = await milk()
      await addItemToLocation(item.id, cabin.id)
      await upsertItemStock(item.id, cabin.id, { packedQuantity: 7 })
      return item
    }

    it('user sees the fields read only while the save waits', async () => {
      const user = userEvent.setup()
      // Given an item stocked in two places, with a changed packed amount
      const item = await stockedInTwoPlaces()
      renderPage(`/items/${item.id}/stock`)
      const packed = await screen.findByLabelText(/^packed/i)
      await user.clear(packed)
      await user.type(packed, '5')
      const held = holdNextTransaction()

      // When the user presses Save
      await user.click(saveButton())

      // Then the numbers are read only, the steppers and the Active switch
      // are off, and Save spins
      expect(packed).toHaveAttribute('readonly')
      expect(screen.getByRole('switch', { name: /active/i })).toBeDisabled()
      const form = packed.closest('form')
      if (!form) throw new Error('no form')
      const buttons = within(form).getAllByRole('button')
      expect(buttons.length).toBeGreaterThan(2)
      for (const button of buttons) expect(button).toBeDisabled()
      expect(spins(saveButton())).toBe(true)
      // And "Remove from …" is off too: only navigation stays on
      expect(
        screen.getByRole('button', { name: /remove from/i }),
      ).toBeDisabled()
      // And typing and a second Enter change nothing
      await user.type(packed, '9{Enter}')
      expect(packed).toHaveValue(5)
      expect(held.spy).toHaveBeenCalledTimes(1)
      // And the location pager is not part of the form: it is navigation,
      // like the page tabs (owner, design D2)
      expect(screen.getByRole('tab', { name: 'Cabin' })).toBeEnabled()
    })

    it('user whose save is refused can fix the number and save again', async () => {
      const user = userEvent.setup()
      // Given a changed packed amount, and a write that will be refused
      const item = await stockedInTwoPlaces()
      renderPage(`/items/${item.id}/stock`)
      const packed = await screen.findByLabelText(/^packed/i)
      await user.clear(packed)
      await user.type(packed, '5')
      const held = holdNextTransaction()
      await user.click(saveButton())
      dropFocusToBody()

      // When the write is refused
      await held.refuse()

      // Then the error shows, the number is kept and editable, and the
      // focus is back on Save
      expect(await screen.findByText(SAVE_FAILED)).toBeInTheDocument()
      expect(packed).toHaveValue(5)
      expect(packed).not.toHaveAttribute('readonly')
      expect(saveButton()).toHaveFocus()
      // And the user can fix it and save again
      await user.clear(packed)
      await user.type(packed, '6')
      await user.click(saveButton())
      await waitFor(async () =>
        expect(
          (await db.itemStocks.toArray()).find(
            (s) => s.itemId === item.id && s.locationId === DEFAULT_LOCATION_ID,
          )?.packedQuantity,
        ).toBe(6),
      )
    })
  })

  // The three relation tabs: a press changes the draft, the top bar Save
  // writes it. They have a Save, so they lock (design rows 1-3).
  const relationTabs = [
    {
      tab: 'Tags',
      path: 'tags',
      setUp: async () => {
        const type = await createTagType({
          name: 'categories',
          color: TagColor.blue,
        })
        await createTag({ name: 'dairy', typeId: type.id })
        await createTag({ name: 'fresh', typeId: type.id })
        return { first: 'dairy', second: 'fresh', newButton: /new tag/i }
      },
      saved: async (itemId: string) =>
        (await getItem(itemId))?.tagIds.length ?? 0,
    },
    {
      tab: 'Vendors',
      path: 'vendors',
      setUp: async () => {
        await createVendor('Costco')
        await createVendor('Aldi')
        return { first: 'Costco', second: 'Aldi', newButton: /new vendor/i }
      },
      saved: async (itemId: string) =>
        (await getItem(itemId))?.vendorIds?.length ?? 0,
    },
    {
      tab: 'Recipes',
      path: 'recipes',
      setUp: async () => {
        await createRecipe({ name: 'Pancakes', items: [] })
        await createRecipe({ name: 'Waffles', items: [] })
        return {
          first: 'Pancakes',
          second: 'Waffles',
          newButton: /new recipe/i,
        }
      },
      saved: async (itemId: string) =>
        (await getRecipes()).filter((r) =>
          r.items.some((ri) => ri.itemId === itemId),
        ).length,
    },
  ] as const

  describe.each(relationTabs)('$tab tab', ({ path, setUp, saved }) => {
    it('user sees the badges off while the save waits', async () => {
      const user = userEvent.setup()
      // Given a pressed badge, and a write that waits
      const { first, second, newButton } = await setUp()
      const item = await milk()
      renderPage(`/items/${item.id}/${path}`)
      const firstBadge = await screen.findByRole('button', {
        name: new RegExp(`^${first}$`, 'i'),
      })
      await user.click(firstBadge)
      expect(firstBadge).toHaveAttribute('aria-pressed', 'true')
      const held = holdNextTransaction()

      // When the user presses Save
      await user.click(saveButton())

      // Then every badge and New are off, and Save spins
      const secondBadge = screen.getByRole('button', {
        name: new RegExp(`^${second}$`, 'i'),
      })
      expect(firstBadge).toHaveAttribute('aria-disabled', 'true')
      expect(secondBadge).toHaveAttribute('aria-disabled', 'true')
      expect(spins(saveButton())).toBe(true)
      // New is off only through the lock (`isPending` does not reach it),
      // so this line fails when the Save does not run through `lock.run`
      expect(screen.getByRole('button', { name: newButton })).toBeDisabled()
      // And a press changes nothing, and a second Save sends nothing
      await user.click(secondBadge)
      expect(secondBadge).toHaveAttribute('aria-pressed', 'false')
      await user.click(saveButton())
      expect(held.spy).toHaveBeenCalledTimes(1)
      // And Back is not part of the form (owner, design D2)
      expect(screen.getByRole('button', { name: /go back/i })).toBeEnabled()
    })

    it('user whose save is refused can change the list and save again', async () => {
      const user = userEvent.setup()
      // Given a pressed badge, and a write that will be refused
      const { first, second } = await setUp()
      const item = await milk()
      renderPage(`/items/${item.id}/${path}`)
      const firstBadge = await screen.findByRole('button', {
        name: new RegExp(`^${first}$`, 'i'),
      })
      await user.click(firstBadge)
      const held = holdNextTransaction()
      await user.click(saveButton())
      dropFocusToBody()

      // When the write is refused
      await held.refuse()

      // Then the error shows, the draft is kept, the badges work again,
      // and the focus is back on Save
      expect(await screen.findByText(SAVE_FAILED)).toBeInTheDocument()
      expect(firstBadge).toHaveAttribute('aria-pressed', 'true')
      expect(firstBadge).not.toHaveAttribute('aria-disabled')
      expect(saveButton()).toHaveFocus()
      // And the user can press another badge and save again
      await user.click(
        screen.getByRole('button', { name: new RegExp(`^${second}$`, 'i') }),
      )
      await user.click(saveButton())
      await waitFor(async () => expect(await saved(item.id)).toBe(2))
    })
  })
})
