import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './CreateTemplateTagsDialog.stories'

const { NeedsParentsAndType, OnlyChosenTags, Creating } =
  composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('CreateTemplateTagsDialog stories smoke tests', () => {
  it('NeedsParentsAndType lists the tag, then its parents and its type', () => {
    render(<NeedsParentsAndType />)
    const dialog = screen.getByRole('dialog', {
      name: 'Create tags from the template?',
    })
    expect(within(dialog).getByText('Meat')).toBeInTheDocument()
    expect(
      within(dialog).getByText('Food & Dining (parent tag)'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Produce (parent tag)')).toBeInTheDocument()
    expect(within(dialog).getByText('Category (tag type)')).toBeInTheDocument()
  })

  it('OnlyChosenTags has no "Also created" list', () => {
    render(<OnlyChosenTags />)
    expect(screen.getByText('Frozen')).toBeInTheDocument()
    expect(screen.getByText('Refrigerated')).toBeInTheDocument()
    expect(screen.queryByText(/Also created/)).toBeNull()
  })

  it('Leave them out closes it without creating', async () => {
    const user = userEvent.setup()
    render(<OnlyChosenTags />)
    await user.click(screen.getByRole('button', { name: 'Leave them out' }))
    expect(screen.getByText('Result: left out')).toBeInTheDocument()
  })

  it('Creating turns both buttons off', () => {
    render(<Creating />)
    expect(
      screen.getByRole('button', { name: 'Leave them out' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: /create tags/i })).toBeDisabled()
  })

  it('shows the TW names in a TW app', async () => {
    await i18n.changeLanguage('tw')
    render(<NeedsParentsAndType />)
    expect(screen.getByText('肉類')).toBeInTheDocument()
    expect(screen.getByText('生鮮（上層標籤）')).toBeInTheDocument()
    expect(screen.getByText('類別（標籤類型）')).toBeInTheDocument()
  })
})
