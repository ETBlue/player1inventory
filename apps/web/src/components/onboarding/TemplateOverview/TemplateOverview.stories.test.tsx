import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateOverview.stories'

const {
  NothingSelected,
  SomeSelected,
  Loading,
  WithError,
  AsAddFromTemplate,
  WithNutrientRow,
} = composeStories(stories)

describe('TemplateOverview stories smoke tests', () => {
  describe('NothingSelected', () => {
    it('renders the heading', () => {
      render(<NothingSelected />)
      expect(
        screen.getByRole('heading', { name: 'Build your pantry' }),
      ).toBeInTheDocument()
    })
  })

  describe('SomeSelected', () => {
    it('renders the heading', () => {
      render(<SomeSelected />)
      expect(
        screen.getByRole('heading', { name: 'Build your pantry' }),
      ).toBeInTheDocument()
    })
  })

  describe('Loading', () => {
    it('renders the Confirm button as disabled', () => {
      render(<Loading />)
      expect(screen.getByRole('button', { name: /confirm/i })).toBeDisabled()
    })
  })

  describe('WithError', () => {
    it('renders the error message', () => {
      render(<WithError />)
      expect(screen.getByText(/something went wrong/i)).toBeInTheDocument()
    })
  })

  describe('AsAddFromTemplate', () => {
    it('renders its title, the slot and Preview', () => {
      render(<AsAddFromTemplate />)
      expect(
        screen.getByRole('heading', { name: 'Add from template' }),
      ).toBeInTheDocument()
      expect(screen.getByText('The stock box goes here')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /preview/i })).toBeEnabled()
    })
  })

  describe('WithNutrientRow', () => {
    it('user sees the nutrient suggestions and the choices; a choice alone turns Preview on', () => {
      render(<WithNutrientRow />)
      expect(
        screen.getByRole('button', { name: /2 nutrient suggestions/i }),
      ).toHaveTextContent('1 decided')
      expect(screen.getByRole('button', { name: /preview/i })).toBeEnabled()
    })
  })
})
