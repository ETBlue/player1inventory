import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './SubLocationToggle.stories'

const { On, Off } = composeStories(stories)

const button = () =>
  screen.getByRole('button', { name: 'Include sub-locations' })

describe('SubLocationToggle stories', () => {
  it('user sees the toggle pressed by default, with no menu', () => {
    render(<On />)
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    expect(button()).not.toHaveAttribute('aria-haspopup')
  })

  it('user can turn it off with one press', async () => {
    const onChange = vi.fn()
    render(<On onChange={onChange} />)
    await userEvent.click(button())
    expect(onChange).toHaveBeenCalledWith({ includeSubLocations: false })
    expect(button()).toHaveAttribute('aria-pressed', 'false')
  })

  it('user can turn it back on', async () => {
    const onChange = vi.fn()
    render(<Off onChange={onChange} />)
    expect(button()).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(button())
    expect(onChange).toHaveBeenCalledWith({ includeSubLocations: true })
    expect(button()).toHaveAttribute('aria-pressed', 'true')
  })
})
