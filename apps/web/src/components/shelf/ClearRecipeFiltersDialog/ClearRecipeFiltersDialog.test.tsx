import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ClearRecipeFiltersDialog } from './ClearRecipeFiltersDialog'

describe('ClearRecipeFiltersDialog', () => {
  const renderDialog = () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(
      <ClearRecipeFiltersDialog
        open
        recipeCount={2}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )
    return { onCancel, onConfirm }
  }

  it('starts with focus on Cancel', () => {
    renderDialog()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('Cancel calls onCancel only', async () => {
    const { onCancel, onConfirm } = renderDialog()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Escape calls onCancel only', async () => {
    const { onCancel, onConfirm } = renderDialog()
    await userEvent.setup().keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Remove and continue calls onConfirm', async () => {
    const { onConfirm } = renderDialog()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Remove and continue' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
