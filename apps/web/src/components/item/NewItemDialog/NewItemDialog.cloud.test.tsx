import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
} from '@/hooks/useActiveLocation'
import { forbiddenError } from '@/test/cloudServerStub'
import { callArgs } from '@/test/narrow'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import { NewItemDialog } from './NewItemDialog'

// The dialog is MODE-AGNOSTIC since PR 2 Task 9b. It used to be create-only in
// cloud on two premises that Tasks 7 and 8 falsified: cloud items now carry a
// `stockId` (the `PantryData` join sets one) and `useAddItemToLocation` sends
// `addItemToLocation` in cloud rather than writing Dexie. These tests pin the
// add-existing path in cloud, and the fixture is deliberately TWO locations
// with the target item stocked only at the OTHER one — with a single location
// "stocked here" and "exists at all" are the same set and every assertion below
// would hold against a dialog that ignored locations entirely.

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => mockNavigate }
})

const KITCHEN = 'loc-kitchen'
const GARAGE = 'loc-garage'

const mockNavigate = vi.fn()
const mockCreateItem = vi.fn()
const mockAddItemToLocation = vi.fn()

const LOCATIONS = [
  {
    __typename: 'Location' as const,
    id: KITCHEN,
    name: 'Kitchen',
    order: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    __typename: 'Location' as const,
    id: GARAGE,
    name: 'Garage',
    order: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

const ITEMS = [
  {
    id: 'item-milk',
    name: 'Milk',
    tagIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'item-flour',
    name: 'Flour',
    tagIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

function stockRow(id: string, itemId: string, locationId: string) {
  return {
    __typename: 'ItemStock' as const,
    id,
    itemId,
    locationId,
    targetQuantity: 3,
    refillThreshold: 1,
    packedQuantity: 2,
    unpackedQuantity: 0,
    dueDate: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

// Milk is stocked in the Kitchen; Flour ONLY in the Garage. The stub honours
// the query's `locationId` variable rather than returning one fixed list, so a
// component reading the wrong location gets the wrong answer instead of the
// right one by coincidence.
const STOCKS_BY_LOCATION: Record<string, ReturnType<typeof stockRow>[]> = {
  [KITCHEN]: [stockRow('stock-milk-kitchen', 'item-milk', KITCHEN)],
  [GARAGE]: [stockRow('stock-flour-garage', 'item-flour', GARAGE)],
}

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    // `useItems` reads the catalog from `GetItems` in a household with no
    // location (households H5, review of task F.7). This factory replaces
    // setup.ts's, so it must stub that hook too: the real one needs an
    // ApolloProvider even when skipped.
    useGetItemsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
      networkStatus: 7,
      refetch: () => Promise.resolve(),
    }),
    // This per-file factory REPLACES the one in `src/test/setup.ts` rather than
    // layering on it, so every Apollo hook the dialog's tree mounts has to be
    // stubbed here or the real hook runs and demands a provider.
    // The reference reads of the template nutrients (owner change
    // 2026-12-17): the built-in limits stand in while they load
    useNutrientsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useGetLocationsQuery: () => ({
      data: { locations: LOCATIONS },
      loading: false,
      error: undefined,
    }),
    // The household role (`usePermissions`). A manager may create items;
    // since H5 task F.5 a member gets no Create path in this dialog.
    useGetHouseholdQuery: () => ({
      data: {
        household: {
          __typename: 'Household',
          id: 'household-1',
          name: 'Home',
          role: 'manager',
          hasOwner: true,
          maxLocationDepth: 4,
          pendingTransfer: null,
        },
      },
      loading: false,
      error: undefined,
    }),
    useCreateLocationMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useUpdateLocationMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useDeleteLocationMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useReorderLocationsMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // `ActiveLocationProvider` calls this on every render (Rules of Hooks).
    useBootstrapCartsMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // Households H7b task M.4: the switcher's sort and the visit.
    useMyLocationSortQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationSortMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    useMarkLocationVisitedMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      {},
    ],
    // The total view's choice (sub-locations PR W2), read by `useItems`.
    useLocationViewPreferencesQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationViewPreferenceMutation: () => [vi.fn(), {}],
    usePantryDataQuery: ({
      variables,
    }: {
      variables: { locationId: string }
    }) => ({
      data: {
        items: ITEMS,
        itemStocks: STOCKS_BY_LOCATION[variables.locationId] ?? [],
      },
      loading: false,
      error: undefined,
      networkStatus: 7,
      refetch: vi.fn(),
    }),
    useCreateItemMutation: () => [mockCreateItem, { loading: false }],
    // The Add Item Tags section reads the tag lists, and Create can make
    // template tags (template fill form tasks F.9 and F.10)
    useGetTagsQuery: () => ({
      data: { tags: [] },
      loading: false,
      error: undefined,
    }),
    useGetTagTypesQuery: () => ({
      data: { tagTypes: [] },
      loading: false,
      error: undefined,
    }),
    useCreateTagMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      { loading: false },
    ],
    useCreateTagTypeMutation: () => [
      vi.fn().mockResolvedValue({ data: undefined }),
      { loading: false },
    ],
    useAddItemToLocationMutation: () => [mockAddItemToLocation, {}],
    // `useCreateItem` mounts this unconditionally since Task 9 — a hook cannot
    // sit behind the mode branch — so it needs a stub here too.
    useUpsertItemStockMutation: () => [
      vi.fn().mockResolvedValue({ data: { upsertItemStock: null } }),
      {},
    ],
  }
})

function renderDialog(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>{ui}</ActiveLocationProvider>
    </QueryClientProvider>,
  )
}

describe('NewItemDialog — cloud mode', () => {
  beforeEach(async () => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), KITCHEN)
    await db.items.clear()
    await db.itemStocks.clear()
    mockNavigate.mockClear()
    // `mockReset`, not `mockClear`: a test below makes it reject, and that
    // must not reach the next test.
    mockCreateItem.mockReset()
    mockAddItemToLocation.mockReset()
    mockAddItemToLocation.mockResolvedValue({
      data: {
        addItemToLocation: stockRow(
          'stock-flour-kitchen',
          'item-flour',
          KITCHEN,
        ),
      },
    })
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
    vi.clearAllMocks()
  })

  it('user can stock an existing cloud item in the active location from the dialog', async () => {
    // Given the Kitchen is active and Flour is stocked only in the Garage
    const user = userEvent.setup()
    const onSuccess = vi.fn()
    renderDialog(
      <NewItemDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    // When the user searches for it and clicks the option
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Flour',
    )
    const option = await screen.findByRole('option', { name: /flour/i })
    expect(option).toHaveAttribute('aria-disabled', 'false')
    await user.click(option)

    // Then `addItemToLocation` stocked it in the ACTIVE location — the Kitchen,
    // not the Garage it was already in
    await waitFor(() =>
      expect(mockAddItemToLocation).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: { itemId: 'item-flour', locationId: KITCHEN },
        }),
      ),
    )

    // And the caller gets the freshly copied stock row merged over the item,
    // carrying the NEW row's id and location rather than the pre-add join's
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(callArgs(onSuccess.mock, 0)[0]).toMatchObject({
      id: 'item-flour',
      stockId: 'stock-flour-kitchen',
      locationId: KITCHEN,
      packedQuantity: 2,
      targetQuantity: 3,
    })
  })

  it('user cannot select a cloud item already stocked in the active location', async () => {
    // Given Milk IS stocked in the active Kitchen
    const user = userEvent.setup()
    const onSuccess = vi.fn()
    renderDialog(
      <NewItemDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    // When the user searches for it and clicks the option
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Milk',
    )
    const option = await screen.findByRole('option', { name: /milk/i })
    await user.click(option)

    // Then it renders disabled and nothing is written — this is the assertion
    // the Flour case above could not make, and vice versa
    expect(option).toHaveAttribute('aria-disabled', 'true')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mockAddItemToLocation).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('user typing the name of an item already stocked here is told where it is', async () => {
    // Given Milk is stocked in the active Kitchen, so no option is selectable
    // and Create is suppressed — a dead end without the inline feedback
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types that exact name
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Milk',
    )

    // Then the same location-naming sentence local mode shows appears in cloud,
    // now that cloud has locations of its own
    expect(
      await screen.findByText('Milk is already in Kitchen.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: /create/i }),
    ).not.toBeInTheDocument()
  })

  it('user typing the name of an item stocked elsewhere gets no dead end', async () => {
    // Given Flour exists in the catalog but is not stocked in the Kitchen
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types that exact name
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Flour',
    )

    // Then Create stays suppressed (duplicate names remain impossible) but the
    // option itself is selectable, so there is nothing to explain
    expect(
      screen.queryByRole('option', { name: /create/i }),
    ).not.toBeInTheDocument()
    expect(
      await screen.findByRole('option', { name: /flour/i }),
    ).toHaveAttribute('aria-disabled', 'false')
    expect(screen.queryByText(/is already in/i)).not.toBeInTheDocument()
  })

  it('user typing a new name in cloud mode still gets the Create path', async () => {
    // Given a cloud catalog that does not contain "Sparkling Water"
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types a name with no exact match
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Sparkling Water',
    )

    // Then Create is offered
    expect(
      await screen.findByRole('option', { name: /create .*sparkling water/i }),
    ).toBeInTheDocument()
  })

  it('user in an EN app creates 牛奶 and the server gets it as the EN name', async () => {
    // Given an EN app. A Han name: guessed from the text it would be TW, so
    // only the app language can make it EN (catalog names, plan task F.2).
    mockCreateItem.mockRejectedValue(forbiddenError())
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types 牛奶 and a package unit, and presses Create
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      '牛奶',
    )
    await user.type(screen.getByLabelText(/^package unit$/i), '瓶')
    await user.click(await screen.findByRole('button', { name: /create/i }))

    // Then the create sends both maps under `en`
    await waitFor(() => expect(mockCreateItem).toHaveBeenCalledTimes(1))
    const [{ variables }] = callArgs(mockCreateItem.mock, 0) as [
      { variables: { input: Record<string, unknown> } },
    ]
    expect(variables.input.names).toEqual([{ lang: 'en', value: '牛奶' }])
    expect(variables.input.packageUnitNames).toEqual([
      { lang: 'en', value: '瓶' },
    ])
  })

  it('user picks a suggested package unit and the create sends both languages', async () => {
    // Given an EN app (catalog names, plan task F.3)
    mockCreateItem.mockRejectedValue(forbiddenError())
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types a new name, then "bott" as the package unit, and
    // picks "bottle · 瓶" from the unit list
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Juice',
    )
    await user.type(
      screen.getByRole('combobox', { name: /^package unit$/i }),
      'bott',
    )
    await user.click(screen.getByRole('option', { name: 'bottle · 瓶' }))
    await user.click(await screen.findByRole('button', { name: /create/i }))

    // Then the create sends the unit in BOTH languages
    await waitFor(() => expect(mockCreateItem).toHaveBeenCalledTimes(1))
    const [{ variables }] = callArgs(mockCreateItem.mock, 0) as [
      { variables: { input: Record<string, unknown> } },
    ]
    expect(variables.input.packageUnitNames).toEqual([
      { lang: 'en', value: 'bottle' },
      { lang: 'tw', value: '瓶' },
    ])
  })

  it('user picks a unit, then types another, and the create keeps the other language', async () => {
    // Given an EN app. Since template fill form task F.9 the field is the
    // Info tab's, with an "Other languages" fold (design T26), so the person
    // can see the TW unit. Typing edits the EN unit only, like on the Info
    // tab. (Before, the field had no fold and typing dropped the TW unit.)
    mockCreateItem.mockRejectedValue(forbiddenError())
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Juice',
    )
    const unit = screen.getByRole('combobox', { name: /^package unit$/i })

    // When the user picks "bottle · 瓶", then clears it and types "tin"
    await user.type(unit, 'bott')
    await user.click(screen.getByRole('option', { name: 'bottle · 瓶' }))
    await user.clear(unit)
    await user.type(unit, 'tin')
    // The fold shows the TW unit the create will keep
    expect(
      screen.getByRole('textbox', {
        name: /package unit \(traditional chinese\)/i,
      }),
    ).toHaveValue('瓶')
    await user.click(await screen.findByRole('button', { name: /create/i }))

    // Then the create sends "tin" and the TW unit the fold shows
    await waitFor(() => expect(mockCreateItem).toHaveBeenCalledTimes(1))
    const [{ variables }] = callArgs(mockCreateItem.mock, 0) as [
      { variables: { input: Record<string, unknown> } },
    ]
    expect(variables.input.packageUnitNames).toEqual([
      { lang: 'en', value: 'tin' },
      { lang: 'tw', value: '瓶' },
    ])
  })

  it('user presses Escape on the open unit list and the dialog stays open', async () => {
    // Given the unit list open in the Add dialog
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderDialog(<NewItemDialog open={true} onOpenChange={onOpenChange} />)
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Juice',
    )
    await user.type(
      screen.getByRole('combobox', { name: /^package unit$/i }),
      'piece',
    )
    expect(
      screen.getByRole('listbox', { name: 'Suggested units' }),
    ).toBeInTheDocument()

    // When the user presses Escape once
    await user.keyboard('{Escape}')

    // Then only the list closes
    expect(
      screen.queryByRole('listbox', { name: 'Suggested units' }),
    ).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()

    // When the user presses Escape again, the dialog closes
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('user typing with an IME does not create the item on the IME Enter', async () => {
    // Given a new name typed, so Create is the highlighted option
    mockCreateItem.mockRejectedValue(forbiddenError())
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(name, '果汁')
    await screen.findByRole('option', { name: /create/i })

    // When Enter comes while the IME composes (isComposing, or keyCode 229)
    fireEvent.keyDown(name, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(name, { key: 'Enter', keyCode: 229 })

    // Then nothing is created
    expect(mockCreateItem).not.toHaveBeenCalled()

    // And a plain Enter after the composition creates it (a control)
    fireEvent.keyDown(name, { key: 'Enter' })
    await waitFor(() => expect(mockCreateItem).toHaveBeenCalledTimes(1))
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md),
  // in cloud: the server refuses, so the generated mutation rejects the way
  // Apollo does, and the cloud branch of `useCreateItem` /
  // `useAddItemToLocation` passes the error on to the dialog.
  describe('when the server refuses the save', () => {
    let rejections: ReturnType<typeof watchUnhandledRejections>
    beforeEach(() => {
      rejections = watchUnhandledRejections()
    })
    afterEach(() => {
      rejections.stop()
    })

    it('user sees a message when the server refuses a new item, and can try again', async () => {
      // Given the server refuses the create
      mockCreateItem.mockRejectedValue(forbiddenError())
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      renderDialog(<NewItemDialog open={true} onOpenChange={onOpenChange} />)

      // When the user types a new name and presses Create
      await user.type(
        await screen.findByRole('combobox', { name: /name/i }),
        'Sparkling Water',
      )
      await user.click(await screen.findByRole('button', { name: /create/i }))

      // Then the request was sent, and the dialog says it was not created
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not create Sparkling Water. Please try again.',
      )
      expect(mockCreateItem).toHaveBeenCalledTimes(1)
      // And it stays open with the name kept and Create enabled again
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(screen.getByRole('combobox', { name: /name/i })).toHaveValue(
        'Sparkling Water',
      )
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /create/i })).toBeEnabled(),
      )
      await rejections.settle()
      expect(rejections.list).toEqual([])
    })

    it('user sees a message when the server refuses to add an existing item here', async () => {
      // Given Flour is stocked only in the Garage, and the server refuses
      // to stock it in the Kitchen
      mockAddItemToLocation.mockReset()
      mockAddItemToLocation.mockRejectedValue(forbiddenError())
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      const onSuccess = vi.fn()
      renderDialog(
        <NewItemDialog
          open={true}
          onOpenChange={onOpenChange}
          onSuccess={onSuccess}
        />,
      )

      // When the user picks Flour
      await user.type(
        await screen.findByRole('combobox', { name: /name/i }),
        'Flour',
      )
      await user.click(await screen.findByRole('option', { name: /flour/i }))

      // Then the request was sent, and the dialog says it was not added
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /could not add flour to kitchen/i,
      )
      expect(mockAddItemToLocation).toHaveBeenCalledTimes(1)
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(onSuccess).not.toHaveBeenCalled()
      expect(screen.getByRole('combobox', { name: /name/i })).toHaveValue(
        'Flour',
      )
      await rejections.settle()
      expect(rejections.list).toEqual([])
    })
  })
})
