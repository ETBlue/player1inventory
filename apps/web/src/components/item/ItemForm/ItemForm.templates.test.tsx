import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ItemForm } from '.'

// Catalog names task P.2 / P.3: the item template list under the name.
// A household member never gets it. Two guards keep it away: the Info page
// passes `templateSuggestions={canEditCatalog}`, and the form turns the list
// off when it is read only. Each guard has its own test here, so deleting
// either one turns a test red.
const nameCombobox = () => screen.queryByRole('combobox', { name: /^name$/i })

describe('ItemForm template list guards', () => {
  it('shows the template list for a form that offers templates', () => {
    // A positive control: without it, the two tests below could pass
    // because the list never shows at all
    render(<ItemForm onSubmit={vi.fn()} templateSuggestions />)
    expect(nameCombobox()).not.toBeNull()
  })

  it('shows no template list when the page does not offer templates', () => {
    // Given an editable form, but the page passes templateSuggestions={false}
    render(<ItemForm onSubmit={vi.fn()} templateSuggestions={false} />)

    // Then the name is a plain text field
    expect(nameCombobox()).toBeNull()
    expect(screen.getByRole('textbox', { name: /^name$/i })).toBeInTheDocument()
  })

  it('shows no template list on a read-only form, even when offered', () => {
    // Given a read-only form (a household member) that is still passed
    // templateSuggestions
    render(<ItemForm onSubmit={vi.fn()} readOnly templateSuggestions />)

    // Then the name is a plain text field
    expect(nameCombobox()).toBeNull()
    expect(screen.getByRole('textbox', { name: /^name$/i })).toBeInTheDocument()
  })
})
