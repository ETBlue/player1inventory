import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './index.stories'

const {
  Default,
  WithParentOptions,
  WithValidationError,
  Dirty,
  Saving,
  TypeReadonly,
  AfterTemplatePick,
  ReadOnly,
  InTopBar,
} = composeStories(stories)

describe('TagInfoForm stories smoke tests', () => {
  it('Default renders name input', () => {
    render(<Default />)
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
    // The description field (notes plan PR 6)
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue(
      'Milk, cheese and yogurt. Keep cold.',
    )
  })

  it('WithParentOptions renders parent select', () => {
    render(<WithParentOptions />)
    expect(screen.getByLabelText('Parent Tag')).toBeInTheDocument()
  })

  it('WithValidationError renders validation message', () => {
    render(<WithValidationError />)
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('Dirty renders save button enabled', () => {
    render(<Dirty />)
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
  })

  it('Saving renders disabled submit button', () => {
    render(<Saving />)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('TypeReadonly renders disabled type select', () => {
    render(<TypeReadonly />)
    expect(screen.getByRole('combobox', { name: /type/i })).toBeDisabled()
  })

  it('ReadOnly shows a readOnly name and no Save button', () => {
    render(<ReadOnly />)
    expect(screen.getByLabelText('Name')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
  })

  it('AfterTemplatePick shows the template name and the saved name under it', async () => {
    const { container } = render(<AfterTemplatePick />)
    await AfterTemplatePick.play?.({ canvasElement: container } as never)
    expect(screen.getByRole('combobox', { name: /^name$/i })).toHaveValue(
      'Frozen',
    )
    expect(screen.getByText('Was: Cold')).toBeInTheDocument()
  })

  it('InTopBar renders the one Save in the top bar, off until a change', async () => {
    render(<InTopBar />)
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(save.closest('[data-toolbar-row="row1"]')).not.toBeNull()
    expect(save).toBeDisabled()
    expect(screen.getAllByRole('button', { name: /save/i })).toHaveLength(1)
  })
})
