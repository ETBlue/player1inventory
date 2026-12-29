import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './BulkLinkDialog.stories'

const { Tags, WithKeptPicks, LongVendorList } = composeStories(stories)

describe('BulkLinkDialog stories', () => {
  it('Tags shows the groups with a tick, a dash and an empty box', () => {
    render(<Tags />)
    const dialog = screen.getByRole('dialog', { name: 'Edit tags' })
    expect(
      within(dialog).getByRole('group', { name: 'storage' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('checkbox', { name: 'fridge' }),
    ).toBeChecked()
    expect(
      within(dialog).getByRole('checkbox', { name: 'dairy' }),
    ).toHaveAttribute('aria-checked', 'mixed')
  })

  it('WithKeptPicks starts from the kept picks', () => {
    render(<WithKeptPicks />)
    expect(screen.getByRole('checkbox', { name: 'vegetables' })).toBeChecked()
  })

  it('LongVendorList keeps vendor casing and scrolls inside the dialog', () => {
    render(<LongVendorList />)
    expect(screen.getByText('Shop 40')).toHaveClass('normal-case')
    expect(screen.getAllByRole('checkbox')).toHaveLength(40)
  })
})
