import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './OnboardingWelcome.stories'

const { Default, ManagersOnly } = composeStories(stories)

describe('OnboardingWelcome stories smoke tests', () => {
  describe('Default', () => {
    it('renders the welcome heading', () => {
      render(<Default />)
      expect(
        screen.getByRole('heading', { name: 'Player 1 Inventory' }),
      ).toBeInTheDocument()
    })
  })

  describe('ManagersOnly', () => {
    it('says why and shows only Continue', () => {
      render(<ManagersOnly />)
      expect(
        screen.getByText(
          'Only a household owner or manager can add items from the template.',
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
      expect(
        screen.queryByRole('button', { name: /template/i }),
      ).not.toBeInTheDocument()
    })
  })
})
