import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateConvertTags.stories'

const { Found, NoTypeFound, NothingLeft, NoTagTypes } = composeStories(stories)

describe('TemplateConvertTags stories', () => {
  it('user sees how many composition tags match a nutrient, and can review them', async () => {
    render(<Found />)
    expect(
      screen.getByRole('region', {
        name: 'Nutrients: turn your composition tags into nutrients',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('combobox', { name: 'Tag type' }),
    ).toHaveTextContent('Composition')
    expect(screen.getByText('13 tags match a nutrient.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Review tags' }))
    expect(Found.args.onReview).toHaveBeenCalledTimes(1)
  })

  it('user picks the type when none is named Composition', () => {
    render(<NoTypeFound />)
    expect(
      screen.getByText(/No tag type is named Composition/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review tags' })).toBeDisabled()
  })

  it('says no tag matches when only kept tags are left', () => {
    render(<NothingLeft />)
    expect(screen.getByText(/No tag matches a nutrient/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review tags' })).toBeEnabled()
  })

  it('shows nothing when the household has no tag types', () => {
    render(<NoTagTypes />)
    expect(screen.queryByRole('button', { name: 'Review tags' })).toBeNull()
  })
})
