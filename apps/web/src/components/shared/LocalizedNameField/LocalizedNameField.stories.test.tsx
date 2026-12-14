import { composeStories } from '@storybook/react'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './LocalizedNameField.stories'

const {
  TwBothNames,
  TwEnglishOnly,
  EnApp,
  CreateMode,
  WithWasLine,
  FoldOpenFromParent,
} = composeStories(stories)

function foldSummary(): HTMLElement {
  return screen.getByText(/^(其他語言|Other languages)/, {
    selector: 'summary',
  })
}

// The tests have no Storybook preview, so the story's `locale` global does
// not reach i18n: each test sets the language itself
afterEach(async () => {
  // Unmount first, so the language change renders nothing outside act()
  cleanup()
  await i18n.changeLanguage('en')
})

describe('LocalizedNameField stories smoke tests', () => {
  it('TwBothNames shows the TW name and the EN name in the summary', async () => {
    await i18n.changeLanguage('tw')
    render(<TwBothNames />)
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('牛奶')
    expect(foldSummary()).toHaveTextContent(/^其他語言 · Milk$/)
  })

  it('TwEnglishOnly shows an empty field with the EN name as placeholder', async () => {
    await i18n.changeLanguage('tw')
    render(<TwEnglishOnly />)
    const field = screen.getByRole('textbox', { name: '名稱' })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('placeholder', 'Milk')
    expect(foldSummary()).toHaveTextContent(/^其他語言 · Milk$/)
  })

  it('EnApp shows the EN name and the TW name in the summary', async () => {
    await i18n.changeLanguage('en')
    render(<EnApp />)
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Milk')
    expect(foldSummary()).toHaveTextContent(/^Other languages · 牛奶$/)
  })

  it('CreateMode shows one field and no fold', async () => {
    await i18n.changeLanguage('en')
    render(<CreateMode />)
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'placeholder',
      'e.g. Milk',
    )
    expect(document.querySelector('summary')).toBeNull()
  })

  it('WithWasLine shows the "Was" line under the field', async () => {
    await i18n.changeLanguage('en')
    render(<WithWasLine />)
    expect(screen.getByText('Was: milk')).toHaveAttribute('id', 'name-was')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'aria-describedby',
      'name-was',
    )
  })

  it('FoldOpenFromParent shows the fold open', async () => {
    await i18n.changeLanguage('en')
    render(<FoldOpenFromParent />)
    expect(foldSummary().closest('details')).toHaveAttribute('open')
  })
})

describe('LocalizedNameField proposal stories (plan PR M2c)', () => {
  const { TwEmptyWithProposals, FoldInputWithProposal, ReadOnlyWithProposals } =
    composeStories(stories)

  it('TwEmptyWithProposals lists both proposals with their source on focus', async () => {
    await i18n.changeLanguage('tw')
    const user = userEvent.setup()
    render(<TwEmptyWithProposals />)
    await user.click(screen.getByRole('combobox', { name: '名稱' }))
    const list = screen.getByRole('listbox', { name: '繁體中文名稱的候選詞' })
    const options = within(list).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      '鮮奶 AI：Bea',
      '牛奶 模版提供',
    ])
  })

  it('FoldInputWithProposal names both sources on one option', async () => {
    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    render(<FoldInputWithProposal />)
    await user.click(
      screen.getByRole('combobox', { name: 'Name (Traditional Chinese)' }),
    )
    expect(screen.getByRole('option')).toHaveTextContent(
      '牛奶 AI: Bea · Template',
    )
  })

  it('ReadOnlyWithProposals shows no dropdown', async () => {
    await i18n.changeLanguage('tw')
    const user = userEvent.setup()
    render(<ReadOnlyWithProposals />)
    await user.click(screen.getByRole('textbox', { name: '名稱' }))
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('LocalizedNameField Mixed story', () => {
  const { Mixed } = composeStories(stories)

  it('Mixed shows an empty field with the "Mixed" placeholder', () => {
    render(<Mixed />)
    const mixed = i18n.t('pantry.bulkEdit.mixed')
    const input = screen.getByLabelText('Package Unit')
    expect(input).toHaveValue('')
    expect(input).toHaveAttribute('placeholder', mixed)
  })
})
