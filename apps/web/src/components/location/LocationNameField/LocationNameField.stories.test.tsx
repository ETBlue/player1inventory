import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LocationNameField.stories'

const { StoredName, EmptyName, TaiwaneseName, ReadOnly } =
  composeStories(stories)

describe('LocationNameField stories smoke tests', () => {
  it('StoredName shows the name as stored, with no capitalize', () => {
    render(<StoredName />)
    const field = screen.getByRole('textbox', { name: 'Name' })
    expect(field).toHaveValue('my Garage')
    expect(field).not.toHaveClass('capitalize')
  })

  it('EmptyName shows the error and names it', () => {
    render(<EmptyName />)
    const field = screen.getByRole('textbox', { name: 'Name' })
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription('This field is required.')
  })

  it('TaiwaneseName shows the name', () => {
    render(<TaiwaneseName />)
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
      '老家倉庫',
    )
  })

  it('ReadOnly shows the name read only, with no placeholder', () => {
    render(<ReadOnly />)
    const field = screen.getByRole('textbox', { name: 'Name' })
    expect(field).toHaveValue('my Garage')
    expect(field).toHaveAttribute('readonly')
    expect(field).not.toHaveAttribute('placeholder')
  })
})
