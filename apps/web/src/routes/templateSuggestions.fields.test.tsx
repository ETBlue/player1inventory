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

    // Then a pick does not change the name (the apply dialog is task P.3)
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))
    expect(name).toHaveValue('牛奶')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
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
