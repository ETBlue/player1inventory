// The name field with the "Other languages" fold (catalog names, plan task
// F.1; design *The form*, decisions D3 and D5).
//
// Most tests run in a TW app, so a field that edits the wrong language, or
// that shows the EN name as a value, fails.
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { sameNames } from '@/lib/nameField'
import type { LocalizedNames } from '@/types'
import { LocalizedNameField } from './LocalizedNameField'

// A controlled host, like a form: it keeps the map and reports each change
function Host({
  initial,
  onChange,
  required,
  fold,
}: {
  initial: LocalizedNames
  onChange: (next: LocalizedNames) => void
  required?: boolean
  fold?: boolean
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
    />
  )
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
    expect(screen.getByText('其他語言 · Milk')).toBeInTheDocument()
    // And the fold is closed. (jsdom keeps the fold's input in the DOM,
    // so the `open` attribute is what tells closed from open.)
    expect(
      screen.getByText('其他語言 · Milk').closest('details'),
    ).not.toHaveAttribute('open')
  })

  it('user sees only "Other languages" when the other name is missing', () => {
    // Given a TW app and a row with only a TW name
    render(<Host initial={{ tw: '牛奶' }} onChange={vi.fn()} />)

    // Then the summary has no value after it
    expect(screen.getByText('其他語言')).toBeInTheDocument()
  })

  it('user can type in the fold, and only that language changes', async () => {
    // Given a TW app and a row with both names
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Host initial={{ en: 'Milk', tw: '牛奶' }} onChange={onChange} />)

    // When the user opens the fold and types a new EN name
    await user.click(screen.getByText('其他語言 · Milk'))
    expect(
      screen.getByText('其他語言 · Milk').closest('details'),
    ).toHaveAttribute('open')
    const english = screen.getByRole('textbox', { name: '名稱（英文）' })
    expect(english).toHaveValue('Milk')
    await user.clear(english)
    await user.type(english, 'Whole milk')

    // Then only `en` changed; the TW name and the TW field stay
    expect(lastCall(onChange)).toEqual({ en: 'Whole milk', tw: '牛奶' })
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('牛奶')
    // And the summary follows the new value
    expect(screen.getByText('其他語言 · Whole milk')).toBeInTheDocument()
  })

  it('user can add a name in the other language through the fold', async () => {
    // Given an EN app and a row with only an EN name
    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Host initial={{ en: 'Milk' }} onChange={onChange} />)

    // When the user opens the fold and types the TW name
    await user.click(screen.getByText('Other languages'))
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
    expect(screen.queryByText('其他語言')).not.toBeInTheDocument()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
  })
})
