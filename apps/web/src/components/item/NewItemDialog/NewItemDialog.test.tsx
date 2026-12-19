import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  addItemToLocation,
  createItem,
  createTag,
  createTagType,
  getItemStock,
} from '@/db/operations'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import i18n from '@/i18n'
import { watchUnhandledRejections } from '@/test/unhandledRejections'
import type { Item, PantryItem } from '@/types'
import { DEFAULT_LOCATION_ID } from '@/types'
import { NewItemDialog } from './NewItemDialog'

// Lets one test hold the location query unresolved, to pin the loading guard on
// the inline exact-match feedback.
const locationsGate = { hang: false }
vi.mock('@/db/operations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...actual,
    getLocations: vi.fn(() =>
      locationsGate.hang ? new Promise<never>(() => {}) : actual.getLocations(),
    ),
  }
})

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => mockNavigate }
})

const mockNavigate = vi.fn()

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

describe('NewItemDialog', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    locationsGate.hang = false
    mockNavigate.mockClear()
  })

  it('renders a search combobox when open', async () => {
    // Given the dialog is open
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // Then the dialog and its combobox are visible
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(
      await screen.findByRole('combobox', { name: /name/i }),
    ).toBeInTheDocument()
  })

  it('user can create a new item when the name matches nothing', async () => {
    // Given the dialog is open and no items exist
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types a name with no catalog match and clicks Create
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Milk',
    )
    await user.click(await screen.findByRole('button', { name: /create/i }))

    // Then navigate is called to the new item's detail page
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/items/$id' }),
      )
    })
    // And the item is persisted with stock in the active location
    const items = await db.items.toArray()
    const milk = items.find((i) => i.name === 'Milk')
    expect(milk).toBeDefined()
    // And it is created valid: consumeAmount 1, the create default. Since
    // template fill form task F.9 the dialog sends the value of its Amount
    // per Consume field, which starts at that default (design T15).
    expect(milk?.consumeAmount).toBe(1)
    expect(
      await getItemStock(milk?.id ?? '', DEFAULT_LOCATION_ID),
    ).toBeDefined()
  })

  it('user can select an existing not-yet-stocked item to add it here', async () => {
    // Given a global item that is NOT stocked in the active location
    const created = await createItem(
      { name: 'Butter', tagIds: [] },
      'loc-other',
    )
    await db.itemStocks.where('locationId').equals(DEFAULT_LOCATION_ID).delete()
    const user = userEvent.setup()
    const onSuccess = vi.fn()
    renderDialog(
      <NewItemDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    // When the user searches and selects the existing item
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Butter',
    )
    await user.click(await screen.findByRole('option', { name: /butter/i }))

    // Then it is stocked in the active location via copy-on-add (no navigation)
    await vi.waitFor(async () => {
      expect(await getItemStock(created.id, DEFAULT_LOCATION_ID)).toBeDefined()
    })
    // `onSuccess` fires after the mutation's `await`, which now also awaits
    // `useAddItemToLocation`'s returned invalidation — so it lands strictly
    // after the stock row exists, not in the same tick. Same `waitFor` shape
    // the sibling test below already used.
    await vi.waitFor(() => {
      expect(onSuccess).toHaveBeenCalled()
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('calls onSuccess with the freshly copied stock, not the stale pre-add join', async () => {
    // Given a global item stocked elsewhere with a non-default consumeAmount
    // (not stocked in the active location, so the pre-add join would supply
    // ZERO_STOCK's consumeAmount of 1 instead of the real value)
    const created = await createItem(
      {
        name: 'Honey',
        tagIds: [],
        consumeAmount: 3,
        targetQuantity: 10,
        refillThreshold: 2,
      },
      'loc-other',
    )
    await db.itemStocks.where('locationId').equals(DEFAULT_LOCATION_ID).delete()
    const user = userEvent.setup()
    const onSuccess = vi.fn()
    renderDialog(
      <NewItemDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    // When the user searches and selects the existing item
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Honey',
    )
    await user.click(await screen.findByRole('option', { name: /honey/i }))

    // Then onSuccess receives the real copied consumeAmount (3), not the
    // stale ZERO_STOCK default (1) from the pre-add PantryItem join
    await vi.waitFor(() => {
      expect(onSuccess).toHaveBeenCalled()
    })
    const arg = onSuccess.mock.calls[0]?.[0] as PantryItem
    expect(arg.consumeAmount).toBe(3)
    expect(arg.stockId).toBeDefined()
    expect(arg.stockId).not.toBe('pending')
    const stockRow = await getItemStock(created.id, DEFAULT_LOCATION_ID)
    expect(arg.stockId).toBe(stockRow?.id)
  })

  it('shows an already-stocked item as a disabled option', async () => {
    // Given an item already stocked in the active location
    await createItem({ name: 'Eggs', tagIds: [] }, DEFAULT_LOCATION_ID)
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user searches for it
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Eggs',
    )

    // Then the option is marked disabled (can't be re-added)
    const option = await screen.findByRole('option', { name: /eggs/i })
    expect(option).toHaveAttribute('aria-disabled', 'true')
  })

  it('pressing Enter creates a new item when the only catalog match is disabled (already-stocked)', async () => {
    // Given an item already stocked here that partially matches the query
    // (not an exact match, so the Create option is offered alongside it)
    await createItem({ name: 'Eggsalad', tagIds: [] }, DEFAULT_LOCATION_ID)
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types a partial query matching only the disabled item,
    // then presses Enter without using the mouse to pick the Create option
    const input = await screen.findByRole('combobox', { name: /name/i })
    await user.type(input, 'Eggs')
    await screen.findByRole('option', { name: /eggsalad/i })
    await user.keyboard('{Enter}')

    // Then Enter is not a dead key: it creates the typed name as a new item
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/items/$id' }),
      )
    })
    const items = await db.items.toArray()
    expect(items.find((i) => i.name === 'Eggs')).toBeDefined()
  })

  it('hovering a disabled option does not steal keyboard focus (Enter still creates)', async () => {
    // Given an item already stocked here that partially matches the query
    // (not an exact match, so the Create option is offered alongside it)
    await createItem({ name: 'Eggsalad', tagIds: [] }, DEFAULT_LOCATION_ID)
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types a partial query, hovers the mouse over the
    // disabled (already-stocked) option, then presses Enter without clicking
    const input = await screen.findByRole('combobox', { name: /name/i })
    await user.type(input, 'Eggs')
    const disabledOption = await screen.findByRole('option', {
      name: /eggsalad/i,
    })
    await user.hover(disabledOption)
    await user.keyboard('{Enter}')

    // Then Enter is not a dead key: hovering the disabled option must not
    // move the keyboard highlight there, so Enter still creates the typed
    // name via the selectable Create option
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/items/$id' }),
      )
    })
    const items = await db.items.toArray()
    expect(items.find((i) => i.name === 'Eggs')).toBeDefined()
  })

  it('shows inline feedback when the query exactly matches an item already stocked here (Enter is inert)', async () => {
    // Given an item already stocked in the active location
    await createItem({ name: 'Milk', tagIds: [] }, DEFAULT_LOCATION_ID)
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types the exact name of the already-stocked item
    const input = await screen.findByRole('combobox', { name: /name/i })
    await user.type(input, 'Milk')

    // Then the sole option is disabled and no Create option is offered —
    // the plan's original "skip non-selectable options" remedy provably
    // cannot fix this case (there is no other option to skip to)
    const option = await screen.findByRole('option', { name: /milk/i })
    expect(option).toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.queryByRole('button', { name: /create/i }),
    ).not.toBeInTheDocument()

    // And inline feedback explains why, naming the item and location
    // (user ruling 2026-08-16: inline feedback, not a fix to the option
    // list — see PR D review 3.3 / Important 3)
    expect(
      await screen.findByText('Milk is already in My Home.'),
    ).toBeInTheDocument()

    // And Enter stays inert — no navigation, no mutation
    await user.keyboard('{Enter}')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('does not render a half-formed sentence while the location list loads', async () => {
    // Given an already-stocked item and a location query that has not resolved
    await createItem({ name: 'Milk', tagIds: [] }, DEFAULT_LOCATION_ID)
    locationsGate.hang = true
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the user types the exact name
    const input = await screen.findByRole('combobox', { name: /name/i })
    await user.type(input, 'Milk')

    // Then the option is already known to be stocked here...
    const option = await screen.findByRole('option', { name: /milk/i })
    expect(option).toHaveAttribute('aria-disabled', 'true')

    // ...but the feedback waits for the location name instead of rendering
    // "Milk is already in ." (the sibling dialog in items/$id/stock.tsx guards
    // exactly this)
    expect(screen.queryByText(/is already in/i)).not.toBeInTheDocument()
  })

  it('copy-on-add is a no-op for an already-stocked item (quantities preserved)', async () => {
    // Given an item stocked here with quantities
    const item = await createItem(
      {
        name: 'Rice',
        tagIds: [],
        packedQuantity: 5,
        unpackedQuantity: 2,
      },
      DEFAULT_LOCATION_ID,
    )

    // When addItemToLocation runs again for the same location
    await addItemToLocation(item.id, DEFAULT_LOCATION_ID)

    // Then quantities are untouched
    const stock = await getItemStock(item.id, DEFAULT_LOCATION_ID)
    expect(stock?.packedQuantity).toBe(5)
    expect(stock?.unpackedQuantity).toBe(2)
  })

  it('calls onSuccess with the created item when creating new', async () => {
    // Given the dialog is open with an onSuccess callback
    const user = userEvent.setup()
    const onSuccess = vi.fn()
    renderDialog(
      <NewItemDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    // When the user creates a new item
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Yogurt',
    )
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /create/i,
      }),
    )

    // Then onSuccess fires with the item
    await vi.waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Yogurt' }) as Item,
      )
    })
  })

  it('resets the search field when the dialog closes', async () => {
    // Given the dialog is open with typed content
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderDialog(<NewItemDialog open={true} onOpenChange={onOpenChange} />)

    const input = await screen.findByRole('combobox', { name: /name/i })
    await user.type(input, 'Tea')
    expect(input).toHaveValue('Tea')

    // When the user cancels
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    // Then onOpenChange(false) is requested
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  // A failed save (docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
  // Before the fix both writes had a try/finally with no catch, so the dialog
  // stayed open with no message and the rejection was unhandled.
  describe('when the save fails', () => {
    let rejections: ReturnType<typeof watchUnhandledRejections>
    beforeEach(() => {
      rejections = watchUnhandledRejections()
    })
    afterEach(() => {
      rejections.stop()
      vi.restoreAllMocks()
    })

    it('user sees a message when creating a new item fails, and can try again', async () => {
      // Given the dialog is open and the local database refuses the write
      vi.spyOn(db.items, 'add').mockRejectedValueOnce(new Error('disk full'))
      const user = userEvent.setup()
      const onOpenChange = vi.fn()
      renderDialog(<NewItemDialog open={true} onOpenChange={onOpenChange} />)

      // When the user types a new name and presses Create
      await user.type(
        await screen.findByRole('combobox', { name: /name/i }),
        'Milk',
      )
      await user.click(await screen.findByRole('button', { name: /create/i }))

      // Then the dialog says the item was not created
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not create Milk. Please try again.',
      )
      // And it stays open with the name kept and Create enabled again
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(screen.getByRole('combobox', { name: /name/i })).toHaveValue(
        'Milk',
      )
      expect(screen.getByRole('button', { name: /create/i })).toBeEnabled()
      // And nothing is left unhandled
      await rejections.settle()
      expect(rejections.list).toEqual([])
    })

    it('user sees a message when adding an existing item here fails', async () => {
      // Given an item not stocked here, and a database that refuses the write
      await createItem({ name: 'Butter', tagIds: [] }, 'loc-other')
      await db.itemStocks
        .where('locationId')
        .equals(DEFAULT_LOCATION_ID)
        .delete()
      vi.spyOn(db.itemStocks, 'add').mockRejectedValueOnce(
        new Error('disk full'),
      )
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

      // When the user picks the item
      await user.type(
        await screen.findByRole('combobox', { name: /name/i }),
        'Butter',
      )
      await user.click(await screen.findByRole('option', { name: /butter/i }))

      // Then the dialog says it was not added, and stays open
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /could not add butter to my home/i,
      )
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(onSuccess).not.toHaveBeenCalled()
      expect(screen.getByRole('combobox', { name: /name/i })).toHaveValue(
        'Butter',
      )
      await rejections.settle()
      expect(rejections.list).toEqual([])
    })
  })
})

describe('NewItemDialog - catalog names in the app language (D.3)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    locationsGate.hang = false
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the TW name of an item in the list and in the "already here" note', async () => {
    // Given a TW app and an item with both names, stocked here (mirror EN)
    await i18n.changeLanguage('tw')
    await createItem({
      name: 'Milk',
      names: { en: 'Milk', tw: '牛奶' },
      tagIds: [],
    })
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // When the list opens with no query
    const option = await screen.findByRole('option', { name: /牛奶/ })

    // Then the option shows the TW name, not the mirror
    expect(option).not.toHaveTextContent('Milk')

    // When the user types the item's name exactly, the "already here" note
    // names the item in TW
    await user.type(
      screen.getByRole('combobox', { name: i18n.t('common.nameLabel') }),
      'Milk',
    )
    expect(
      await screen.findByText(/牛奶/, { selector: 'p' }),
    ).toBeInTheDocument()
  })
})

// Catalog names, plan task D.4. Search and the exact match read EVERY name
// of an item. The stored mirror `name` is set to the TW name on purpose, so a
// dialog that still reads the mirror fails, and so does one that reads only
// the shown (TW) name.
describe('NewItemDialog - search and exact match by every name (D.4)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    locationsGate.hang = false
    await i18n.changeLanguage('tw')
    const milk = await createItem({
      name: 'Milk',
      names: { en: 'Milk', tw: '牛奶' },
      tagIds: [],
    })
    const eggs = await createItem({
      name: 'Eggs',
      names: { en: 'Eggs', tw: '雞蛋' },
      tagIds: [],
    })
    await db.items.update(milk.id, { name: '牛奶' })
    await db.items.update(eggs.id, { name: '雞蛋' })
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user in a TW app finds 牛奶 by typing its English name', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await screen.findByRole('option', { name: /雞蛋/ })

    // When the user types the English name
    await user.type(
      screen.getByRole('combobox', { name: i18n.t('common.nameLabel') }),
      'milk',
    )

    // Then 牛奶 is listed, with its TW name only, and 雞蛋 is not
    const option = await screen.findByRole('option', { name: /牛奶/ })
    expect(option).not.toHaveTextContent('Milk')
    expect(
      screen.queryByRole('option', { name: /雞蛋/ }),
    ).not.toBeInTheDocument()
  })

  it('user in a TW app is not offered Create for the English name of an item', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await screen.findByRole('option', { name: /雞蛋/ })

    // When the user types a name no item has, Create is offered (a control:
    // it proves the check below can see the option)
    const box = screen.getByRole('combobox', {
      name: i18n.t('common.nameLabel'),
    })
    await user.type(box, 'Mil')
    expect(
      await screen.findByRole('option', { name: /建立「Mil」/ }),
    ).toBeInTheDocument()

    // When the user types the English name of 牛奶 exactly
    await user.type(box, 'k')

    // Then Create is not offered
    await screen.findByRole('option', { name: /牛奶/ })
    expect(
      screen.queryByRole('option', { name: /建立「Milk」/ }),
    ).not.toBeInTheDocument()
  })
})

describe('NewItemDialog - a full-width name finds the item (search gaps)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    locationsGate.hang = false
    await createItem({ name: 'Milk', names: { en: 'Milk' }, tagIds: [] })
    await createItem({ name: 'Eggs', names: { en: 'Eggs' }, tagIds: [] })
  })

  it('user who types a full-width name with a trailing space is not offered Create', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await screen.findByRole('option', { name: /Eggs/ })
    const box = screen.getByRole('combobox', {
      name: i18n.t('common.nameLabel'),
    })

    // When the user types part of the name, Create is offered (a control:
    // it proves the check below can see the option)
    await user.type(box, 'ｍｉｌ')
    expect(
      await screen.findByRole('option', { name: /Create "ｍｉｌ"/ }),
    ).toBeInTheDocument()

    // When the user types the whole name in full width, with a space
    await user.type(box, 'ｋ ')

    // Then Milk is listed and Create is not offered
    await screen.findByRole('option', { name: /Milk/ })
    expect(
      screen.queryByRole('option', { name: /Create/ }),
    ).not.toBeInTheDocument()
  })
})

describe('NewItemDialog - the list waits while an IME composes (search gaps)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    locationsGate.hang = false
    await createItem({
      name: 'Milk',
      names: { en: 'Milk', tw: '牛奶' },
      tagIds: [],
    })
    await createItem({ name: 'Eggs', names: { en: 'Eggs' }, tagIds: [] })
  })

  // The household row "Milk", not a template row: template rows read
  // "EN · TW", and the template has "Milk (UHT)" and "Black Soy Milk"
  // since plan PR T1b
  const householdMilk = /^Milk(?!.*·)/

  it('user sees the matches stay while an IME composes, and filter on the picked characters', async () => {
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await screen.findByRole('option', { name: /Eggs/ })
    const box = screen.getByRole('combobox', {
      name: i18n.t('common.nameLabel'),
    })

    // When Zhuyin composes ㄋㄧㄡ (no item has it)
    fireEvent.compositionStart(box)
    fireEvent.change(box, { target: { value: 'ㄋㄧㄡ' } })

    // Then the field shows it, and the list does not empty out under it:
    // both items stay, and no Create row for the half-composed text
    expect(box).toHaveValue('ㄋㄧㄡ')
    expect(
      screen.getByRole('option', { name: householdMilk }),
    ).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Eggs/ })).toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: /Create/ }),
    ).not.toBeInTheDocument()

    // When the person picks 牛
    fireEvent.change(box, { target: { value: '牛' } })
    fireEvent.compositionEnd(box)

    // Then the list filters on it: Milk (牛奶) stays, Eggs goes
    await waitFor(() =>
      expect(
        screen.queryByRole('option', { name: /Eggs/ }),
      ).not.toBeInTheDocument(),
    )
    expect(
      screen.getByRole('option', { name: householdMilk }),
    ).toBeInTheDocument()
  })
})

// Template fill form task F.9 (design B2, T14, T15, T21, T27): Add Item has
// three sections, Item info, Stock Settings and Tags. Create sends their
// values, `consumable` too.
describe('NewItemDialog - the Add Item sections (F.9)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    locationsGate.hang = false
    mockNavigate.mockClear()
  })

  const heading = (name: string | RegExp) =>
    screen.queryByRole('heading', { level: 3, name })

  it('user sees Item info, Stock Settings and Tags before typing', async () => {
    // Given a household with one tag type and one tag
    const type = await createTagType({
      name: 'Storage',
      names: { en: 'Storage' },
    })
    await createTag({
      name: 'Fridge',
      names: { en: 'Fridge' },
      typeId: type.id,
    })
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

    // Then the three sections show, with nothing typed yet
    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Item info (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(
      heading('Stock Settings (applies to every location)'),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Tags (applies to every location)',
      }),
    ).toBeInTheDocument()
    // The first heading has no line above it; the later two have one
    // (owner request 2026-12-06)
    expect(heading('Item info (applies to every location)')).not.toHaveClass(
      'border-t',
    )
    expect(heading('Stock Settings (applies to every location)')).toHaveClass(
      'text-left',
      'border-t',
    )
    expect(heading('Tags (applies to every location)')).toHaveClass(
      'text-left',
      'border-t',
    )
    // One menu per tag type, nothing chosen (design B14)
    await user.click(
      await screen.findByRole('button', { name: 'Storage: None' }),
    )
    expect(
      await screen.findByRole('menuitemcheckbox', { name: 'Fridge' }),
    ).toHaveAttribute('aria-checked', 'false')
    await user.keyboard('{Escape}')
    // And the create defaults (T15)
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeChecked()
    expect(
      screen.getByRole('combobox', { name: /^package unit$/i }),
    ).toHaveValue('')
    expect(screen.getByLabelText(/^amount per consume/i)).toHaveValue(1)
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).not.toBeChecked()
  })

  it('user can press Enter in a Stock Settings field to create the item', async () => {
    // Given a typed name and a typed consume amount
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('combobox', { name: /name/i }),
      'Rice',
    )
    const consume = screen.getByLabelText(/^amount per consume/i)
    await user.clear(consume)
    await user.type(consume, '2')

    // When they press Enter in the consume amount field
    await user.keyboard('{Enter}')

    // Then the item is created, the same as Create, with that amount
    await vi.waitFor(async () => {
      const items = await db.items.toArray()
      expect(items).toHaveLength(1)
      expect(items[0]?.consumeAmount).toBe(2)
    })
  })

  it('user who presses Enter in a Stock Settings field with no name creates nothing', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await screen.findByRole('combobox', { name: /name/i })
    await user.click(screen.getByLabelText(/^amount per consume/i))
    await user.keyboard('{Enter}')
    await new Promise((r) => setTimeout(r, 20))
    expect(await db.items.count()).toBe(0)
  })

  it('the Tags section is left out when the household has no tag type', async () => {
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(heading(/^Tags/)).toBeNull()
  })

  it('the sections hide when the name matches an item', async () => {
    // Given Bread exists, stocked only at another location
    await createItem({ name: 'Bread', tagIds: [] }, 'loc-other')
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()

    // When the person types its exact name (no Create then, T14)
    await user.type(box, 'Bread')
    await screen.findByRole('option', { name: 'Bread' })

    // Then the sections are gone
    expect(heading(/^Stock Settings/)).toBeNull()
    expect(heading(/^Item info/)).toBeNull()
  })

  it('user can create a not consumable item', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Cup',
    )

    // When the person turns Consumable off
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))

    // Then the measurement fields hide, like on the Info tab
    expect(
      screen.queryByRole('switch', { name: /track in measurement/i }),
    ).toBeNull()

    // And Create sends `consumable: false`
    await user.click(screen.getByRole('button', { name: 'Create "Cup"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.consumable).toBe(false)
    expect(item?.targetUnit).toBe('package')
  })

  it('a create with no template sends the defaults', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Tea',
    )
    await user.click(screen.getByRole('button', { name: 'Create "Tea"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item).toMatchObject({
      names: { en: 'Tea' },
      consumable: true,
      consumeAmount: 1,
      targetUnit: 'package',
      tagIds: [],
    })
    expect(item?.packageUnitNames ?? {}).toEqual({})
    expect(item?.measurementUnitNames ?? {}).toEqual({})
    expect(item?.amountPerPackage).toBeUndefined()
  })

  it('user can turn an existing tag on and the item gets it', async () => {
    // Given two tags, so a fixture that gives the item every tag fails
    const type = await createTagType({
      name: 'Storage',
      names: { en: 'Storage' },
    })
    const fridge = await createTag({
      name: 'Fridge',
      names: { en: 'Fridge' },
      typeId: type.id,
    })
    await createTag({
      name: 'Freezer',
      names: { en: 'Freezer' },
      typeId: type.id,
    })
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Butter',
    )

    // When the person turns Fridge on in the Storage menu
    await user.click(
      await screen.findByRole('button', { name: 'Storage: None' }),
    )
    const fridgeItem = await screen.findByRole('menuitemcheckbox', {
      name: 'Fridge',
    })
    await user.click(fridgeItem)
    expect(fridgeItem).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('{Escape}')
    expect(
      screen.getByRole('button', { name: 'Storage: Fridge' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create "Butter"' }))

    // Then the item has Fridge only
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toEqual([fridge.id])
  })

  it('the dialog body scrolls and the footer does not', async () => {
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'Tea')
    const dialog = screen.getByRole('dialog')

    // The dialog has a height limit in `%`, not a viewport unit (T21)
    expect(dialog).toHaveClass('flex', 'flex-col', 'max-h-[calc(100%-2rem)]')
    // The body around the fields scrolls
    const body = box.closest('.overflow-y-auto')
    expect(body).not.toBeNull()
    expect(body).toContainElement(
      screen.getByRole('heading', {
        level: 3,
        name: 'Stock Settings (applies to every location)',
      }),
    )
    // And the footer is outside it, so Create stays on screen
    const create = screen.getByRole('button', { name: 'Create "Tea"' })
    expect(body).not.toContainElement(create)
    expect(dialog).toContainElement(create)
  })
})

describe('NewItemDialog - the form lock', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    locationsGate.hang = false
    mockNavigate.mockClear()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('user sees the fields read only while the save waits', async () => {
    // Given a tag type, a typed name, and a create that does not end yet
    await createTagType({ name: 'Storage', names: { en: 'Storage' } })
    const add = vi.spyOn(db.items, 'add').mockImplementationOnce(
      // Dexie's `add` answers its own promise type; a plain one that
      // never settles is enough here
      () => new Promise<string>(() => {}) as ReturnType<typeof db.items.add>,
    )
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderDialog(<NewItemDialog open={true} onOpenChange={onOpenChange} />)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(name, 'Milk')
    await screen.findByRole('button', { name: 'Storage: None' })

    // When the user presses Create
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))

    // Then the fields are read only, the other controls are off, and
    // Create spins
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
    expect(name).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Package Unit')).toHaveAttribute('readonly')
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Storage: None' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    const create = screen.getByRole('button', { name: 'Create "Milk"' })
    expect(create.querySelector('.animate-spin')).not.toBeNull()
    // And typing, a second Enter and Escape do nothing
    await user.type(name, 'X{Enter}')
    expect(name).toHaveValue('Milk')
    expect(add).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user sees every list row disabled while the save waits', async () => {
    // Given an item not stocked here, a name that lists it and the Create
    // row, and a create that does not end yet
    await createItem({ name: 'Milk Tea', tagIds: [] }, 'loc-other')
    await db.itemStocks.where('locationId').equals(DEFAULT_LOCATION_ID).delete()
    vi.spyOn(db.items, 'add').mockImplementationOnce(
      () => new Promise<string>(() => {}) as ReturnType<typeof db.items.add>,
    )
    const user = userEvent.setup()
    renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Milk',
    )
    const milkTea = await screen.findByRole('option', { name: /milk tea/i })
    expect(milkTea).toHaveAttribute('aria-disabled', 'false')

    // When the user presses Create
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))

    // Then every row looks and acts disabled
    const rows = await screen.findAllByRole('option')
    // (the item row, the Create row and any template rows)
    expect(rows).toContain(milkTea)
    expect(rows.length).toBeGreaterThan(1)
    for (const row of rows) {
      expect(row).toHaveAttribute('aria-disabled', 'true')
      expect(row).toHaveClass('cursor-not-allowed')
      expect(row).not.toHaveClass('cursor-pointer')
    }
    // And a hover does not move the highlight
    // (Milk Tea, the first row, holds it)
    expect(milkTea).toHaveAttribute('aria-selected', 'true')
    const createRow = screen.getByRole('option', { name: /create "milk"/i })
    await user.hover(createRow)
    expect(createRow).toHaveAttribute('aria-selected', 'false')
  })

  it('user whose save is refused can fix the text and save again', async () => {
    // Given a typed name, and a create that will be refused
    let refuse: (err: unknown) => void = () => {}
    vi.spyOn(db.items, 'add').mockImplementationOnce(
      () =>
        new Promise<string>((_resolve, reject) => {
          refuse = reject
        }) as ReturnType<typeof db.items.add>,
    )
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderDialog(<NewItemDialog open={true} onOpenChange={onOpenChange} />)
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(name, 'Milk')
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))
    await waitFor(() => expect(name).toHaveAttribute('readonly'))

    // When the create is refused
    await act(async () => {
      refuse(new Error('refused'))
    })

    // Then the dialog says so, and the name is kept and editable again
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not create Milk. Please try again.',
    )
    expect(name).toHaveValue('Milk')
    expect(name).not.toHaveAttribute('readonly')
    // And the user can fix the name and create again
    await user.type(name, 's')
    await user.click(screen.getByRole('button', { name: 'Create "Milks"' }))
    await vi.waitFor(async () =>
      expect((await db.items.toArray()).map((i) => i.name)).toEqual(['Milks']),
    )
    // The dialog closes after the create, a few steps after the write
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})
