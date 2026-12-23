import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, createTag, createTagType } from '@/db/operations'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import { forgetTemplateForTests, loadTemplate } from '@/lib/templateLoader'
import {
  asHouseholdManager,
  asHouseholdMember,
  resetRole,
} from '@/test/rolePermissions'
import { NewItemDialog } from './NewItemDialog'

// Add Item draws one dropdown menu per tag type (design B14). The button's
// name is "<type>: <chosen tags>", a new type or tag reads "<name> (new)",
// and each tag is a checkbox item in the menu. A menu is modal: close it
// (Escape) before reaching the rest of the dialog by role.
const tagMenu = (name: string) => screen.findByRole('button', { name })
async function openTagMenu(
  user: ReturnType<typeof userEvent.setup>,
  type: string,
) {
  await user.click(
    await screen.findByRole('button', {
      name: (name) => name.startsWith(`${type}: `),
    }),
  )
  return screen.findByRole('menu')
}
const tagItem = (name: string) =>
  screen.findByRole('menuitemcheckbox', { name })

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

// Lets a test make the tag list fail (design T24), or hold both tag lists at
// what they were before the dialog made a tag: a list that has not refetched
// yet, the way a cloud list can be (design T16), or keep both lists loading
const tagsGate = { fail: false, stale: false, loading: false }
vi.mock('@/hooks/useTags', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/useTags')>()
  return {
    ...real,
    useTags: () => {
      // The real hook always runs, so the hook order never changes
      const live = real.useTags()
      if (tagsGate.fail) {
        return { ...live, data: undefined, isLoading: false, isError: true }
      }
      if (tagsGate.loading) {
        return { ...live, data: undefined, isLoading: true, isError: false }
      }
      return tagsGate.stale
        ? { ...live, data: [], isLoading: false, isError: false }
        : live
    },
    useTagTypes: () => {
      const live = real.useTagTypes()
      if (tagsGate.loading) {
        return { ...live, data: undefined, isLoading: true, isError: false }
      }
      return tagsGate.stale
        ? { ...live, data: [], isLoading: false, isError: false }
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

// The last dialog's query client, so a test can refetch the tag lists
let renderedQueryClient: QueryClient | undefined

function renderDialog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  renderedQueryClient = queryClient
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
  tagsGate.stale = false
  tagsGate.loading = false
  vi.restoreAllMocks()
})

afterEach(() => {
  resetRole()
})

const templateGroup = () =>
  screen.queryByRole('group', { name: 'Suggested names' })

describe('item templates in the pantry Add dialog (P.2)', () => {
  // The template loads on demand (catalog templates plan PR T1a). The test
  // setup loads it before every file, which hides a dialog that never asks
  // for it: this test starts with nothing loaded. (E2E caught it first:
  // catalog-names.spec.ts, "user can apply a template to a new item".)
  it('user sees item templates once the template has loaded', async () => {
    forgetTemplateForTests()
    try {
      // Given nothing of the template is loaded yet
      asHouseholdManager()
      renderDialog()
      const user = userEvent.setup()
      const box = await screen.findByRole('combobox', { name: /^name$/i })

      // When the person types the TW name
      await user.type(box, '牛奶')

      // Then the template row comes once the dialog has loaded the template
      expect(
        await screen.findByRole('option', { name: 'Milk · 牛奶' }),
      ).toBeInTheDocument()
    } finally {
      await loadTemplate()
    }
  })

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

  it('user picks Brown Rice, and Create adds its template nutrients with it', async () => {
    // Given the template's Brown Rice, with fibre and protein per 100 g
    await db.itemNutrients.clear()
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'brown ri',
    )
    await user.click(screen.getByRole('option', { name: 'Brown Rice · 糙米' }))

    // When the user creates the item
    await user.click(
      screen.getByRole('button', { name: 'Create "Brown Rice"' }),
    )

    // Then the item has the template nutrients, as a whole
    await vi.waitFor(async () => expect(await db.itemNutrients.count()).toBe(2))
    const [item] = await db.items.toArray()
    const rows = await db.itemNutrients.toArray()
    expect(
      rows.map((r) => [r.itemId, r.nutrientRef, r.level, r.amount]).sort(),
    ).toEqual([
      [item?.id, 'b:dietary-fibre', 'contains', 3.6],
      [item?.id, 'b:protein', 'contains', 7.54],
    ])
  })

  it('a typed name with no pick adds no nutrient', async () => {
    await db.itemNutrients.clear()
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'Brown Rice',
    )
    await user.click(
      screen.getByRole('button', { name: 'Create "Brown Rice"' }),
    )
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    expect(await db.itemNutrients.count()).toBe(0)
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

  it('a second pick empties the units the new template does not have', async () => {
    // T28: Milk sets mL and 936; Tofu has a box only, so both go empty
    const { user, box } = await pickMilk()
    expect(measurementUnit()).toHaveValue('mL')
    await user.clear(box)
    await user.type(box, 'tofu')
    await user.click(screen.getByRole('option', { name: 'Tofu · 豆腐' }))

    expect(packageUnit()).toHaveValue('box')
    // Disabled now (Track in measurement is off), so read it by its label
    expect(screen.getByLabelText(/^measurement unit$/i)).toHaveValue('')
    expect(screen.getByLabelText(/^amount per package/i)).toHaveValue(null)
    // The old values were create defaults (empty), so no line (T3)
    expect(screen.queryByText(/^Was: /)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Create "Tofu"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.packageUnitNames).toEqual({ en: 'box', tw: '盒' })
    expect(item?.amountPerPackage).toBeUndefined()
    expect(Object.keys(item?.measurementUnitNames ?? {})).toHaveLength(0)
  })

  it('a non-consumable item gets the names and the package unit only', async () => {
    // T9: with Consumable off, a pick does not set the hidden measurement
    // fields, so they are still empty when Consumable is turned on again
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.click(screen.getByRole('switch', { name: 'Consumable' }))
    await user.type(box, 'mil')
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))
    // Present first: the name and the package unit are set
    expect(box).toHaveValue('Milk')
    expect(packageUnit()).toHaveValue('bottle')

    await user.click(screen.getByRole('switch', { name: 'Consumable' }))
    expect(screen.getByLabelText(/^measurement unit$/i)).toHaveValue('')
    expect(screen.getByLabelText(/^amount per package/i)).toHaveValue(null)
    expect(screen.getByLabelText(/^amount per consume/i)).toHaveValue(1)
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).not.toBeChecked()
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
    const frozen = await createTag({
      name: '冷凍',
      names: { tw: '冷凍' },
      typeId: type.id,
    })
    const { user } = await pickMilk()

    // Then 冷藏 is on and 冷凍 is not (T19)
    expect(await tagMenu('保存方式: 冷藏')).toBeInTheDocument()
    await openTagMenu(user, '保存方式')
    expect(await tagItem('冷藏')).toHaveAttribute('aria-checked', 'true')
    expect(await tagItem('冷凍')).toHaveAttribute('aria-checked', 'false')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    // (The template's Drinks tag is new, so Create makes it too: task F.10)
    expect(item?.tagIds).toContain(fridge.id)
    expect(item?.tagIds).not.toContain(frozen.id)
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

  it('Create waits while the tags load, so the template tags are not left out', async () => {
    // Given the household has the template's tag, and the tag lists are
    // still loading when the person picks Milk
    const type = await createTagType({
      name: '保存方式',
      names: { tw: '保存方式' },
    })
    const cold = await createTag({
      name: '冷藏',
      names: { tw: '冷藏' },
      typeId: type.id,
    })
    tagsGate.loading = true
    const { user, box } = await pickMilk()

    // Then Create is off, and a line says why; the button names the line
    const note = await screen.findByText(
      'Loading the tags. You can create the item when they are loaded.',
    )
    const create = screen.getByRole('button', { name: 'Create "Milk"' })
    expect(create).toBeDisabled()
    expect(create.getAttribute('aria-describedby')).toBe(note.id)
    // And the Create row of the list does not create the item either (a
    // create would be written within a few ticks)
    await user.click(screen.getByRole('option', { name: 'Create "Milk"' }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    expect(await db.items.count()).toBe(0)
    expect(box).toHaveValue('Milk')

    // When the lists load
    tagsGate.loading = false
    await act(async () => {
      await renderedQueryClient?.invalidateQueries()
    })

    // Then Create works, and the item gets the template tags: the stored
    // one, and Drinks, made as a "new" tag
    await vi.waitFor(() => expect(create).toBeEnabled())
    expect(
      screen.queryByText(
        'Loading the tags. You can create the item when they are loaded.',
      ),
    ).toBeNull()
    await user.click(create)
    // The save writes the item and a new tag; under heavy machine load it
    // takes longer than the 1 s default (failed once with "expected +0 to
    // be 1" in a pre-push run, passed alone)
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1), {
      timeout: 5_000,
    })
    const [item] = await db.items.toArray()
    const drinks = (await db.tags.toArray()).find((t) => t.name === 'Drinks')
    expect([...(item?.tagIds ?? [])].sort()).toEqual(
      [cold.id, drinks?.id].sort(),
    )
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
    expect(screen.queryByRole('button', { name: /^保存方式/ })).toBeNull()
    // The other fields still fill, and Create still works with no tag
    expect(packageUnit()).toHaveValue('bottle')
    await user.click(screen.getByRole('button', { name: 'Create "Milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toEqual([])
  })
})

// Template fill form task F.10 (design B3, B4, B9, B10, T16, T17, T19, T20,
// T25): template tags the household lacks show as "new" badges, a note
// names what Create adds, and Create makes them before the item.
describe('template tags the household does not have (F.10)', () => {
  async function pickMilk() {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'mil')
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))
    return { user, box }
  }
  const NOTE = 'When you press Create, these are added to the household too:'
  const createMilk = () => screen.getByRole('button', { name: 'Create "Milk"' })
  const tagByEn = async (en: string) =>
    (await db.tags.toArray()).find((tag) => tag.names?.en === en)

  it('user sees a missing template tag as a selected new badge under its type', async () => {
    // Given the household has the template's type 保存方式, with 冷凍 only
    const type = await createTagType({
      name: '保存方式',
      names: { tw: '保存方式' },
    })
    await createTag({ name: '冷凍', names: { tw: '冷凍' }, typeId: type.id })
    const { user } = await pickMilk()

    // Then Refrigerated is a chosen "new" tag in the 保存方式 menu
    expect(await tagMenu('保存方式: Refrigerated (new)')).toBeInTheDocument()
    await openTagMenu(user, '保存方式')
    expect(await tagItem('Refrigerated new')).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(await tagItem('冷凍')).toHaveAttribute('aria-checked', 'false')
    await user.keyboard('{Escape}')
    // And no new 保存方式 row is made for it
    expect(
      screen.queryByRole('button', { name: /^Preservation \(new\)/ }),
    ).toBeNull()
  })

  it('a missing tag type shows as a new row', async () => {
    // Given a household with no tags and no tag types
    const { user } = await pickMilk()
    expect(
      await tagMenu('Preservation (new): Refrigerated (new)'),
    ).toBeInTheDocument()
    expect(await tagMenu('Category (new): Drinks (new)')).toBeInTheDocument()
    await openTagMenu(user, 'Category (new)')
    expect(await tagItem('Drinks new')).toHaveAttribute('aria-checked', 'true')
  })

  it('a parent no template listed shows as a new tag, off', async () => {
    const { user } = await pickMilk()
    // Drinks needs its parent Food & Dining (T20)
    await openTagMenu(user, 'Category (new)')
    expect(await tagItem('Food & Dining new')).toHaveAttribute(
      'aria-checked',
      'false',
    )
  })

  it('the note names the tags, parent tags and tag types Create adds', async () => {
    const { user } = await pickMilk()
    const note = (await screen.findByText(NOTE)).closest('p') as HTMLElement
    expect(note).toHaveTextContent('Tags: Refrigerated, Drinks')
    expect(note).toHaveTextContent('Parent tag: Food & Dining')
    expect(note).toHaveTextContent('Tag types: Preservation, Category')
    // Every new tag in a menu names the note
    await openTagMenu(user, 'Category (new)')
    expect(await tagItem('Drinks new')).toHaveAttribute(
      'aria-describedby',
      note.id,
    )
    expect(await tagItem('Food & Dining new')).toHaveAttribute(
      'aria-describedby',
      note.id,
    )
  })

  it('turning a new tag off removes it from the note and it is not created', async () => {
    const { user } = await pickMilk()
    await openTagMenu(user, 'Category (new)')
    await user.click(await tagItem('Drinks new'))
    await user.keyboard('{Escape}')
    const note = (await screen.findByText(NOTE)).closest('p') as HTMLElement
    expect(note).toHaveTextContent('Tag: Refrigerated')
    expect(note).not.toHaveTextContent('Drinks')
    expect(note).not.toHaveTextContent('Food & Dining')
    expect(note).toHaveTextContent('Tag type: Preservation')
    expect(note).not.toHaveTextContent('Category')

    await user.click(createMilk())
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    expect((await db.tags.toArray()).map((tag) => tag.names?.en)).toEqual([
      'Refrigerated',
    ])
    expect(await db.tagTypes.count()).toBe(1)
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toEqual([(await tagByEn('Refrigerated'))?.id])
  })

  it('user can create missing template tags with the item', async () => {
    // Given a household with no tags and no tag types
    const { user } = await pickMilk()
    await tagMenu('Category (new): Drinks (new)')
    await user.click(createMilk())

    // Then the types, the parent and the tags exist, with both names
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const types = await db.tagTypes.toArray()
    const category = types.find((type) => type.names?.en === 'Category')
    expect(types).toHaveLength(2)
    expect(await tagByEn('Drinks')).toMatchObject({
      names: { en: 'Drinks', tw: '飲料' },
      typeId: category?.id,
      parentId: (await tagByEn('Food & Dining'))?.id,
    })
    expect(await db.tags.count()).toBe(3)
    // And the item gets the two chosen tags, not the parent
    const [item] = await db.items.toArray()
    expect([...(item?.tagIds ?? [])].sort()).toEqual(
      [
        (await tagByEn('Refrigerated'))?.id,
        (await tagByEn('Drinks'))?.id,
      ].sort(),
    )
  })

  it('a second pick keeps the first template tags on', async () => {
    const { user, box } = await pickMilk()
    // The person turns Drinks off, then picks another template
    await openTagMenu(user, 'Category (new)')
    await user.click(await tagItem('Drinks new'))
    await user.keyboard('{Escape}')
    await user.clear(box)
    await user.type(box, 'chicken br')
    await user.click(
      screen.getByRole('option', { name: 'Chicken Breast · 雞胸肉' }),
    )

    // The second template's tag turns on; the first template's tags stay,
    // on or off as the person left them (T19, B10)
    // (Chicken Breast adds Meat under Category, so Drinks is the only one
    // there that is off)
    expect(
      await tagMenu('Preservation (new): Refrigerated (new), Frozen (new)'),
    ).toBeInTheDocument()
    await openTagMenu(user, 'Category (new)')
    expect(await tagItem('Meat new')).toHaveAttribute('aria-checked', 'true')
    expect(await tagItem('Drinks new')).toHaveAttribute('aria-checked', 'false')
  })

  it('a tag create failure stops before the item and keeps the values', async () => {
    // Given the first tag write fails
    vi.spyOn(db.tags, 'add').mockRejectedValueOnce(new Error('disk full'))
    const { user, box } = await pickMilk()
    await tagMenu('Category (new): Drinks (new)')
    await user.click(createMilk())

    // Then the dialog says so, and no item is created (T16, B9)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Some tags could not be created, so the item was not created. Press Create to try again.',
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await db.items.count()).toBe(0)
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    // And every value is still there
    expect(box).toHaveValue('Milk')
    expect(
      screen.getByRole('combobox', { name: /^package unit$/i }),
    ).toHaveValue('bottle')
    // (The tag types were made before the failure, so Category may no
    // longer be new: the type is matched either way)
    expect(
      await screen.findByRole('button', {
        name: /^Category( \(new\))?: Drinks \(new\)$/,
      }),
    ).toBeInTheDocument()
    expect(createMilk()).toBeEnabled()
  })

  it('Create again creates only what is still missing, then the item', async () => {
    // Given tag lists that do not refetch (like a cloud list before its
    // refetch lands), and a second tag write that fails
    tagsGate.stale = true
    const realAdd = db.tags.add.bind(db.tags)
    let tagWrites = 0
    vi.spyOn(db.tags, 'add').mockImplementation(((
      ...args: Parameters<typeof realAdd>
    ) => {
      tagWrites++
      if (tagWrites === 2) return Promise.reject(new Error('disk full'))
      return realAdd(...args)
    }) as typeof realAdd)
    const { user } = await pickMilk()
    await tagMenu('Category (new): Drinks (new)')

    // When the first Create fails half way
    await user.click(createMilk())
    await screen.findByRole('alert')
    expect(await db.tagTypes.count()).toBe(2)
    expect(await db.tags.count()).toBe(1)

    // And the person presses Create again
    await user.click(createMilk())

    // Then nothing made before is made again, and the item is created
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    expect(await db.tagTypes.count()).toBe(2)
    expect(await db.tags.count()).toBe(3)
    const [item] = await db.items.toArray()
    expect([...(item?.tagIds ?? [])].sort()).toEqual(
      [
        (await tagByEn('Refrigerated'))?.id,
        (await tagByEn('Drinks'))?.id,
      ].sort(),
    )
  })

  it('two presses create each tag once', async () => {
    // Lists that do not refetch, so only the guard stops a second run
    tagsGate.stale = true
    await pickMilk()
    await tagMenu('Category (new): Drinks (new)')
    const create = createMilk()

    // Two presses before React renders again (T17)
    await act(async () => {
      create.click()
      create.click()
    })

    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await db.items.count()).toBe(1)
    expect(await db.tags.count()).toBe(3)
    expect(await db.tagTypes.count()).toBe(2)
  })

  it('a tag the household gets after the pick is used, not created', async () => {
    const { user } = await pickMilk()
    expect(
      await tagMenu('Preservation (new): Refrigerated (new)'),
    ).toBeInTheDocument()

    // When the household gets 冷藏 (under 保存方式) after the pick, and the
    // tag lists refetch
    const type = await createTagType({
      name: '保存方式',
      names: { tw: '保存方式' },
    })
    const fridge = await createTag({
      name: '冷藏',
      names: { tw: '冷藏' },
      typeId: type.id,
    })
    await act(async () => {
      await renderedQueryClient?.invalidateQueries()
    })

    // Then the menu shows the household's tag, still on (T25)
    expect(await tagMenu('保存方式: 冷藏')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Refrigerated \(new\)/ }),
    ).toBeNull()

    // And Create does not make it again
    await user.click(createMilk())
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const tags = await db.tags.toArray()
    expect(tags.filter((tag) => tag.names?.tw === '冷藏')).toHaveLength(1)
    expect(tags).toHaveLength(3)
    expect(await db.tagTypes.count()).toBe(2)
    const [item] = await db.items.toArray()
    expect(item?.tagIds).toContain(fridge.id)
  })

  it('a household member sees no tag menus', async () => {
    asHouseholdMember()
    renderDialog()
    const user = userEvent.setup()
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      'milk',
    )
    expect(
      await screen.findByText(
        'Only a household owner or manager can create a new item.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(NOTE)).toBeNull()
    expect(screen.queryByRole('button', { name: /\(new\)/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: /^Tags/ })).toBeNull()
  })
})
