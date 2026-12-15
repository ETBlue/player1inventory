import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './EffectLinkList.stories'

const { NutrientEffects, Empty } = composeStories(stories)

describe('EffectLinkList stories smoke tests', () => {
  it('NutrientEffects names each effect with its direction and marks the hidden link', () => {
    render(<NutrientEffects />)
    expect(screen.getByText('Inflammatory markers')).toBeInTheDocument()
    expect(screen.getAllByText('lowers').length).toBeGreaterThan(0)
    expect(screen.getByText('Hidden by your household')).toBeInTheDocument()
  })

  it('Empty shows the empty text', () => {
    render(<Empty />)
    expect(
      screen.getByText('No effects are linked to this nutrient'),
    ).toBeInTheDocument()
  })
})
