import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import * as stories from './nutrients.stories'

const { Suggestions, AcceptedAndDeclined, AddedByHand } =
  composeStories(stories)

describe('item Nutrients tab stories', { timeout: 15_000 }, () => {
  beforeEach(() => localStorage.removeItem('data-mode'))

  it('user sees the template suggestions of brown rice', async () => {
    render(<Suggestions />)
    expect(
      await screen.findByRole('button', { name: /accept dietary fibre/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /accept protein/i }),
    ).toBeInTheDocument()
  })

  it('user sees an accepted nutrient, the declined fold and the derived effects', async () => {
    render(<AcceptedAndDeclined />)
    expect(
      await screen.findByRole('button', { name: '1 declined suggestion' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Blood lipids')).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Suggestions from the template' }),
    ).toBeNull()
  })

  it('user sees a nutrient added by hand, with no source', async () => {
    render(<AddedByHand />)
    expect(await screen.findByText('No source')).toBeInTheDocument()
    expect(screen.getByText('EPA and DHA')).toBeInTheDocument()
  })
})
