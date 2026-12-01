import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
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

  it('a pick does not change the name and does not create the item', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'milk')

    // When the person picks the template, with the mouse
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))

    // Then the name is what was typed, nothing was created, and the apply
    // dialog asks (task P.3)
    expect(box).toHaveValue('milk')
    expect(
      await screen.findByRole('dialog', { name: 'Use template: Milk · 牛奶' }),
    ).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await db.items.count()).toBe(0)
    expect(navigate).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: /use template/i }),
      ).toBeNull(),
    )

    // And with the keyboard: the template row is the second option (the
    // mouse left the highlight on it, so go up to Create and back down)
    box.focus()
    await user.keyboard('{ArrowUp}{ArrowDown}')
    expect(box).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: 'Milk · 牛奶' }).id,
    )
    await user.keyboard('{Enter}')
    expect(
      await screen.findByRole('dialog', { name: 'Use template: Milk · 牛奶' }),
    ).toBeInTheDocument()
    expect(box).toHaveValue('milk')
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

  it('the name list and the unit list are never two popovers', async () => {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const name = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(name, 'milk')
    const unit = screen.getByRole('combobox', { name: /package unit/i })

    // When the person types a unit
    await user.type(unit, 'bot')

    // Then the unit list is the only popover. The name list is part of the
    // dialog, not a popover
    const unitList = await screen.findByRole('listbox', {
      name: 'Suggested units',
    })
    expect(
      document.querySelectorAll('[data-radix-popper-content-wrapper]'),
    ).toHaveLength(1)
    expect(
      unitList.closest('[data-radix-popper-content-wrapper]'),
    ).not.toBeNull()
    expect(
      templateGroup()?.closest('[data-radix-popper-content-wrapper]'),
    ).toBeNull()

    // And the keys go to the unit list: Enter picks the unit, not a template
    await user.keyboard('{ArrowDown}{Enter}')
    expect(unit).toHaveValue('bottle')
    expect(name).toHaveValue('milk')
    expect(await db.items.count()).toBe(0)
  })
})

describe('the apply dialog in the pantry Add dialog (P.3)', () => {
  async function pickMilk() {
    asHouseholdManager()
    renderDialog()
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: /^name$/i })
    await user.type(box, 'milk')
    await user.click(screen.getByRole('option', { name: 'Milk · 牛奶' }))
    await screen.findByRole('dialog', { name: 'Use template: Milk · 牛奶' })
    return { user, box }
  }

  it('user can apply a template to a new item', async () => {
    // Given the household has the template's 冷藏 tag (under 保存方式), but
    // not its Drinks tag
    const type = await createTagType({
      name: '保存方式',
      names: { tw: '保存方式' },
    })
    const fridge = await createTag({
      name: '冷藏',
      names: { tw: '冷藏' },
      typeId: type.id,
    })
    const { user, box } = await pickMilk()

    // The Drinks tag is listed but cannot be applied yet (task P.4)
    expect(
      screen.getByText('Drinks (not in this household yet)'),
    ).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Refrigerated' })).toBeChecked()

    // When the person applies the defaults and creates the item
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(box).toHaveValue('milk')
    expect(screen.getByRole('combobox', { name: /package unit/i })).toHaveValue(
      'bottle',
    )
    // The values the dialog has no field for are listed
    expect(
      screen.getByText(
        'From the template: Measurement Unit: mL; Amount per Package: 936; Amount per Consume: 250 mL; Tags: Refrigerated',
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create "milk"' }))

    // Then the item has everything that was applied
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item).toMatchObject({
      names: { en: 'milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
      tagIds: [fridge.id],
    })
  })

  it('an edited name after Apply drops the template other name', async () => {
    const { user, box } = await pickMilk()
    // Apply keeps "milk" and adds 牛奶; then the person types another name
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(box).toHaveValue('milk')
    await user.clear(box)
    await user.type(box, 'Oat milk')
    await user.click(screen.getByRole('button', { name: 'Create "Oat milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    // 牛奶 was the name of milk, not of oat milk
    expect(item?.names).toEqual({ en: 'Oat milk' })
  })

  it('Cancel changes nothing', async () => {
    const { user } = await pickMilk()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText(/^From the template/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Create "milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.names).toEqual({ en: 'milk' })
    expect(item?.consumeAmount).toBe(1)
    expect(item?.targetUnit).toBe('package')
    expect(item?.tagIds).toEqual([])
    expect(item?.packageUnitNames ?? {}).toEqual({})
  })

  it('unchecked rows are not applied', async () => {
    const { user } = await pickMilk()
    await user.click(
      screen.getByRole('checkbox', { name: 'Name (Traditional Chinese)' }),
    )
    await user.click(screen.getByRole('checkbox', { name: 'Units' }))
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.click(screen.getByRole('button', { name: 'Create "milk"' }))
    await vi.waitFor(async () => expect(await db.items.count()).toBe(1))
    const [item] = await db.items.toArray()
    expect(item?.names).toEqual({ en: 'milk' })
    expect(item?.targetUnit).toBe('package')
    expect(item?.consumeAmount).toBe(1)
  })

  it.each([
    'Apply',
    'Cancel',
  ])('focus goes back to the name after %s', async (button) => {
    const { user, box } = await pickMilk()
    await user.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(box).toHaveFocus())
  })
})
