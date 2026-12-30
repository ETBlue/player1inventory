import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fn } from 'storybook/test'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplatePackSummary.stories'

const { GoBag, HomeAtActiveLocation, GoBagInside } = composeStories(stories)

describe('TemplatePackSummary stories', () => {
  it('user sees the go bag, its people and its new location, and can change or stop it', async () => {
    render(<GoBag />)
    expect(screen.getByRole('heading', { name: 'Go bag' })).toBeInTheDocument()
    expect(screen.getByText('1 person')).toBeInTheDocument()
    expect(
      screen.getByText('Stocked at a new location, Go bag'),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Stop using the pack' }),
    )
    expect(GoBag.args.onChange).toHaveBeenCalledTimes(1)
    expect(GoBag.args.onStop).toHaveBeenCalledTimes(1)
  })

  it('user sees the days of the home stockpile and the location by name', () => {
    render(<HomeAtActiveLocation />)
    expect(screen.getByText('4 people · 7 days')).toBeInTheDocument()
    expect(screen.getByText('Stocked at My Home')).toBeInTheDocument()
  })

  it('user sees how many pack rows are ticked, and opens the pick list', async () => {
    const onEditItems = fn()
    render(<GoBag onEditItems={onEditItems} />)
    const row = screen.getByRole('button', { name: /Items in the pack/ })
    expect(row).toHaveTextContent('18 of 20 items')
    await userEvent.click(row)
    expect(onEditItems).toHaveBeenCalledTimes(1)
  })

  it('user sees a new sub-location named with its parent', () => {
    render(<GoBagInside />)
    expect(
      screen.getByText('Stocked at a new sub-location, Go bag, inside Car'),
    ).toBeInTheDocument()
  })
})
