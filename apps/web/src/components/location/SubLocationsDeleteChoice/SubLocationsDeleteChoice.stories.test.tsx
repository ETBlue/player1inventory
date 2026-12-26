import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './SubLocationsDeleteChoice.stories'

const { InsideAParent, TopLocationCloud, DeleteThemToo } =
  composeStories(stories)

describe('SubLocationsDeleteChoice stories', () => {
  it('user sees the sub-locations and "Move them up to House" chosen', () => {
    render(<InsideAParent />)
    expect(screen.getByText('Sub-locations inside Go bag:')).toBeInTheDocument()
    expect(screen.getByText('Power')).toBeInTheDocument()
    expect(screen.getByText('First aid')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Move them up to House' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'Delete them too' }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('user sees that the sub-locations of a top location keep its people', () => {
    render(<TopLocationCloud />)
    expect(
      screen.getByRole('button', { name: 'Move them up to the top level' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'They keep their stock, carts, logs and notes, and the people of House.',
      ),
    ).toBeInTheDocument()
  })

  it('user can choose "Delete them too" and sees what goes', async () => {
    render(<InsideAParent />)
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete them too' }),
    )
    expect(
      screen.getByRole('button', { name: 'Delete them too' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByText(
        'They are deleted with everything inside them: stock, carts, logs and notes.',
      ),
    ).toBeInTheDocument()
  })

  it('DeleteThemToo starts with the delete chosen', () => {
    render(<DeleteThemToo />)
    expect(
      screen.getByRole('group', {
        name: 'What happens to the sub-locations of Go bag',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Delete them too' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })
})
