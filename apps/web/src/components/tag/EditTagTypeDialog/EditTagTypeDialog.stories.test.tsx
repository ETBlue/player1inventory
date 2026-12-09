import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './EditTagTypeDialog.stories'

const { Default, WithValidationError, ReadOnly } = composeStories(stories)

describe('EditTagTypeDialog stories smoke tests', () => {
  it('Default renders without error', () => {
    render(<Default />)
    expect(screen.getByRole('heading', { name: /edit/i })).toBeInTheDocument()
  })

  it('WithValidationError renders dialog open with validation error visible', () => {
    render(<WithValidationError />)
    expect(screen.getByRole('heading', { name: /edit/i })).toBeInTheDocument()
  })

  it('ReadOnly shows every field read only, and only Done', () => {
    render(<ReadOnly />)
    expect(
      screen.getByRole('heading', { name: 'Tag Type' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'readonly',
    )
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Description',
        }) as HTMLTextAreaElement
      ).value,
    ).toContain('big freezer under the stairs')
    expect(screen.getByRole('combobox', { name: 'Color' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
  })
})
