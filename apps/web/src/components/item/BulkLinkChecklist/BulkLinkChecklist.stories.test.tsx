import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './BulkLinkChecklist.stories'

const { TagType, Vendors, Interactive } = composeStories(stories)

describe('BulkLinkChecklist stories', () => {
  it('TagType shows ticked, dash and empty rows under the tag type', () => {
    render(<TagType />)
    expect(screen.getByRole('group', { name: 'storage' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'fridge' })).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'door shelf' }),
    ).toHaveAttribute('aria-checked', 'mixed')
    expect(screen.getByRole('checkbox', { name: 'freezer' })).not.toBeChecked()
  })

  it('Vendors keeps the vendor casing (no capitalize)', () => {
    render(<Vendors />)
    expect(screen.getByText('iHerb')).toHaveClass('normal-case')
    expect(screen.getByText('iHerb')).not.toHaveClass('capitalize')
  })

  it('Interactive: a click on a row label toggles its checkbox', async () => {
    const user = userEvent.setup()
    render(<Interactive />)
    const dairy = screen.getByRole('checkbox', { name: 'dairy' })
    expect(dairy).toHaveAttribute('aria-checked', 'mixed')
    await user.click(screen.getByText('dairy'))
    expect(dairy).toBeChecked()
    await user.click(dairy)
    expect(dairy).not.toBeChecked()
  })
})
