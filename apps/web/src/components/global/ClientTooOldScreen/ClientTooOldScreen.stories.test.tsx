import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ClientTooOldScreen.stories'

const { Default, Reloading } = composeStories(stories)

describe('ClientTooOldScreen stories smoke tests', () => {
  it('Default shows the heading and the Reload button', () => {
    render(<Default />)
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'A new version of the app is ready',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeEnabled()
  })

  it('Reloading turns the button off while the new version loads', async () => {
    await Reloading.run()
    expect(screen.getByRole('button', { name: 'Reloading…' })).toBeDisabled()
  })
})
