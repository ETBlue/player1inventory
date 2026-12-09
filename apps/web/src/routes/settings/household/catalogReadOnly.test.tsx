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
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
  updateTagType,
} from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import {
  asHouseholdManager,
  asHouseholdMember,
  asRoleLoading,
  asRoleUnknown,
  resetRole,
} from '@/test/rolePermissions'

// Households H5 task F.5: a household `member` sees the four catalog LIST
// pages (tags, vendors, recipes, shelves) with no add, edit, delete or drag.
//
// Every test runs twice, once per person, and the two people differ ONLY in
// the household role (`test/rolePermissions.ts`): both are a viewer of one
// location, a participant of another, and have no role on a third. So a page
// that hid the controls by a LOCATION role, or for everybody, fails one of
// the two runs. The manager run is the control that lets the member run fail.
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
    db.tags.clear(),
    db.tagTypes.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
  ])
  sessionStorage.clear()
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  resetRole()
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

const READ_ONLY_NOTE =
  'Only a household owner or manager can add or change these.'

/** A member sees the read-only note above the list; a manager does not. */
function expectNote(main: HTMLElement, canEdit: boolean) {
  const note = within(main).queryByText(READ_ONLY_NOTE)
  if (canEdit) expect(note).toBeNull()
  else expect(note).toBeInTheDocument()
}

const people = [
  { who: 'household member', as: asHouseholdMember, canEdit: false },
  { who: 'household manager', as: asHouseholdManager, canEdit: true },
] as const

describe.each(people)('$who on the catalog list pages', (person) => {
  const sees = person.canEdit ? 'sees' : 'does not see'

  it(`${person.who} ${sees} add, edit, delete or drag on the tags page`, async () => {
    // Given a tag type with one tag
    const storage = await createTagType({ name: 'Storage' })
    await createTag({ name: 'Dairy', typeId: storage.id })
    person.as()

    // When the tags page shows the tag (present first, so an absence below
    // is not the loading state)
    renderAt('/settings/household/tags')
    const main = await screen.findByRole('main')
    expect((await within(main).findAllByText(/Dairy/)).length).toBeGreaterThan(
      0,
    )
    expectNote(main, person.canEdit)

    // Then the add, edit and delete controls follow the household role
    const controls = [
      within(main).queryByRole('button', { name: 'New Tag Type' }),
      within(main).queryByRole('button', { name: 'Edit Storage' }),
      within(main).queryByRole('button', { name: 'Delete Storage' }),
      within(main).queryByRole('button', { name: 'New Tag' }),
      within(main).queryByRole('button', { name: 'Delete "Dairy"' }),
    ]
    for (const control of controls) {
      if (person.canEdit) expect(control).toBeInTheDocument()
      else expect(control).not.toBeInTheDocument()
    }
    // And so does dragging a tag to another type: dnd-kit marks a draggable
    // badge as "sortable"
    const draggable = main.querySelectorAll('[aria-roledescription="sortable"]')
    expect(draggable).toHaveLength(person.canEdit ? 1 : 0)
  })

  it(`${person.who} ${sees} add or delete on the vendors page`, async () => {
    await createVendor('iHerb')
    person.as()

    renderAt('/settings/household/vendors')
    const main = await screen.findByRole('main')
    // The name renders as stored (vendor names keep their casing)
    expect(await within(main).findByText('iHerb')).toBeInTheDocument()
    expectNote(main, person.canEdit)

    const add = within(main).queryByRole('button', { name: 'New Vendor' })
    const del = within(main).queryByRole('button', { name: 'Delete "iHerb"' })
    for (const control of [add, del]) {
      if (person.canEdit) expect(control).toBeInTheDocument()
      else expect(control).not.toBeInTheDocument()
    }
    // A member still sees an empty state that does not tell them to create
    // one: checked on the empty page in the next test.
  })

  it(`${person.who} ${sees} add or delete on the recipes page`, async () => {
    await createRecipe({ name: 'Pancakes' })
    person.as()

    renderAt('/settings/household/recipes')
    const main = await screen.findByRole('main')
    expect(await within(main).findByText('Pancakes')).toBeInTheDocument()
    expectNote(main, person.canEdit)

    const add = within(main).queryByRole('button', { name: 'New Recipe' })
    const del = within(main).queryByRole('button', {
      name: 'Delete "Pancakes"',
    })
    for (const control of [add, del]) {
      if (person.canEdit) expect(control).toBeInTheDocument()
      else expect(control).not.toBeInTheDocument()
    }
  })

  it(`${person.who} ${sees} add, delete or drag handles on the shelves page`, async () => {
    await createShelf({
      name: 'Fridge',
      type: 'selection',
      order: 0,
      itemIds: [],
    })
    person.as()

    renderAt('/settings/household/shelves')
    const main = await screen.findByRole('main')
    expect(await within(main).findByText('Fridge')).toBeInTheDocument()
    expectNote(main, person.canEdit)

    const controls = [
      within(main).queryByRole('button', { name: 'Add shelf' }),
      within(main).queryByRole('button', { name: 'Delete Fridge' }),
      within(main).queryByRole('button', { name: 'Drag to reorder Fridge' }),
    ]
    for (const control of controls) {
      if (person.canEdit) expect(control).toBeInTheDocument()
      else expect(control).not.toBeInTheDocument()
    }
  })

  // docs/features/shelf/2026-12-03-bug-shelf-list-empty-state.md: an empty
  // catalog shows the empty state. For a member its text is the read-only
  // note, so the note must show once, not twice.
  it(`${person.who} sees the right empty state text on an empty shelves page`, async () => {
    person.as()

    renderAt('/settings/household/shelves')
    const main = await screen.findByRole('main')
    expect(await within(main).findByText('No shelves yet')).toBeInTheDocument()

    const howToAdd = within(main).queryByText(
      'Add a shelf using the button above.',
    )
    if (person.canEdit) {
      expect(howToAdd).toBeInTheDocument()
      expect(within(main).queryByText(READ_ONLY_NOTE)).toBeNull()
    } else {
      expect(howToAdd).toBeNull()
      expect(within(main).getAllByText(READ_ONLY_NOTE)).toHaveLength(1)
    }
  })
})

// Design guide, *Read only, never hidden* (2026-12-09). A tag type has no
// page of its own, so before this a member could read its description only as
// one cut-off line in the list.
describe.each(people)('$who and a tag type', (person) => {
  const DESCRIPTION =
    'Where the item is kept at home. Cold things go in the fridge on the left, frozen things in the big freezer under the stairs.'

  it(`${person.who} can open the tag type to read it`, async () => {
    // Given a tag type with a long description
    const storage = await createTagType({ name: 'Storage' })
    await updateTagType(storage.id, { description: DESCRIPTION })
    person.as()
    renderAt('/settings/household/tags')
    const main = await screen.findByRole('main')
    await within(main).findByRole('heading', { name: 'Storage' })

    if (person.canEdit) {
      // A manager edits it; there is no View. The Edit button is named by
      // its tag type: below `lg` its text is hidden, so the name must not
      // depend on it (2026-12-09)
      expect(
        within(main).getByRole('button', { name: 'Edit Storage' }),
      ).toBeInTheDocument()
      expect(
        within(main).queryByRole('button', { name: 'View Storage' }),
      ).toBeNull()
      return
    }

    // When the member presses View
    const user = userEvent.setup()
    await user.click(within(main).getByRole('button', { name: 'View Storage' }))

    // Then the dialog shows every field read only, with the full description
    const dialog = await screen.findByRole('dialog', { name: 'Tag Type' })
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    expect(name).toHaveValue('Storage')
    expect(name).toHaveAttribute('readonly')
    const description = within(dialog).getByRole('textbox', {
      name: 'Description',
    })
    expect(description).toHaveValue(DESCRIPTION)
    expect(description).toHaveAttribute('readonly')
    expect(
      within(dialog).getByRole('combobox', { name: 'Color' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByText(
        'Only a household owner or manager can change this.',
      ),
    ).toBeInTheDocument()
    // And there is no Save; Done closes it
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('household member on an empty catalog list', () => {
  it.each([
    ['/settings/household/vendors', 'No vendors yet'],
    ['/settings/household/recipes', 'No recipes yet'],
  ])('household member is not told to create anything on %s', async (path, title) => {
    // Given no rows, and a member, who may not add one
    asHouseholdMember()
    renderAt(path)
    const main = await screen.findByRole('main')

    // Then the empty state shows, without "Create your first …"
    expect(await within(main).findByText(title)).toBeInTheDocument()
    expect(within(main).queryByText(/create your first/i)).toBeNull()
    expect(
      within(main).getByText(
        'Only a household owner or manager can add or change these.',
      ),
    ).toBeInTheDocument()
  })

  it('household member on an empty tags page still sees why there is no add button', async () => {
    // Given no tag types at all, and a member
    asHouseholdMember()
    renderAt('/settings/household/tags')
    const main = await screen.findByRole('main')

    // Present first: the page title
    expect(
      await within(main).findByRole('heading', { name: 'Tags' }),
    ).toBeInTheDocument()
    // Then the note says why the page is empty and has no New Tag Type
    expect(await within(main).findByText(READ_ONLY_NOTE)).toBeInTheDocument()
    expect(
      within(main).queryByRole('button', { name: 'New Tag Type' }),
    ).toBeNull()
  })

  it('household manager on an empty tags page sees New Tag Type and no note', async () => {
    // The control for the test above
    asHouseholdManager()
    renderAt('/settings/household/tags')
    const main = await screen.findByRole('main')
    expect(
      await within(main).findByRole('button', { name: 'New Tag Type' }),
    ).toBeInTheDocument()
    expect(within(main).queryByText(READ_ONLY_NOTE)).toBeNull()
  })

  it('household manager is still told to create the first vendor', async () => {
    // The control for the test above
    asHouseholdManager()
    renderAt('/settings/household/vendors')
    const main = await screen.findByRole('main')
    expect(
      await within(main).findByText('Create your first vendor to get started!'),
    ).toBeInTheDocument()
  })
})

describe('while the household role loads', () => {
  it('user sees neither write controls nor the read-only note yet', async () => {
    // Given an owner whose role has not loaded: nothing may be offered yet,
    // and the page must not claim the list is read-only either
    await createVendor('iHerb')
    asRoleLoading()
    renderAt('/settings/household/vendors')
    const main = await screen.findByRole('main')
    expect(await within(main).findByText('iHerb')).toBeInTheDocument()

    expect(
      within(main).queryByRole('button', { name: 'New Vendor' }),
    ).toBeNull()
    expect(within(main).queryByText(READ_ONLY_NOTE)).toBeNull()
  })
})

describe('when the household role cannot be read', () => {
  // `GetHousehold` failed with nothing cached: not loading, but no role. The
  // page must hide the write controls (the safe default) and must NOT tell an
  // owner "Only a household owner or manager can …".
  it.each([
    [
      'tags',
      async () => {
        const storage = await createTagType({ name: 'Storage' })
        await createTag({ name: 'Dairy', typeId: storage.id })
      },
      /Dairy/,
      'New Tag Type',
    ],
    ['vendors', () => createVendor('iHerb'), 'iHerb', 'New Vendor'],
    [
      'recipes',
      () => createRecipe({ name: 'Pancakes' }),
      'Pancakes',
      'New Recipe',
    ],
    [
      'shelves',
      () =>
        createShelf({
          name: 'Fridge',
          type: 'selection',
          order: 0,
          itemIds: [],
        }),
      'Fridge',
      'Add shelf',
    ],
  ] as const)('user on the %s page sees no write controls and no read-only note', async (page, seed, row, addName) => {
    await seed()
    asRoleUnknown()
    renderAt(`/settings/household/${page}`)
    const main = await screen.findByRole('main')
    // Present first: the row
    expect((await within(main).findAllByText(row)).length).toBeGreaterThan(0)

    expect(within(main).queryByRole('button', { name: addName })).toBeNull()
    expect(within(main).queryByText(READ_ONLY_NOTE)).toBeNull()
  })
})
