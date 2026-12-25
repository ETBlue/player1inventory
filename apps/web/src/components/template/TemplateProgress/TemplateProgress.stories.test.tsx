import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateProgress.stories'

const { Running, Done, PackDone } = composeStories(stories)

describe('TemplateProgress stories smoke tests', () => {
  it('Running shows the bar and the step count', () => {
    render(<Running />)
    expect(
      screen.getByRole('progressbar', { name: 'Adding from the template' }),
    ).toBeInTheDocument()
    expect(screen.getByText('3 of 6 steps done')).toBeInTheDocument()
  })

  it('Done shows the summary, focuses the heading and offers the links', () => {
    render(<Done />)
    const heading = screen.getByRole('heading', {
      name: 'Added from the template',
    })
    expect(heading).toHaveFocus()
    expect(screen.getByText('12 items added')).toBeInTheDocument()
    expect(
      screen.getByText('1 store got the template links'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go to Pantry' })).toBeEnabled()
  })

  it('PackDone names the location the pack stocked', () => {
    render(<PackDone />)
    expect(screen.getByText('33 items stocked at Go bag')).toBeInTheDocument()
    expect(screen.getByText('2 items stocked at My Home')).toBeInTheDocument()
  })
})
