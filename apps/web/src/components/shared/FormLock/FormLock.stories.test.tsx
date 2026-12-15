import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './FormLock.stories'

const { AtRest, Locked, LockedInDialog, Refused } = composeStories(stories)

describe('FormLock stories smoke tests', () => {
  it('AtRest has an open Name field', () => {
    render(<AtRest />)
    expect(screen.getByRole('textbox', { name: 'Name' })).not.toHaveAttribute(
      'readonly',
    )
  })

  it('Locked makes the fields read only and turns Save off', async () => {
    await Locked.run()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'readonly',
    )
    expect(
      screen.getByRole('textbox', { name: 'Description' }),
    ).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('LockedInDialog turns the close button off', async () => {
    await LockedInDialog.run()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
      'readonly',
    )
  })

  it('Refused opens the form again with the text kept', async () => {
    await Refused.run()
    expect(
      await screen.findByRole('alert', {}, { timeout: 3000 }),
    ).toBeVisible()
    const name = screen.getByRole('textbox', { name: 'Name' })
    expect(name).not.toHaveAttribute('readonly')
    expect(name).toHaveValue('Oat milk')
  })
})
