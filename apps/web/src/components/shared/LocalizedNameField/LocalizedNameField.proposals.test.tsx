// The name proposals dropdown of `LocalizedNameField` (catalog templates
// plan PR M2c): the pick, the source of each option, the "New" mark, and
// no dropdown on a read-only field.
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { NameFieldProposals } from '@/lib/nameProposals'
import type { LocalizedNames } from '@/types'
import { LocalizedNameField } from './LocalizedNameField'

function Field({
  proposals,
  readOnly,
  initial = { en: 'Milk' },
  autoFocus,
}: {
  proposals: NameFieldProposals
  readOnly?: boolean
  initial?: LocalizedNames
  autoFocus?: boolean
}) {
  const [value, setValue] = useState<LocalizedNames>(initial)
  return (
    <>
      <LocalizedNameField
        id="name"
        label="Name"
        value={value}
        onChange={setValue}
        proposals={proposals}
        readOnly={readOnly}
        autoFocus={autoFocus}
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  )
}

const AI_AND_TEMPLATE: NameFieldProposals = {
  tw: [
    { source: 'ai', text: '鮮奶', by: 'Bea', suggestionKey: 's1:鮮奶' },
    { source: 'template', text: '牛奶' },
  ],
}

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  // Unmount first, so the language change renders nothing outside act()
  cleanup()
  await i18n.changeLanguage('en')
})

describe('LocalizedNameField proposals', () => {
  it('user can pick a proposal with a click, and the field gets its text', async () => {
    // Given a row with only an EN name, and two proposals for the TW name
    const user = userEvent.setup()
    render(<Field proposals={AI_AND_TEMPLATE} />)
    const field = screen.getByRole('combobox', { name: 'Name' })

    // When the person focuses the empty field and clicks the template option
    await user.click(field)
    await user.click(screen.getByRole('option', { name: /牛奶/ }))

    // Then the field holds the template text, the EN name stays, and the
    // list is closed
    expect(field).toHaveValue('牛奶')
    expect(screen.getByTestId('value')).toHaveTextContent(
      '{"en":"Milk","tw":"牛奶"}',
    )
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  // A unit like 罐 has two template proposals (can, jar) since 2026-12-31.
  // Each option needs its own key and id, or the keys pick the wrong one.
  it('user can pick the second of two template proposals with the arrow keys', async () => {
    // Given two template proposals for the TW name
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    render(
      <Field
        proposals={{
          tw: [
            { source: 'template', text: '牛奶' },
            { source: 'template', text: '鮮奶' },
          ],
        }}
      />,
    )
    const field = screen.getByRole('combobox', { name: 'Name' })

    // When the person opens the list and picks the second option
    await user.click(field)
    expect(
      within(screen.getByRole('listbox')).getAllByRole('option'),
    ).toHaveLength(2)
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    // Then the field holds the second text, and React saw no repeated key
    expect(field).toHaveValue('鮮奶')
    const repeatedKey = errors.mock.calls.filter((call) =>
      String(call[0]).includes('two children with the same key'),
    )
    errors.mockRestore()
    expect(repeatedKey).toEqual([])
  })

  it('user can pick a proposal with the arrow keys and Enter', async () => {
    const user = userEvent.setup()
    render(<Field proposals={AI_AND_TEMPLATE} />)
    const field = screen.getByRole('combobox', { name: 'Name' })

    await user.click(field)
    await user.keyboard('{ArrowDown}{Enter}')

    expect(field).toHaveValue('鮮奶')
  })

  it('user sees the source of each proposal', async () => {
    const user = userEvent.setup()
    render(<Field proposals={AI_AND_TEMPLATE} />)
    await user.click(screen.getByRole('combobox', { name: 'Name' }))

    const list = screen.getByRole('listbox')
    const [ai, template] = within(list).getAllByRole('option')
    expect(ai).toHaveTextContent('AI：Bea')
    expect(template).toHaveTextContent('模版提供')
    expect(template).not.toHaveTextContent('AI')
  })

  it('a proposal from a deleted account says "AI" alone', async () => {
    const user = userEvent.setup()
    render(
      <Field
        proposals={{
          tw: [{ source: 'ai', text: '鮮奶', by: null, suggestionKey: 's:x' }],
        }}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Name' }))
    expect(screen.getByRole('option')).toHaveTextContent(/^鮮奶 AI$/)
  })

  it('the field is not filled before the person picks', () => {
    render(<Field proposals={AI_AND_TEMPLATE} />)
    expect(screen.getByRole('combobox', { name: 'Name' })).toHaveValue('')
  })

  it('the focus of autoFocus on mount does not open the list', () => {
    render(<Field proposals={AI_AND_TEMPLATE} autoFocus />)
    expect(screen.getByRole('combobox', { name: 'Name' })).toHaveFocus()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('a household member (read only) gets no dropdown', async () => {
    const user = userEvent.setup()
    render(<Field proposals={AI_AND_TEMPLATE} readOnly />)
    // Something present first: the read-only field itself
    const field = screen.getByRole('textbox', { name: 'Name' })
    await user.click(field)
    await user.keyboard('{ArrowDown}')
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('user sees "New" on an AI suggestion that arrived after they typed', async () => {
    // Given a field with only a template proposal, and the person typed
    const user = userEvent.setup()
    const { rerender } = render(
      <Field proposals={{ tw: [{ source: 'template', text: '牛奶' }] }} />,
    )
    const field = screen.getByRole('combobox', { name: 'Name' })
    await user.type(field, '奶')
    expect(screen.queryByText('新')).toBeNull()

    // When an AI suggestion arrives live
    rerender(<Field proposals={AI_AND_TEMPLATE} />)

    // Then a cue under the field says so, the field names it, and the typed
    // text stays
    const cue = screen.getByText(
      '有新的 AI 建議用詞。打開清單就能看到。',
    ).parentElement
    expect(cue).toHaveAttribute('data-new-suggestion')
    expect(field.getAttribute('aria-describedby')).toContain(cue?.id)
    expect(field).toHaveValue('奶')

    // And its option carries the mark; the template option does not
    await user.keyboard('{ArrowDown}')
    const [ai, template] = screen.getAllByRole('option')
    expect(ai).toHaveTextContent('新')
    expect(template).not.toHaveTextContent('新')

    // A pick of the AI option clears the mark
    await user.click(screen.getByRole('option', { name: /鮮奶/ }))
    expect(field).toHaveValue('鮮奶')
    expect(
      screen.queryByText('有新的 AI 建議用詞。打開清單就能看到。'),
    ).toBeNull()
  })

  it('an AI suggestion that was there before the person typed is not new', async () => {
    const user = userEvent.setup()
    render(<Field proposals={AI_AND_TEMPLATE} />)
    await user.type(screen.getByRole('combobox', { name: 'Name' }), '奶')
    expect(screen.getAllByRole('option')[0]).not.toHaveTextContent('新')
    expect(
      screen.queryByText('有新的 AI 建議用詞。打開清單就能看到。'),
    ).toBeNull()
  })

  it('the fold input of the empty language holds the dropdown in an EN app', async () => {
    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    render(<Field proposals={AI_AND_TEMPLATE} />)
    // The EN name is filled: its input is a plain text box
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Milk')
    const fold = screen.getByRole('combobox', {
      name: 'Name (Traditional Chinese)',
    })
    await user.click(fold)
    await user.click(screen.getByRole('option', { name: /鮮奶/ }))
    expect(fold).toHaveValue('鮮奶')
    expect(screen.getByTestId('value')).toHaveTextContent(
      '{"en":"Milk","tw":"鮮奶"}',
    )
  })
})
