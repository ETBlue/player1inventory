import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './CheckedOnlyToggle.stories'

const { Off, On, Interactive, Empty, EmptyWithText } = composeStories(stories)

describe('CheckedOnlyToggle stories', () => {
  it('Off is a button that is not pressed, with a tooltip', () => {
    render(<Off />)
    const button = screen.getByRole('button', {
      name: 'Show checked items only',
    })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveAttribute('title')
  })

  it('On is pressed', () => {
    render(<On />)
    expect(
      screen.getByRole('button', { name: 'Show checked items only' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('user can turn the view on and off', async () => {
    render(<Interactive />)
    const button = screen.getByRole('button', {
      name: 'Show checked items only',
    })
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'false')
  })

  it('EmptyWithText shows the picker text', () => {
    render(<EmptyWithText />)
    expect(
      screen.getByText('No sample item is checked yet.'),
    ).toBeInTheDocument()
  })

  it('Empty names what a tick adds the item to', () => {
    render(<Empty />)
    expect(screen.getByText('pancakes')).toHaveClass('capitalize')
  })
})
