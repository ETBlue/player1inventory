import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './TemplateOverview.stories'

const { NothingSelected, SomeSelected, Loading, WithError, AsAddFromTemplate } =
  composeStories(stories)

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

  describe('AsAddFromTemplate rows', () => {
    it('user sees one row per view, each with its summary', async () => {
      const onClick = vi.fn()
      render(
        <AsAddFromTemplate
          moreRows={[
            {
              key: 'packs',
              label: 'Emergency packs',
              summary: 'Go bag, 2 people',
              onClick,
            },
          ]}
        />,
      )
      const row = screen.getByRole('button', { name: /Emergency packs/ })
      expect(row).toHaveTextContent('Go bag, 2 people')
      await userEvent.click(row)
      expect(onClick).toHaveBeenCalledTimes(1)
    })
  })
})
