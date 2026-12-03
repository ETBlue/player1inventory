import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, createTag, createTagType } from '@/db/operations'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import {
  asHouseholdManager,
  asHouseholdMember,
  resetRole,
} from '@/test/rolePermissions'
import { NewItemDialog } from './NewItemDialog'

// Catalog names task P.2: item templates in the pantry Add dialog. The name
// field already has its own list (the items that match, then Create), so the
// templates join that list in a "Suggested names" group after the Create
// row. There is no second popover, so the template rows and the package
// unit list are never two popovers open at once.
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

// Lets a test make the tag list fail (design T24)
const tagsGate = { fail: false }
vi.mock('@/hooks/useTags', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/useTags')>()
  return {
    ...real,
    useTags: () => {
      // The real hook always runs, so the hook order never changes
      const live = real.useTags()
      return tagsGate.fail
        ? { ...live, data: undefined, isLoading: false, isError: true }
        : live
    },
  }
})

const navigate = vi.fn()
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => navigate }
})

const onOpenChange = vi.fn()

function renderDialog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>
        <NewItemDialog open={true} onOpenChange={onOpenChange} />
      </ActiveLocationProvider>
    </QueryClientProvider>,
  )
}

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  navigate.mockClear()
  onOpenChange.mockClear()
  tagsGate.fail = false
})

afterEach(() => {
  resetRole()
})

const templateGroup = () =>
  screen.queryByRole('group', { name: 'Suggested names' })

describe('item templates in the pantry Add dialog (P.2)', () => {
  it('household manager sees item templates after the Create row', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })

    // When the person types the TW name in an EN app
    await user.type(box, '牛奶')

    // Then the Create row is first, and the template follows in its group
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options[0]).toBe('Create "牛奶"')
    const group = templateGroup()
    expect(group).not.toBeNull()
    expect(
      within(group as HTMLElement).getByRole('option', {
        name: 'Milk · 牛奶',
      }),
    ).toBeInTheDocument()
  })

  it('a pick fills the form and does not create the item', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    // A prefix, so "the typed text" and "the template name" differ
    await user.type(box, 'mil')

    // When the person picks the template, with the mouse
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))

    // Then the name is the template's, no dialog opens, nothing is created
    expect(box).toHaveValue('Milk')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await db.items.count()).toBe(0)
    expect(navigate).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)

    // And with the keyboard: arrow to the template row and press Enter
    await user.clear(box)
    await user.type(box, 'mil')
    await user.keyboard('{ArrowDown}')
    expect(box).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: 'Milk · 牛奶' }).id,
    )
    await user.keyboard('{Enter}')
    expect(box).toHaveValue('Milk')
    expect(await db.items.count()).toBe(0)
  })

  it('Enter on the Create row still creates the typed name', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'milk')
    expect(templateGroup()).not.toBeNull()

    // The Create row is highlighted first
    await user.keyboard('{Enter}')

    await vi.waitFor(async () => {
      const names = (await db.items.toArray()).map((i) => i.names)
      expect(names).toEqual([{ en: 'milk' }])
    })
  })

  it('leaves out a template whose name an item already has', async () => {
    // Given the household already has 牛奶, stocked only elsewhere
    await createItem({ name: '牛奶', tagIds: [] }, 'another-location')
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })

    // When the person types "milk" (no item is named exactly "milk")
    await user.type(box, 'milk')

    // Then Create shows, but the Milk template does not: the household's
    // 牛奶 holds one of its names
    expect(
      await screen.findByRole('option', { name: 'Create "milk"' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Milk · 牛奶' })).toBeNull()
  })

  it('the highlighted row stays the same row when the list changes', async () => {
    // Given two items that match "m", and one of them also matches "mi"
    await createItem({ name: 'Mango', tagIds: [] }, 'another-location')
    await createItem({ name: 'Milk tea', tagIds: [] }, 'another-location')
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'm')
    await screen.findByRole('option', { name: 'Mango' })

    // When the person arrows to the Create row
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(box).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: 'Create "m"' }).id,
    )

    // And types one more letter: one fewer item matches, so the Create
    // row moves up one place and a template row takes its old place
    await user.type(box, 'i')

    // Then the Create row is still the highlighted one
    expect(box).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: 'Create "mi"' }).id,
    )

    // And Enter creates the typed name; no apply dialog opens
    await user.keyboard('{Enter}')
    await vi.waitFor(async () => {
      const names = (await db.items.toArray()).map((i) => i.names)
      expect(names).toContainEqual({ en: 'mi' })
    })
    expect(screen.queryByRole('dialog', { name: /template/i })).toBeNull()
  })

  it('household member sees no item templates', async () => {
    asHouseholdMember()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, '牛奶')
    // Present first: the member is told why there is no Create
    expect(
      await screen.findByText(
        'Only a household owner or manager can create a new item.',
      ),
    ).toBeInTheDocument()
    expect(templateGroup()).toBeNull()
    expect(screen.queryByText('Milk · 牛奶')).toBeNull()
  })

  it('the name list and the unit list sit in the dialog, not on top of it', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(name, 'milk')
    const unit = screen.getByRole('combobox', { name: /package unit/i })

    // When the person types a unit
    await user.type(unit, 'bot')

    // Then both lists are inside the dialog, and nothing is a popover that
    // could cover the dialog's own buttons
    const unitList = await screen.findByRole('listbox', {
      name: 'Suggested units',
    })
    const dialog = screen.getByRole('dialog')
    expect(dialog).toContainElement(unitList)
    expect(dialog).toContainElement(templateGroup())
    expect(
      document.querySelectorAll('[data-radix-popper-content-wrapper]'),
    ).toHaveLength(0)

    // And the keys go to the unit list: Enter picks the unit, not a template
    await user.keyboard('{ArrowDown}{Enter}')
    expect(unit).toHaveValue('bottle')
    expect(name).toHaveValue('milk')
    expect(await db.items.count()).toBe(0)
  })
})

// Template fill form task F.9 (design B5, B6, T2, T3, T6, T9, T19, T23, T24):
// a pick fills every field of Add Item. No apply dialog.
describe('a template pick fills Add Item (F.9)', () => {
  async function pickMilk(typed = 'mil') {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, typed)
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))
    return { user, box }
  }
  const packageUnit = () =>
    screen.getByRole('combobox', { name: /^package unit$/i })
  const measurementUnit = () =>
    screen.getByRole('combobox', { name: /^measurement unit$/i })

  it('user picks Milk and every field fills', async () => {
    const { box } = await pickMilk()

    // The name in both languages: the fold opens with 牛奶 (B6, T12)
    expect(box).toHaveValue('Milk')
    const fold = screen.getByRole('textbox', {
      name: 'Name (Traditional Chinese)',
    })
    expect(fold).toHaveValue('牛奶')
    expect(fold.closest('details')).toHaveAttribute('open')
    // The units, the amounts and the switches
    expect(packageUnit()).toHaveValue('bottle')
    expect(measurementUnit()).toHaveValue('mL')
    expect(screen.getByLabelText(/^amount per package/i)).toHaveValue(936)
    expect(screen.getByLabelText(/^amount per consume/i)).toHaveValue(250)
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Consumable' })).toBeChecked()
  })

  it('the Create sends every filled value', async () => {
    const { user } = await pickMilk()
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item).toMatchObject({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
      consumable: true,
    })
  })

  it('no "Was" line under the name', async () => {
    // The person typed "mil": a search, not a value (T2)
    const { box } = await pickMilk()
    expect(document.getElementById(`${box.id}-was`)).toBeNull()
    expect(screen.queryByText('Was: mil')).toBeNull()
  })

  it('no "Was" line for a create default', async () => {
    // The consume amount held 1 pack, a create default (T3)
    await pickMilk()
    expect(screen.queryByText(/^Was: /)).toBeNull()
  })

  it('a typed package unit shows "Was: bag"', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'mil')
    // The person types a unit first
    await user.type(packageUnit(), 'bag')
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))

    // The template's unit replaces it, and the old one shows under it
    expect(packageUnit()).toHaveValue('bottle')
    expect(screen.getByText('Was: bag')).toBeInTheDocument()
    // Only that field had a value of its own
    expect(screen.getAllByText(/^Was: /)).toHaveLength(1)
  })

  it('a later pick sets every field again', async () => {
    const { user, box } = await pickMilk()
    // The person changes a field, then picks another template (B5)
    await user.clear(screen.getByLabelText(/^amount per package/i))
    await user.type(screen.getByLabelText(/^amount per package/i), '500')
    await user.clear(box)
    await user.type(box, 'chicken br')
    await user.click(
      screen.getByRole('option', { name: 'Chicken Breast · 雞胸肉' }),
    )

    expect(box).toHaveValue('Chicken Breast')
    expect(packageUnit()).toHaveValue('pack')
    expect(measurementUnit()).toHaveValue('g')
    expect(screen.getByLabelText(/^amount per package/i)).toHaveValue(300)
    expect(screen.getByLabelText(/^amount per consume/i)).toHaveValue(150)
  })

  it('the template turns on a tag the household has', async () => {
    // Given the household has the template's 冷藏 tag (under 保存方式), and
    // one more tag the template does not name
    const type = await createTagType({
      name: '保存方式',
      names: { tw: '保存方式' },
    })
    const fridge = await createTag({
      name: '冷藏',
      names: { tw: '冷藏' },
      typeId: type.id,
    })
    await createTag({ name: '冷凍', names: { tw: '冷凍' }, typeId: type.id })
    const { user } = await pickMilk()

    // Then 冷藏 is on and 冷凍 is not (T19)
    expect(await screen.findByRole('button', { name: '冷藏' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: '冷凍' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toEqual([fridge.id])
  })

  it('editing the name after a pick keeps the other name', async () => {
    const { user, box } = await pickMilk()
    // The fold is open and shows 牛奶, so the person can see it (T23)
    await user.clear(box)
    await user.type(box, 'Oat milk')
    await user.click(screen.getByRole('button', { name: 'Create "Oat milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.names).toEqual({ en: 'Oat milk', tw: '牛奶' })
  })

  it('picking an existing item ignores the sections', async () => {
    // Given Bread exists, stocked only at another location
    const bread = await createItem({ name: 'Bread', tagIds: [] }, 'elsewhere')
    const { user, box } = await pickMilk()

    // When the person searches again and picks Bread (copy-on-add)
    await user.clear(box)
    await user.type(box, 'Brea')
    await user.click(await screen.findByRole('option', { name: 'Bread' }))

    // Then no item is created, and Bread keeps its own settings
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(await db.items.count()).toBe(1)
    const [stored] = await db.items.toArray()
    expect(stored?.id).toBe(bread.id)
    expect(stored?.packageUnitNames ?? {}).toEqual({})
  })

  it('the tags fail to load: the note shows and no tag turns on', async () => {
    // Given the household has the template's tag, but the tag list fails
    const type = await createTagType({
      name: '保存方式',
      names: { tw: '保存方式' },
    })
    await createTag({ name: '冷藏', names: { tw: '冷藏' }, typeId: type.id })
    tagsGate.fail = true
    const { user } = await pickMilk()

    // Then the Tags section says so, and offers no tag (T24)
    expect(
      await screen.findByText(
        'The tags could not be loaded, so none are offered.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '冷藏' })).toBeNull()
    // The other fields still fill, and Create still works with no tag
    expect(packageUnit()).toHaveValue('bottle')
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toEqual([])
  })
})
