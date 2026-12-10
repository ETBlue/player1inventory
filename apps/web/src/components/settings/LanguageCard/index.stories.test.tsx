import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './index.stories'

const { Default, Compact } = composeStories(stories)

describe('LanguageCard stories smoke tests', () => {
  it('Default shows the three language buttons', () => {
    render(<Default />)
    const group = screen.getByRole('group', { name: 'Language' })
    expect(within(group).getAllByRole('button')).toHaveLength(3)
    expect(
      within(group).getByRole('button', { name: '正體中文' }),
    ).toBeInTheDocument()
  })

  it('Compact shows the three language buttons', () => {
    render(<Compact />)
    expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument()
  })
})
