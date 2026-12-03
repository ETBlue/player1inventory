import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import {
  asHouseholdManager,
  asHouseholdMember,
  resetRole,
} from '@/test/rolePermissions'

// Catalog names task P.2: the template list under each name field of the
// design's *Which name fields get it* table, on the real pages. The pages
// pass `usePermissions().canEditCatalog`; the forms turn the list off when
// they are read only. Not in recipes, shelves or search boxes (D16).
//
// The app is in EN, and most tests type the TW name, so a row can only show
// when the list matches the other language too.
vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      // The real hook always runs, so the hook order never changes
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.tags.clear(),
    db.tagTypes.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
  ])
  sessionStorage.clear()
  localStorage.setItem('e2e-skip-onboarding', 'true')
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  resetRole()
  localStorage.removeItem('e2e-skip-onboarding')
})

function renderAt(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

/** Types `text` into `input` and expects the template row `row`. */
async function expectTemplateRow(
  input: HTMLElement,
  text: string,
  row: string,
) {
  const user = userEvent.setup()
  await user.clear(input)
  await user.type(input, text)
  const list = await screen.findByRole('listbox', { name: 'Suggested names' })
  expect(within(list).getByRole('option', { name: row })).toBeInTheDocument()
  return user
}

/** Closes the open dialog with Escape (the list first) and waits. */
async function closeDialog(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 3 && screen.queryByRole('dialog'); i++) {
    await user.keyboard('{Escape}')
  }
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

const dialogNameField = async () =>
  within(await screen.findByRole('dialog')).getByRole('combobox', {
    name: /^name$/i,
  })

describe('household manager: the template list on each name field (P.2)', () => {
  beforeEach(() => {
    asHouseholdManager()
  })

  it('user sees item templates on the item Info tab, and a pick keeps the name', async () => {
    // Given an item
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })

    // When the person types the TW name of a template
    const user = await expectTemplateRow(name, '牛奶', 'Milk · 牛奶')

    // Then a pick does not change the name: it opens the apply dialog
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))
    expect(name).toHaveValue('牛奶')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(
      await screen.findByRole('dialog', { name: 'Use template: Milk · 牛奶' }),
    ).toBeInTheDocument()
  })

  it('user sees tag templates on the tag Info page', async () => {
    const type = await createTagType({ name: 'Storage' })
    const tag = await createTag({ name: 'Cold', typeId: type.id })
    renderAt(`/settings/household/tags/${tag.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await expectTemplateRow(name, '冷凍', 'Frozen · 冷凍')
  })

  it('user sees vendor templates on the vendor Info page', async () => {
    const vendor = await createVendor('Big store')
    renderAt(`/settings/household/vendors/${vendor.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await expectTemplateRow(name, '好市多', 'Costco · 好市多')
  })

  it('user sees templates in the three dialogs of Settings › Tags', async () => {
    await createTagType({ name: 'Storage' })
    renderAt('/settings/household/tags')
    const user = userEvent.setup()

    // New Tag Type
    await user.click(
      await screen.findByRole('button', { name: 'New Tag Type' }),
    )
    await expectTemplateRow(
      await dialogNameField(),
      '保存',
      'Preservation · 保存方式',
    )
    await closeDialog(user)

    // Add Tag (a tag of the type)
    await user.click(await screen.findByRole('button', { name: 'New Tag' }))
    await expectTemplateRow(await dialogNameField(), '冷凍', 'Frozen · 冷凍')
    await closeDialog(user)

    // Edit Tag Type
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await expectTemplateRow(await dialogNameField(), '類別', 'Category · 類別')
  })

  it('user sees vendor templates in the New Vendor dialog', async () => {
    renderAt('/settings/household/vendors')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Vendor' }))
    await expectTemplateRow(
      await dialogNameField(),
      '好市多',
      'Costco · 好市多',
    )
  })

  it('user sees tag templates in the New Tag dialog of the item Tags tab', async () => {
    await createTagType({ name: 'Storage' })
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}/tags`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Tag' }))
    await expectTemplateRow(await dialogNameField(), '冷凍', 'Frozen · 冷凍')
  })

  it('user sees tag type templates in the New Tag Type dialog of the item Tags tab', async () => {
    // The button shows only while the household has no tag type
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}/tags`)
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'New Tag Type' }),
    )
    await expectTemplateRow(
      await dialogNameField(),
      '保存',
      'Preservation · 保存方式',
    )
  })

  it('user sees vendor templates in the New Vendor dialog of the item Vendors tab', async () => {
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}/vendors`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Vendor' }))
    await expectTemplateRow(
      await dialogNameField(),
      '好市多',
      'Costco · 好市多',
    )
  })

  it('user sees no template list on a recipe or shelf name (D16, issue #454)', async () => {
    const recipe = await createRecipe({ name: 'Pancakes' })
    renderAt(`/settings/household/recipes/${recipe.id}`)
    const user = userEvent.setup()
    const recipeName = await screen.findByDisplayValue('Pancakes')
    // Present first: the field is there and can be typed in
    await user.clear(recipeName)
    await user.type(recipeName, '牛奶')
    expect(recipeName).toHaveValue('牛奶')
    expect(recipeName).not.toHaveAttribute('role', 'combobox')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('user sees no template list on a shelf name', async () => {
    const shelf = await createShelf({
      name: 'Breakfast',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    renderAt(`/settings/household/shelves/${shelf.id}`)
    const user = userEvent.setup()
    const shelfName = await screen.findByDisplayValue('Breakfast')
    await user.clear(shelfName)
    await user.type(shelfName, '牛奶')
    expect(shelfName).toHaveValue('牛奶')
    expect(shelfName).not.toHaveAttribute('role', 'combobox')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('user sees no template list in the pantry search (D16)', async () => {
    renderAt('/')
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /toggle search/i }),
    )
    await user.type(await screen.findByPlaceholderText(/search items/i), '牛奶')
    // Present first: the search answered with its Create row
    expect(
      (await screen.findAllByRole('button', { name: /create item/i })).length,
    ).toBeGreaterThan(0)
    expect(screen.queryByText('Milk · 牛奶')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('listbox', { name: 'Suggested names' }),
    ).not.toBeInTheDocument()
  })
})

describe('household member: no template list (P.2)', () => {
  beforeEach(() => {
    asHouseholdMember()
  })

  it.each([
    [
      'the item Info tab',
      async () => {
        const item = await createItem({ name: 'Dairy drink', tagIds: [] })
        return { path: `/items/${item.id}`, value: 'Dairy drink' }
      },
    ],
    [
      'a tag Info page',
      async () => {
        const type = await createTagType({ name: 'Storage' })
        const tag = await createTag({ name: 'Cold', typeId: type.id })
        return { path: `/settings/household/tags/${tag.id}`, value: 'Cold' }
      },
    ],
    [
      'a vendor Info page',
      async () => {
        const vendor = await createVendor('Big store')
        return {
          path: `/settings/household/vendors/${vendor.id}`,
          value: 'Big store',
        }
      },
    ],
  ])('household member gets no template list on %s', async (_, seed) => {
    const { path, value } = await seed()
    renderAt(path)
    // Present first: the name field shows the row's name
    const name = await screen.findByDisplayValue(value)
    expect(name).toHaveAttribute('readonly')
    expect(name).not.toHaveAttribute('role', 'combobox')
    expect(screen.queryByRole('combobox', { name: /^name$/i })).toBeNull()
  })
})

// Catalog names task P.3, then the template fill form (tasks F.6 to F.8): a
// pick fills the form on the real pages. An edit form gets the values as
// unsaved changes, with "Was: …" under the name, saved with Save; a create
// dialog creates the row with them. The tests still named "apply" use the
// old dialog until their task.
describe('household manager: apply a template on each form (P.3)', () => {
  beforeEach(() => {
    asHouseholdManager()
  })

  /**
   * Picks `row` after typing `text`, checks the EN name, and applies.
   * `text` is the template's full TW name unless `partial` is set.
   */
  async function applyBothNames(
    input: HTMLElement,
    text: string,
    row: string,
    { partial = false }: { partial?: boolean } = {},
  ) {
    const user = await expectTemplateRow(input, text, row)
    await user.click(screen.getByRole('option', { name: row }))
    await screen.findByRole('dialog', { name: `Use template: ${row}` })
    const en = screen.getByRole('checkbox', { name: 'Name (English)' })
    if (partial) {
      // Part of the TW name under EN only differs: EN starts unchecked
      expect(en).not.toBeChecked()
      await user.click(en)
    } else {
      // The typed TW text in an EN app sits under EN. It is the template's
      // TW name, so EN starts checked (a name in the wrong field, owner
      // answer 2026-12-02); TW is empty and starts checked too
      expect(en).toBeChecked()
    }
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: /use template/i }),
      ).toBeNull(),
    )
    return user
  }

  /**
   * Picks `row` after typing `text` (template fill form, task F.6): the
   * field fills at once, with no dialog.
   */
  async function pickRow(input: HTMLElement, text: string, row: string) {
    const user = await expectTemplateRow(input, text, row)
    await user.click(screen.getByRole('option', { name: row }))
    expect(screen.queryByRole('dialog', { name: /use template/i })).toBeNull()
    return user
  }

  it('user picks a vendor template on the vendor Info page, sees the old name, then saves', async () => {
    const vendor = await createVendor('Big store')
    renderAt(`/settings/household/vendors/${vendor.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    const user = await pickRow(name, '好市多', 'Costco · 好市多')

    // An unsaved change until Save, with the saved name under the field
    expect(name).toHaveValue('Costco')
    expect(screen.getByText('Was: Big store')).toBeInTheDocument()
    expect((await db.vendors.get(vendor.id))?.names).toEqual({
      en: 'Big store',
    })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () =>
      expect((await db.vendors.get(vendor.id))?.names).toEqual({
        en: 'Costco',
        tw: '好市多',
      }),
    )
  })

  it('user picks a tag template on the tag Info page, sees the old name, then saves', async () => {
    const type = await createTagType({ name: 'Storage' })
    const tag = await createTag({ name: 'Cold', typeId: type.id })
    renderAt(`/settings/household/tags/${tag.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    const user = await pickRow(name, '冷凍', 'Frozen · 冷凍')
    expect(screen.getByText('Was: Cold')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () =>
      expect((await db.tags.get(tag.id))?.names).toEqual({
        en: 'Frozen',
        tw: '冷凍',
      }),
    )
  })

  it('user picks a tag type template when creating a tag type', async () => {
    renderAt('/settings/household/tags')
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'New Tag Type' }),
    )
    await pickRow(await dialogNameField(), '保存', 'Preservation · 保存方式')
    const dialog = await screen.findByRole('dialog')
    // The fold turned on and opened with the TW name (T12)
    expect(
      within(dialog).getByLabelText('Name (Traditional Chinese)'),
    ).toHaveValue('保存方式')
    await user.click(
      within(dialog).getByRole('button', { name: /^(add|save|create)/i }),
    )
    await waitFor(async () =>
      expect((await db.tagTypes.toArray()).map((t) => t.names)).toEqual([
        { en: 'Preservation', tw: '保存方式' },
      ]),
    )
  })

  it('user picks a tag template in the Add Tag dialog of Settings › Tags', async () => {
    await createTagType({ name: 'Storage' })
    renderAt('/settings/household/tags')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Tag' }))
    await pickRow(await dialogNameField(), '冷凍', 'Frozen · 冷凍')
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByLabelText('Name (Traditional Chinese)'),
    ).toHaveValue('冷凍')
    await user.click(within(dialog).getByRole('button', { name: /^save/i }))
    await waitFor(async () =>
      expect((await db.tags.toArray()).map((t) => t.names)).toEqual([
        { en: 'Frozen', tw: '冷凍' },
      ]),
    )
  })

  it('user picks a tag template in the New Tag dialog of the item Tags tab', async () => {
    await createTagType({ name: 'Storage' })
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}/tags`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Tag' }))
    await pickRow(await dialogNameField(), '冷凍', 'Frozen · 冷凍')
    const dialog = await screen.findByRole('dialog')
    // The fold turned on and opened with the TW name (T12)
    expect(
      within(dialog).getByLabelText('Name (Traditional Chinese)'),
    ).toHaveValue('冷凍')
    await user.click(within(dialog).getByRole('button', { name: 'Add Tag' }))
    await waitFor(async () =>
      expect((await db.tags.toArray()).map((t) => t.names)).toEqual([
        { en: 'Frozen', tw: '冷凍' },
      ]),
    )
  })

  it('user picks a vendor template in the New Vendor dialog of the item Vendors tab, then edits the name', async () => {
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}/vendors`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New Vendor' }))
    const name = await dialogNameField()
    await pickRow(name, '好市多', 'Costco · 好市多')
    // Editing the name keeps the TW name (T23)
    await user.clear(name)
    await user.type(name, 'Costco Hsinchu')
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: /^(add|create)/i }),
    )
    await waitFor(async () =>
      expect((await db.vendors.toArray()).map((v) => v.names)).toEqual([
        { en: 'Costco Hsinchu', tw: '好市多' },
      ]),
    )
  })

  it('user can apply an item template on the item Info tab, then save', async () => {
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    renderAt(`/items/${item.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    const user = await applyBothNames(name, '牛奶', 'Milk · 牛奶')

    // The units and the consume amount are unsaved changes too
    expect(screen.getByLabelText(/^package unit$/i)).toHaveValue('bottle')
    expect(screen.getByLabelText(/amount per consume/i)).toHaveValue(250)
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    // The item's stock row holds no amount, so there is nothing to convert
    // and Save writes at once
    await waitFor(async () =>
      expect(await db.items.get(item.id)).toMatchObject({
        names: { en: 'Milk', tw: '牛奶' },
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 936,
        consumeAmount: 250,
        targetUnit: 'measurement',
      }),
    )
  })

  it('a template that changes the tracked unit takes the unit switch path', async () => {
    // Given an item with a target of 2 packages in its stock row
    const item = await createItem({ name: 'Dairy drink', tagIds: [] })
    await db.itemStocks
      .where('itemId')
      .equals(item.id)
      .modify({ targetQuantity: 2 })
    renderAt(`/items/${item.id}`)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    const user = await applyBothNames(name, '牛奶', 'Milk · 牛奶')

    // When the person saves the applied "consume 250 mL"
    await user.click(await screen.findByRole('button', { name: 'Save' }))

    // Then the same converted amounts dialog as a switch by hand asks
    const confirm = await screen.findByRole('alertdialog')
    await user.click(
      within(confirm).getByRole('button', { name: 'Update & Save' }),
    )

    // And the stock row's target is converted: 2 packages of 936 mL
    await waitFor(async () => {
      const [stock] = await db.itemStocks
        .where('itemId')
        .equals(item.id)
        .toArray()
      expect(stock?.targetQuantity).toBe(1872)
    })
    expect(await db.items.get(item.id)).toMatchObject({
      consumeAmount: 250,
      targetUnit: 'measurement',
    })
  })
})
