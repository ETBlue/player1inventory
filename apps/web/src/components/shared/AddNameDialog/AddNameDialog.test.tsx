import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AddNameDialog } from './AddNameDialog'

function renderDialog(inputClassName?: string) {
  render(
    <AddNameDialog
      open
      title="New"
      submitLabel="Add"
      name="iHerb"
      onNameChange={vi.fn()}
      onAdd={vi.fn()}
      onClose={vi.fn()}
      {...(inputClassName !== undefined ? { inputClassName } : {})}
    />,
  )
  return screen.getByRole('textbox', { name: /^name$/i })
}

describe('AddNameDialog', () => {
  it('shows the name as typed when no input class is given', () => {
    // Given a vendor or location dialog, which passes no class
    // (Name Display Convention: these names keep their own casing)
    const input = renderDialog()

    // Then the input does not capitalize the name
    expect(input).not.toHaveClass('capitalize')
  })

  it('passes the input class to the name input', () => {
    // Given a tag or recipe dialog, which passes "capitalize"
    const input = renderDialog('capitalize')

    // Then the input capitalizes the name
    expect(input).toHaveClass('capitalize')
  })
})
