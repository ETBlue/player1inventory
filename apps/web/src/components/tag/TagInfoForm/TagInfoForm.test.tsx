import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Tag, TagType } from '@/types'
import { TagColor } from '@/types'
import { TagInfoForm } from '.'

// `parentId` is omitted, not set to `undefined`. `Tag.parentId` is optional
// and `exactOptionalPropertyTypes` rejects an explicit `undefined`.
// TagInfoForm.tsx:44 reads `tag.parentId ?? NO_PARENT`, so absent and
// `undefined` behave the same.
const baseTag: Tag = {
  id: 'tag-1',
  name: 'Dairy',
  typeId: 'type-1',
}

const tagTypes: TagType[] = [
  { id: 'type-1', name: 'Category', color: TagColor.blue },
]

describe('TagInfoForm', () => {
  it('shows required error when name is empty', () => {
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: '' }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('does not show error when name has content', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(
      screen.queryByText('This field is required.'),
    ).not.toBeInTheDocument()
  })

  it('save button is disabled when name is empty', () => {
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: '' }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('save button is disabled when not dirty', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('calls onSave with trimmed name, typeId, and parentId', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.clear(input)
    await user.type(input, '  Produce  ')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith({
      name: 'Produce',
      names: { en: 'Produce' },
      typeId: 'type-1',
      parentId: undefined,
    })
  })

  it('calls onDirtyChange(true) when name changes', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.type(input, 'X')
    expect(onDirtyChange).toHaveBeenCalledWith(true)
  })

  it('type select is disabled when typeReadonly is true', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        typeReadonly={true}
      />,
    )
    // The Select trigger button for tag type should be disabled
    expect(screen.getByRole('combobox', { name: /type/i })).toBeDisabled()
  })

  it('type select is enabled when typeReadonly is false', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        typeReadonly={false}
      />,
    )
    expect(screen.getByRole('combobox', { name: /type/i })).not.toBeDisabled()
  })

  it('type select is enabled when typeReadonly is omitted', () => {
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    expect(screen.getByRole('combobox', { name: /type/i })).not.toBeDisabled()
  })

  it('calls onDirtyChange(false) after save', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={baseTag}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )
    const input = screen.getByLabelText('Name')
    await user.type(input, 'X')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })
})

// Template fill form, plan task F.6: a pick fills the name (design T1, T6,
// T12). The edit page shows "Was: …"; the Add Tag dialog (`fold={false}`)
// turns the fold on and opens it.
describe('TagInfoForm template fill (F.6)', () => {
  async function pickFrozen(user: ReturnType<typeof userEvent.setup>) {
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.clear(box)
    await user.type(box, '冷凍')
    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))
    return box
  }

  it('user picks a tag template on the tag Info page and sees the old name under it', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(
      <TagInfoForm
        tag={{ ...baseTag, name: 'Cold', names: { en: 'Cold' } }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        templateSuggestions
      />,
    )
    const box = await pickFrozen(user)
    expect(box).toHaveValue('Frozen')
    expect(screen.getByText('Was: Cold')).toBeInTheDocument()

    // Save moves the saved baseline, so the line goes
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ names: { en: 'Frozen', tw: '冷凍' } }),
    )
    expect(screen.queryByText(/^Was:/)).toBeNull()
  })

  it('user picks a tag template in the Add Tag dialog and sees both names in the open fold', async () => {
    // Given the Add Tag form: a blank tag and no fold
    const user = userEvent.setup()
    const onSave = vi.fn()
    const { container } = render(
      <TagInfoForm
        tag={{ id: '', name: '', typeId: 'type-1' }}
        tagTypes={tagTypes}
        parentOptions={[]}
        onSave={onSave}
        fold={false}
        templateSuggestions
      />,
    )
    expect(container.querySelector('details')).toBeNull()

    // When the person picks Frozen
    await pickFrozen(user)

    // Then the fold is on and open, with the TW name, and no "Was" line
    expect(container.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '冷凍',
    )
    expect(screen.queryByText(/^Was:/)).toBeNull()

    // And the create sends both names
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ names: { en: 'Frozen', tw: '冷凍' } }),
    )
  })
})
