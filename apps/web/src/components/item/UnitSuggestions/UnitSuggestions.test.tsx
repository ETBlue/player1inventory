// Unit suggestions (catalog names, plan task F.3). The tests mount the hook on
// the real `LocalizedNameField`, the way every caller uses it.
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { templateUnits } from '@/data/units'
import i18n from '@/i18n'
import type { LocalizedNames } from '@/types'
import { matchUnits, unitRowText, useUnitSuggestions } from './UnitSuggestions'

function UnitField({
  initial = {},
  onChange,
  enabled,
  fold,
}: {
  initial?: LocalizedNames
  onChange: (next: LocalizedNames) => void
  enabled?: boolean
  fold?: boolean
}) {
  const [value, setValue] = useState(initial)
  const change = (next: LocalizedNames) => {
    setValue(next)
    onChange(next)
  }
  const suggestions = useUnitSuggestions({
    value,
    onChange: change,
    ...(enabled !== undefined ? { enabled } : {}),
    ...(fold !== undefined ? { fold } : {}),
  })
  return (
    <LocalizedNameField
      id="unit"
      label="Unit"
      value={value}
      required={false}
      {...(fold !== undefined ? { fold } : {})}
      {...suggestions}
    />
  )
}

function renderField(props: Partial<Parameters<typeof UnitField>[0]> = {}) {
  const onChange = vi.fn<(next: LocalizedNames) => void>()
  render(<UnitField onChange={onChange} {...props} />)
  // An enabled field is a combobox, a turned-off one a plain textbox
  const input = screen.getByLabelText(/^unit$/i)
  return { onChange, input }
}

// The combobox role replaces the textbox role while enabled
function combobox() {
  return screen.getByRole('combobox', { name: /^unit$/i })
}

function optionTexts() {
  return within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((o) => o.textContent)
}

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('matchUnits', () => {
  it('finds the 20 rows named "piece" in EN', () => {
    // The table has 20 TW measure words that map to EN "piece"
    const pieces = templateUnits.filter((u) => u.names.en === 'piece')
    expect(pieces).toHaveLength(20)
    expect(matchUnits('piece')).toEqual(pieces)
  })

  // "jar" is a unit of its own since 2026-12-31 (owner request): 罐 is a
  // can and a jar
  it('finds the jar row by "jar", and both 罐 rows by 罐', () => {
    expect(matchUnits('jar').map((u) => u.key)).toEqual(['jar'])
    expect(matchUnits('罐').map((u) => u.key)).toEqual(['can', 'jar'])
  })

  it('matches either language, ignoring case and outer spaces', () => {
    expect(matchUnits(' ML ').map((u) => u.key)).toEqual(['ml'])
    expect(matchUnits('瓶').map((u) => u.key)).toEqual(['bottle'])
  })

  it('finds nothing for an empty text', () => {
    expect(matchUnits('')).toEqual([])
    expect(matchUnits('   ')).toEqual([])
  })

  it('reads a row in the app language first', () => {
    const ke = templateUnits.find((u) => u.key === 'piece-ke')
    expect(ke && unitRowText(ke.names, 'en')).toBe('piece · 顆')
    expect(ke && unitRowText(ke.names, 'tw')).toBe('顆 · piece')
  })
})

describe('useUnitSuggestions', () => {
  it('user typing "piece" in an EN app sees 20 rows', async () => {
    // Given an EN app and an empty unit field
    const user = userEvent.setup()
    renderField()

    // When the user types "piece"
    await user.type(combobox(), 'piece')

    // Then 20 rows show, each "piece · <TW word>"
    const texts = optionTexts()
    expect(texts).toHaveLength(20)
    expect(texts).toContain('piece · 顆')
    expect(texts).toContain('piece · 個')
    expect(combobox()).toHaveAttribute('aria-expanded', 'true')
  })

  it('user picks "piece · 顆" and both languages are set', async () => {
    // Given an EN app and "piece" typed
    const user = userEvent.setup()
    const { onChange } = renderField()
    await user.type(combobox(), 'piece')

    // When the user picks "piece · 顆"
    await user.click(screen.getByRole('option', { name: 'piece · 顆' }))

    // Then the field's whole map is the row's names, and the list closes
    expect(onChange).toHaveBeenLastCalledWith({ en: 'piece', tw: '顆' })
    expect(combobox()).toHaveValue('piece')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(combobox()).toHaveAttribute('aria-expanded', 'false')
    // The fold summary names the TW unit
    expect(screen.getByText('顆')).toBeInTheDocument()
  })

  it('a pick replaces a stored other language', async () => {
    // Given a TW unit already stored
    const user = userEvent.setup()
    const { onChange } = renderField({ initial: { tw: '罐' } })

    // When the user types "bott" in EN and picks the bottle row
    await user.type(combobox(), 'bott')
    await user.click(screen.getByRole('option', { name: 'bottle · 瓶' }))

    // Then the stored 罐 is replaced by the row's 瓶
    expect(onChange).toHaveBeenLastCalledWith({ en: 'bottle', tw: '瓶' })
  })

  it('user typing 瓶 in a TW app sees "瓶 · bottle"', async () => {
    // Given a TW app
    await i18n.changeLanguage('tw')
    const user = userEvent.setup()
    render(<UnitField onChange={vi.fn()} />)

    // When the user types 瓶
    await user.type(screen.getByRole('combobox', { name: /^unit$/i }), '瓶')

    // Then one row shows, in the TW-first order
    expect(optionTexts()).toEqual(['瓶 · bottle'])
  })

  it('user typing 罐 in a TW app sees both "罐 · can" and "罐 · jar"', async () => {
    // Given a TW app and an empty unit field
    await i18n.changeLanguage('tw')
    const user = userEvent.setup()
    const { onChange } = renderField()

    // When the user types 罐
    await user.type(combobox(), '罐')

    // Then both rows show, can first
    expect(optionTexts()).toEqual(['罐 · can', '罐 · jar'])

    // And a pick of the jar row sets both languages of that row
    await user.click(screen.getByRole('option', { name: '罐 · jar' }))
    expect(onChange).toHaveBeenLastCalledWith({ en: 'jar', tw: '罐' })
  })

  it('user can pick a row with the keyboard', async () => {
    // Given "piece" typed, with no row highlighted yet
    const user = userEvent.setup()
    const { onChange } = renderField()
    await user.type(combobox(), 'piece')
    expect(combobox()).not.toHaveAttribute('aria-activedescendant')

    // When the user presses ArrowDown twice
    await user.keyboard('{ArrowDown}{ArrowDown}')

    // Then the second row is the active one
    const second = screen.getAllByRole('option')[1]
    expect(second).toHaveAttribute('aria-selected', 'true')
    expect(combobox()).toHaveAttribute('aria-activedescendant', second?.id)

    // When the user presses Enter
    await user.keyboard('{Enter}')

    // Then that row is picked (table order: 個, then 顆)
    expect(onChange).toHaveBeenLastCalledWith({ en: 'piece', tw: '顆' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('ArrowUp from no highlight goes to the last row', async () => {
    const user = userEvent.setup()
    renderField()
    await user.type(combobox(), 'piece')
    await user.keyboard('{ArrowUp}')
    const options = screen.getAllByRole('option')
    expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true')
  })

  it('Enter with no highlighted row picks nothing', async () => {
    // Given "piece" typed and no row highlighted
    const user = userEvent.setup()
    const { onChange } = renderField()
    await user.type(combobox(), 'piece')
    onChange.mockClear()

    // When the user presses Enter
    await user.keyboard('{Enter}')

    // Then the typed text stays as it is, and the list stays open
    expect(onChange).not.toHaveBeenCalled()
    expect(combobox()).toHaveValue('piece')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('Escape closes the list, and ArrowDown opens it again', async () => {
    const user = userEvent.setup()
    renderField()
    await user.type(combobox(), 'piece')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getAllByRole('option')[0]).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('leaving the field closes the list', async () => {
    const user = userEvent.setup()
    renderField()
    await user.type(combobox(), 'piece')
    await user.tab()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('a press on a button below keeps the list until the release, so the click lands', async () => {
    // Given the list open, and a button below the field (a dialog's Create)
    const user = userEvent.setup()
    const onCreate = vi.fn()
    render(
      <>
        <UnitField onChange={vi.fn()} />
        <button type="button" onClick={onCreate}>
          Create
        </button>
      </>,
    )
    await user.type(combobox(), 'bo')
    const button = screen.getByRole('button', { name: 'Create' })

    // When the pointer goes down on the button and the input loses the focus
    await user.pointer({ keys: '[MouseLeft>]', target: button })

    // Then the list is still there, so the button has not moved
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    // When the pointer is released
    await user.pointer({ keys: '[/MouseLeft]', target: button })

    // Then the click reached the button, and the list closes after it
    expect(onCreate).toHaveBeenCalledTimes(1)
    await vi.waitFor(() =>
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
    )
  })

  it('a text that matches no row shows no list', async () => {
    const user = userEvent.setup()
    renderField()
    await user.type(combobox(), 'barrel')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(combobox()).toHaveAttribute('aria-expanded', 'false')
    expect(combobox()).not.toHaveAttribute('aria-controls')
  })

  it('typing in the fold does not open the list', async () => {
    // Given an EN unit that matches 20 rows, with the list closed
    const user = userEvent.setup()
    renderField({ initial: { en: 'piece' } })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    // When the user opens the fold and types a TW unit
    await user.click(screen.getByText(/^other languages/i))
    await user.type(
      screen.getByRole('textbox', { name: /unit \(traditional chinese\)/i }),
      '瓶',
    )

    // Then the list stays closed: the EN text did not change
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('a key pressed while an IME is composing is left to the IME', async () => {
    // Given "piece" typed and the list open
    const user = userEvent.setup()
    const { onChange } = renderField()
    await user.type(combobox(), 'piece')
    onChange.mockClear()

    // When ArrowDown and Enter come while the IME composes (isComposing, and
    // Safari's keyCode 229)
    fireEvent.keyDown(combobox(), { key: 'ArrowDown', isComposing: true })
    fireEvent.keyDown(combobox(), { key: 'ArrowDown', keyCode: 229 })
    fireEvent.keyDown(combobox(), { key: 'Enter', isComposing: true })

    // Then no row is highlighted and nothing is picked
    expect(combobox()).not.toHaveAttribute('aria-activedescendant')
    expect(onChange).not.toHaveBeenCalled()

    // And after the composition the same keys work (a control)
    fireEvent.keyDown(combobox(), { key: 'ArrowDown' })
    expect(combobox()).toHaveAttribute('aria-activedescendant')
  })

  it('user sees the list wait while an IME composes, and filter on the picked characters', async () => {
    // Given "ml" typed, so the list shows the ml row
    const user = userEvent.setup()
    renderField()
    await user.type(combobox(), 'ml')
    expect(optionTexts()).toEqual(['mL · 毫升'])

    // When Zhuyin composes ㄆ after it (no unit has "mlㄆ")
    fireEvent.compositionStart(combobox())
    fireEvent.change(combobox(), { target: { value: 'mlㄆ' } })

    // Then the field shows the half-composed text, and the list does not
    // empty out under it
    expect(combobox()).toHaveValue('mlㄆ')
    expect(optionTexts()).toEqual(['mL · 毫升'])

    // When the person picks 瓶 (the text is now 瓶)
    fireEvent.change(combobox(), { target: { value: '瓶' } })
    fireEvent.compositionEnd(combobox())

    // Then the list filters on the picked character
    expect(optionTexts()).toEqual(['bottle · 瓶'])
  })

  it('a press anywhere in the list keeps the focus on the input', async () => {
    // Given the list open
    const user = userEvent.setup()
    renderField()
    await user.type(combobox(), 'piece')
    const listbox = screen.getByRole('listbox')

    // When the list itself is pressed (its scrollbar, its border)
    const notPrevented = fireEvent.mouseDown(listbox)

    // Then the press does not move the focus, so the list stays open
    expect(notPrevented).toBe(false)
  })

  it('with no fold, typing after a pick keeps only the typed language', async () => {
    // Given a field with no fold, and "bottle · 瓶" picked
    const user = userEvent.setup()
    const { onChange } = renderField({ fold: false })
    await user.type(combobox(), 'bott')
    await user.click(screen.getByRole('option', { name: 'bottle · 瓶' }))
    expect(onChange).toHaveBeenLastCalledWith({ en: 'bottle', tw: '瓶' })

    // When the user clears the field and types "tin"
    await user.clear(combobox())
    await user.type(combobox(), 'tin')

    // Then the hidden 瓶 is gone: only the typed EN unit is kept
    expect(onChange).toHaveBeenLastCalledWith({ en: 'tin' })
  })

  it('with a fold, typing keeps the other language (it can be seen)', async () => {
    // A control for the test above
    const user = userEvent.setup()
    const { onChange } = renderField({ initial: { en: 'bottle', tw: '瓶' } })
    await user.type(combobox(), 's')
    expect(onChange).toHaveBeenLastCalledWith({ en: 'bottles', tw: '瓶' })
  })

  it('a turned-off field is a plain text field with no list', async () => {
    // Given a read-only or disabled field (enabled: false)
    const user = userEvent.setup()
    const { input } = renderField({ enabled: false })

    // When the user types "piece"
    await user.type(input, 'piece')

    // Then no combobox and no list
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
