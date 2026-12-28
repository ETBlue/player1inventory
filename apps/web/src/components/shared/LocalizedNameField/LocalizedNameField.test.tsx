// The name field with the "Other languages" fold (catalog names, plan task
// F.1; design *The form*, decisions D3 and D5).
//
// Most tests run in a TW app, so a field that edits the wrong language, or
// that shows the EN name as a value, fails.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { createRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { sameNames } from '@/lib/nameField'
import type { LocalizedNames } from '@/types'
import {
  LocalizedNameField,
  type LocalizedNameFieldProps,
} from './LocalizedNameField'

// A controlled host, like a form: it keeps the map and reports each change
function Host({
  initial,
  onChange,
  required,
  fold,
  extra,
}: {
  initial: LocalizedNames
  onChange: (next: LocalizedNames) => void
  required?: boolean
  fold?: boolean
  /** Any other prop of the field */
  extra?: Partial<LocalizedNameFieldProps>
}) {
  const [value, setValue] = useState(initial)
  return (
    <LocalizedNameField
      id="name"
      label="名稱"
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      {...(required !== undefined ? { required } : {})}
      {...(fold !== undefined ? { fold } : {})}
      {...extra}
    />
  )
}

// The fold's summary. Its value sits in its own span, so the text is
// matched on the whole `<summary>` element.
function foldSummary(): HTMLElement {
  return screen.getByText(/^(其他語言|Other languages)/, {
    selector: 'summary',
  })
}

function lastCall(onChange: ReturnType<typeof vi.fn>): LocalizedNames {
  const calls = onChange.mock.calls
  const last = calls[calls.length - 1]
  if (!last) throw new Error('onChange was never called')
  return last[0] as LocalizedNames
}

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('LocalizedNameField: the app-language field', () => {
  it('user sees the name in the app language in the field', () => {
    // Given a TW app and a row with both names
    render(<Host initial={{ en: 'Milk', tw: '牛奶' }} onChange={vi.fn()} />)

    // Then the field holds the TW name
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('牛奶')
  })

  it('user sees the other name as a placeholder, not as a value', () => {
    // Given a TW app and a row with only an EN name
    const onChange = vi.fn()
    render(<Host initial={{ en: 'Milk' }} onChange={onChange} />)

    // Then the field is empty, with the EN name as its placeholder
    const field = screen.getByRole('textbox', { name: '名稱' })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('placeholder', 'Milk')
    // And nothing was sent: the placeholder is not a value
    expect(onChange).not.toHaveBeenCalled()
  })

  it('user can type and erase without making the row dirty', async () => {
    // Given a TW app and a row with only an EN name
    const user = userEvent.setup()
    const onChange = vi.fn()
    const initial = { en: 'Milk' }
    render(<Host initial={initial} onChange={onChange} />)

    // When the user types one letter and erases it
    const field = screen.getByRole('textbox', { name: '名稱' })
    await user.type(field, 'x')
    await user.clear(field)

    // Then the map is the stored one again: no `tw` key, not dirty
    const last = lastCall(onChange)
    expect(Object.keys(last)).not.toContain('tw')
    expect(sameNames(last, initial)).toBe(true)
  })

  it('user can edit the app-language name and keep the other name', async () => {
    // Given a TW app and a row with both names
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Host initial={{ en: 'Milk', tw: '牛奶' }} onChange={onChange} />)

    // When the user types a new TW name
    const field = screen.getByRole('textbox', { name: '名稱' })
    await user.clear(field)
    await user.type(field, 'Oat milk')

    // Then the map keeps the EN name
    expect(lastCall(onChange)).toEqual({ en: 'Milk', tw: 'Oat milk' })
  })
})

describe('LocalizedNameField: the required rule (D5)', () => {
  it('user sees no error when only the other language has a name', () => {
    // Given a TW app and a row with only an EN name
    render(<Host initial={{ en: 'Milk' }} onChange={vi.fn()} />)

    // Then the empty TW field is not required and shows no error
    const field = screen.getByRole('textbox', { name: '名稱' })
    expect(field).not.toHaveAttribute('aria-required', 'true')
    expect(field).not.toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('此欄位為必填。')).not.toBeInTheDocument()
  })

  it('user sees the required error when no language has a name', async () => {
    // Given a TW app and a row with only a TW name
    const user = userEvent.setup()
    render(<Host initial={{ tw: '牛奶' }} onChange={vi.fn()} />)
    const field = screen.getByRole('textbox', { name: '名稱' })
    expect(screen.queryByText('此欄位為必填。')).not.toBeInTheDocument()

    // When the user empties the only name
    await user.clear(field)

    // Then the field is required and shows the error
    expect(field).toHaveAttribute('aria-required', 'true')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('此欄位為必填。')).toBeInTheDocument()
  })

  it('user sees no error on an empty field that is not required', () => {
    // Given a unit field (`required={false}`) with no unit at all
    render(<Host initial={{}} onChange={vi.fn()} required={false} />)

    // Then it shows no error
    const field = screen.getByRole('textbox', { name: '名稱' })
    expect(field).not.toHaveAttribute('aria-required', 'true')
    expect(screen.queryByText('此欄位為必填。')).not.toBeInTheDocument()
  })

  it('shows the error text the form gives instead of the default one', () => {
    // Given a form with its own error text
    render(
      <LocalizedNameField
        id="name"
        label="名稱"
        value={{}}
        onChange={vi.fn()}
        error="請輸入名稱"
      />,
    )

    // Then the form's text shows, not the default one
    expect(screen.getByText('請輸入名稱')).toBeInTheDocument()
    expect(screen.queryByText('此欄位為必填。')).not.toBeInTheDocument()
  })
})

describe('LocalizedNameField: the "Other languages" fold (D3)', () => {
  it('user sees the fold closed, with the other name in its summary', () => {
    // Given a TW app and a row with both names
    render(<Host initial={{ en: 'Milk', tw: '牛奶' }} onChange={vi.fn()} />)

    // Then the summary names the other value
    expect(foldSummary()).toHaveTextContent(/^其他語言 · Milk$/)
    // And the fold is closed. (jsdom keeps the fold's input in the DOM,
    // so the `open` attribute is what tells closed from open.)
    expect(foldSummary().closest('details')).not.toHaveAttribute('open')
  })

  it('user sees only "Other languages" when the other name is missing', () => {
    // Given a TW app and a row with only a TW name
    render(<Host initial={{ tw: '牛奶' }} onChange={vi.fn()} />)

    // Then the summary has no value after it
    expect(foldSummary()).toHaveTextContent(/^其他語言$/)
  })

  it('user can type in the fold, and only that language changes', async () => {
    // Given a TW app and a row with both names
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Host initial={{ en: 'Milk', tw: '牛奶' }} onChange={onChange} />)

    // When the user opens the fold and types a new EN name
    await user.click(foldSummary())
    expect(foldSummary().closest('details')).toHaveAttribute('open')
    const english = screen.getByRole('textbox', { name: '名稱（英文）' })
    expect(english).toHaveValue('Milk')
    await user.clear(english)
    await user.type(english, 'Whole milk')

    // Then only `en` changed; the TW name and the TW field stay
    expect(lastCall(onChange)).toEqual({ en: 'Whole milk', tw: '牛奶' })
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('牛奶')
    // And the summary follows the new value
    expect(foldSummary()).toHaveTextContent(/^其他語言 · Whole milk$/)
  })

  it('user can add a name in the other language through the fold', async () => {
    // Given an EN app and a row with only an EN name
    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Host initial={{ en: 'Milk' }} onChange={onChange} />)

    // When the user opens the fold and types the TW name
    await user.click(foldSummary())
    await user.type(
      screen.getByRole('textbox', { name: '名稱 (Traditional Chinese)' }),
      '牛奶',
    )

    // Then the map has both names
    expect(lastCall(onChange)).toEqual({ en: 'Milk', tw: '牛奶' })
  })

  it('user sees no fold in a create dialog', () => {
    // Given a create dialog (`fold={false}`)
    render(<Host initial={{}} onChange={vi.fn()} fold={false} />)

    // Then there is only the app-language field
    expect(document.querySelector('summary')).toBeNull()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
  })
})

describe('LocalizedNameField: review fixes', () => {
  it('user hears the required error as the description of the field', async () => {
    // Given a TW app and a row with only a TW name
    const user = userEvent.setup()
    render(<Host initial={{ tw: '牛奶' }} onChange={vi.fn()} />)
    const field = screen.getByRole('textbox', { name: '名稱' })
    expect(field).not.toHaveAttribute('aria-describedby')

    // When the user empties the only name
    await user.clear(field)

    // Then the error is the field's accessible description
    expect(field).toHaveAccessibleDescription('此欄位為必填。')
    expect(screen.getByText('此欄位為必填。')).toHaveAttribute(
      'id',
      'name-error',
    )
  })

  it("keeps the caller's aria-describedby beside the error", () => {
    // Given a caller hint and an empty required map
    render(
      <>
        <p id="hint">提示</p>
        <Host
          initial={{}}
          onChange={vi.fn()}
          extra={{ inputProps: { 'aria-describedby': 'hint' } }}
        />
      </>,
    )

    // Then the description holds both
    expect(
      screen.getByRole('textbox', { name: '名稱' }),
    ).toHaveAccessibleDescription('提示 此欄位為必填。')
  })

  it('user sees the other name win over the placeholder prop (D5)', () => {
    // Given a TW app, a row with only an EN name, and a form placeholder
    render(
      <Host
        initial={{ en: 'Milk' }}
        onChange={vi.fn()}
        extra={{ placeholder: 'e.g. x' }}
      />,
    )

    // Then the placeholder is the EN name, not the form's text
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'placeholder',
      'Milk',
    )
  })

  it('shows the placeholder prop when no other name exists', () => {
    // Given a TW app and an empty map
    render(
      <Host
        initial={{}}
        onChange={vi.fn()}
        required={false}
        extra={{ placeholder: 'e.g. x' }}
      />,
    )

    // Then the form's placeholder shows
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'placeholder',
      'e.g. x',
    )
  })

  it('user who may only read sees read-only inputs in the fold too', async () => {
    // Given a read-only field
    const user = userEvent.setup()
    render(
      <Host
        initial={{ en: 'Milk', tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{ readOnly: true }}
      />,
    )

    // When the user opens the fold
    await user.click(foldSummary())

    // Then both inputs are read only
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'readonly',
    )
    expect(
      screen.getByRole('textbox', { name: '名稱（英文）' }),
    ).toHaveAttribute('readonly')
  })

  it('a disabled field disables the fold inputs too', async () => {
    // Given a disabled field
    const user = userEvent.setup()
    render(
      <Host
        initial={{ en: 'Milk', tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{ disabled: true }}
      />,
    )

    // When the fold is opened
    await user.click(foldSummary())

    // Then both inputs are disabled
    expect(screen.getByRole('textbox', { name: '名稱' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: '名稱（英文）' })).toBeDisabled()
  })

  it('gives the summary value the input classes', () => {
    // Given a field whose inputs are capitalized
    render(
      <Host
        initial={{ en: 'milk', tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{ inputClassName: 'capitalize' }}
      />,
    )

    // Then the other name in the summary has the same class
    expect(within(foldSummary()).getByText('milk')).toHaveClass('capitalize')
  })

  it('passes inputProps and the ref to the app-language input', async () => {
    // Given a caller that needs a combobox, like a suggestion list
    const user = userEvent.setup()
    const ref = createRef<HTMLInputElement>()
    const onFocus = vi.fn()
    render(
      <LocalizedNameField
        ref={ref}
        id="name"
        label="名稱"
        value={{ tw: '牛奶' }}
        onChange={vi.fn()}
        inputProps={{
          role: 'combobox',
          'aria-expanded': false,
          'aria-controls': 'name-list',
          'aria-autocomplete': 'list',
          autoComplete: 'off',
          onFocus,
        }}
      />,
    )

    // Then the attributes and the ref reach the app-language input
    const field = screen.getByRole('combobox', { name: '名稱' })
    expect(ref.current).toBe(field)
    expect(field).toHaveAttribute('aria-expanded', 'false')
    expect(field).toHaveAttribute('aria-controls', 'name-list')
    expect(field).toHaveAttribute('aria-autocomplete', 'list')
    expect(field).toHaveAttribute('autocomplete', 'off')
    await user.click(field)
    expect(onFocus).toHaveBeenCalled()
  })

  it('calls onKeyDown on the app-language input', async () => {
    // Given a create dialog that saves on Enter
    const user = userEvent.setup()
    const onKeyDown = vi.fn()
    render(
      <Host
        initial={{ tw: '牛奶' }}
        onChange={vi.fn()}
        fold={false}
        extra={{ onKeyDown }}
      />,
    )

    // When the user presses Enter in the field
    await user.type(screen.getByRole('textbox', { name: '名稱' }), '{Enter}')

    // Then the handler got the Enter key
    expect(onKeyDown).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'Enter' }),
    )
  })

  it('does not pass on a key pressed while an IME composes', () => {
    // Given a create dialog that saves on Enter (New recipe, Add shelf)
    const onKeyDown = vi.fn()
    render(
      <Host
        initial={{ tw: '牛奶' }}
        onChange={vi.fn()}
        fold={false}
        extra={{ onKeyDown }}
      />,
    )
    const field = screen.getByRole('textbox', { name: '名稱' })

    // When Enter comes while the IME composes (isComposing; Safari sends
    // keyCode 229 instead): the Enter that picks the characters
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 })

    // Then the dialog's handler never sees it
    expect(onKeyDown).not.toHaveBeenCalled()

    // And a plain Enter still reaches it (the positive control)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })
})

describe('LocalizedNameField: the description line and the controlled fold', () => {
  it('shows the description under the input and names it in aria-describedby', () => {
    // Given a field with a "Was" line
    render(
      <Host
        initial={{ tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{ description: 'Was: milk' }}
      />,
    )

    // Then the line is a <p id="name-was"> that the input names
    const line = screen.getByText('Was: milk')
    expect(line.tagName).toBe('P')
    expect(line).toHaveAttribute('id', 'name-was')
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'aria-describedby',
      'name-was',
    )
  })

  it('names the description before the error', () => {
    // Given a field with a "Was" line and an error
    render(
      <Host
        initial={{ tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{ description: 'Was: milk', error: 'Too long' }}
      />,
    )

    // Then the description id comes first, then the error id
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'aria-describedby',
      'name-was name-error',
    )
  })

  it('keeps inputProps aria-describedby first', () => {
    // Given a caller's own description id and a "Was" line
    render(
      <Host
        initial={{ tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{
          description: 'Was: milk',
          inputProps: { 'aria-describedby': 'hint' },
        }}
      />,
    )

    // Then the caller's id comes first
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'aria-describedby',
      'hint name-was',
    )
  })

  it('opens the fold when foldOpen turns true', () => {
    // Given a controlled fold that is closed
    const { rerender } = render(
      <LocalizedNameField
        id="name"
        label="名稱"
        value={{ en: 'Milk', tw: '牛奶' }}
        onChange={vi.fn()}
        foldOpen={false}
      />,
    )
    const details = foldSummary().closest('details')
    expect(details).not.toHaveAttribute('open')

    // When the caller opens it
    rerender(
      <LocalizedNameField
        id="name"
        label="名稱"
        value={{ en: 'Milk', tw: '牛奶' }}
        onChange={vi.fn()}
        foldOpen
      />,
    )

    // Then the <details> is open
    expect(details).toHaveAttribute('open')
  })

  it('tells the caller when the person toggles the fold', async () => {
    // Given a controlled host that follows the field's report
    const onFoldOpenChange = vi.fn()
    function FoldHost() {
      const [open, setOpen] = useState(false)
      return (
        <LocalizedNameField
          id="name"
          label="名稱"
          value={{ en: 'Milk', tw: '牛奶' }}
          onChange={vi.fn()}
          foldOpen={open}
          onFoldOpenChange={(next) => {
            setOpen(next)
            onFoldOpenChange(next)
          }}
        />
      )
    }
    render(<FoldHost />)

    // When the person clicks the summary
    await userEvent.click(foldSummary())

    // Then the caller hears "open"
    expect(onFoldOpenChange).toHaveBeenCalledWith(true)
    expect(foldSummary().closest('details')).toHaveAttribute('open')
  })

  it('works as today with no foldOpen', async () => {
    // Given a field with no foldOpen
    render(<Host initial={{ en: 'Milk', tw: '牛奶' }} onChange={vi.fn()} />)
    const details = foldSummary().closest('details')
    expect(details).not.toHaveAttribute('open')

    // When the person clicks the summary
    await userEvent.click(foldSummary())

    // Then the fold opens on its own
    expect(details).toHaveAttribute('open')
  })
})

describe('LocalizedNameField with Mixed values', () => {
  it('user sees the "Mixed" placeholder and hears it as the description', () => {
    // Given the picked items hold different units (bulk edit, design B9)
    render(
      <LocalizedNameField
        id="unit"
        label="Package Unit"
        value={{}}
        onChange={vi.fn()}
        required={false}
        placeholder="e.g. bottle"
        mixed
      />,
    )

    // Then "Mixed" wins over the caller's placeholder, and is the description
    const mixed = i18n.t('pantry.bulkEdit.mixed')
    const input = screen.getByLabelText('Package Unit')
    expect(input).toHaveAttribute('placeholder', mixed)
    expect(input).toHaveAccessibleDescription(mixed)
  })
})

// A form that mounts after its data has loaded must not take the focus from
// a field the person is already in, for example the title switcher's search
// box (bug doc docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md).
describe('LocalizedNameField: autoFocus when idle', () => {
  it('user gets the focus in the name field when nothing else has it', () => {
    // Given nothing has the focus
    // When the field mounts with autoFocus="whenIdle"
    render(
      <Host
        initial={{ tw: '牛奶' }}
        onChange={vi.fn()}
        extra={{ autoFocus: 'whenIdle' }}
      />,
    )

    // Then the app-language input has the focus
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveFocus()
  })

  it('user keeps the focus in another field when the name field mounts late', () => {
    // Given the person is typing in a search box
    const { rerender } = render(
      <div>
        <input aria-label="Search tags" />
      </div>,
    )
    const search = screen.getByRole('textbox', { name: 'Search tags' })
    search.focus()

    // When the form's name field mounts afterwards
    rerender(
      <div>
        <input aria-label="Search tags" />
        <Host
          initial={{ tw: '牛奶' }}
          onChange={vi.fn()}
          extra={{ autoFocus: 'whenIdle' }}
        />
      </div>,
    )

    // Then the search box still has the focus
    expect(search).toHaveFocus()
  })
})

describe('LocalizedNameField: autoFocus when idle, in a dialog', () => {
  it('user gets the focus in the name field when the dialog had put it on its own button', () => {
    // Given a dialog whose close button has the focus (Radix's first focus)
    const { rerender } = render(
      <div role="dialog" aria-label="Add tag">
        <button type="button">Close</button>
      </div>,
    )
    screen.getByRole('button', { name: 'Close' }).focus()

    // When the form's name field mounts inside the same dialog
    rerender(
      <div role="dialog" aria-label="Add tag">
        <button type="button">Close</button>
        <Host
          initial={{ tw: '牛奶' }}
          onChange={vi.fn()}
          extra={{ autoFocus: 'whenIdle' }}
        />
      </div>,
    )

    // Then the name field has the focus
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveFocus()
  })
})
