import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { TemplateKind } from '@/lib/templateSuggestions'
import type { LocalizedNames } from '@/types'
import { AddNameDialog } from './AddNameDialog'

// Catalog names tasks P.2 and P.3: the template list in `AddNameDialog`.
// The item Tags tab passes it for New Tag and New Tag Type, the item
// Vendors tab for New Vendor. Location and recipe callers pass nothing: no
// list. A pick opens the apply dialog; Apply sets the name and hands the
// whole map to the caller.
function Harness({
  kind,
  onAdd = vi.fn(),
  onApply = vi.fn(),
}: {
  kind?: TemplateKind
  onAdd?: () => void
  onApply?: (names: LocalizedNames) => void
}) {
  const [name, setName] = useState('')
  const [appliedNames, setAppliedNames] = useState<LocalizedNames>({})
  return (
    <AddNameDialog
      open
      title="Add Tag"
      submitLabel="Add Tag"
      name={name}
      onNameChange={setName}
      onAdd={onAdd}
      onClose={vi.fn()}
      templateSuggestions={
        kind
          ? {
              kind,
              appliedNames,
              onApply: (names) => {
                setAppliedNames(names)
                onApply(names)
              },
            }
          : undefined
      }
    />
  )
}

describe('AddNameDialog template list (P.2)', () => {
  it('user sees tag templates, and a pick opens the apply dialog', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    const onApply = vi.fn()
    render(<Harness kind="tag" onAdd={onAdd} onApply={onApply} />)
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, '冷凍')

    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))

    // The name is unchanged and nothing is added; the apply dialog asks
    expect(box).toHaveValue('冷凍')
    expect(onAdd).not.toHaveBeenCalled()
    expect(
      screen.getByRole('dialog', { name: 'Use template: Frozen · 冷凍' }),
    ).toBeInTheDocument()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('user can apply a template: the name and both languages', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(<Harness kind="tag" onApply={onApply} />)
    const box = screen.getByRole('combobox', { name: /^name$/i })
    // The typed TW text in an EN app sits under EN
    await user.type(box, '冷凍')
    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))

    // 冷凍 under EN is the template's TW name: a name in the wrong field, so
    // the EN row starts checked (owner answer 2026-12-02)
    expect(
      screen.getByRole('checkbox', { name: 'Name (English)' }),
    ).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Apply' }))

    expect(box).toHaveValue('Frozen')
    expect(onApply).toHaveBeenCalledWith({ en: 'Frozen', tw: '冷凍' })
    expect(
      screen.queryByRole('dialog', { name: /use template/i }),
    ).not.toBeInTheDocument()
  })

  it('Cancel in the apply dialog changes nothing', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    const onAdd = vi.fn()
    render(<Harness kind="tag" onApply={onApply} onAdd={onAdd} />)
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, '冷凍')
    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(box).toHaveValue('冷凍')
    expect(onApply).not.toHaveBeenCalled()
    expect(onAdd).not.toHaveBeenCalled()
    // The Add Tag dialog itself is still open
    expect(screen.getByRole('dialog', { name: 'Add Tag' })).toBeInTheDocument()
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

  it.each([
    ['Apply', 'Apply'],
    ['Cancel', 'Cancel'],
  ])('focus goes back to the name after %s', async (_, button) => {
    const user = userEvent.setup()
    render(<Harness kind="tag" />)
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, '冷凍')
    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))
    await screen.findByRole('dialog', { name: /use template/i })
    await user.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(box).toHaveFocus())
  })

  it('focus goes back to the name after Escape', async () => {
    const user = userEvent.setup()
    render(<Harness kind="tag" />)
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, '冷凍')
    await user.click(screen.getByRole('option', { name: 'Frozen · 冷凍' }))
    await screen.findByRole('dialog', { name: /use template/i })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(box).toHaveFocus())
    // Only the apply dialog closed
    expect(screen.getByRole('dialog', { name: 'Add Tag' })).toBeInTheDocument()
  })
})
