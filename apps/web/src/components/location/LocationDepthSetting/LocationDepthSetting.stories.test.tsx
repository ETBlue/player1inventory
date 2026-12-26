import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './LocationDepthSetting.stories'

const { Editable, ReadOnly, Refused } = composeStories(stories)

describe('LocationDepthSetting stories', () => {
  it('user sees the setting with its value and can pick another one', async () => {
    render(<Editable />)
    const select = screen.getByRole('combobox', {
      name: 'Levels inside a location',
    })
    expect(select).toHaveTextContent('4')
    expect(select).toBeEnabled()
    await userEvent.click(select)
    await userEvent.click(await screen.findByRole('option', { name: '6' }))
    expect(
      screen.getByRole('combobox', { name: 'Levels inside a location' }),
    ).toHaveTextContent('6')
  })

  it('household member sees the value turned off, with the note', () => {
    render(<ReadOnly />)
    expect(
      screen.getByRole('combobox', { name: 'Levels inside a location' }),
    ).toBeDisabled()
    expect(
      screen.getByText('Only a household owner or manager can change this.'),
    ).toBeInTheDocument()
  })

  it('user sees why a value was refused, naming the tree', () => {
    render(<Refused />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Go bag is 3 levels deep.',
    )
  })
})
