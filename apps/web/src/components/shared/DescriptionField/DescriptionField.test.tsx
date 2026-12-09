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
