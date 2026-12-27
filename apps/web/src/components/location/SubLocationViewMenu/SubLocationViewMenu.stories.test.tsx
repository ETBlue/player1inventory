import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './SubLocationViewMenu.stories'

const { Default, WarningsOff, OwnOnly } = composeStories(stories)

const openMenu = () =>
  userEvent.click(screen.getByRole('button', { name: 'Sub-locations' }))

describe('SubLocationViewMenu stories', () => {
  it('user sees both choices, the one in use checked, and the warnings switch', async () => {
    render(<Default />)
    await openMenu()
    expect(
      screen.getByRole('menuitemradio', { name: 'Include sub-locations' }),
    ).toHaveAttribute('aria-checked', 'true')
    // The choice names the location (never "this location")
    expect(
      screen.getByRole('menuitemradio', { name: 'Go bag only' }),
    ).toHaveAttribute('aria-checked', 'false')
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Show warnings from sub-locations',
      }),
    ).toHaveAttribute('aria-checked', 'true')
  })

  it('user can pick "{name} only", and the warnings switch turns off', async () => {
    const onChange = vi.fn()
    render(<Default onChange={onChange} />)
    await openMenu()
    await userEvent.click(
      screen.getByRole('menuitemradio', { name: 'Go bag only' }),
    )
    expect(onChange).toHaveBeenCalledWith({ includeSubLocations: false })
    await openMenu()
    expect(
      screen.getByRole('menuitemcheckbox', {
        name: 'Show warnings from sub-locations',
      }),
    ).toHaveAttribute('aria-disabled', 'true')
  })

  it('user can turn the warnings from sub-locations back on', async () => {
    const onChange = vi.fn()
    render(<WarningsOff onChange={onChange} />)
    await openMenu()
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', {
        name: 'Show warnings from sub-locations',
      }),
    )
    expect(onChange).toHaveBeenCalledWith({ includeSubLocationWarnings: true })
  })

  it('user sees "{name} only" checked on the own view', async () => {
    render(<OwnOnly />)
    await openMenu()
    expect(
      screen.getByRole('menuitemradio', { name: 'Go bag only' }),
    ).toHaveAttribute('aria-checked', 'true')
  })
})
