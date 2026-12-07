import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NewAccessTokenDialog.stories'

const { NewTokenDialog, HouseholdsLoading, TokenShownOnce } =
  composeStories(stories)

describe('NewAccessTokenDialog stories smoke tests', () => {
  it('NewTokenDialog starts on 90 days and the active household', () => {
    render(<NewTokenDialog />)
    expect(screen.getByRole('combobox', { name: 'Expires' })).toHaveTextContent(
      '90 days',
    )
    expect(
      screen.getByRole('combobox', { name: 'Household' }),
    ).toHaveTextContent('the Lin home')
  })

  it('HouseholdsLoading keeps Create off', () => {
    render(<HouseholdsLoading />)
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
  })

  it('TokenShownOnce shows the made-up token', async () => {
    await TokenShownOnce.run()
    expect(screen.getByLabelText('Your token')).toHaveValue(
      'p1i_pat_DEMOonlyNotARealToken0000000000000000000',
    )
  })
})
