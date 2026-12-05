import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SelectAllCheckbox.stories'

const { NonePicked, SomePicked, AllPicked, NothingShown } =
  composeStories(stories)

describe('SelectAllCheckbox stories', () => {
  it.each([
    ['NonePicked', NonePicked, 'false'],
    ['SomePicked', SomePicked, 'mixed'],
    ['AllPicked', AllPicked, 'true'],
    ['NothingShown', NothingShown, 'false'],
  ] as const)('%s renders the checkbox', (_name, Story, ariaChecked) => {
    render(<Story />)
    expect(
      screen.getByRole('checkbox', { name: 'Select all shown' }),
    ).toHaveAttribute('aria-checked', ariaChecked)
  })

  it('NothingShown is disabled', () => {
    render(<NothingShown />)
    expect(screen.getByRole('checkbox')).toBeDisabled()
  })
})
