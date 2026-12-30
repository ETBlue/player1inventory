import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './MissingNameLine.stories'

const {
  WithProposal,
  NoProposal,
  Unit,
  UnitTwoProposals,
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
  it('WithProposal in TW names the field in TW and uses a full-width colon', async () => {
    await i18n.changeLanguage('tw')
    render(<WithProposal />)
    expect(
      screen.getByLabelText('Milk的中文名稱', { selector: 'input' }),
    ).toHaveValue('牛奶')
    expect(screen.getByText('候選詞：')).toBeInTheDocument()
    expect(screen.getByText('模版提供')).toBeInTheDocument()
    // No space after the full-width colon; one before the source
    expect(document.querySelector('[data-proposal-line]')).toHaveTextContent(
      /^候選詞：牛奶 · 模版提供$/,
      { normalizeWhitespace: false },
    )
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

  it('user sees both "can" and "jar" for the TW unit 罐, and can pick "jar"', async () => {
    // Given a unit line 罐 with two template proposals and an empty field
    const user = userEvent.setup()
    render(<UnitTwoProposals />)
    expect(
      screen.getByLabelText('EN name of 罐, the package unit of Jam', {
        selector: 'input',
      }),
    ).toHaveValue('')

    // Then both proposals show, each with its own Use button
    const lines = [...document.querySelectorAll('[data-proposal-line]')]
    expect(lines.map((line) => line.textContent)).toEqual([
      'Proposal: can · Template',
      'Proposal: jar · Template',
    ])
    const useCan = screen.getByRole('button', {
      name: 'Use “can” for the EN name of 罐, the package unit of Jam',
    })
    const useJar = screen.getByRole('button', {
      name: 'Use “jar” for the EN name of 罐, the package unit of Jam',
    })
    expect(useCan).toBeInTheDocument()

    // When the person presses Use on "jar", the field gets "jar"
    await user.click(useJar)
    expect(UnitTwoProposals.args.onChange).toHaveBeenLastCalledWith('jar')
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

  it('AiAndTemplate shows both proposals as lines with their source, and Use puts the other text in the field', async () => {
    // Given a line with the AI text in the field and a template proposal
    const user = userEvent.setup()
    render(<AiAndTemplate />)

    // Then both proposals are visible lines, each naming its source
    expect(screen.getByText('AI: Bea')).toBeInTheDocument()
    expect(screen.getByText('Template')).toBeInTheDocument()
    // And only the proposal NOT in the field has a Use button
    expect(
      screen.queryByRole('button', {
        name: 'Use the AI suggestion for the TW name of Milk',
      }),
    ).toBeNull()

    // When the person uses the template proposal, its text is sent
    await user.click(
      screen.getByRole('button', {
        name: 'Use the template proposal for the TW name of Milk',
      }),
    )
    expect(AiAndTemplate.args.onChange).toHaveBeenCalledWith('牛奶')
  })

  it('AiSameAsTemplate shows one line with both sources, and no Use button', () => {
    render(<AiSameAsTemplate />)
    expect(screen.getByText('AI: Bea · Template')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Use the/ })).toBeNull()
  })

  it('AiOnlyGoneAccount says AI with no name, and offers Reject', () => {
    render(<AiOnlyGoneAccount />)
    expect(screen.getByText('AI')).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Reject the proposal for the EN name of 咖哩飯',
      }),
    ).toBeInTheDocument()
  })

  it('NewSuggestionWhileTyping keeps the typed text, marks the AI line New and describes the field with it', async () => {
    const user = userEvent.setup()
    render(<NewSuggestionWhileTyping />)
    const field = screen.getByLabelText('TW name of Milk', {
      selector: 'input',
    })

    // The typed text stays; the field is described by the AI line, New included
    expect(field).toHaveValue('牛乳')
    expect(field).toHaveAccessibleDescription('Proposal: 鮮奶 · AI: Bea New')
    // Only the AI line carries the mark
    expect(screen.getAllByText('New')).toHaveLength(1)

    // And the way back to the AI text is its Use button
    await user.click(
      screen.getByRole('button', {
        name: 'Use the AI suggestion for the TW name of Milk',
      }),
    )
    expect(NewSuggestionWhileTyping.args.onChange).toHaveBeenCalledWith('鮮奶')
  })

  it('a typed text gives every proposal a Use button, and no New mark without a new suggestion', () => {
    render(<AiAndTemplate value="milk drink" />)
    expect(screen.getAllByRole('button', { name: /^Use the/ })).toHaveLength(2)
    expect(screen.queryByText('New')).toBeNull()
    expect(
      screen.getByLabelText('TW name of Milk', { selector: 'input' }),
    ).not.toHaveAttribute('aria-describedby')
  })

  it('a single proposal gets a Use button once the person typed something else: the way back to it', async () => {
    // Given one AI suggestion and a typed text
    const user = userEvent.setup()
    render(<AiOnlyGoneAccount value="Curry" />)

    // When the person uses the suggestion, its text is sent
    await user.click(
      screen.getByRole('button', {
        name: 'Use the AI suggestion for the EN name of 咖哩飯',
      }),
    )
    expect(AiOnlyGoneAccount.args.onChange).toHaveBeenCalledWith('Curry rice')
  })
})
