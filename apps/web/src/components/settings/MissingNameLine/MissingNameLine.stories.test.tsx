import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './MissingNameLine.stories'

const { WithProposal, NoProposal, Unit, VendorSameName, ReadOnly, Rejected } =
  composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('MissingNameLine stories smoke tests', () => {
  it('WithProposal in TW names the field in TW and uses a full-width colon', async () => {
    await i18n.changeLanguage('tw')
    render(<WithProposal />)
    expect(screen.getByRole('textbox', { name: 'Milk的中文名稱' })).toHaveValue(
      '牛奶',
    )
    expect(screen.getByText('建議：')).toBeInTheDocument()
    expect(screen.getByText('範例')).toBeInTheDocument()
  })

  it('WithProposal names the field and the buttons after the row and the language', async () => {
    render(<WithProposal />)
    expect(
      screen.getByRole('textbox', { name: 'TW name of Milk' }),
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
      screen.getByRole('textbox', {
        name: 'TW name of bottle, the package unit of Juice',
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
      screen.getByRole('textbox', { name: 'TW name of Milk' }),
    ).toHaveValue('')
  })
})
