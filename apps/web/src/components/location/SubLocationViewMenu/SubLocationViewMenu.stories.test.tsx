import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './SubLocationViewMenu.stories'

const { Default, OwnOnly } = composeStories(stories)

const openMenu = () =>
  userEvent.click(screen.getByRole('button', { name: 'Sub-locations' }))

describe('SubLocationViewMenu stories', () => {
  it('user sees one switch, "Include sub-locations", on by default', async () => {
    render(<Default />)
    await openMenu()
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Include sub-locations' }),
    ).toHaveAttribute('aria-checked', 'true')
    // No radio choice and no warnings switch any more
    expect(screen.queryAllByRole('menuitemradio')).toHaveLength(0)
    expect(screen.getAllByRole('menuitemcheckbox')).toHaveLength(1)
  })

  it('user can turn the switch off, and the menu stays open', async () => {
    const onChange = vi.fn()
    render(<Default onChange={onChange} />)
    await openMenu()
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: 'Include sub-locations' }),
    )
    expect(onChange).toHaveBeenCalledWith({ includeSubLocations: false })
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Include sub-locations' }),
    ).toHaveAttribute('aria-checked', 'false')
  })

  it('user can turn the switch back on', async () => {
    const onChange = vi.fn()
    render(<OwnOnly onChange={onChange} />)
    await openMenu()
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: 'Include sub-locations' }),
    )
    expect(onChange).toHaveBeenCalledWith({ includeSubLocations: true })
  })
})
