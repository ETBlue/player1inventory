import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fn } from 'storybook/test'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateSectionView.stories'

const { EmergencyPacks, Nutrients } = composeStories(stories)

describe('TemplateSectionView stories', () => {
  it('user sees the view heading, its sections, and goes back', async () => {
    const onBack = fn()
    render(<EmergencyPacks onBack={onBack} />)
    expect(
      screen.getByRole('heading', { name: 'Emergency packs' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go bag' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('user sees a view with a text only', () => {
    render(<Nutrients />)
    expect(
      screen.getByRole('heading', { name: 'Nutrients' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Nothing to add from the template.'),
    ).toBeInTheDocument()
  })
})
