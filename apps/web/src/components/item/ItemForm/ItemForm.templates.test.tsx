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

// Template fill form task F.8: a pick fills the form as unsaved changes,
// with no dialog. Under each field the pick changed, "Was: …" names the
// SAVED value (design T1), while it differs from the value now (T4) and is
// not empty (B8). A second pick keeps it (T5). Save (`savedAt`) clears it.
// No tags (T13). A non-consumable item gets the names and the package unit
// only (T9). A pick sets the unit group as a whole (T28).
async function pickTemplate(
  initialValues: Partial<ItemFormValues> = {},
  { text = 'milk', row = 'Milk · 牛奶' } = {},
) {
  const onSubmit = vi.fn<(values: ItemFormValues) => void>()
  const onDirtyChange = vi.fn()
  const view = render(
    <ItemForm
      onSubmit={onSubmit}
      onDirtyChange={onDirtyChange}
      templateSuggestions
      initialValues={{ names: { en: 'Dairy' }, ...initialValues }}
    />,
  )
  const user = userEvent.setup()
  const name = screen.getByRole('combobox', { name: /^name$/i })
  await pickRow(user, name, text, row)
  return { user, onSubmit, onDirtyChange, name, view }
}

async function pickRow(
  user: ReturnType<typeof userEvent.setup>,
  name: HTMLElement,
  text: string,
  row: string,
) {
  await user.clear(name)
  await user.type(name, text)
  await user.click(await screen.findByRole('option', { name: row }))
}

/** The "Was" line of the field with this input id, or `null` */
const wasLine = (id: string) => document.getElementById(`${id}-was`)

describe('ItemForm template fill (F.8)', () => {
  it('user picks Milk and the fields fill as unsaved changes', async () => {
    const { user, onSubmit, onDirtyChange, name } = await pickTemplate()

    // No apply dialog: the fields fill at once
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(name).toHaveValue('Milk')
    expect(screen.getByLabelText(/^package unit$/i)).toHaveValue('bottle')
    expect(screen.getByLabelText(/amount per consume/i)).toHaveValue(250)
    expect(
      screen.getByRole('switch', { name: /track in measurement/i }),
    ).toBeChecked()
    expect(screen.getByLabelText(/^measurement unit$/i)).toHaveValue('mL')
    expect(screen.getByLabelText(/amount per package/i)).toHaveValue(936)
    // The name fold opened with the TW name (T12)
    const tw = screen.getByLabelText('Name (Traditional Chinese)')
    expect(tw).toHaveValue('牛奶')
    expect(tw.closest('details')).toHaveAttribute('open')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)

    // And Save sends them
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(onSubmit.mock.calls, 0)[0]).toMatchObject({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'mL', tw: '毫升' },
      amountPerPackage: 936,
      consumeAmount: 250,
      targetUnit: 'measurement',
    })
  })

  it('user sees "Was: milk" under the name and "Was: 1 pack" under the consume amount', async () => {
    // The search text "mil" differs from the saved name, so a line that
    // names the field's value before the pick would read "Was: mil" (T1)
    const { name } = await pickTemplate(
      { names: { en: 'milk' } },
      { text: 'mil' },
    )
    expect(wasLine('name')).toHaveTextContent('Was: milk')
    expect(name).toHaveAccessibleDescription(/Was: milk/)
    expect(wasLine('consumeAmount')).toHaveTextContent('Was: 1 pack')
  })

  it('no line under Package Unit when the saved unit was the same', async () => {
    await pickTemplate({ packageUnitNames: { en: 'bottle', tw: '瓶' } })
    // Present first: the consume line names the saved unit
    expect(wasLine('consumeAmount')).toHaveTextContent('Was: 1 bottle')
    expect(wasLine('packageUnit')).toBeNull()
  })

  it('no line under Amount per Package when the saved value was empty', async () => {
    await pickTemplate()
    // Present first: the name line shows
    expect(wasLine('name')).toHaveTextContent('Was: Dairy')
    expect(wasLine('amountPerPackage')).toBeNull()
    expect(wasLine('measurementUnit')).toBeNull()
  })

  it('a second pick keeps the saved value in the line', async () => {
    const { user, name } = await pickTemplate()
    await pickRow(user, name, 'soy', 'Soy Milk · 豆漿')
    expect(name).toHaveValue('Soy Milk')
    expect(wasLine('name')).toHaveTextContent('Was: Dairy')
  })

  it('typing the saved value back removes the line; another edit keeps it', async () => {
    const { user } = await pickTemplate({ amountPerPackage: 500 })
    const amount = screen.getByLabelText(/amount per package/i)
    expect(wasLine('amountPerPackage')).toHaveTextContent('Was: 500')

    // Another value: the line stays
    await user.clear(amount)
    await user.type(amount, '700')
    expect(wasLine('amountPerPackage')).toHaveTextContent('Was: 500')

    // The saved value again: the line goes
    await user.clear(amount)
    await user.type(amount, '500')
    expect(wasLine('amountPerPackage')).toBeNull()
  })

  it('the lines go after Save', async () => {
    const { view } = await pickTemplate()
    expect(wasLine('name')).toHaveTextContent('Was: Dairy')
    view.rerender(
      <ItemForm
        onSubmit={vi.fn()}
        templateSuggestions
        initialValues={{ names: { en: 'Dairy' } }}
        savedAt={1}
      />,
    )
    await waitFor(() => expect(wasLine('name')).toBeNull())
  })

  it('a non-consumable item keeps its consume amount and tracked unit', async () => {
    const { user, onSubmit } = await pickTemplate({ consumable: false })
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(onSubmit.mock.calls, 0)[0]).toMatchObject({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      consumeAmount: 1,
      targetUnit: 'package',
    })
  })

  it('a non-consumable item does not get the hidden measurement unit or amount', async () => {
    // Given "Cup", not consumable: the measurement fields are hidden (T9)
    const { user, onSubmit } = await pickTemplate({
      names: { en: 'Cup' },
      consumable: false,
    })
    expect(screen.queryByLabelText(/^measurement unit$/i)).toBeNull()
    await user.click(screen.getByRole('button', { name: /save/i }))
    const saved = elementAt(onSubmit.mock.calls, 0)[0]
    // Present first: the pick did set the names
    expect(saved.names).toEqual({ en: 'Milk', tw: '牛奶' })
    // Then Save writes no value the person cannot see
    expect(saved.measurementUnitNames).toEqual({})
    expect(saved.amountPerPackage).toBe('')
  })

  it('a second pick empties the units the new template does not have', async () => {
    // T28: Milk sets mL and 936; Tofu has a box only, so both go empty
    const { user, name, onSubmit } = await pickTemplate({
      amountPerPackage: 500,
    })
    expect(screen.getByLabelText(/^measurement unit$/i)).toHaveValue('mL')
    await pickRow(user, name, 'tofu', 'Tofu · 豆腐')

    expect(screen.getByLabelText(/^package unit$/i)).toHaveValue('box')
    expect(screen.getByLabelText(/^measurement unit$/i)).toHaveValue('')
    expect(screen.getByLabelText(/amount per package/i)).toHaveValue(null)
    // The "Was" lines follow the normal rules: the saved 500 (T5); no line
    // for a measurement unit that was empty when saved (B8)
    expect(wasLine('amountPerPackage')).toHaveTextContent('Was: 500')
    expect(wasLine('measurementUnit')).toBeNull()

    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(onSubmit.mock.calls, 0)[0]).toMatchObject({
      packageUnitNames: { en: 'box', tw: '盒' },
      measurementUnitNames: {},
      amountPerPackage: '',
      targetUnit: 'package',
    })
  })
})
