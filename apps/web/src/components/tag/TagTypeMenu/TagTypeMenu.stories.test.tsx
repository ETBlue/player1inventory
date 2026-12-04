import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TagTypeMenu.stories'

const {
  Default,
  WithSelection,
  WithNewTags,
  NewTagType,
  LockedTag,
  LongList,
  MenuOpen,
} = composeStories(stories)

describe('TagTypeMenu stories smoke tests', () => {
  it('Default shows the type and None', () => {
    render(<Default />)
    expect(
      screen.getByRole('button', { name: 'Category: None' }),
    ).toBeInTheDocument()
  })

  it('WithSelection lists the chosen tags in menu order', () => {
    render(<WithSelection />)
    expect(
      screen.getByRole('button', { name: 'Category: Snacks, Apple' }),
    ).toBeInTheDocument()
  })

  it('WithNewTags marks the chosen new tag', () => {
    render(<WithNewTags />)
    expect(
      screen.getByRole('button', { name: 'Category: Drinks (new)' }),
    ).toBeInTheDocument()
  })

  it('NewTagType marks the type as new', () => {
    render(<NewTagType />)
    expect(
      screen.getByRole('button', {
        name: 'Preservation (new): Refrigerated (new)',
      }),
    ).toBeInTheDocument()
  })

  it('LockedTag shows the locked tag as chosen', () => {
    render(<LockedTag />)
    expect(
      screen.getByRole('button', { name: 'Category: Snacks' }),
    ).toBeInTheDocument()
  })

  it('LongList keeps every tag in the name', () => {
    render(<LongList />)
    expect(
      screen.getByRole('button', {
        name: 'Category: Snacks, Fruit, Apple, Food & Dining (new), Drinks (new)',
      }),
    ).toBeInTheDocument()
  })

  it('MenuOpen shows the tags with their state', async () => {
    const { container } = render(<MenuOpen />)
    await MenuOpen.play?.({ canvasElement: container } as never)
    expect(
      await screen.findByRole('menuitemcheckbox', { name: 'Drinks new' }),
    ).toHaveAttribute('aria-checked', 'true')
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Food & Dining new' }),
    ).toHaveAttribute('aria-checked', 'false')
  })
})
