import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { elementAt } from '@/test/narrow'
import { expectTopBarIconButton } from '@/test/topBarButton'
import { expectDocumentOrder, sizeClasses } from '@/test/utils'
import { ItemForm, type ItemFormValues } from '.'

// Typed with the real prop signature (`ItemFormProps.onSubmit`,
// ItemForm.tsx:96) rather than a bare `vi.fn()`. Two things follow: the
// `mock.calls` element becomes the one-element tuple `[ItemFormValues]`, which
// is what `elementAt` narrows below, and every field name the assertions read
// off the payload now has to exist on `ItemFormValues` — a renamed field fails
// to compile instead of silently reading `undefined`.
const submitSpy = () => vi.fn<(values: ItemFormValues) => void>()

describe('ItemForm — create mode (no onDirtyChange)', () => {
  it('renders only the info fields by default', () => {
    // Given an ItemForm in create mode with default sections
    render(<ItemForm onSubmit={vi.fn()} />)

    // Then info fields (Name, and the global stock settings) are shown and
    // per-location stock fields (Packed) are not
    expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^package unit$/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()
  })

  it('does not render the stock fields unless sections prop includes stock', () => {
    // Given an ItemForm with sections explicitly excluding stock
    render(<ItemForm onSubmit={vi.fn()} sections={['info']} />)

    // Then the per-location stock fields are not shown
    expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/target quantity/i)).not.toBeInTheDocument()
  })

  // Moved here from routes/items/$id.test.tsx: since v16 the "track in
  // measurement" switch is a GLOBAL setting on the Info tab while the
  // quantities it rescales are per-location on the Stock tab, so no single
  // route renders both. The component still does, and the conversion is its
  // behaviour.
  it('user toggling track in measurement rescales the quantities held in that unit', async () => {
    const user = userEvent.setup()

    // Given a form showing both halves, tracking in measurement, 250 g unpacked
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info', 'stock']}
        initialValues={{
          names: { en: 'Flour' },
          packageUnitNames: { en: 'pack' },
          measurementUnitNames: { en: 'g' },
          amountPerPackage: 500,
          targetUnit: 'measurement',
          targetQuantity: 2000,
          refillThreshold: 500,
          packedQuantity: 2,
          unpackedQuantity: 250,
          consumeAmount: 100,
        }}
      />,
    )

    const unpackedInput = screen.getByLabelText(
      /^unpacked/i,
    ) as HTMLInputElement
    expect(unpackedInput.value).toBe('250')

    // When the user turns measurement tracking OFF
    const trackSwitch = screen.getByRole('switch', {
      name: /track in measurement/i,
    })
    await user.click(trackSwitch)

    // Then the unpacked quantity converts to packs (250 g / 500 g per pack)
    await waitFor(() => {
      expect(unpackedInput.value).toBe('0.5')
    })

    // When the user turns it back ON
    await user.click(trackSwitch)

    // Then it converts back (0.5 × 500)
    await waitFor(() => {
      expect(unpackedInput.value).toBe('250')
    })
  })

  it('submit button is enabled when name is filled and form is valid', async () => {
    // Given an ItemForm in create mode
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} />)

    // When user types a name
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.type(nameInput, 'Milk')

    // Then the submit button is enabled
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled()
  })

  it('calls onSubmit with form values when submitted', async () => {
    // Given an ItemForm in create mode with a submit handler
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(<ItemForm onSubmit={handleSubmit} />)

    // When user fills the name and submits
    await user.type(screen.getByLabelText(/^name$/i), 'Milk')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then onSubmit is called once with correct values
    expect(handleSubmit).toHaveBeenCalledOnce()
    const values = elementAt(handleSubmit.mock.calls)[0]
    expect(values.names).toEqual({ en: 'Milk' })
    expect(values.packedQuantity).toBe(0)
    expect(values.unpackedQuantity).toBe(0)
    expect(values.targetUnit).toBe('package')
  })

  it('submit button disabled when measurement mode but missing units', async () => {
    // Given an ItemForm in create mode
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)

    // When user enables measurement tracking without filling in units
    const switchEl = screen.getByRole('switch', {
      name: /track in measurement/i,
    })
    await user.click(switchEl)

    // Then the submit button is disabled
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('shows validation message when measurement mode is on but units are missing', async () => {
    // Given an ItemForm in create mode with measurement tracking enabled
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)
    const switchEl = screen.getByRole('switch', {
      name: /track in measurement/i,
    })
    await user.click(switchEl)
    await user.type(screen.getByLabelText(/^name$/i), 'Milk')

    // When user attempts to submit
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then a validation message is shown
    expect(screen.getByText(/measurement unit.*required/i)).toBeInTheDocument()
  })
})

// Owner request 2026-12-06 ("show scope in all headings"): every section
// heading says which locations its fields apply to (design guide, *Forms ›
// Section headings*).
describe('ItemForm — the section headings say their scope', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user reads that both stock settings sections apply to every location', () => {
    // Given the Info section of a consumable item
    render(<ItemForm onSubmit={vi.fn()} sections={['info']} />)

    // Then both headings carry the scope
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Advanced Stock Settings (applies to every location)',
      }),
    ).toBeInTheDocument()
  })

  it('user reads the TW scope words in the headings', async () => {
    // Given the app in Traditional Chinese
    await i18n.changeLanguage('tw')
    render(<ItemForm onSubmit={vi.fn()} sections={['info']} />)

    // Then the headings use 據點
    expect(
      screen.getByRole('heading', { name: '庫存設定（套用到所有據點）' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: '進階庫存設定（套用到所有據點）' }),
    ).toBeInTheDocument()
  })

  // Owner request 2026-12-06: the Stock tab's location pager, right above
  // the form, already names the location, so the stock section has no
  // "At {location}" heading.
  it('user sees no location heading above the stock numbers', () => {
    // Given the stock section
    render(<ItemForm onSubmit={vi.fn()} sections={['stock']} />)

    // Then the first number shows, and the section has no heading at all
    expect(screen.getByLabelText(/^packed/i)).toBeInTheDocument()
    expect(screen.queryByRole('heading')).toBeNull()
  })
})

// Owner request 2026-12-06: a section heading has a line above it only
// when content comes before it in the form.
describe('ItemForm — a line above a section heading only after content', () => {
  it('user sees a line above both stock settings headings on the Info tab', () => {
    // Given the Info section (the name and note fields come first)
    render(<ItemForm onSubmit={vi.fn()} sections={['info']} />)

    // Then both headings are left-aligned with a line above them
    for (const name of [
      'Stock Settings (applies to every location)',
      'Advanced Stock Settings (applies to every location)',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toHaveClass(
        'text-left',
        'border-t',
      )
    }
  })
})

describe('ItemForm — info fields (links, description)', () => {
  it('renders the links and description fields in the info section', () => {
    // Given an ItemForm rendering the info section
    render(<ItemForm onSubmit={vi.fn()} sections={['info']} />)

    // Then the info fields are shown (catalog templates plan PR L2: Links
    // replaced the one Wikidata URL field)
    expect(screen.getByRole('group', { name: 'Links' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /wikidata/i })).toBeNull()
    expect(
      screen.getByRole('textbox', { name: /^description$/i }),
    ).toBeInTheDocument()
  })

  it('renders packageUnit in the info section, not the per-location stock section', () => {
    // Given an info-only render
    const { rerender } = render(
      <ItemForm onSubmit={vi.fn()} sections={['info']} />,
    )

    // Then packageUnit IS present — it is a global setting since v16
    expect(screen.getByLabelText(/^package unit$/i)).toBeInTheDocument()

    // When only the per-location stock section is rendered
    rerender(<ItemForm onSubmit={vi.fn()} sections={['stock']} />)

    // Then packageUnit is NOT there — it does not vary by location
    expect(screen.queryByLabelText(/^package unit$/i)).not.toBeInTheDocument()
  })

  it('allows an empty link row without showing a validation error', async () => {
    // Given an info form with an empty link row
    const user = userEvent.setup()
    render(
      <ItemForm onSubmit={vi.fn()} initialValues={{ names: { en: 'Milk' } }} />,
    )
    await user.click(screen.getByRole('button', { name: 'Add link' }))

    // Then no link error is shown, and Save stays on (the row is dropped)
    expect(screen.queryByText(/https:\/\//)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled()
  })

  it('user sees an http:// link refused, and Save is off until it is fixed', async () => {
    // Given an info form
    const user = userEvent.setup()
    render(
      <ItemForm onSubmit={vi.fn()} initialValues={{ names: { en: 'Milk' } }} />,
    )

    // When user adds a link and types an http:// address
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    const link = screen.getByRole('textbox', { name: 'URL of link 1' })
    await user.type(link, 'http://www.wikidata.org/wiki/Q8495')

    // Then the error shows and Save is off (the server would refuse it)
    expect(
      screen.getByText('Enter a full address that starts with https://'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()

    // When the address is fixed, Save is on again
    await user.clear(link)
    await user.type(link, 'https://www.wikidata.org/wiki/Q8495')
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled()
  })

  it('marks the form dirty and includes the note in the submit payload', async () => {
    // Given an edit-mode info form with a dirty handler
    const user = userEvent.setup()
    const handleDirtyChange = vi.fn()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={{ names: { en: 'Milk' } }}
        sections={['info']}
        onSubmit={handleSubmit}
        onDirtyChange={handleDirtyChange}
      />,
    )

    // When user edits the description field
    await user.type(
      screen.getByRole('textbox', { name: /^description$/i }),
      'Buy organic',
    )

    // Then the form is marked dirty
    expect(handleDirtyChange).toHaveBeenCalledWith(true)

    // And submitting includes the description in the payload
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(handleSubmit).toHaveBeenCalledOnce()
    expect(elementAt(handleSubmit.mock.calls)[0].description).toBe(
      'Buy organic',
    )
  })

  it('includes the links in the submit payload', async () => {
    // Given a create-mode info form
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(<ItemForm onSubmit={handleSubmit} sections={['info']} />)

    // When user fills name and adds a link
    await user.type(screen.getByRole('textbox', { name: /^name$/i }), 'Milk')
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 1' }),
      'https://www.wikidata.org/wiki/Q8495',
    )

    // Then the submit payload carries the link
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(handleSubmit).toHaveBeenCalledOnce()
    expect(elementAt(handleSubmit.mock.calls)[0].links).toEqual([
      { url: 'https://www.wikidata.org/wiki/Q8495' },
    ])
  })

  it('a link edit makes the form dirty, and removing it again makes it clean', async () => {
    // Given an edit form with one link
    const user = userEvent.setup()
    const handleDirtyChange = vi.fn()
    render(
      <ItemForm
        initialValues={{
          names: { en: 'Milk' },
          links: [{ url: 'https://www.wikidata.org/wiki/Q8495' }],
        }}
        sections={['info']}
        onSubmit={vi.fn()}
        onDirtyChange={handleDirtyChange}
      />,
    )

    // When the person adds a link, the form is dirty
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    expect(handleDirtyChange).toHaveBeenLastCalledWith(true)

    // When they remove it again, the form is clean
    await user.click(screen.getByRole('button', { name: 'Remove link 2' }))
    expect(handleDirtyChange).toHaveBeenLastCalledWith(false)
  })
})

describe('ItemForm — validation errors on page load', () => {
  it('shows name required error immediately when name is empty', () => {
    // Given an ItemForm in create mode with no initial name
    render(<ItemForm onSubmit={vi.fn()} />)

    // Then the name required error is shown immediately
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
  })

  it('does not show name error when name is pre-filled', () => {
    // Given an ItemForm with an initial name
    render(
      <ItemForm onSubmit={vi.fn()} initialValues={{ names: { en: 'Milk' } }} />,
    )

    // Then no name error is shown
    expect(screen.queryByText('Name is required.')).not.toBeInTheDocument()
  })

  it('shows measurement unit error when tracking is on but unit is empty', async () => {
    // Given an ItemForm with measurement tracking enabled but no unit
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)
    await user.click(
      screen.getByRole('switch', { name: /track in measurement/i }),
    )

    // Then the measurement unit error is shown
    expect(
      screen.getByText('Measurement unit is required.'),
    ).toBeInTheDocument()
  })

  it('shows amount per package error when tracking is on but amount is empty', async () => {
    // Given an ItemForm with measurement tracking enabled but no amount
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)
    await user.click(
      screen.getByRole('switch', { name: /track in measurement/i }),
    )

    // Then the amount per package error is shown
    expect(
      screen.getByText('Amount per package is required.'),
    ).toBeInTheDocument()
  })

  it('shows consume amount error when consume amount is 0', async () => {
    // Given an ItemForm with consume amount set to 0
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)
    const consumeInput = screen.getByLabelText(/amount per consume/i)
    await user.clear(consumeInput)
    await user.type(consumeInput, '0')

    // Then the consume amount error is shown
    expect(screen.getByText('Must be greater than 0.')).toBeInTheDocument()
  })

  // The inverse of the pin added by 6302ee97, which asserted a brand-new item
  // OPENS in an error state. The designer reversed that on 2026-08-24 after
  // hitting the validation in practice: both create paths now default to 1, so
  // a new item must be valid by nature. Keeping the old assertion would have
  // pinned the behaviour the ruling removed.
  it('shows no consume amount error for a brand-new item, which is valid by nature', async () => {
    // Given the form opened on a freshly created item, which carries the
    // create default of consumeAmount 1 (both local and cloud create paths —
    // pinned at source in db/operations.test.ts and item.resolver.test.ts)
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['stock', 'info']}
        initialValues={{ names: { en: 'Milk' }, consumeAmount: 1 }}
      />,
    )

    // Then the Info tab opens clean — no validation to clear before saving
    expect(
      screen.queryByText('Must be greater than 0.'),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText(/amount per consume/i)).toHaveValue(1)
  })

  it('does not show the old single validation message below the submit button', async () => {
    // Given an ItemForm with measurement tracking on but no units
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)
    await user.click(
      screen.getByRole('switch', { name: /track in measurement/i }),
    )

    // Then the old combined validation message is NOT shown
    expect(
      screen.queryByText(
        /measurement unit and amount per package are required/i,
      ),
    ).not.toBeInTheDocument()
  })
})

describe('ItemForm — expirationMode select', () => {
  it('shows No expiration, Specific Date, and Days from Purchase options', async () => {
    // Given an ItemForm in create mode
    const user = userEvent.setup()
    render(<ItemForm onSubmit={vi.fn()} sections={['stock', 'info']} />)

    // When user opens the expiration mode select
    await user.click(
      screen.getByRole('combobox', { name: /calculate expiration/i }),
    )

    // Then all three options are present (hidden: true to find portal-rendered options)
    expect(
      screen.getAllByRole('option', { name: /no expiration/i, hidden: true })
        .length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('option', { name: /specific date/i, hidden: true })
        .length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('option', {
        name: /days from purchase/i,
        hidden: true,
      }).length,
    ).toBeGreaterThan(0)
  })
})

describe('ItemForm — edit mode (with onDirtyChange)', () => {
  const editInitialValues = {
    packedQuantity: 2,
    unpackedQuantity: 0,
    dueDate: '',
    estimatedDueDays: '',
    names: { en: 'Milk' },
    packageUnitNames: { en: 'pack' },
    targetQuantity: 3,
    refillThreshold: 1,
    consumeAmount: 1,
    expirationMode: 'date' as const,
    expirationThreshold: '',
    targetUnit: 'package' as const,
    measurementUnitNames: {},
    amountPerPackage: '',
  }

  it('renders the stock fields when sections includes stock', () => {
    // Given an ItemForm in edit mode with all sections
    render(
      <ItemForm
        initialValues={editInitialValues}
        sections={['stock', 'info']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then the stock fields (Package Unit) are shown
    expect(screen.getByLabelText(/^package unit$/i)).toBeInTheDocument()
  })

  it('submit button disabled when form is clean', () => {
    // Given an ItemForm in edit mode with unchanged values
    render(
      <ItemForm
        initialValues={editInitialValues}
        sections={['stock', 'info']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then the submit button is disabled (no changes to save)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('submit button enabled when form is dirty', async () => {
    // Given an ItemForm in edit mode
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={editInitialValues}
        sections={['stock', 'info']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // When user changes the name
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Oat Milk')

    // Then the submit button is enabled
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled()
  })

  it('calls onDirtyChange(true) when a field is changed', async () => {
    // Given an ItemForm in edit mode with a dirty change handler
    const user = userEvent.setup()
    const handleDirtyChange = vi.fn()
    render(
      <ItemForm
        initialValues={editInitialValues}
        sections={['stock', 'info']}
        onSubmit={vi.fn()}
        onDirtyChange={handleDirtyChange}
      />,
    )

    // When user changes the name
    const nameInput = screen.getByLabelText(/^name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Oat Milk')

    // Then onDirtyChange is called with true
    expect(handleDirtyChange).toHaveBeenCalledWith(true)
  })

  it('pre-fills fields from initialValues', () => {
    // Given an ItemForm in edit mode with initial values
    render(
      <ItemForm
        initialValues={editInitialValues}
        sections={['stock', 'info']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then the fields are pre-filled with the initial values
    expect(screen.getByDisplayValue('Milk')).toBeInTheDocument()
    expect(screen.getByDisplayValue('2')).toBeInTheDocument()
  })
})

// A sections={['stock']} form renders none of the four validated fields (name,
// measurement unit, amount per package, consume amount). Gating its Save on
// those errors made the button permanently dead on the Stock tab, with no
// visible error and no way to fix it — the field is not even in the DOM.
describe('ItemForm — stock-only sections ignore info-only validation', () => {
  const stockOnlyInitialValues = {
    packedQuantity: 2,
    unpackedQuantity: 0,
    targetQuantity: 3,
    refillThreshold: 1,
    // Explicitly 0 — invalid on the Info tab, but the Stock tab neither
    // renders nor submits it. Not a default: this must stay explicit, or the
    // fixture would stop exercising the gate at all.
    consumeAmount: 0,
    // Name is likewise info-only and empty here; neither error may reach Save.
    names: {},
  }

  it('user can save a stock-only form while the info-only consume amount is 0', async () => {
    // Given a stock-only form for an item whose consumeAmount is still 0
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={stockOnlyInitialValues}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then neither the info-only field nor its error is on screen at all
    expect(
      screen.queryByLabelText(/amount per consume/i),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Must be greater than 0.'),
    ).not.toBeInTheDocument()

    // When the user edits a per-location quantity
    const packedInput = screen.getByLabelText(/^packed/i)
    await user.clear(packedInput)
    await user.type(packedInput, '5')

    // Then Save is enabled and submitting works
    const saveButton = screen.getByRole('button', { name: /save/i })
    expect(saveButton).not.toBeDisabled()
    await user.click(saveButton)
    expect(handleSubmit).toHaveBeenCalledOnce()
    expect(elementAt(handleSubmit.mock.calls)[0].packedQuantity).toBe(5)
  })
})

// Every number input used to be a controlled input holding a NUMBER, coerced
// with `Number(e.target.value)` on every keystroke. `Number('') === 0`, so a
// field showing 0 could not be cleared: the keystroke produced no state change,
// React force-wrote "0" back into the DOM node and moved the caret to the end —
// which reads as "the field lost focus and ate my first keystroke". The same
// coercion destroyed the intermediate "2." of a decimal, and Unpacked rounded
// on every keystroke on top of that.
describe('ItemForm — number inputs keep the raw text while being edited', () => {
  const stockValues = {
    packedQuantity: 0,
    unpackedQuantity: 0,
    targetQuantity: 0,
    refillThreshold: 0,
    consumeAmount: 1,
    names: { en: 'Milk' },
  }

  it('user can clear a number field that shows 0', async () => {
    // Given a stock form whose Packed quantity shows 0
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={stockValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )
    const packedInput = screen.getByLabelText(/^packed/i) as HTMLInputElement
    expect(packedInput.value).toBe('0')

    // When the user's very first keystroke is Backspace
    await user.click(packedInput)
    await user.keyboard('{Backspace}')

    // Then the field is empty rather than snapping back to "0", and the caret
    // never left it
    expect(packedInput.value).toBe('')
    expect(packedInput).toHaveFocus()

    // When the user then types a digit
    await user.keyboard('5')

    // Then that digit stands alone — no leading 0 the coercion wrote back
    expect(packedInput.value).toBe('5')
  })

  it('user can type a decimal finer than the consume step without it being rounded away mid-typing', async () => {
    // Given a stock form tracking in half units (consume amount 0.5)
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={{ ...stockValues, consumeAmount: 0.5 }}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={vi.fn()}
      />,
    )
    const unpackedInput = screen.getByLabelText(
      /^unpacked/i,
    ) as HTMLInputElement

    // When the user types 0.25
    await user.click(unpackedInput)
    await user.keyboard('{Backspace}0.25')

    // Then the field holds exactly what was typed — the final "5" was not
    // rounded off underneath the caret
    expect(unpackedInput.value).toBe('0.25')

    // And the rounding still happens, once, when the field is left
    await user.tab()
    expect(unpackedInput.value).toBe('0.3')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(handleSubmit.mock.calls)[0].unpackedQuantity).toBe(0.3)
  })

  it('user typing a decimal into Unpacked still gets it snapped to the consume step on blur', async () => {
    // Given a stock form whose consume amount is a whole unit
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={{ ...stockValues, consumeAmount: 1 }}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={vi.fn()}
      />,
    )
    const unpackedInput = screen.getByLabelText(
      /^unpacked/i,
    ) as HTMLInputElement

    // When the user types 2.5
    await user.click(unpackedInput)
    await user.keyboard('{Backspace}2.5')

    // Then it survives while the field is focused
    expect(unpackedInput.value).toBe('2.5')

    // And is snapped to the step only once the user leaves the field
    await user.tab()
    expect(unpackedInput.value).toBe('3')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(handleSubmit.mock.calls)[0].unpackedQuantity).toBe(3)
  })

  it('user leaving a number field empty gets 0, and the payload stays numeric', async () => {
    // Given a stock form with a target quantity of 4
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={{ ...stockValues, targetQuantity: 4 }}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={vi.fn()}
      />,
    )
    // getByRole('spinbutton', …) rather than getByLabelText: once Minor 6
    // unified the stepper aria-labels onto the dialog's sentence-case long
    // forms ("Increase/Decrease target quantity"), an unanchored
    // getByLabelText(/target quantity/i) matches the input AND both stepper
    // buttons. getByRole('spinbutton') excludes buttons by role, same as
    // QuickUpdateDialog.test.tsx already does.
    const targetInput = screen.getByRole('spinbutton', {
      name: /target quantity/i,
    }) as HTMLInputElement

    // When the user empties it and tabs away
    await user.click(targetInput)
    await user.keyboard('{Backspace}')
    expect(targetInput.value).toBe('')
    await user.tab()

    // Then the empty field resolves back to a real 0
    expect(targetInput.value).toBe('0')

    // And the submitted payload carries the NUMBER 0, not '' or NaN
    await user.click(screen.getByRole('button', { name: /save/i }))
    const submitted = elementAt(handleSubmit.mock.calls)[0]
    expect(submitted.targetQuantity).toBe(0)
    expect(typeof submitted.targetQuantity).toBe('number')
  })

  it('user gets fresh values when initialValues change, with no stale draft left over', async () => {
    // Given a stock form whose Packed quantity the user has emptied
    const user = userEvent.setup()
    const { rerender } = render(
      <ItemForm
        initialValues={{ ...stockValues, packedQuantity: 2 }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )
    const packedInput = screen.getByLabelText(/^packed/i) as HTMLInputElement
    await user.click(packedInput)
    await user.keyboard('{Backspace}')
    expect(packedInput.value).toBe('')

    // When the caller swaps in different initialValues (the Stock tab pager
    // turning to another location)
    rerender(
      <ItemForm
        initialValues={{ ...stockValues, packedQuantity: 7 }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then the new value is shown — the in-progress text does not survive
    await waitFor(() => {
      expect(
        (screen.getByLabelText(/^packed/i) as HTMLInputElement).value,
      ).toBe('7')
    })
  })
})

// `consumeAmount === 0` means "no step size", not "a step of 1". It stopped
// being the create default on 2026-08-24 but stays reachable (set explicitly,
// restored from a backup, or carried by an item created while 0 was the
// default), so this behaviour is unchanged — the fixture below sets 0
// explicitly rather than relying on any default. The form used to fabricate
// the 1 (`consumeAmount || 1`) for the three quantity `step` attributes and
// for Unpacked's blur normalizer, which silently rounded such an item's
// Unpacked quantity to whole numbers.
describe('ItemForm — a consume amount of 0 is no step, not a step of 1', () => {
  const unsetValues = {
    packedQuantity: 0,
    unpackedQuantity: 0,
    targetQuantity: 0,
    refillThreshold: 0,
    consumeAmount: 0,
    names: { en: 'Milk' },
  }

  it('user sees the stored 0 in Amount per Consume, not a fabricated 1', () => {
    // Given a form for an item whose consume amount has never been configured
    render(
      <ItemForm
        initialValues={unsetValues}
        sections={['info']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then the field honestly shows what is stored
    expect(
      (screen.getByLabelText(/amount per consume/i) as HTMLInputElement).value,
    ).toBe('0')
  })

  it('user sees step="any" on the quantity inputs while the consume amount is unset', () => {
    // Given a stock form for an item whose consume amount is still 0
    render(
      <ItemForm
        initialValues={unsetValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then Unpacked and Refill When Below accept any value rather than
    // snapping to a whole unit the user never asked for (step={0} is invalid
    // HTML, so "any" is what "no step" has to be spelled as)
    expect(screen.getByLabelText(/^unpacked/i)).toHaveAttribute('step', 'any')
    expect(screen.getByLabelText(/refill when below/i)).toHaveAttribute(
      'step',
      'any',
    )
  })

  it('user sees step="any" on Target Quantity too when tracking in measurement', () => {
    // Given an unconfigured item tracked in measurement, where Target Quantity
    // follows the consume amount rather than whole packages
    render(
      <ItemForm
        initialValues={{
          ...unsetValues,
          targetUnit: 'measurement',
          measurementUnitNames: { en: 'ml' },
          amountPerPackage: 500,
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then it accepts any value as well
    expect(
      screen.getByRole('spinbutton', { name: /target quantity/i }),
    ).toHaveAttribute('step', 'any')
  })

  it('user typing a decimal into Unpacked keeps it on blur while the consume amount is unset', async () => {
    // Given a stock form for an item whose consume amount is still 0
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={unsetValues}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={vi.fn()}
      />,
    )
    const unpackedInput = screen.getByLabelText(
      /^unpacked/i,
    ) as HTMLInputElement

    // When the user types 2.5 and leaves the field
    await user.click(unpackedInput)
    await user.keyboard('{Backspace}2.5')
    await user.tab()

    // Then it is NOT rounded to 3 — there is no step to round to
    expect(unpackedInput.value).toBe('2.5')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(handleSubmit.mock.calls)[0].unpackedQuantity).toBe(2.5)
  })

  it('user with a real consume amount still gets the step and the blur rounding', async () => {
    // Control for the case above: a configured item must be unaffected.
    // Given a stock form whose consume amount is 2
    const user = userEvent.setup()
    const handleSubmit = submitSpy()
    render(
      <ItemForm
        initialValues={{ ...unsetValues, consumeAmount: 2 }}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={vi.fn()}
      />,
    )
    const unpackedInput = screen.getByLabelText(
      /^unpacked/i,
    ) as HTMLInputElement

    // Then the step is the stored amount, not "any"
    expect(unpackedInput).toHaveAttribute('step', '2')
    expect(screen.getByLabelText(/refill when below/i)).toHaveAttribute(
      'step',
      '2',
    )

    // When the user types 2.5 and leaves the field
    await user.click(unpackedInput)
    await user.keyboard('{Backspace}2.5')
    await user.tab()

    // Then it still snaps exactly as it did before
    expect(unpackedInput.value).toBe('3')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(elementAt(handleSubmit.mock.calls)[0].unpackedQuantity).toBe(3)
  })
})

// The Stock tab renders each of the four fields through the shared
// QuantityStepper. Row order (designer ruling, 2026-09-22): Packed →
// Unpacked → Expires on (date mode only) → StockProgressRow → Target
// Quantity → Refill When Below → Active here, the same order
// QuickUpdateDialog uses. Active here is below Refill since 2026-12-04 (it
// was above Target from 2026-11-27). See
// `docs/features/pantry/2026-08-27-brainstorming-quick-update-stock-settings.md`
// (addendum 2026-09-22).
describe('ItemForm — stock tab field order', () => {
  const stockValues = {
    packedQuantity: 1,
    unpackedQuantity: 1,
    targetQuantity: 4,
    refillThreshold: 1,
    consumeAmount: 1,
    names: { en: 'Milk' },
  }

  it('renders Packed, Unpacked and Expires on above the progress row, with Target, Refill and Active here below it', () => {
    // Given a stock-only form for a date-mode item, so all six rows render
    render(
      <ItemForm
        initialValues={{ ...stockValues, expirationMode: 'date' }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // When the four steppers, the due date input and the progress row are
    // located. Fill to Full is the trailing control of the progress row, so
    // it stands in for the row itself.
    const fillToFull = screen.getByRole('button', { name: 'Fill to Full' })

    // Then each element precedes the next in document order — the two
    // quantities the user edits most often lead, Expires on follows them,
    // and Target/Refill sit below the progress bar they configure
    expectDocumentOrder([
      ['Packed', screen.getByRole('spinbutton', { name: /^packed/i })],
      ['Unpacked', screen.getByRole('spinbutton', { name: /^unpacked/i })],
      ['Expires on', screen.getByLabelText(/expires on/i)],
      ['progress row (Fill to Full)', fillToFull],
      [
        'Target Quantity',
        screen.getByRole('spinbutton', { name: /target quantity/i }),
      ],
      [
        'Refill When Below',
        screen.getByRole('spinbutton', { name: /refill when below/i }),
      ],
      [
        'Active at your current location',
        screen.getByRole('switch', { name: 'Active at your current location' }),
      ],
    ])
  })

  it('renders the same order with the Expires on row absent', () => {
    // Given an item NOT in date mode — the "Expires on" row is not rendered,
    // so the remaining five rows must still hold their order. This is the
    // case the date-mode fixture above cannot cover.
    render(
      <ItemForm
        initialValues={stockValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )
    expect(screen.queryByLabelText(/expires on/i)).not.toBeInTheDocument()

    // When the five rendered rows are located
    const fillToFull = screen.getByRole('button', { name: 'Fill to Full' })

    // Then Packed and Unpacked still lead, and Target/Refill still follow
    // the progress row
    expectDocumentOrder([
      ['Packed', screen.getByRole('spinbutton', { name: /^packed/i })],
      ['Unpacked', screen.getByRole('spinbutton', { name: /^unpacked/i })],
      ['progress row (Fill to Full)', fillToFull],
      [
        'Target Quantity',
        screen.getByRole('spinbutton', { name: /target quantity/i }),
      ],
      [
        'Refill When Below',
        screen.getByRole('spinbutton', { name: /refill when below/i }),
      ],
      [
        'Active at your current location',
        screen.getByRole('switch', { name: 'Active at your current location' }),
      ],
    ])
  })

  it('renders the Clear and Fill arrows as the same square as the steppers', () => {
    // Given a stock-only form
    render(
      <ItemForm
        initialValues={stockValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // When the progress row's arrow buttons and one stepper button are
    // located
    const clear = screen.getByRole('button', { name: 'Clear' })
    const fill = screen.getByRole('button', { name: 'Fill to Full' })
    const increase = screen.getByRole('button', { name: 'Increase packed' })

    // Then all three carry the same h-/w- size classes. This tab passes
    // size="default" to both components, so all three are h-8 w-8. Comparing
    // the arrows to the stepper — not to a hardcoded 'h-8' — keeps the guard
    // alive if the tab later moves to the other size. Before the
    // StockProgressRow `size` prop existed the arrows were stuck at h-7 while
    // the steppers were h-8.
    expect(sizeClasses(increase)).not.toHaveLength(0)
    expect(sizeClasses(clear)).toEqual(sizeClasses(increase))
    expect(sizeClasses(fill)).toEqual(sizeClasses(increase))
  })
})

describe('ItemForm — stock tab steppers step by the Constraint-4 increment', () => {
  // Package-unit fixture: consumeAmount is 2 but NOT 1, so a stepper that
  // used the wrong step (e.g. Packed moving by consumeAmount, or Target
  // moving by consumeAmount instead of 1 in package mode) is caught rather
  // than accidentally matching.
  const packageValues = {
    packedQuantity: 2,
    unpackedQuantity: 3,
    targetQuantity: 4,
    refillThreshold: 1,
    consumeAmount: 2,
    packageUnitNames: { en: 'pack' },
    targetUnit: 'package' as const,
    names: { en: 'Milk' },
  }

  it('user steps Packed by 1 always, even when consumeAmount is 2', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={packageValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    expect(screen.getByLabelText(/^packed/i)).toHaveValue(3)
  })

  it('user steps Target by 1 in package mode, not by consumeAmount', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={packageValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    expect(
      screen.getByRole('spinbutton', { name: /target quantity/i }),
    ).toHaveValue(5)
  })

  it('user steps Refill and Unpacked by consumeAmount in package mode', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={packageValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )
    expect(screen.getByLabelText(/refill when below/i)).toHaveValue(3)

    await user.click(screen.getByRole('button', { name: 'Increase unpacked' }))
    expect(screen.getByLabelText(/^unpacked/i)).toHaveValue(5)
  })

  // Measurement-unit fixture: the discriminating case for Target, which steps
  // by 1 in package mode but by consumeAmount here — a fixture where
  // consumeAmount happened to be 1 would prove nothing about this branch.
  const measurementValues = {
    packedQuantity: 1,
    unpackedQuantity: 2,
    targetQuantity: 5,
    refillThreshold: 1,
    consumeAmount: 0.5,
    packageUnitNames: { en: 'pack' },
    targetUnit: 'measurement' as const,
    measurementUnitNames: { en: 'L' },
    amountPerPackage: 3,
    names: { en: 'Milk' },
  }

  it('user steps Target by consumeAmount in measurement mode', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={measurementValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Increase target quantity' }),
    )
    expect(
      screen.getByRole('spinbutton', { name: /target quantity/i }),
    ).toHaveValue(5.5)
  })

  it('user steps Packed by 1 and Refill/Unpacked by consumeAmount in measurement mode', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={measurementValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Increase packed' }))
    expect(screen.getByLabelText(/^packed/i)).toHaveValue(2)

    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )
    expect(screen.getByLabelText(/refill when below/i)).toHaveValue(1.5)

    await user.click(screen.getByRole('button', { name: 'Increase unpacked' }))
    expect(screen.getByLabelText(/^unpacked/i)).toHaveValue(2.5)
  })
})

describe('ItemForm — stock tab steppers clamp at 0', () => {
  const zeroedValues = {
    packedQuantity: 0,
    unpackedQuantity: 0,
    targetQuantity: 0,
    refillThreshold: 0,
    consumeAmount: 1,
    names: { en: 'Milk' },
  }

  it('all four − buttons are disabled when their field is already 0', () => {
    render(
      <ItemForm
        initialValues={zeroedValues}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    for (const label of [
      'Decrease target quantity',
      'Decrease refill threshold',
      'Decrease packed',
      'Decrease unpacked',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled()
    }
  })

  it('user cannot push a field below 0 by clicking − repeatedly', async () => {
    // Given Refill at 1 with a step of 2 — a step that overshot the clamp
    // (rather than snapping to it) would land on a negative number
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={{
          ...zeroedValues,
          refillThreshold: 1,
          consumeAmount: 2,
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Decrease refill threshold' }),
    )
    expect(screen.getByLabelText(/refill when below/i)).toHaveValue(0)
    expect(
      screen.getByRole('button', { name: 'Decrease refill threshold' }),
    ).toBeDisabled()
  })
})

describe('ItemForm — stock tab progress row previews live form state', () => {
  const STATUS_CLASSES = {
    ok: 'bg-status-ok-background-muted',
    warning: 'bg-status-warning-background-muted',
    error: 'bg-status-error-background-muted',
    inactive: 'bg-status-inactive-background-muted',
  } as const

  const progressStatus = (): string | null => {
    for (const [status, className] of Object.entries(STATUS_CLASSES)) {
      if (document.body.querySelector(`.${className}`)) return status
    }
    return null
  }

  it('raising the refill threshold above the current total flips the status', async () => {
    // Given 2 packed / 0 unpacked against a refill threshold of 1 — healthy
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 2,
          unpackedQuantity: 0,
          targetQuantity: 4,
          refillThreshold: 1,
          consumeAmount: 1,
          names: { en: 'Milk' },
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )
    expect(progressStatus()).toBe('ok')

    // When the user raises the refill threshold to meet the current total,
    // without saving
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )

    // Then the preview warns immediately, from the live (unsaved) form state
    expect(screen.getByLabelText(/refill when below/i)).toHaveValue(2)
    expect(progressStatus()).toBe('warning')
  })

  it('user sees the refill tick move as soon as Refill When Below is edited', async () => {
    // Given a saved threshold of 2 against 1 packed, 0 unpacked and a target
    // of 6 — every number on screen differs from the threshold
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 1,
          unpackedQuantity: 0,
          targetQuantity: 6,
          refillThreshold: 2,
          consumeAmount: 1,
          packageUnitNames: { en: 'pack' },
          targetUnit: 'package',
          names: { en: 'Milk' },
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '2',
    )

    // When the user raises Refill When Below by one step, without saving
    await user.click(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    )

    // Then the tick follows the live form state, not the saved value
    expect(screen.getByLabelText(/refill when below/i)).toHaveValue(3)
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '3',
    )
    expect(screen.getByText('Refill when below 3')).toBeInTheDocument()
  })

  it('Fill to Full targets the form field the user just edited, not the saved target', async () => {
    // Given an item saved with a target of 4, everything empty
    const user = userEvent.setup()
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 0,
          unpackedQuantity: 0,
          targetQuantity: 4,
          refillThreshold: 1,
          consumeAmount: 1,
          packageUnitNames: { en: 'pack' },
          targetUnit: 'package',
          names: { en: 'Milk' },
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // When the user raises the target to 6 (not yet saved) and presses Fill
    // to Full
    const targetInput = screen.getByRole('spinbutton', {
      name: /target quantity/i,
    })
    await user.clear(targetInput)
    await user.type(targetInput, '6')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Fill to Full' }))

    // Then Packed fills to the EDITED target (6), not the originally saved
    // one (4)
    expect(screen.getByLabelText(/^packed/i)).toHaveValue(6)
  })

  it('amountPerPackage of "0" (string) is treated as no conversion rate, not multiplied in', () => {
    // Given a measurement item whose amountPerPackage is the string '0' —
    // reachable from the Info tab, which only rejects an EMPTY value (see
    // amountPerPackageError), not zero. refillThreshold sits strictly
    // between the two possible readings (2 = packed*0 + unpacked, the
    // pre-refactor bug; 5 = packed + unpacked, the ruled-correct reading)
    // so the wrong reading flips the status, not just an internal number.
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 3,
          unpackedQuantity: 2,
          targetQuantity: 10,
          refillThreshold: 3,
          consumeAmount: 1,
          targetUnit: 'measurement',
          measurementUnitNames: { en: 'g' },
          amountPerPackage: '0',
          names: { en: 'Milk' },
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then the preview reads current = 3 + 2 = 5 (above the threshold of 3,
    // "ok"), not packedQuantity * 0 + unpackedQuantity = 2 (below it, "error")
    expect(progressStatus()).toBe('ok')
    // And the packed half of the label is the raw packed count (3), not
    // packed * 0 (0). The unit trails it in the same span.
    expect(screen.getByText('3 (+2) / 10 g')).toBeInTheDocument()
  })

  it('Clear resets Packed and Unpacked to 0 and marks the form dirty', async () => {
    const user = userEvent.setup()
    const handleDirtyChange = vi.fn()
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 2,
          unpackedQuantity: 3,
          targetQuantity: 4,
          refillThreshold: 1,
          consumeAmount: 1,
          names: { en: 'Milk' },
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={handleDirtyChange}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Clear' }))

    expect(screen.getByLabelText(/^packed/i)).toHaveValue(0)
    expect(screen.getByLabelText(/^unpacked/i)).toHaveValue(0)
    expect(handleDirtyChange).toHaveBeenCalledWith(true)
  })
})

// Important 1 of the 2026-08-27 review: ItemForm used to pass `packageUnit`
// unconditionally into getStockPreview. Form state defaults it to `''`
// (itemToFormValues does `item.packageUnit ?? ''`), and getStockPreview's own
// `packageUnit ?? 'unit'` fallback does not fire for `''` — only `undefined`
// does. An item created with just a name therefore rendered NOTHING where the
// unit belongs, while QuickUpdateDialog (which spreads the same field
// conditionally) showed "unit" for the identical item.
//
// The unit is no longer a bordered `UnitBadge` — it is a trailing bare word
// inside the quantity's own span (the badge's `opacity-75` failed WCAG AA;
// see docs/global/bugs/2026-08-29-bug-unit-badge-contrast.md) — so the guard
// now asserts the label ENDS in a unit word rather than trailing off after the
// numbers.
//
// Since 2026-11-26 that word is the default package unit, "pack", the word the
// item's card shows, not the literal "unit" (owner decision 2026-11-26).
// Since catalog names task D.5 it is translated: 包 in a TW app.
describe('ItemForm — stock tab unit falls back honestly when unconfigured', () => {
  it('user sees the unit as "pack", the same word as the card, when packageUnit and measurementUnit are both unset', () => {
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 0,
          unpackedQuantity: 0,
          targetQuantity: 4,
          refillThreshold: 1,
          consumeAmount: 1,
          names: { en: 'Milk' },
          // packageUnitNames and measurementUnitNames both default to {}
        }}
        sections={['stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    expect(screen.getByText('0 / 4 pack')).toBeInTheDocument()
  })
})

describe('ItemForm — unit labels in a TW app (catalog names D.5 review)', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user in a TW app sees 包, not "pack", beside the fields of an item with no package unit', async () => {
    // Given a TW app and an item with no package or measurement unit
    await i18n.changeLanguage('tw')
    render(
      <ItemForm
        initialValues={{
          packedQuantity: 0,
          unpackedQuantity: 0,
          targetQuantity: 4,
          refillThreshold: 1,
          consumeAmount: 1,
          names: { tw: '牛奶' },
        }}
        sections={['info', 'stock']}
        onSubmit={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    )

    // Then every unit label shows the translated default unit
    expect(screen.queryByText('(pack)')).toBeNull()
    // consume amount, packed, unpacked, target and refill threshold
    expect(screen.getAllByText('(包)').length).toBeGreaterThanOrEqual(5)
  })
})

describe('ItemForm — readOnly (households H5 task F.5)', () => {
  it('household member sees every info field read only and no Save', () => {
    // Given the Info section in read-only mode, tracked by measurement so
    // the measurement fields are not disabled for another reason
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info']}
        readOnly
        initialValues={{
          names: { en: 'Flour' },
          links: [{ url: 'https://www.wikidata.org/wiki/Q36465' }],
          targetUnit: 'measurement',
          measurementUnitNames: { en: 'g' },
          amountPerPackage: 500,
          expirationMode: 'days from purchase',
          estimatedDueDays: 30,
        }}
      />,
    )

    // Then each text field is readOnly, not disabled (it can be copied)
    for (const id of [
      'name',
      'description',
      'packageUnit',
      'consumeAmount',
      'measurementUnit',
      'amountPerPackage',
      'expirationDueDays',
      'expirationThreshold',
    ]) {
      const field = document.getElementById(id)
      expect(field, id).not.toBeNull()
      expect(field, id).toHaveAttribute('readonly')
      expect(field, id).not.toBeDisabled()
    }
    // And the switch and the select, which cannot be readOnly, are disabled
    // Both switches: Consumable and Track in measurement
    expect(screen.getAllByRole('switch')).toHaveLength(2)
    for (const sw of screen.getAllByRole('switch')) expect(sw).toBeDisabled()
    expect(screen.getByRole('combobox')).toBeDisabled()
    // And the link is a real link, not a text box (plan PR L2d)
    expect(document.getElementById('links-1')).toBeNull()
    expect(
      screen.getByRole('link', {
        name: 'https://www.wikidata.org/wiki/Q36465 (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://www.wikidata.org/wiki/Q36465')
    // And there is no Save button
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
  })

  it('household manager gets the same form editable (the control)', () => {
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info']}
        initialValues={{ names: { en: 'Flour' } }}
      />,
    )
    expect(document.getElementById('name')).not.toHaveAttribute('readonly')
    expect(screen.getAllByRole('switch')).toHaveLength(2)
    for (const sw of screen.getAllByRole('switch'))
      expect(sw).not.toBeDisabled()
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
  })
})

describe('ItemForm — readOnly stock section (households H5 task F.6)', () => {
  // The Stock tab passes `readOnly` for a location viewer. Every stock number
  // stays readable and selectable, but nothing can change it.
  const stockValues = {
    names: { en: 'Milk' },
    targetUnit: 'package' as const,
    packedQuantity: 2,
    unpackedQuantity: 1,
    targetQuantity: 4,
    refillThreshold: 1,
    consumeAmount: 1,
    expirationMode: 'date' as const,
    dueDate: '2026-12-01',
  }

  it('location viewer sees every stock field read only and no Save', () => {
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['stock']}
        readOnly
        initialValues={stockValues}
      />,
    )

    // Each number and the due date is readOnly, not disabled
    for (const id of [
      'packedQuantity',
      'unpackedQuantity',
      'targetQuantity',
      'refillThreshold',
      'expirationDueDate',
    ]) {
      const field = document.getElementById(id)
      expect(field, id).not.toBeNull()
      expect(field, id).toHaveAttribute('readonly')
      expect(field, id).not.toBeDisabled()
    }
    // Every button that changes a number is disabled: the four steppers,
    // Pack, Unpack, Clear and Fill to Full
    for (const name of [
      /increase packed/i,
      /decrease packed/i,
      /increase unpacked/i,
      /increase target/i,
      /increase refill/i,
      /^unpack$/i,
      /^pack$/i,
      /^clear$/i,
      /fill to full/i,
    ]) {
      expect(screen.getByRole('button', { name }), String(name)).toBeDisabled()
    }
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
  })

  it('location participant gets the same stock section editable (the control)', () => {
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['stock']}
        initialValues={stockValues}
      />,
    )
    expect(document.getElementById('packedQuantity')).not.toHaveAttribute(
      'readonly',
    )
    for (const name of [
      /increase packed/i,
      /^unpack$/i,
      /^pack$/i,
      /^clear$/i,
      /fill to full/i,
    ]) {
      expect(screen.getByRole('button', { name }), String(name)).toBeEnabled()
    }
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
  })
})

// Owner decision 2026-11-25: on the item page Save is in the top bar. The
// page passes an element as `submitSlot`, and the form renders its Save there
// with a portal, linked back to the form by the HTML `form` attribute.
describe('ItemForm — Save in a slot outside the form (submitSlot)', () => {
  function makeSlot() {
    const slot = document.createElement('div')
    slot.setAttribute('data-testid', 'slot')
    document.body.appendChild(slot)
    return slot
  }

  it('renders Save in the slot, not in the form, linked by the form attribute', () => {
    // Given a slot outside the form
    const slot = makeSlot()
    const { container } = render(
      <ItemForm
        onSubmit={vi.fn()}
        initialValues={{ names: { en: 'Milk' } }}
        onDirtyChange={vi.fn()}
        submitSlot={slot}
      />,
    )

    // Then Save is in the slot and nowhere in the form
    const save = screen.getByRole('button', { name: /^save$/i })
    expect(slot).toContainElement(save)
    const form = container.querySelector('form')
    if (!form) throw new Error('expected the form to render')
    expect(form).not.toContainElement(save)
    // And it submits that form
    expect(form.id).toBeTruthy()
    expect(save).toHaveAttribute('form', form.id)
    expect(save).toHaveAttribute('type', 'submit')
    // And it is an icon with its name on a phone (the top bar rule)
    expectTopBarIconButton(save, 'Save')
    slot.remove()
  })

  it('user can submit the form with the Save in the slot once it is dirty', async () => {
    const user = userEvent.setup()
    // Given an edit form with its Save in a slot
    const slot = makeSlot()
    const onSubmit = submitSpy()
    render(
      <ItemForm
        onSubmit={onSubmit}
        initialValues={{ names: { en: 'Milk' } }}
        onDirtyChange={vi.fn()}
        submitSlot={slot}
      />,
    )
    const save = screen.getByRole('button', { name: /^save$/i })

    // Save is disabled while the form is clean
    expect(save).toBeDisabled()

    // When the user changes the name and presses Save
    const name = screen.getByRole('textbox', { name: /^name$/i })
    await user.clear(name)
    await user.type(name, 'Oat milk')
    expect(save).toBeEnabled()
    await user.click(save)

    // Then the form submits the new values
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(elementAt(elementAt(onSubmit.mock.calls, 0), 0).names).toEqual({
      en: 'Oat milk',
    })
    slot.remove()
  })

  it('shows Save disabled while saving', () => {
    const slot = makeSlot()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        initialValues={{ names: { en: 'Milk' } }}
        submitSlot={slot}
        isPending
      />,
    )
    expect(within(slot).getByRole('button', { name: /^save$/i })).toBeDisabled()
    slot.remove()
  })

  it('shows no Save when read only, in the slot or in the form', () => {
    const slot = makeSlot()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        initialValues={{ names: { en: 'Milk' } }}
        submitSlot={slot}
        readOnly
      />,
    )
    // Present first: the form rendered
    expect(screen.getByRole('textbox', { name: /^name$/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^save$/i })).toBeNull()
    slot.remove()
  })

  it('shows no Save while the slot is not there yet (null)', () => {
    render(
      <ItemForm
        onSubmit={vi.fn()}
        initialValues={{ names: { en: 'Milk' } }}
        submitSlot={null}
      />,
    )
    expect(screen.getByRole('textbox', { name: /^name$/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^save$/i })).toBeNull()
  })
})

describe('ItemForm — the Consumable switch', () => {
  const flour = {
    names: { en: 'Flour' },
    packageUnitNames: { en: 'pack' },
    measurementUnitNames: { en: 'g' },
    amountPerPackage: 500,
    targetUnit: 'measurement' as const,
    targetQuantity: 2000,
    refillThreshold: 500,
    packedQuantity: 2,
    unpackedQuantity: 250,
    consumeAmount: 100,
    expirationMode: 'days from purchase' as const,
    estimatedDueDays: 30,
    expirationThreshold: 3,
  }

  it('is on for a new item', () => {
    render(<ItemForm onSubmit={vi.fn()} />)
    expect(screen.getByRole('switch', { name: /^consumable$/i })).toBeChecked()
  })

  it('user turning it off hides measurement, opened packs and expiration, and turning it on shows them again with their values', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info', 'stock']}
        initialValues={{ ...flour, targetUnit: 'package' }}
      />,
    )
    const consumable = screen.getByRole('switch', { name: /^consumable$/i })

    // Before: every field shows
    expect(screen.getByLabelText(/^measurement unit$/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^unpacked/i)).toBeInTheDocument()
    expect(
      screen.getByLabelText(/expiration/i, { selector: 'button' }),
    ).toBeInTheDocument()

    // When the user turns Consumable off
    await user.click(consumable)

    // Then the measurement settings, the opened packs (Unpacked, Unpack,
    // Pack) and the expiration settings are hidden
    expect(
      screen.queryByRole('switch', { name: /track in measurement/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText(/^measurement unit$/i),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^unpacked/i)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^unpack$/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^pack$/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText(/expiration/i, { selector: 'button' }),
    ).not.toBeInTheDocument()
    // And the one stock field is now "Amount", not "Packed"
    expect(screen.getByLabelText(/^amount \(/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()

    // When the user turns it on again
    await user.click(consumable)

    // Then the fields show again with their old values
    expect(screen.getByLabelText(/^measurement unit$/i)).toHaveValue('g')
    expect(screen.getByLabelText(/^expires in/i)).toHaveValue(30)
  })

  it('user turning it off swaps the stock bar for squares before saving', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info', 'stock']}
        initialValues={{
          ...flour,
          targetUnit: 'package',
          targetQuantity: 4,
          packedQuantity: 2,
          unpackedQuantity: 0,
        }}
      />,
    )

    // Before: the progress bar, no squares
    expect(screen.queryAllByTestId('count-square')).toHaveLength(0)

    // When the user turns Consumable off
    await user.click(screen.getByRole('switch', { name: /^consumable$/i }))

    // Then the stock row draws one square per piece: 4 wanted, 2 filled
    const squares = screen.getAllByTestId('count-square')
    expect(squares).toHaveLength(4)
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(2)
  })

  it('user turning it off keeps the hidden values in what is saved', async () => {
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    render(
      <ItemForm
        onSubmit={onSubmit}
        onDirtyChange={vi.fn()}
        initialValues={{ ...flour, targetUnit: 'package' }}
      />,
    )
    await user.click(screen.getByRole('switch', { name: /^consumable$/i }))
    await user.click(screen.getByRole('button', { name: /save/i }))

    const values = elementAt(onSubmit.mock.calls, 0)[0]
    expect(values.consumable).toBe(false)
    expect(values.measurementUnitNames).toEqual({ en: 'g' })
    expect(values.amountPerPackage).toBe(500)
    expect(values.expirationMode).toBe('days from purchase')
    expect(values.estimatedDueDays).toBe(30)
  })

  it('user turning it off on an item tracked in grams moves it to packages and converts the amounts', async () => {
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    render(
      <ItemForm
        onSubmit={onSubmit}
        onDirtyChange={vi.fn()}
        sections={['info', 'stock']}
        initialValues={flour}
      />,
    )

    // When the user turns Consumable off
    await user.click(screen.getByRole('switch', { name: /^consumable$/i }))
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the item tracks in packages, and the amounts held in grams are
    // converted: 2000 g -> 4 packs, 500 g -> 1, 250 g -> 0.5, 100 g -> 0.2
    const values = elementAt(onSubmit.mock.calls, 0)[0]
    expect(values.consumable).toBe(false)
    expect(values.targetUnit).toBe('package')
    expect(values.targetQuantity).toBe(4)
    expect(values.refillThreshold).toBe(1)
    expect(values.unpackedQuantity).toBe(0.5)
    expect(values.consumeAmount).toBe(0.2)
    // The measurement unit itself is kept
    expect(values.measurementUnitNames).toEqual({ en: 'g' })
  })

  it('a stored false starts the switch off, and the form is not dirty', () => {
    const onDirtyChange = vi.fn()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        onDirtyChange={onDirtyChange}
        initialValues={{ ...flour, targetUnit: 'package', consumable: false }}
      />,
    )
    expect(
      screen.getByRole('switch', { name: /^consumable$/i }),
    ).not.toBeChecked()
    expect(onDirtyChange).not.toHaveBeenCalledWith(true)
  })
})

describe('ItemForm — the Amount field of a non-consumable item', () => {
  // Cups, already non-consumable, tracked in packages. Stocked 3 of 5,
  // refill below 2.
  const cups = {
    names: { en: 'Cups' },
    packageUnitNames: { en: 'cup' },
    measurementUnitNames: { en: 'ml' },
    amountPerPackage: 250,
    targetUnit: 'package' as const,
    targetQuantity: 5,
    refillThreshold: 2,
    packedQuantity: 3,
    unpackedQuantity: 0,
    consumeAmount: 1,
    consumable: false,
  }

  it('user sees one "Amount" field in the package unit, not Packed and Unpacked', () => {
    render(
      <ItemForm onSubmit={vi.fn()} sections={['stock']} initialValues={cups} />,
    )

    // One field, "Amount (cup)", holding the whole pieces
    expect(screen.getByLabelText(/^amount \(/i)).toHaveValue(3)
    expect(screen.queryByLabelText(/^packed/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^unpacked/i)).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /increase amount/i }),
    ).toBeInTheDocument()
    // And the stock row says the same as the card: "3 / 5 cup"
    expect(screen.getByText('3 / 5 cup')).toBeInTheDocument()
  })

  it('user sees Target and Refill in whole pieces of the package unit, not the measurement unit', async () => {
    const user = userEvent.setup()
    // An item still tracked in ml (only a hand-edited file can give this):
    // the labels must still say "cup", the unit the person counts in.
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['stock']}
        initialValues={{ ...cups, targetUnit: 'measurement' }}
      />,
    )
    expect(screen.getByLabelText(/^target quantity/i)).toBeInTheDocument()
    expect(
      screen.getByText((_, el) => el?.textContent === 'Target Quantity (cup)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        (_, el) => el?.textContent === 'Refill When Below (cup)',
      ),
    ).toBeInTheDocument()

    // And the steppers move by one whole piece
    const target = screen.getByLabelText(/^target quantity/i)
    expect(target).toHaveAttribute('step', '1')
    await user.click(screen.getByRole('button', { name: /increase refill/i }))
    expect(screen.getByLabelText(/^refill when below/i)).toHaveValue(3)
  })

  it('user typing a fraction into Target gets whole pieces, rounded up', async () => {
    const user = userEvent.setup()
    render(
      <ItemForm onSubmit={vi.fn()} sections={['stock']} initialValues={cups} />,
    )
    const target = screen.getByLabelText(/^target quantity/i)
    await user.clear(target)
    await user.type(target, '2.4')
    await user.tab()
    expect(target).toHaveValue(3)
  })
})

// Owner decisions P2 and P3 (plan task Q.4): Amount per Consume is a typed
// number inside a − / + stepper, and one press moves by a step that depends
// on the item, read from the form's LIVE values.
describe('ItemForm — the consume amount stepper', () => {
  const increase = () =>
    screen.getByRole('button', { name: 'Increase consume amount' })
  const consumeAmountInput = () => screen.getByLabelText(/amount per consume/i)

  // Tracked in grams, 500 g per package.
  const flour = {
    names: { en: 'Flour' },
    packageUnitNames: { en: 'bag' },
    measurementUnitNames: { en: 'g' },
    amountPerPackage: 500,
    targetUnit: 'measurement' as const,
    consumeAmount: 100,
  }

  it('user can step the consume amount on the Info tab and save it', async () => {
    // Given a package item with a consume amount of 1
    const user = userEvent.setup()
    const onSubmit = submitSpy()
    render(
      <ItemForm
        onSubmit={onSubmit}
        onDirtyChange={vi.fn()}
        sections={['info']}
        initialValues={{
          names: { en: 'Rice' },
          packageUnitNames: { en: 'bag' },
          targetUnit: 'package',
          consumeAmount: 1,
        }}
      />,
    )

    // When the user presses + and saves
    await user.click(increase())
    expect(consumeAmountInput()).toHaveValue(1.1)
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the saved consume amount is exactly 1.1
    expect(elementAt(onSubmit.mock.calls, 0)[0].consumeAmount).toBe(1.1)
  })

  it('user steps the consume amount by a tenth of a package on a measurement item', async () => {
    // Given flour tracked in grams, 500 g per package, 100 g per consume
    const user = userEvent.setup()
    render(
      <ItemForm onSubmit={vi.fn()} sections={['info']} initialValues={flour} />,
    )

    // When the user presses +
    await user.click(increase())

    // Then the consume amount moves by 50 g
    expect(consumeAmountInput()).toHaveValue(150)
  })

  it('user steps the consume amount by 1 on a measurement item with no amount per package', async () => {
    // Given an item tracked in grams with no package size
    const user = userEvent.setup()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info']}
        initialValues={{ ...flour, amountPerPackage: '', consumeAmount: 50 }}
      />,
    )

    // When the user presses +
    await user.click(increase())

    // Then the consume amount moves by 1 g
    expect(consumeAmountInput()).toHaveValue(51)
  })

  it('user sees the step follow a new amount per package before saving', async () => {
    // Given flour with 500 g per package
    const user = userEvent.setup()
    render(
      <ItemForm onSubmit={vi.fn()} sections={['info']} initialValues={flour} />,
    )

    // When the user changes the amount per package to 1000, then presses +
    const perPackage = screen.getByLabelText(/amount per package/i)
    await user.clear(perPackage)
    await user.type(perPackage, '1000')
    await user.click(increase())

    // Then + adds a tenth of the NEW package size: 100 g
    expect(consumeAmountInput()).toHaveValue(200)
  })

  it('user sees the step follow the Track in measurement switch', async () => {
    // Given flour tracked in packages: one press is 0.1 of a bag
    const user = userEvent.setup()
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info']}
        initialValues={{ ...flour, targetUnit: 'package', consumeAmount: 1 }}
      />,
    )
    await user.click(increase())
    expect(consumeAmountInput()).toHaveValue(1.1)

    // When the user turns "Track in measurement" on (1.1 bags is 550 g)
    await user.click(
      screen.getByRole('switch', { name: /track in measurement/i }),
    )
    expect(consumeAmountInput()).toHaveValue(550)

    // Then one press is a tenth of a package: 50 g
    await user.click(increase())
    expect(consumeAmountInput()).toHaveValue(600)
  })

  it('user sees the consume amount step buttons the same size as the Stock tab steppers', () => {
    // Given the Info and Stock sections together
    render(
      <ItemForm
        onSubmit={vi.fn()}
        sections={['info', 'stock']}
        initialValues={{ ...flour, targetUnit: 'package', consumeAmount: 1 }}
      />,
    )

    // Then the consume amount + is the same square as the packed +
    const packed = screen.getByRole('button', { name: 'Increase packed' })
    expect(sizeClasses(increase())).not.toHaveLength(0)
    expect(sizeClasses(increase())).toEqual(sizeClasses(packed))
  })
})
