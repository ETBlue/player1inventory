import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './MissingNameLine.stories'

const {
  WithProposal,
  NoProposal,
  Unit,
  VendorSameName,
  ReadOnly,
  Rejected,
  AiAndTemplate,
  AiSameAsTemplate,
  AiOnlyGoneAccount,
  NewSuggestionWhileTyping,
} = composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('MissingNameLine stories smoke tests', () => {
  it('WithProposal in TW names the field, the list and the source in TW', async () => {
    await i18n.changeLanguage('tw')
    render(<WithProposal />)
    const field = screen.getByLabelText('Milk的中文名稱', { selector: 'input' })
    expect(field).toHaveValue('牛奶')
    expect(field).toHaveAccessibleDescription('範例')
    await userEvent.click(field)
    expect(
      screen.getByRole('listbox', { name: 'Milk的中文名稱建議' }),
    ).toBeInTheDocument()
  })

  it('ReadOnly in TW keeps the proposal line with a full-width colon', async () => {
    await i18n.changeLanguage('tw')
    render(<ReadOnly />)
    expect(screen.getByText('建議：')).toBeInTheDocument()
    expect(screen.getByText('範例')).toBeInTheDocument()
  })

  it('WithProposal names the field and the buttons after the row and the language', async () => {
    render(<WithProposal />)
    expect(
      screen.getByLabelText('TW name of Milk', { selector: 'input' }),
    ).toHaveValue('牛奶')
    expect(screen.getByText('Template')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Approve the TW name of Milk' }),
    )
    expect(WithProposal.args.onApprove).toHaveBeenCalledTimes(1)
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Reject the proposal for the TW name of Milk',
      }),
    )
    expect(WithProposal.args.onReject).toHaveBeenCalledTimes(1)
  })

  it('NoProposal asks the person to type, with Approve off and no Reject', () => {
    render(<NoProposal />)
    expect(screen.getByText('No proposal. Type the name.')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Approve the EN name of 咖哩飯' }),
    ).toBeDisabled()
    expect(screen.queryByRole('button', { name: /reject/i })).toBeNull()
  })

  it('Unit names the item of the unit', () => {
    render(<Unit />)
    expect(screen.getByText('Package unit of Juice')).toBeInTheDocument()
    expect(
      screen.getByLabelText('TW name of bottle, the package unit of Juice', {
        selector: 'input',
      }),
    ).toBeInTheDocument()
  })

  it('VendorSameName shows the vendor name as stored', () => {
    render(<VendorSameName />)
    expect(screen.getAllByText('IKEA')[0]).toHaveClass('normal-case')
  })

  it('ReadOnly shows the proposal with no field and no buttons', () => {
    render(<ReadOnly />)
    expect(screen.getByText('牛奶')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('Rejected hides the proposal', () => {
    render(<Rejected />)
    expect(screen.queryByText('Template')).toBeNull()
    expect(
      screen.getByLabelText('TW name of Milk', { selector: 'input' }),
    ).toHaveValue('')
  })

  it('AiAndTemplate lists both proposals with their source when the field gets the focus, and a click picks one', async () => {
    // Given a line with an AI text in the field and a template proposal
    const user = userEvent.setup()
    render(<AiAndTemplate />)
    const field = screen.getByLabelText('TW name of Milk', {
      selector: 'input',
    })

    // Then the line under the field names the source of its text
    expect(field).toHaveAccessibleDescription('AI: Bea')

    // When the field gets the focus, the list opens with both proposals
    await user.click(field)
    const list = screen.getByRole('listbox', {
      name: 'Proposals for the TW name of Milk',
    })
    const options = within(list).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      '鮮奶 AI: Bea',
      '牛奶 Template',
    ])

    // When the person clicks the template proposal, its text is sent
    await user.click(within(list).getByRole('option', { name: /牛奶/ }))
    expect(AiAndTemplate.args.onChange).toHaveBeenCalledWith('牛奶')
  })

  it('AiAndTemplate picks with the keyboard too: ArrowDown, then Enter', async () => {
    const user = userEvent.setup()
    render(<AiAndTemplate />)
    const field = screen.getByLabelText('TW name of Milk', {
      selector: 'input',
    })
    field.focus()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(AiAndTemplate.args.onChange).toHaveBeenLastCalledWith('牛奶')
  })

  it('AiSameAsTemplate shows one option with both sources', async () => {
    const user = userEvent.setup()
    render(<AiSameAsTemplate />)
    await user.click(
      screen.getByLabelText('TW name of Milk', { selector: 'input' }),
    )
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('AI: Bea · Template')
  })

  it('AiOnlyGoneAccount says AI with no name, and offers Reject', () => {
    render(<AiOnlyGoneAccount />)
    expect(
      screen.getByLabelText('EN name of 咖哩飯', { selector: 'input' }),
    ).toHaveAccessibleDescription('AI')
    expect(
      screen.getByRole('button', {
        name: 'Reject the proposal for the EN name of 咖哩飯',
      }),
    ).toBeInTheDocument()
  })

  it('NewSuggestionWhileTyping keeps the typed text, marks the option New and names the cue', async () => {
    const user = userEvent.setup()
    render(<NewSuggestionWhileTyping />)
    const field = screen.getByLabelText('TW name of Milk', {
      selector: 'input',
    })

    // The typed text stays, with no source line, and the cue describes the field
    expect(field).toHaveValue('牛乳')
    expect(field).toHaveAccessibleDescription(
      'New A new AI suggestion arrived. Open the list to see it.',
    )

    // The AI option carries the New mark; the template option does not
    await user.click(field)
    const [ai, template] = screen.getAllByRole('option')
    expect(ai).toHaveTextContent('鮮奶 AI: Bea New')
    expect(template).not.toHaveTextContent('New')
  })

  it('a typed text has no source line', () => {
    render(<AiAndTemplate value="milk drink" />)
    expect(
      screen.getByLabelText('TW name of Milk', { selector: 'input' }),
    ).not.toHaveAttribute('aria-describedby')
  })
})
