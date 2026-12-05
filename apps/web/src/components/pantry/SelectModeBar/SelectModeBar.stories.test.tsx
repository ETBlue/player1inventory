import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SelectModeBar.stories'

const { ThreeSelected, NoneSelected, TooManySelected } = composeStories(stories)

describe('SelectModeBar stories', () => {
  it('ThreeSelected shows the count and Edit on', () => {
    render(<ThreeSelected />)
    expect(screen.getByRole('status')).toHaveTextContent('3 selected')
    expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled()
  })

  it('NoneSelected shows Edit off', () => {
    render(<NoneSelected />)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
  })

  it('TooManySelected shows Edit off and the limit note', () => {
    render(<TooManySelected />)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
    expect(
      screen.getByText('You can edit up to 200 items at once.'),
    ).toBeVisible()
  })
})
