import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { elementAt } from '@/test/narrow'
import { ItemForm, type ItemFormValues } from '.'

// Catalog names task P.2 / P.3: the item template list under the name.
// A household member never gets it. Two guards keep it away: the Info page
// passes `templateSuggestions={canEditCatalog}`, and the form turns the list
// off when it is read only. Each guard has its own test here, so deleting
// either one turns a test red.
const nameCombobox = () => screen.queryByRole('combobox', { name: /^name$/i })

describe('ItemForm template list guards', () => {
  it('shows the template list for a form that offers templates', () => {
    // A positive control: without it, the two tests below could pass
    // because the list never shows at all
    render(<ItemForm onSubmit={vi.fn()} templateSuggestions />)
    expect(nameCombobox()).not.toBeNull()
  })

  it('shows no template list when the page does not offer templates', () => {
    // Given an editable form, but the page passes templateSuggestions={false}
    render(<ItemForm onSubmit={vi.fn()} templateSuggestions={false} />)

    // Then the name is a plain text field
    expect(nameCombobox()).toBeNull()
    expect(screen.getByRole('textbox', { name: /^name$/i })).toBeInTheDocument()
  })

  it('shows no template list on a read-only form, even when offered', () => {
    // Given a read-only form (a household member) that is still passed
    // templateSuggestions
    render(<ItemForm onSubmit={vi.fn()} readOnly templateSuggestions />)

    // Then the name is a plain text field
    expect(nameCombobox()).toBeNull()
    expect(screen.getByRole('textbox', { name: /^name$/i })).toBeInTheDocument()
  })
})

// Catalog names task P.3: a pick opens the apply dialog. Apply writes the
// chosen values into the form as unsaved changes; Save sends them. Cancel
// changes nothing.
async function pickMilk(initialValues: Partial<ItemFormValues> = {}) {
  const onSubmit = vi.fn<(values: ItemFormValues) => void>()
  const onDirtyChange = vi.fn()
  render(
    <ItemForm
      onSubmit={onSubmit}
      onDirtyChange={onDirtyChange}
      templateSuggestions
      initialValues={{ names: { en: 'Dairy' }, ...initialValues }}
    />,
  )
  const user = userEvent.setup()
  const name = screen.getByRole('combobox', { name: /^name$/i })
  await user.clear(name)
  await user.type(name, 'milk')
  await user.click(await screen.findByRole('option', { name: 'Milk · 牛奶' }))
  await screen.findByRole('dialog', { name: 'Use template: Milk · 牛奶' })
  return { user, onSubmit, onDirtyChange, name }
}

describe('ItemForm apply dialog', () => {
  it('user can apply a template as unsaved changes, and save them', async () => {
    const { user, onSubmit, name } = await pickMilk()

    // When the person applies the defaults
    await user.click(screen.getByRole('button', { name: 'Apply' }))

    // Then the form shows them, and Save sends them
    expect(name).toHaveValue('milk')
    expect(screen.getByLabelText(/^package unit$/i)).toHaveValue('bottle')
    expect(screen.getByLabelText(/amount per consume/i)).toHaveValue(250)
    await user.click(screen.getByRole('button', { name: /save/i }))
    const values = elementAt(onSubmit.mock.calls, 0)[0]
    expect(values).toMatchObject({
      names: { en: 'milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
    })
  })

  it('Cancel changes nothing', async () => {
    const { user, onSubmit } = await pickMilk()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      screen.queryByRole('dialog', { name: /use template/i }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /save/i }))
    const values = elementAt(onSubmit.mock.calls, 0)[0]
    expect(values).toMatchObject({
      names: { en: 'milk' },
      packageUnitNames: {},
      consumeAmount: 1,
      targetUnit: 'package',
    })
  })

  it('an item that already has other units keeps them unless checked', async () => {
    const { user, onSubmit } = await pickMilk({
      packageUnitNames: { en: 'carton' },
      consumeAmount: 2,
    })
    // Both rows start unchecked: the item has its own values
    expect(screen.getByRole('checkbox', { name: 'Units' })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(onSubmit.mock.calls, 0)[0]).toMatchObject({
      names: { en: 'milk', tw: '牛奶' },
      packageUnitNames: { en: 'carton' },
      consumeAmount: 2,
      targetUnit: 'package',
    })
  })

  it('a non-consumable item is offered no consume amount', async () => {
    await pickMilk({ consumable: false })
    expect(screen.getByRole('checkbox', { name: 'Units' })).toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', { name: 'Amount per Consume' }),
    ).toBeNull()
  })

  it.each([
    'Apply',
    'Cancel',
  ])('focus goes back to the name after %s', async (button) => {
    const { user, name } = await pickMilk()
    await user.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(name).toHaveFocus())
  })
})
