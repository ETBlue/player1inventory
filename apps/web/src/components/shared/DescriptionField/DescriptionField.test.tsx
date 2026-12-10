import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DescriptionField, descriptionTooLong } from './DescriptionField'

function Controlled({
  initial = '',
  onValidityChange,
  readOnly,
}: {
  initial?: string
  onValidityChange?: (valid: boolean) => void
  readOnly?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <DescriptionField
      id="desc"
      value={value}
      onChange={setValue}
      readOnly={readOnly}
      onValidityChange={onValidityChange}
    />
  )
}

describe('DescriptionField', () => {
  it('has a visible label "Description" and shows the count', () => {
    render(<Controlled initial="Fresh milk" />)
    expect(screen.getByLabelText('Description')).toHaveValue('Fresh milk')
    expect(screen.getByText('10 / 1000')).toBeInTheDocument()
  })

  it('counts code points of the cleaned text (an emoji is one, ends are trimmed)', () => {
    render(<Controlled initial={'  🥛\r\n '} />)
    expect(screen.getByText('1 / 1000')).toBeInTheDocument()
  })

  it('the counter is a live region only from 900 characters on', () => {
    const { unmount } = render(<Controlled initial={'a'.repeat(899)} />)
    expect(screen.getByText('899 / 1000')).not.toHaveAttribute('aria-live')
    unmount()
    render(<Controlled initial={'a'.repeat(900)} />)
    expect(screen.getByText('900 / 1000')).toHaveAttribute(
      'aria-live',
      'polite',
    )
  })

  it('over 1000 shows the error and calls onValidityChange(false)', async () => {
    const onValidityChange = vi.fn()
    render(
      <Controlled
        initial={'a'.repeat(1000)}
        onValidityChange={onValidityChange}
      />,
    )
    // At exactly 1000: valid, no error
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
    expect(screen.queryByText(/at most 1000 characters/i)).toBeNull()

    await userEvent.type(screen.getByLabelText('Description'), 'b')

    expect(onValidityChange).toHaveBeenLastCalledWith(false)
    const field = screen.getByLabelText('Description')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    const error = screen.getByText(
      'At most 1000 characters. Please shorten it to save.',
    )
    expect(field.getAttribute('aria-describedby')).toContain(error.id)
  })

  it('read only: the text can be read, not changed, and a line says who can change it', async () => {
    render(<Controlled initial="Fresh milk" readOnly />)
    const field = screen.getByLabelText('Description')
    expect(field).toHaveAttribute('readonly')
    await userEvent.type(field, 'x')
    expect(field).toHaveValue('Fresh milk')
    expect(
      screen.getByText(
        'Only the people who can change the name can change this.',
      ),
    ).toBeInTheDocument()
  })

  it('descriptionTooLong follows the cleaned length', () => {
    expect(descriptionTooLong('a'.repeat(1000))).toBe(false)
    expect(descriptionTooLong(` ${'a'.repeat(1000)}\n`)).toBe(false)
    expect(descriptionTooLong('a'.repeat(1001))).toBe(true)
  })
})

describe('DescriptionField: Ctrl+Enter or ⌘+Enter saves', () => {
  function InForm({
    onSubmit,
    saveDisabled = false,
    readOnly,
  }: {
    onSubmit: () => void
    saveDisabled?: boolean
    readOnly?: boolean
  }) {
    const [value, setValue] = useState('')
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        <DescriptionField
          id="desc"
          value={value}
          onChange={setValue}
          readOnly={readOnly}
        />
        <button type="submit" disabled={saveDisabled}>
          Save
        </button>
      </form>
    )
  }

  it('user can save the form with Ctrl+Enter or ⌘+Enter in the description', async () => {
    // Given a form with a description and a Save
    const onSubmit = vi.fn()
    render(<InForm onSubmit={onSubmit} />)
    const field = screen.getByLabelText('Description')
    await userEvent.type(field, 'Fresh milk')

    // When they press Ctrl+Enter, then ⌘+Enter
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    await userEvent.keyboard('{Meta>}{Enter}{/Meta}')

    // Then the form is submitted each time, and no new line is added
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(field).toHaveValue('Fresh milk')
  })

  it('user can add a new line with Enter, which does not save', async () => {
    const onSubmit = vi.fn()
    render(<InForm onSubmit={onSubmit} />)
    const field = screen.getByLabelText('Description')
    await userEvent.type(field, 'a{Enter}b')
    expect(field).toHaveValue('a\nb')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does nothing while the Save is off', async () => {
    const onSubmit = vi.fn()
    render(<InForm onSubmit={onSubmit} saveDisabled />)
    await userEvent.type(screen.getByLabelText('Description'), 'x')
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('a read-only description does not save and names no shortcut', async () => {
    const onSubmit = vi.fn()
    render(<InForm onSubmit={onSubmit} readOnly />)
    const field = screen.getByLabelText('Description')
    expect(field).not.toHaveAttribute('aria-keyshortcuts')
    field.focus()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('calls onSubmitShortcut when the page gives one (no form around it)', async () => {
    const onSubmitShortcut = vi.fn()
    render(
      <DescriptionField
        id="desc"
        value=""
        onChange={() => {}}
        onSubmitShortcut={onSubmitShortcut}
      />,
    )
    const field = screen.getByLabelText('Description')
    expect(field).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Enter Meta+Enter',
    )
    field.focus()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(onSubmitShortcut).toHaveBeenCalledTimes(1)
  })
})
