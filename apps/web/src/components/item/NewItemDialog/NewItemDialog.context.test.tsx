import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import { DEFAULT_LOCATION_ID, type PantryItem, TagColor } from '@/types'
import { NewItemDialog, type NewItemDialogContext } from './NewItemDialog'

// Add Item opened from a search Create on another page (search Create
// design, docs/features/items/2026-12-04-search-create-add-item-design.md).
// The page passes a `context`: where the new item must end up.

const navigate = vi.fn()
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => navigate }
})

const onOpenChange = vi.fn()
const onSuccess = vi.fn()

function renderDialog(context: NewItemDialogContext, initialName = 'Oat') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>
        <NewItemDialog
          open={true}
          onOpenChange={onOpenChange}
          initialName={initialName}
          onSuccess={onSuccess}
          context={context}
        />
      </ActiveLocationProvider>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

const createButton = (name: string) =>
  screen.findByRole('button', { name: `Create "${name}"` })

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.vendors.clear()
  navigate.mockClear()
  onOpenChange.mockClear()
  onSuccess.mockClear()
})

describe('NewItemDialog with a page context', () => {
  it('user creates a catalog-only item: no stock row, no navigation', async () => {
    // Given Add Item opened from a Settings Items tab
    const user = renderDialog({ catalogOnly: true })

    // When the user presses Create
    await user.click(await createButton('Oat'))

    // Then the item is in the catalog, stocked nowhere
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    expect(await db.itemStocks.count()).toBe(0)
    // And the page gets the item; the dialog does not go to the item page
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    const item = onSuccess.mock.calls[0]?.[0] as PantryItem
    expect(item.names).toEqual({ en: 'Oat' })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('user creates an item stocked here when the page is not catalog only', async () => {
    // Given Add Item opened from the cart page, with the cart's vendor
    const vendor = await createVendor({ name: 'Costco' })
    const user = renderDialog({ vendorIds: [vendor.id] })

    // When the user presses Create
    await user.click(await createButton('Oat'))

    // Then the item carries the vendor and is stocked at the active location
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.vendorIds).toEqual([vendor.id])
    expect(
      await db.itemStocks
        .where('locationId')
        .equals(DEFAULT_LOCATION_ID)
        .count(),
    ).toBe(1)
  })

  it('user sees the page tag checked and cannot turn it off', async () => {
    // Given a tag type Category with Dairy and Snacks, opened from Dairy
    const type = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const dairy = await createTag({ name: 'Dairy', typeId: type.id })
    await createTag({ name: 'Snacks', typeId: type.id })
    const user = renderDialog({ catalogOnly: true, tagIds: [dairy.id] })

    // Then the Category menu shows Dairy chosen
    const menuButton = await screen.findByRole('button', {
      name: 'Category: Dairy',
    })
    // When the user opens it and presses Dairy
    await user.click(menuButton)
    const dairyItem = await screen.findByRole('menuitemcheckbox', {
      name: 'Dairy',
    })
    expect(dairyItem).toHaveAttribute('aria-disabled', 'true')
    await user.click(dairyItem)
    await user.keyboard('{Escape}')

    // Then Dairy is still chosen
    expect(
      await screen.findByRole('button', { name: 'Category: Dairy' }),
    ).toBeInTheDocument()

    // And Create gives the item the tag in the create itself
    await user.click(await createButton('Oat'))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toEqual([dairy.id])
  })

  it('user picks a template and the page tag stays on (D2)', async () => {
    // Given a Dairy tag, opened from Dairy with "mil" typed
    const type = await createTagType({
      name: 'Category',
      color: TagColor.blue,
    })
    const dairy = await createTag({ name: 'Dairy', typeId: type.id })
    const user = renderDialog({ catalogOnly: true, tagIds: [dairy.id] }, 'mil')

    // When the user picks the Milk template
    await user.click(await screen.findByRole('option', { name: 'Milk · 牛奶' }))

    // Then the template's unit is filled
    expect(screen.getByLabelText('Package Unit')).toHaveValue('bottle')

    // And Create writes the template values and keeps the page tag
    await user.click(await createButton('Milk'))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(item?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(item?.tagIds).toContain(dairy.id)
    expect(await db.itemStocks.count()).toBe(0)
  })

  it('user sees a fixed Consumable switch, and the item gets that value', async () => {
    // Given Add Item from a Not consumable shelf
    const user = renderDialog({
      consumable: false,
      consumableNote: 'This shelf shows only items that are not consumable.',
    })

    // Then the switch is off, disabled, and says why
    const consumable = await screen.findByRole('switch', { name: 'Consumable' })
    expect(consumable).not.toBeChecked()
    expect(consumable).toBeDisabled()
    expect(consumable).toHaveAccessibleDescription(
      /This shelf shows only items that are not consumable\.$/,
    )

    // And Create writes a not consumable item
    await user.click(await createButton('Oat'))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.consumable).toBe(false)
  })

  it('user sees the fixed Consumable value follow a context that changes while open', async () => {
    // Given Add Item opened from a Not consumable shelf
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const ui = (consumable: boolean) => (
      <QueryClientProvider client={queryClient}>
        <ActiveLocationProvider>
          <NewItemDialog
            open={true}
            onOpenChange={onOpenChange}
            initialName="Oat"
            onSuccess={onSuccess}
            context={{ consumable, consumableNote: `fixed ${consumable}` }}
          />
        </ActiveLocationProvider>
      </QueryClientProvider>
    )
    const { rerender } = render(ui(false))
    const user = userEvent.setup()
    expect(
      await screen.findByRole('switch', { name: 'Consumable' }),
    ).not.toBeChecked()

    // When the shelf's rule changes to Consumable while the dialog is open
    // (a live refetch, or another shelf of the same view)
    rerender(ui(true))

    // Then the switch shows the new value, with the new note
    const consumable = screen.getByRole('switch', { name: 'Consumable' })
    expect(consumable).toBeChecked()
    expect(consumable).toBeDisabled()
    expect(screen.getByText('fixed true')).toBeInTheDocument()

    // And Create sends the new value
    await user.click(await createButton('Oat'))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.consumable).toBe(true)
  })

  it('user sees where the new item will go', async () => {
    // Given Add Item opened from the recipe Pancakes
    renderDialog({
      catalogOnly: true,
      note: { text: 'It will be added to this recipe:', target: 'Pancakes' },
    })

    // Then the dialog says so, and the dialog is described by it
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAccessibleDescription(
      'It will be added to this recipe: Pancakes',
    )
  })

  it('user cannot pick an existing item: it is listed as already there', async () => {
    // Given Oatmeal exists, stocked only at another location
    await createItem({ name: 'Oatmeal', tagIds: [] }, 'another-location')
    const user = renderDialog({ catalogOnly: true })

    // Then Oatmeal is listed, disabled, "Already exists"
    const row = await screen.findByRole('option', { name: /Oatmeal/ })
    expect(row).toHaveAttribute('aria-disabled', 'true')
    expect(row).toHaveTextContent('Already exists')

    // When the user presses it, nothing is written
    await user.click(row)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(
      await db.itemStocks
        .where('locationId')
        .equals(DEFAULT_LOCATION_ID)
        .count(),
    ).toBe(0)
    expect(onSuccess).not.toHaveBeenCalled()

    // When the user types the exact name, a line says why there is no Create
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.clear(box)
    await user.type(box, 'Oatmeal')
    expect(
      await screen.findByText('An item with this name already exists.'),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('dialog')).queryByRole('button', {
        name: /^create/i,
      }),
    ).toBeNull()
  })

  it('user presses Cancel and nothing is written', async () => {
    // Given Add Item opened from a tag page
    const user = renderDialog({ catalogOnly: true })
    await createButton('Oat')

    // When the user presses Cancel
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    // Then the dialog closes and nothing is created
    expect(onOpenChange).toHaveBeenCalledWith(false)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await db.items.count()).toBe(0)
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
