import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fn } from 'storybook/test'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplatePackSettings.stories'

const {
  GoBag,
  HomeStockpile,
  ExistingName,
  GoBagWithParent,
  HomeStockpileWithParent,
} = composeStories(stories)

describe('TemplatePackSettings stories', () => {
  it('user sets a go bag for two people with pets, and Next gives the settings', async () => {
    const onNext = fn()
    render(<GoBag onNext={onNext} />)
    // A go bag has no days, no bottle size and no choice of place
    expect(screen.queryByLabelText('Number of days')).toBeNull()
    expect(
      screen.queryByRole('group', { name: 'Where to put the items' }),
    ).toBeNull()
    const people = screen.getByLabelText('Number of people')
    await userEvent.clear(people)
    await userEvent.type(people, '2')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Pets' }))
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onNext).toHaveBeenCalledWith({
      pack: 'go-bag',
      where: 'new',
      parentId: null,
      locationName: 'Go bag',
      people: 2,
      days: 7,
      bottleLitres: 2,
      care: ['pet'],
    })
  })

  it('user sees an error and no Next for a number of people that is not whole', async () => {
    const onNext = fn()
    render(<GoBag onNext={onNext} />)
    const people = screen.getByLabelText('Number of people')
    await userEvent.clear(people)
    await userEvent.type(people, '1.5')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(people).toHaveAttribute('aria-invalid', 'true')
    expect(
      screen.getByText('Type a whole number of 1 or more.'),
    ).toBeInTheDocument()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('user can put the home stockpile at the active location, by name, with 14 days', async () => {
    const onNext = fn()
    render(<HomeStockpile onNext={onNext} />)
    const group = screen.getByRole('group', { name: 'Where to put the items' })
    expect(group).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'My Home' }))
    expect(screen.getByRole('button', { name: 'My Home' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // The name field is only for a new location
    expect(screen.queryByLabelText('Name of the location')).toBeNull()
    const days = screen.getByLabelText('Number of days')
    await userEvent.clear(days)
    await userEvent.type(days, '14')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({ where: 'active', days: 14, people: 4 }),
    )
  })

  it('user is told the typed name is a location the household has', () => {
    render(<ExistingName />)
    expect(
      screen.getByText('Go bag already exists. The items are stocked there.'),
    ).toBeInTheDocument()
  })

  it('user sees the parent field start at None, and Next gives no parent', async () => {
    const onNext = fn()
    render(<GoBagWithParent onNext={onNext} />)
    // A go bag still has no choice of place: always a new location
    expect(
      screen.queryByRole('group', { name: 'Where to put the items' }),
    ).toBeNull()
    expect(
      screen.getByRole('combobox', { name: 'Parent location' }),
    ).toHaveTextContent('None (top location)')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({ where: 'new', parentId: null }),
    )
  })

  it('user can put a go bag inside Car, and Next gives the parent', async () => {
    const onNext = fn()
    render(<GoBagWithParent onNext={onNext} />)
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Parent location' }),
    )
    await userEvent.click(screen.getByRole('option', { name: /^Car/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({
        where: 'new',
        parentId: 'car',
        locationName: 'Go bag',
      }),
    )
  })

  it('user sees Office turned off with why, and None first', async () => {
    render(<GoBagWithParent />)
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Parent location' }),
    )
    const names = screen.getAllByRole('option').map((o) => o.textContent ?? '')
    expect(names[0]).toBe('None (top location)')
    const office = screen.getByRole('option', { name: /^Office/ })
    expect(office).toHaveAttribute('aria-disabled', 'true')
    expect(office).toHaveTextContent(
      'Only an organizer of Office can put a location in it',
    )
  })

  it('user sees two choices, and the parent field only for a new location', async () => {
    const onNext = fn()
    render(<HomeStockpileWithParent onNext={onNext} />)
    const group = screen.getByRole('group', { name: 'Where to put the items' })
    expect(
      Array.from(group.querySelectorAll('button')).map((b) => b.textContent),
    ).toEqual(['A new location', 'My Home'])
    expect(
      screen.getByRole('combobox', { name: 'Parent location' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'My Home' }))
    expect(
      screen.queryByRole('combobox', { name: 'Parent location' }),
    ).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({ where: 'active', parentId: null }),
    )
  })

  it('user without the parent choices sees no parent field', () => {
    render(<HomeStockpile />)
    expect(
      screen.queryByRole('combobox', { name: 'Parent location' }),
    ).toBeNull()
  })
})
