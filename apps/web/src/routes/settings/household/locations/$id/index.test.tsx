import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, createLocation } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT } from '@/test/appLoad'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { DEFAULT_LOCATION_ID } from '@/types'

// The location page in LOCAL mode. Local mode has one person and no roles,
// so the page shows only the name and Save: no people, no Leave, no danger
// zone (decision T41). Since 2026-12-07 (owner request) the name is edited
// here, not in a dialog on the list, so local mode has this page too.

beforeEach(async () => {
  localStorage.setItem('data-mode', 'local')
  localStorage.setItem('e2e-skip-onboarding', 'true')
  sessionStorage.clear()
  await db.locations.clear()
  const now = new Date()
  await db.locations.put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  })
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  await db.delete()
  await db.open()
})

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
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
  return router
}

const main = () => screen.findByRole('main', {}, APP_LOAD_WAIT)

async function nameField() {
  return await within(await main()).findByRole(
    'textbox',
    { name: 'Name' },
    APP_LOAD_WAIT,
  )
}

const saveButton = async () =>
  within(await main()).getByRole('button', { name: 'Save' })

describe('location page — local mode', () => {
  it('user sees the location name in a field, and Save is off until they change it', async () => {
    // Given a location "my Garage"
    const garage = await createLocation('my Garage')

    // When the user opens its page
    renderAt(`/settings/household/locations/${garage.id}`)

    // Then the heading and the field show the name as stored
    const field = await nameField()
    expect(field).toHaveValue('my Garage')
    expect(
      within(await main()).getByRole('heading', {
        level: 1,
        name: 'my Garage',
      }),
    ).toBeInTheDocument()
    // And Save is in the top bar, off
    expect(await saveButton()).toBeDisabled()
    // And local mode shows nothing of the cloud people page
    expect(screen.queryByText('People')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Leave location' })).toBeNull()

    // When the user changes the name
    const user = userEvent.setup()
    await user.type(field, 'X')

    // Then Save is on
    expect(await saveButton()).toBeEnabled()

    // When they type the old name back (with spaces around it)
    await user.clear(field)
    await user.type(field, '  my Garage ')

    // Then Save is off again: the trimmed name has not changed
    expect(await saveButton()).toBeDisabled()
  })

  it('user can rename a location on its page, and the name is saved trimmed', async () => {
    // Given a location "Office"
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await nameField()

    // When the user types "  Studio  " and presses Save
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '  Studio  ')
    await user.click(await saveButton())

    // Then the database holds "Studio", trimmed. `updateLocation` (Dexie)
    // trims too, so this test cannot tell whether the PAGE trims (measured:
    // sending the untrimmed text stays green here). The cloud test in
    // `$id.cloud.test.tsx` checks the variables the page sends.
    await waitFor(async () =>
      expect((await db.locations.get(office.id))?.name).toBe('Studio'),
    )
    // And the heading shows it, and Save is off again
    expect(
      await within(await main()).findByRole('heading', {
        level: 1,
        name: 'Studio',
      }),
    ).toBeInTheDocument()
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
  })

  it('user can rename a location by pressing Enter in the field', async () => {
    // Given a location "Office"
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await nameField()

    // When the user types "Studio" and presses Enter
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, 'Studio{Enter}')

    // Then the database holds "Studio"
    await waitFor(async () =>
      expect((await db.locations.get(office.id))?.name).toBe('Studio'),
    )
  })

  it('user cannot save an empty name, and sees why', async () => {
    // Given a location "Office"
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await nameField()
    const update = vi.spyOn(db.locations, 'update')

    // When the user clears the field (spaces only) and presses Enter
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '   {Enter}')

    // Then the field says it is required, Save is off, and nothing is saved
    expect(
      within(await main()).getByText('This field is required.'),
    ).toBeInTheDocument()
    expect(await saveButton()).toBeDisabled()
    expect(update).not.toHaveBeenCalled()
    expect((await db.locations.get(office.id))?.name).toBe('Office')
  })

  it('user can rename the default location', async () => {
    // Given the default location "My Home"
    renderAt(`/settings/household/locations/${DEFAULT_LOCATION_ID}`)
    const field = await nameField()

    // When the user renames it
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, 'Our flat')
    await user.click(await saveButton())

    // Then it is saved
    await waitFor(async () =>
      expect((await db.locations.get(DEFAULT_LOCATION_ID))?.name).toBe(
        'Our flat',
      ),
    )
  })

  it('user sees a message when renaming a location fails, and the field keeps the name', async () => {
    const rejections = watchUnhandledRejections()
    try {
      // Given a location, and a database that refuses the write
      const office = await createLocation('Office')
      renderAt(`/settings/household/locations/${office.id}`)
      const field = await nameField()
      vi.spyOn(db.locations, 'update').mockRejectedValueOnce(
        new Error('disk full'),
      )

      // When the user renames it to "Studio"
      const user = userEvent.setup()
      await user.clear(field)
      await user.type(field, 'Studio')
      await user.click(await saveButton())

      // Then a message says so, and the field keeps the name
      expect(
        await screen.findByText('Could not save the change. Please try again.'),
      ).toBeInTheDocument()
      expect(field).toHaveValue('Studio')
      expect((await db.locations.get(office.id))?.name).toBe('Office')
      await rejections.settle()
      expect(rejections.list).toEqual([])
    } finally {
      rejections.stop()
    }
  })

  it('user cannot type in the name or description while the save runs, but can still press Back', async () => {
    // Given a location, and a write that has not finished
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await nameField()
    const update = vi
      .spyOn(db.locations, 'update')
      .mockImplementation(() => new Promise<number>(() => {}) as never)
    const user = userEvent.setup()
    await user.type(field, 'X')

    // When the user presses Save
    await user.click(await saveButton())

    // Then both fields are read only, and a second Enter saves nothing
    const description = within(await main()).getByRole('textbox', {
      name: 'Description',
    })
    expect(field).toHaveAttribute('readonly')
    expect(description).toHaveAttribute('readonly')
    await user.type(field, 'Y{Enter}')
    expect(field).toHaveValue('OfficeX')
    expect(update).toHaveBeenCalledTimes(1)

    // And Back is not part of the form: it still works (owner, design D2)
    expect(
      screen.getByRole('button', { name: 'Back to locations' }),
    ).toBeEnabled()
  })

  it('user who presses Back with an unsaved name is asked first', async () => {
    // Given the page of "Office", with the name changed and not saved
    const office = await createLocation('Office')
    const router = renderAt(`/settings/household/locations/${office.id}`)
    const field = await nameField()
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, 'Studio')

    // When the user presses Back
    await user.click(screen.getByRole('button', { name: 'Back to locations' }))

    // Then the unsaved-changes dialog asks, and the page stays
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(
      `/settings/household/locations/${office.id}`,
    )

    // When the user presses Save in the dialog
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then the name is saved, and they are on the Locations list
    await waitFor(async () =>
      expect((await db.locations.get(office.id))?.name).toBe('Studio'),
    )
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/settings/household/locations',
      ),
    )
  })

  it('user who presses Back with no change leaves at once', async () => {
    // Given the page of "Office", unchanged
    const office = await createLocation('Office')
    const router = renderAt(`/settings/household/locations/${office.id}`)
    await nameField()

    // When the user presses Back
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Back to locations' }))

    // Then they are on the Locations list, with no dialog
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/settings/household/locations',
      ),
    )
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('user who opens the page of an unknown location lands on the locations list', async () => {
    // When the user opens a location page with an id no location has
    const router = renderAt('/settings/household/locations/no-such-id')

    // Then they are on the locations list
    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(
        /^\/settings\/household\/locations\/?$/,
      ),
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Locations' }),
    ).toBeInTheDocument()
  })
})

describe('location page — description (local mode)', () => {
  async function descriptionField() {
    return await within(await main()).findByRole(
      'textbox',
      { name: 'Description' },
      APP_LOAD_WAIT,
    )
  }

  it('user can save a description with the top bar Save', async () => {
    // Given a location with no description
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await descriptionField()
    expect(field).toHaveValue('')

    // When the user writes one and presses Save
    const user = userEvent.setup()
    await user.type(field, 'Second floor, room 204')
    await user.click(await saveButton())

    // Then the location stores it, the name stays, and Save is off again
    await waitFor(async () =>
      expect((await db.locations.get(office.id))?.description).toBe(
        'Second floor, room 204',
      ),
    )
    expect((await db.locations.get(office.id))?.name).toBe('Office')
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
    expect(await descriptionField()).toHaveValue('Second floor, room 204')
  })

  it('user can save a description with Ctrl+Enter in the field', async () => {
    // Given a location with no description
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await descriptionField()

    // When the user writes one and presses Ctrl+Enter
    const user = userEvent.setup()
    await user.type(field, 'Second floor')
    await user.keyboard('{Control>}{Enter}{/Control}')

    // Then the location stores it, with no new line added
    await waitFor(async () =>
      expect((await db.locations.get(office.id))?.description).toBe(
        'Second floor',
      ),
    )
  })

  it('user who presses Ctrl+Enter while Save is off saves nothing', async () => {
    // Given a description over 1000 characters (Save is off)
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await descriptionField()
    const user = userEvent.setup()
    await user.click(field)
    await user.paste('a'.repeat(1001))
    expect(await saveButton()).toBeDisabled()

    // When they press Ctrl+Enter
    await user.keyboard('{Control>}{Enter}{/Control}')

    // Then nothing is stored
    expect((await db.locations.get(office.id))?.description).toBeUndefined()
  })

  it('user can clear a description', async () => {
    // Given a location with a description
    const office = await createLocation('Office')
    await db.locations.update(office.id, { description: 'Old text' })
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await descriptionField()
    expect(field).toHaveValue('Old text')

    // When the user empties it and saves
    const user = userEvent.setup()
    await user.clear(field)
    await user.click(await saveButton())

    // Then it is gone
    await waitFor(async () =>
      expect((await db.locations.get(office.id))?.description).toBeUndefined(),
    )
  })

  it('user cannot save a description over 1000 characters', async () => {
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const field = await descriptionField()

    const user = userEvent.setup()
    await user.click(field)
    await user.paste('a'.repeat(1001))

    expect(
      screen.getByText('At most 1000 characters. Please shorten it to save.'),
    ).toBeInTheDocument()
    expect(await saveButton()).toBeDisabled()
  })

  it('user who presses Back with an unsaved description is asked first', async () => {
    // Given the page of "Office", with the description changed and not saved
    const office = await createLocation('Office')
    const router = renderAt(`/settings/household/locations/${office.id}`)
    const user = userEvent.setup()
    await user.type(await descriptionField(), 'Room 204')

    // When the user presses Back
    await user.click(screen.getByRole('button', { name: 'Back to locations' }))

    // Then the unsaved-changes dialog asks, and the page stays
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Unsaved changes')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(
      `/settings/household/locations/${office.id}`,
    )
  })
})

// Owner review round 4 of #729: Delete moved from the Settings › Locations
// rows to the location's Info tab.
describe('location page — delete (local mode)', () => {
  it('user can delete a location from its Info tab and returns to the Locations list', async () => {
    // Given a second location, Office, on its own page
    const office = await createLocation('Office')
    const router = renderAt(`/settings/household/locations/${office.id}`)
    await nameField()

    // When the user presses Delete and confirms
    const user = userEvent.setup()
    await user.click(
      within(await main()).getByRole('button', { name: 'Delete Office' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Office will be removed.')
    await user.click(within(dialog).getByRole('button', { name: /delete/i }))

    // Then the location is gone and the Locations list shows
    await waitFor(async () =>
      expect(await db.locations.get(office.id)).toBeUndefined(),
    )
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/settings/household/locations',
      ),
    )
  })

  it('user deleting a location with sub-locations moves them up by default', async () => {
    // Given House › Go bag › Power and Go bag › First aid
    const house = await createLocation('House')
    const bag = await createLocation('Go bag', { parentId: house.id })
    const power = await createLocation('Power', { parentId: bag.id })
    const aid = await createLocation('First aid', { parentId: bag.id })
    renderAt(`/settings/household/locations/${bag.id}`)
    await nameField()

    // When the user presses Delete
    const user = userEvent.setup()
    await user.click(
      within(await main()).getByRole('button', { name: 'Delete Go bag' }),
    )
    const dialog = await screen.findByRole('alertdialog')

    // Then the confirm lists the sub-locations, with "Move them up to
    // House" chosen
    expect(dialog).toHaveTextContent('Sub-locations inside Go bag:')
    expect(within(dialog).getByText('Power')).toBeInTheDocument()
    expect(within(dialog).getByText('First aid')).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Move them up to House' }),
    ).toHaveAttribute('aria-pressed', 'true')

    // When the user confirms
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    // Then Go bag is gone and Power and First aid are inside House
    await waitFor(async () =>
      expect(await db.locations.get(bag.id)).toBeUndefined(),
    )
    expect((await db.locations.get(power.id))?.parentId).toBe(house.id)
    expect((await db.locations.get(aid.id))?.parentId).toBe(house.id)
  })

  it('user can delete a location together with its sub-locations', async () => {
    // Given House › Go bag › Power
    const house = await createLocation('House')
    const bag = await createLocation('Go bag', { parentId: house.id })
    const power = await createLocation('Power', { parentId: bag.id })
    renderAt(`/settings/household/locations/${bag.id}`)
    await nameField()

    // When the user picks "Delete them too" and confirms
    const user = userEvent.setup()
    await user.click(
      within(await main()).getByRole('button', { name: 'Delete Go bag' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete them too' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    // Then Go bag and Power are gone, and House stays
    await waitFor(async () =>
      expect(await db.locations.get(bag.id)).toBeUndefined(),
    )
    expect(await db.locations.get(power.id)).toBeUndefined()
    expect(await db.locations.get(house.id)).toBeDefined()
  })

  it('user who cancels "Delete them too" sees "Move them up" again next time', async () => {
    const house = await createLocation('House')
    await createLocation('Go bag', { parentId: house.id })
    renderAt(`/settings/household/locations/${house.id}`)
    await nameField()
    const user = userEvent.setup()
    const open = async () => {
      await user.click(
        within(await main()).getByRole('button', { name: 'Delete House' }),
      )
      return screen.findByRole('alertdialog')
    }
    // A top location: its sub-locations move to the top level
    let dialog = await open()
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete them too' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())

    dialog = await open()
    expect(
      within(dialog).getByRole('button', {
        name: 'Move them up to the top level',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('user sees no Delete on the default location', async () => {
    // Given the My Home page
    renderAt(`/settings/household/locations/${DEFAULT_LOCATION_ID}`)
    await nameField()

    // Then it has no Delete: the default location cannot be deleted
    expect(
      within(await main()).queryByRole('button', { name: 'Delete My Home' }),
    ).toBeNull()
  })
})

describe('location page — Parent location (local mode, sub-locations PR W1b)', () => {
  const parentField = async () =>
    within(await main()).findByRole('combobox', { name: 'Parent location' })

  async function pickParent(
    user: ReturnType<typeof userEvent.setup>,
    name: RegExp,
  ) {
    await user.click(await parentField())
    await user.click(await screen.findByRole('option', { name }))
  }

  it('user sees the parent of the location in its Info form', async () => {
    const house = await createLocation('House')
    const bag = await createLocation('Go bag', { parentId: house.id })
    renderAt(`/settings/household/locations/${bag.id}`)
    await nameField()
    expect(await parentField()).toHaveTextContent('House')
  })

  it('user can move a location into another one with the parent field and Save', async () => {
    // Given House › Go bag, and Car
    const house = await createLocation('House')
    const bag = await createLocation('Go bag', { parentId: house.id })
    const car = await createLocation('Car')
    renderAt(`/settings/household/locations/${bag.id}`)
    await nameField()

    // When the user picks Car as the parent: nothing moves before Save
    const user = userEvent.setup()
    await pickParent(user, /^Car/)
    expect((await db.locations.get(bag.id))?.parentId).toBe(house.id)

    // And presses Save
    await user.click(await saveButton())

    // Then Go bag is inside Car, with no confirm, and Save is off again
    await waitFor(async () =>
      expect((await db.locations.get(bag.id))?.parentId).toBe(car.id),
    )
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
    expect(await parentField()).toHaveTextContent('Car')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('user can rename and move a location in one Save', async () => {
    const house = await createLocation('House')
    const bag = await createLocation('Go bag', { parentId: house.id })
    const car = await createLocation('Car')
    renderAt(`/settings/household/locations/${bag.id}`)
    const user = userEvent.setup()
    const name = await nameField()
    await user.clear(name)
    await user.type(name, 'Grab bag')
    await pickParent(user, /^Car/)
    await user.click(await saveButton())
    await waitFor(async () => {
      const row = await db.locations.get(bag.id)
      expect(row?.name).toBe('Grab bag')
      expect(row?.parentId).toBe(car.id)
    })
  })

  it('user can move a sub-location to the top level', async () => {
    const house = await createLocation('House')
    const bag = await createLocation('Go bag', { parentId: house.id })
    renderAt(`/settings/household/locations/${bag.id}`)
    await nameField()
    const user = userEvent.setup()
    await pickParent(user, /^None/)
    await user.click(await saveButton())
    await waitFor(async () =>
      expect((await db.locations.get(bag.id))?.parentId ?? null).toBeNull(),
    )
  })

  it('user sees the parent field turned off on "My Home", with why', async () => {
    renderAt(`/settings/household/locations/${DEFAULT_LOCATION_ID}`)
    await nameField()
    const field = await parentField()
    expect(field).toBeDisabled()
    expect(field).toHaveAccessibleDescription(
      'My Home always stays a top location.',
    )
  })
})

// The warning switches (sub-locations plan PR W3, task W3.3; design 4.7).
describe('location page — warnings (local mode)', () => {
  it('user can turn on warnings and set the days with the top bar Save', async () => {
    // Given a location with every switch off (the default, N9)
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const notChecked = await within(await main()).findByRole(
      'switch',
      { name: 'Not checked for a while' },
      APP_LOAD_WAIT,
    )
    expect(notChecked).not.toBeChecked()

    // When the user turns on "Not checked" and "Low stock", sets 30 days
    // and presses Save
    const user = userEvent.setup()
    await user.click(notChecked)
    await user.click(screen.getByRole('switch', { name: 'Low stock' }))
    const days = screen.getByRole('textbox', { name: 'Days without a check' })
    await user.clear(days)
    await user.type(days, '30')
    await user.click(await saveButton())

    // Then the location stores them, and Save is off again
    await waitFor(async () =>
      expect(await db.locations.get(office.id)).toMatchObject({
        warnExpiring: false,
        warnNotChecked: true,
        notCheckedDays: 30,
        warnLowStock: true,
        name: 'Office',
      }),
    )
    await waitFor(async () => expect(await saveButton()).toBeDisabled())
    expect(screen.getByRole('switch', { name: 'Low stock' })).toBeChecked()
  })

  it('user cannot save days out of range, and sees why', async () => {
    const office = await createLocation('Office')
    renderAt(`/settings/household/locations/${office.id}`)
    const user = userEvent.setup()
    await user.click(
      await within(await main()).findByRole(
        'switch',
        { name: 'Not checked for a while' },
        APP_LOAD_WAIT,
      ),
    )
    const days = screen.getByRole('textbox', { name: 'Days without a check' })
    await user.clear(days)
    await user.type(days, '400')

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a whole number from 1 to 365.',
    )
    expect(await saveButton()).toBeDisabled()
  })
})

// The warning button and panel of the top bar (PR W3, owner review of #763;
// design guide *Patterns › Warning panel*).
describe('location page — warning panel (local mode)', () => {
  async function seedMilkNotChecked(locationId: string) {
    await createItem(
      {
        name: 'Milk',
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 2,
        unpackedQuantity: 0,
        consumeAmount: 1,
        tagIds: [],
        vendorIds: [],
      },
      locationId,
    )
    await db.itemStocks.toCollection().modify((row) => {
      delete row.lastCheckedAt
    })
  }

  it('user can open the warning panel from the top bar and close it with Escape', async () => {
    // Given Office with "Not checked" on, holding Milk, never checked
    const office = await createLocation('Office')
    await db.locations.update(office.id, { warnNotChecked: true })
    await seedMilkNotChecked(office.id)
    renderAt(`/settings/household/locations/${office.id}`)

    // When the user presses the warning button, named with the counts
    const user = userEvent.setup()
    const button = await screen.findByRole(
      'button',
      { name: 'Needs attention: 1 not checked' },
      APP_LOAD_WAIT,
    )
    // A closed panel: the button is not inverted (round 8)
    expect(button).not.toHaveClass('bg-importance-neutral-background')
    await user.click(button)

    // Then the warning panel lists Milk under "Not checked", as a link
    const panel = await screen.findByRole('region', {
      name: 'Warnings for Office',
    })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    // An open panel inverts the button: inverted means "active" (round 8)
    expect(button).toHaveClass('bg-importance-neutral-background')
    expect(
      within(panel).getByRole('heading', { name: 'Needs attention at Office' }),
    ).toBeInTheDocument()
    expect(
      await within(panel).findByRole('link', { name: 'Milk' }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/items\//))

    // When the user presses Escape, the panel closes and focus goes back
    await user.keyboard('{Escape}')
    expect(
      screen.queryByRole('region', { name: 'Warnings for Office' }),
    ).toBeNull()
    expect(button).toHaveFocus()
    expect(button).not.toHaveClass('bg-importance-neutral-background')
  })

  it('user sees no warning button on a location with nothing to warn about', async () => {
    // Given Office with "Not checked" off, holding Milk, never checked
    const office = await createLocation('Office')
    await seedMilkNotChecked(office.id)
    renderAt(`/settings/household/locations/${office.id}`)

    // Then the page loads with no warning button
    await within(await main()).findByRole(
      'textbox',
      { name: 'Name' },
      APP_LOAD_WAIT,
    )
    expect(
      screen.queryByRole('button', { name: /^Needs attention/ }),
    ).toBeNull()
  })
})
