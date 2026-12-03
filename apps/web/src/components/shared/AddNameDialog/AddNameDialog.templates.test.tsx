import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { hasAnyName, namesFromField } from '@/lib/nameField'
import type { TemplateKind } from '@/lib/templateSuggestions'
import { type LocalizedNames, normaliseNames } from '@/types'
import { AddNameDialog } from './AddNameDialog'

// Catalog names task P.2, then the template fill form task F.7: the
// template list in `AddNameDialog`. The item Tags tab passes it for New Tag
// and New Tag Type, the item Vendors tab for New Vendor. Location and recipe
// callers pass nothing: no list. A pick fills the name, turns the Other
// languages fold on and opens it (T12). The caller keeps the whole map and
// creates with it; editing the name after a pick keeps the other language
// (T23).
function Harness({
  kind,
  onAdd = vi.fn(),
}: {
  kind?: TemplateKind
  /** Gets the map the caller would create the row with */
  onAdd?: (names: LocalizedNames) => void
}) {
  const language = 'en'
  const [name, setName] = useState('')
  const [names, setNames] = useState<LocalizedNames>({})
  return (
    <AddNameDialog
      open
      title="Add Tag"
      submitLabel="Add Tag"
      name={name}
      onNameChange={setName}
      // The callers' rule: the map once a pick happened, else the text
      onAdd={() =>
        onAdd(
          hasAnyName(names)
            ? normaliseNames(names)
            : namesFromField(name, language),
        )
      }
      onClose={vi.fn()}
      templateSuggestions={
        kind ? { kind, names, onNamesChange: setNames } : undefined
      }
    />
  )
}

async function pickFrozen() {
  const user = userEvent.setup()
  const box = screen.getByRole('combobox', { name: /^name$/i })
  await user.type(box, '冷凍')
  await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))
  return { user, box }
}

describe('AddNameDialog template fill (F.7)', () => {
  it('user picks a tag template and sees both names, the fold open', async () => {
    const onAdd = vi.fn()
    render(<Harness kind="tag" onAdd={onAdd} />)
    const dialog = screen.getByRole('dialog', { name: 'Add Tag' })
    // No fold before a pick (D3)
    expect(dialog.querySelector('details')).toBeNull()

    const { box } = await pickFrozen()

    // The name fills, nothing is added, and no apply dialog opens
    expect(box).toHaveValue('Frozen')
    expect(onAdd).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: /use template/i })).toBeNull()
    // The fold is on and open with the TW name
    expect(dialog.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '冷凍',
    )
  })

  it('the add sends both names', async () => {
    const onAdd = vi.fn()
    render(<Harness kind="tag" onAdd={onAdd} />)
    const { user } = await pickFrozen()
    await user.click(screen.getByRole('button', { name: 'Add Tag' }))
    expect(onAdd).toHaveBeenCalledWith({ en: 'Frozen', tw: '冷凍' })
  })

  it('editing the name after a pick keeps the other name', async () => {
    const onAdd = vi.fn()
    render(<Harness kind="tag" onAdd={onAdd} />)
    const { user, box } = await pickFrozen()

    // The person changes the app-language name (T23)
    await user.clear(box)
    await user.type(box, 'Deep frozen')

    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '冷凍',
    )
    await user.click(screen.getByRole('button', { name: 'Add Tag' }))
    expect(onAdd).toHaveBeenCalledWith({ en: 'Deep frozen', tw: '冷凍' })
  })

  it('the focus stays in the name after a pick', async () => {
    render(<Harness kind="tag" />)
    const { box } = await pickFrozen()
    expect(box).toHaveFocus()
  })

  it('Enter with no highlighted row still adds', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<Harness kind="tag" onAdd={onAdd} />)
    await user.type(
      screen.getByRole('combobox', { name: /^name$/i }),
      '冷凍{Enter}',
    )
    expect(onAdd).toHaveBeenCalledTimes(1)
  })

  it('shows no list when the caller passes none (a location name)', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<Harness onAdd={onAdd} />)
    const box = screen.getByRole('textbox', { name: /^name$/i })
    await user.type(box, '冷凍')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    // Enter still adds
    await user.keyboard('{Enter}')
    expect(onAdd).toHaveBeenCalledTimes(1)
  })
})
