import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { TagType } from '@/types'
import { TagColor } from '@/types'

// Mock ColorSelect to avoid Radix UI pointer-capture errors in jsdom.
// The underlying Select uses hasPointerCapture which jsdom doesn't support.
// We replace it with a simple <select> so color change interactions work in tests.
vi.mock('@/components/tag/ColorSelect', () => ({
  ColorSelect: ({
    value,
    onChange,
    id,
  }: {
    value: TagColor
    onChange: (v: TagColor) => void
    id?: string
  }) => (
    <select
      id={id}
      aria-label="Color"
      value={value}
      onChange={(e) => onChange(e.target.value as TagColor)}
    >
      {Object.values(TagColor).map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  ),
}))

import { TagTypeInfoForm } from '.'

const baseTagType: TagType = {
  id: 'type-1',
  name: 'Category',
  color: TagColor.blue,
}

describe('TagTypeInfoForm', () => {
  it('shows required error when name is empty (create mode)', () => {
    render(<TagTypeInfoForm onSave={vi.fn()} />)
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('shows required error when name is empty (edit mode)', () => {
    render(
      <TagTypeInfoForm
        tagType={{ ...baseTagType, name: '' }}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('save button is disabled when name is empty', () => {
    render(<TagTypeInfoForm onSave={vi.fn()} />)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('save button is disabled when not dirty', () => {
    render(<TagTypeInfoForm tagType={baseTagType} onSave={vi.fn()} />)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('calls onSave with trimmed name and selected color', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(<TagTypeInfoForm tagType={baseTagType} onSave={onSave} />)
    const input = screen.getByLabelText('Name')
    await user.clear(input)
    await user.type(input, '  Ingredient  ')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith({
      name: 'Ingredient',
      names: { en: 'Ingredient' },
      color: TagColor.blue,
    })
  })

  it('calls onDirtyChange(true) when name is entered (create mode)', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(<TagTypeInfoForm onSave={vi.fn()} onDirtyChange={onDirtyChange} />)
    const input = screen.getByLabelText('Name')
    await user.type(input, 'Snack')
    expect(onDirtyChange).toHaveBeenCalledWith(true)
  })

  it('calls onDirtyChange when color changes (edit mode)', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(
      <TagTypeInfoForm
        tagType={baseTagType}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    // Use the mocked native <select> to change the color
    const colorSelect = screen.getByRole('combobox', { name: /color/i })
    await user.selectOptions(colorSelect, TagColor.green)
    expect(onDirtyChange).toHaveBeenCalledWith(true)
  })
})

// Template fill form, plan task F.6 (design T1, T6, T12)
describe('TagTypeInfoForm template fill (F.6)', () => {
  async function pickPreservation(user: ReturnType<typeof userEvent.setup>) {
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.clear(box)
    await user.type(box, '保存')
    await user.click(
      screen.getByRole('option', { name: 'Preservation · 保存方式' }),
    )
    return box
  }

  it('user picks a tag type template when creating a tag type', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const { container } = render(
      <TagTypeInfoForm onSave={onSave} templateSuggestions />,
    )
    expect(container.querySelector('details')).toBeNull()

    const box = await pickPreservation(user)

    expect(box).toHaveValue('Preservation')
    expect(container.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '保存方式',
    )
    expect(screen.queryByText(/^Was:/)).toBeNull()
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        names: { en: 'Preservation', tw: '保存方式' },
      }),
    )
  })

  it('user picks a tag type template when editing and sees the old name', async () => {
    const user = userEvent.setup()
    render(
      <TagTypeInfoForm
        tagType={{
          id: 'type-1',
          name: 'Storage',
          names: { en: 'Storage' },
          color: TagColor.blue,
        }}
        onSave={vi.fn()}
        templateSuggestions
      />,
    )
    await pickPreservation(user)
    expect(screen.getByText('Was: Storage')).toBeInTheDocument()
  })
})

describe('TagTypeInfoForm - description (notes plan PR 6)', () => {
  it('user can save a tag type description in the edit dialog', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<TagTypeInfoForm tagType={baseTagType} onSave={onSave} />)

    // Save is off until something changes
    const save = screen.getByRole('button', { name: /save/i })
    expect(save).toBeDisabled()

    await user.type(
      screen.getByRole('textbox', { name: 'Description' }),
      'What kind of food it is',
    )
    await user.click(save)

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'What kind of food it is' }),
    )
  })

  it('a rename alone sends no description', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(
      <TagTypeInfoForm
        tagType={{ ...baseTagType, description: 'Keep me' }}
        onSave={onSave}
      />,
    )

    const name = document.getElementById('tag-type-name')
    if (!name) throw new Error('no name field')
    await user.type(name, 'X')
    await user.click(screen.getByRole('button', { name: /save/i }))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(Object.keys(onSave.mock.calls[0]?.[0] ?? {})).not.toContain(
      'description',
    )
  })

  it('the New Tag Type form shows no description', () => {
    render(<TagTypeInfoForm onSave={vi.fn()} />)
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Description' })).toBeNull()
  })

  it('with footerSlot, Save goes into the footer, outside the form, and a click saves', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const footer = document.createElement('div')
    document.body.appendChild(footer)
    try {
      render(
        <TagTypeInfoForm
          tagType={baseTagType}
          onSave={onSave}
          footerSlot={footer}
        />,
      )

      const save = screen.getByRole('button', { name: 'Save' })
      expect(footer).toContainElement(save)
      expect(save.closest('form')).toBeNull()
      // Not the old full-width button
      expect(save).not.toHaveClass('w-full')
      // Off until something changed, as before
      expect(save).toBeDisabled()

      await user.type(screen.getByLabelText('Description'), 'Shelf labels')
      await user.click(save)
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Shelf labels' }),
      )
    } finally {
      footer.remove()
    }
  })

  it('with footerSlot null (the footer is not there yet), no Save shows', () => {
    render(
      <TagTypeInfoForm
        tagType={baseTagType}
        onSave={vi.fn()}
        footerSlot={null}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  // Review of #569, finding 1: before, a failed save left the form clean,
  // Save off, and closing the dialog dropped the text.
  it('a failed save keeps the description as an unsaved change', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    render(<TagTypeInfoForm tagType={baseTagType} onSave={onSave} />)
    const field = screen.getByRole('textbox', { name: 'Description' })
    await user.type(field, 'What kind of food it is')
    const save = screen.getByRole('button', { name: /save/i })

    await user.click(save)

    // The save was sent, and refused
    expect(onSave).toHaveBeenCalledOnce()
    // The text is still there, and Save is on again, so the person can retry
    expect(field).toHaveValue('What kind of food it is')
    await waitFor(() => expect(save).toBeEnabled())
  })
})

// The form lock (design guide, *Patterns › Forms*, *While a save runs*)
describe('TagTypeInfoForm — form lock', () => {
  it('user cannot change the fields or save again while a save runs', async () => {
    // Given a save that has not finished
    const user = userEvent.setup()
    let finish: () => void = () => {}
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    render(<TagTypeInfoForm tagType={baseTagType} onSave={onSave} />)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the name field is read only: typing and a second Enter do nothing
    expect(name).toHaveAttribute('readonly')
    await user.type(name, 'Y{Enter}')
    expect((name as HTMLInputElement).value).not.toContain('Y')
    expect(onSave).toHaveBeenCalledTimes(1)

    // And the field is editable again once the save has settled
    finish()
    await waitFor(() => expect(name).not.toHaveAttribute('readonly'))
  })

  it('user can type again after a refused save', async () => {
    // Given a save that is refused
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    render(<TagTypeInfoForm tagType={baseTagType} onSave={onSave} />)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the text is kept and the field is editable again
    await waitFor(() => expect(name).not.toHaveAttribute('readonly'))
    expect((name as HTMLInputElement).value).toContain('X')
  })

  it('user sees the field read only when the Save button is outside the form', async () => {
    // Given a Save button portalled out of the form
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.append(slot)
    const onSave = vi.fn(() => new Promise<void>(() => {}))
    render(
      <TagTypeInfoForm
        tagType={baseTagType}
        onSave={onSave}
        footerSlot={slot}
      />,
    )
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses that Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the lock reaches the fields: the portal is inside the provider
    expect(name).toHaveAttribute('readonly')
    slot.remove()
  })
})
