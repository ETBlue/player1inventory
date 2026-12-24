import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import i18n from '@/i18n'
import type {
  TemplateKind,
  TemplateSuggestion,
} from '@/lib/templateSuggestions'
import type { LocalizedNames } from '@/types'
import { useTemplateSuggestions } from './TemplateSuggestions'

// The real field with the real hook, the way the forms use it.
function Harness({
  kind = 'item',
  initial = {},
  onPick,
  enabled = true,
  onKeyDown,
  onValue,
}: {
  kind?: TemplateKind
  initial?: LocalizedNames
  onPick?: (entry: TemplateSuggestion) => void
  enabled?: boolean
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
  onValue?: (value: LocalizedNames) => void
}) {
  const [value, setValue] = useState(initial)
  const suggestions = useTemplateSuggestions({
    kind,
    value,
    onChange: (next) => {
      setValue(next)
      onValue?.(next)
    },
    onPick,
    enabled,
    onKeyDown,
  })
  return (
    <LocalizedNameField
      id="name"
      label="Name"
      value={value}
      readOnly={!enabled}
      {...suggestions}
    />
  )
}

const nameInput = () => screen.getByRole('textbox', { name: /^name$/i })
const combo = () => screen.getByRole('combobox', { name: /^name$/i })

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('useTemplateSuggestions', () => {
  it('user sees 牛奶 · Milk while typing "milk" in a TW app', async () => {
    // Given an item name field in a TW app, with templates offered
    const user = userEvent.setup()
    render(<Harness onPick={vi.fn()} />)

    // When the person types the EN name
    await user.type(combo(), 'milk')

    // Then the list shows the template, the app-language name first
    const list = screen.getByRole('listbox')
    expect(
      within(list).getByRole('option', { name: '牛奶 · Milk' }),
    ).toBeInTheDocument()
    expect(combo()).toHaveAttribute('aria-expanded', 'true')
  })

  it('user sees only templates of the field’s own kind', async () => {
    const user = userEvent.setup()
    // An item field: "Snacks" is a tag, not an item
    const { unmount } = render(<Harness kind="item" onPick={vi.fn()} />)
    await user.type(combo(), 'Snacks')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    unmount()

    // A tag field offers it
    render(<Harness kind="tag" onPick={vi.fn()} />)
    await user.type(combo(), 'Snacks')
    expect(
      screen.getByRole('option', { name: '零食 · Snacks' }),
    ).toBeInTheDocument()
  })

  it('a pick does not change the field: it hands the entry to onPick', async () => {
    // Given the list for "milk"
    const user = userEvent.setup()
    const onPick = vi.fn()
    const onValue = vi.fn()
    render(<Harness onPick={onPick} onValue={onValue} />)
    await user.type(combo(), 'milk')
    onValue.mockClear()

    // When the person clicks the row
    await user.click(screen.getByRole('option', { name: '牛奶 · Milk' }))

    // Then onPick gets the milk template, and the field keeps what was typed
    expect(onPick).toHaveBeenCalledTimes(1)
    const entry = onPick.mock.calls[0]?.[0] as TemplateSuggestion
    expect(entry.kind).toBe('item')
    expect(entry.key).toBe('milk')
    expect(onValue).not.toHaveBeenCalled()
    expect(combo()).toHaveValue('milk')
    // And the list is closed
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('Enter picks the highlighted row only', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const onKeyDown = vi.fn()
    render(<Harness onPick={onPick} onKeyDown={onKeyDown} />)
    await user.type(combo(), 'milk')

    // No row highlighted: Enter goes to the caller (a dialog saves)
    await user.keyboard('{Enter}')
    expect(onPick).not.toHaveBeenCalled()
    expect(onKeyDown).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'Enter' }),
    )
    onKeyDown.mockClear()

    // A highlighted row: Enter picks it, and the caller does not see it
    await user.type(combo(), 'x{Backspace}')
    await user.keyboard('{ArrowDown}')
    expect(combo()).toHaveAttribute('aria-activedescendant')
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(
      onKeyDown.mock.calls.some(([e]) => (e as KeyboardEvent).key === 'Enter'),
    ).toBe(false)
    expect(combo()).toHaveValue('milk')
  })

  it('a key pressed while an IME composes goes to the IME only', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const onKeyDown = vi.fn()
    render(<Harness onPick={onPick} onKeyDown={onKeyDown} />)
    await user.type(combo(), 'milk')
    await user.keyboard('{ArrowDown}')
    onKeyDown.mockClear()

    // The Enter that ends a Zhuyin word
    fireEvent.keyDown(combo(), { key: 'Enter', keyCode: 229 })

    expect(onPick).not.toHaveBeenCalled()
    expect(onKeyDown).not.toHaveBeenCalled()
  })

  it('user sees the list wait while an IME composes, and filter on the picked characters', async () => {
    // Given 豆 typed in a TW app, so the list shows the 豆 templates
    const onPick = vi.fn()
    render(<Harness onPick={onPick} />)
    fireEvent.change(combo(), { target: { value: '豆' } })
    const before = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(before).toContain('豆漿 · Soy Milk')

    // When Zhuyin composes ㄐ after it (no template has "豆ㄐ")
    fireEvent.compositionStart(combo())
    fireEvent.change(combo(), { target: { value: '豆ㄐ' } })

    // Then the field shows it, and the list does not change under it
    expect(combo()).toHaveValue('豆ㄐ')
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(before)

    // When the person picks 漿
    fireEvent.change(combo(), { target: { value: '豆漿' } })
    fireEvent.compositionEnd(combo())

    // Then the list filters on the picked word (豆漿（無糖）, a row of the
    // medicine, drinks and kitchen batch, contains it too)
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['豆漿 · Soy Milk', '豆漿（無糖） · Soy Milk (Unsweetened)'])
  })

  it('shows no list without onPick (a household member)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(nameInput(), 'milk')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('shows no list on a read-only field', () => {
    render(
      <Harness onPick={vi.fn()} enabled={false} initial={{ tw: '牛奶' }} />,
    )
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('a change in the fold does not open the list', async () => {
    const user = userEvent.setup()
    render(<Harness onPick={vi.fn()} initial={{ tw: '鮮奶' }} />)
    await user.click(screen.getByText(/其他語言/))
    await user.type(screen.getByRole('textbox', { name: /英文/ }), 'milk')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
