import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './index.stories'

const {
  Default,
  WithLinks,
  WithValidationError,
  Dirty,
  Saving,
  ReadOnly,
  AfterTemplatePick,
  InTopBar,
} = composeStories(stories)

describe('VendorInfoForm stories smoke tests', () => {
  it('WithLinks shows three kinds and an Other link', () => {
    render(<WithLinks />)
    expect(
      screen.getAllByRole('combobox', { name: /title of link/i }),
    ).toHaveLength(3)
    expect(
      screen.getByRole('list', { name: 'Other links' }),
    ).toBeInTheDocument()
  })

  it('Default renders name input with vendor name', () => {
    render(<Default />)
    expect(screen.getByDisplayValue('Costco')).toBeInTheDocument()
    // The description field (notes plan PR 6)
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue(
      'Bulk buys only. Bring the member card.',
    )
  })

  it('WithValidationError renders required error', () => {
    render(<WithValidationError />)
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('Dirty renders form with save button', () => {
    render(<Dirty />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('Saving renders disabled save button', () => {
    render(<Saving />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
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
      'Costco',
    )
    expect(screen.getByText('Was: Big store')).toBeInTheDocument()
  })

  it('InTopBar renders the one Save in the top bar, off until a change', async () => {
    render(<InTopBar />)
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(save.closest('[data-toolbar-row="row1"]')).not.toBeNull()
    expect(save).toBeDisabled()
    expect(screen.getAllByRole('button', { name: /save/i })).toHaveLength(1)
  })
})
