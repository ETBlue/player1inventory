import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './index.stories'

const {
  CreateMode,
  EditMode,
  WithValidationError,
  Dirty,
  Saving,
  AfterTemplatePick,
  CreateAfterTemplatePick,
} = composeStories(stories)

describe('TagTypeInfoForm stories smoke tests', () => {
  it('CreateMode renders name input', () => {
    render(<CreateMode />)
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
  })

  it('EditMode renders name input with existing value', () => {
    render(<EditMode />)
    expect(screen.getByLabelText('Name')).toHaveValue('Category')
  })

  it('WithValidationError renders validation message', () => {
    render(<WithValidationError />)
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('Dirty renders save button', () => {
    render(<Dirty />)
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
  })

  it('Saving renders disabled submit button', () => {
    render(<Saving />)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('AfterTemplatePick shows the template name and the saved name under it', async () => {
    const { container } = render(<AfterTemplatePick />)
    await AfterTemplatePick.play?.({ canvasElement: container } as never)
    expect(screen.getByRole('combobox', { name: /^name$/i })).toHaveValue(
      'Preservation',
    )
    expect(screen.getByText('Was: Category')).toBeInTheDocument()
  })

  it('CreateAfterTemplatePick shows the TW name in the open fold', async () => {
    const { container } = render(<CreateAfterTemplatePick />)
    await CreateAfterTemplatePick.play?.({ canvasElement: container } as never)
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '保存方式',
    )
    expect(container.querySelector('details')).toHaveAttribute('open')
  })
})
