import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplatePackStart.stories'

const { Default } = composeStories(stories)

describe('TemplatePackStart stories', () => {
  it('user can start from the go bag or the home stockpile', async () => {
    const onPick = Default.args.onPick
    render(<Default />)
    expect(
      screen.getByText(/emergency supplies from the national guides/),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Go bag' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Home stockpile' }),
    )
    expect(onPick).toHaveBeenNthCalledWith(1, 'go-bag')
    expect(onPick).toHaveBeenNthCalledWith(2, 'home-stockpile')
  })
})
