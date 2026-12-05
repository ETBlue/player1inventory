import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './command.stories'

const { Default, WithGroups } = composeStories(stories)

describe('Command stories smoke tests', () => {
  it('Default renders the search box and the options', () => {
    render(<Default />)
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Banana' })).toBeInTheDocument()
  })

  it('WithGroups renders a group heading', () => {
    render(<WithGroups />)
    expect(screen.getByRole('group', { name: 'Category' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Fridge' })).toBeInTheDocument()
  })
})
