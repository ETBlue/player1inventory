import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import { AddNameDialog, type AddNameTemplateSuggestions } from './AddNameDialog'

// Catalog names task P.2: the template list in `AddNameDialog`. The item
// Tags tab passes it for New Tag and New Tag Type, the item Vendors tab for
// New Vendor. Location and recipe callers pass nothing: no list.
function Harness({
  templateSuggestions,
  onAdd = vi.fn(),
}: {
  templateSuggestions?: AddNameTemplateSuggestions
  onAdd?: () => void
}) {
  const [name, setName] = useState('')
  return (
    <AddNameDialog
      open
      title="Add Tag"
      submitLabel="Add Tag"
      name={name}
      onNameChange={setName}
      onAdd={onAdd}
      onClose={vi.fn()}
      templateSuggestions={templateSuggestions}
    />
  )
}

describe('AddNameDialog template list (P.2)', () => {
  it('user sees tag templates, and a pick keeps the typed name', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const onAdd = vi.fn()
    render(
      <Harness templateSuggestions={{ kind: 'tag', onPick }} onAdd={onAdd} />,
    )
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, '冷凍')

    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))

    expect(onPick).toHaveBeenCalledTimes(1)
    expect((onPick.mock.calls[0]?.[0] as TemplateSuggestion).key).toBe('frozen')
    expect(box).toHaveValue('冷凍')
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('Enter with no highlighted row still adds', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(
      <Harness
        templateSuggestions={{ kind: 'tag', onPick: vi.fn() }}
        onAdd={onAdd}
      />,
    )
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
