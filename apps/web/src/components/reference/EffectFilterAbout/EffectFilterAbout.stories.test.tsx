import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectFilterAbout.stories'

const { Folded } = composeStories(stories)

describe('EffectFilterAbout stories smoke tests', () => {
  it('user can open the effect filter notes and sees the icon legend', async () => {
    // Given the folded notes
    const { container } = render(<Folded />)
    const details = container.querySelector('details')
    expect(details).not.toHaveAttribute('open')

    // When the user opens them
    await userEvent.setup().click(screen.getByText('About the effect filter'))

    // Then the texts and the legend show
    expect(details).toHaveAttribute('open')
    expect(screen.getByText(/shows both badges/)).toBeInTheDocument()
    expect(screen.getByText('What the icons mean')).toBeInTheDocument()
    expect(screen.getByText('systematic review')).toBeInTheDocument()
  })
})
