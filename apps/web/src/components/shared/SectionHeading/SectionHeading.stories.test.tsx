import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SectionHeading.stories'

const { Default, AsH2, WithNewMark, FirstHeading, FormWithBothKinds } =
  composeStories(stories)

describe('SectionHeading stories smoke tests', () => {
  it('Default renders an h3', () => {
    render(<Default />)
    expect(
      screen.getByRole('heading', { level: 3, name: 'Stock Settings' }),
    ).toBeInTheDocument()
  })

  it('AsH2 renders an h2', () => {
    render(<AsH2 />)
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Advanced Stock Settings',
      }),
    ).toBeInTheDocument()
  })

  it('WithNewMark shows the mark inside the heading', () => {
    render(<WithNewMark />)
    const heading = screen.getByRole('heading', {
      level: 3,
      name: /^category\s*\(new\)$/,
    })
    expect(screen.getByText('category')).toHaveClass('capitalize')
    expect(heading).not.toHaveClass('uppercase')
  })

  it('FirstHeading has no line above it', () => {
    render(<FirstHeading />)
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'At my Garage (only this location)',
      }),
    ).not.toHaveClass('border-t')
  })

  it('FormWithBothKinds: a folding heading looks like the others, with a line', () => {
    render(<FormWithBothKinds />)
    expect(
      screen.getByRole('heading', {
        name: 'At my Garage (only this location)',
      }),
    ).not.toHaveClass('border-t')
    expect(
      screen.getByRole('button', {
        name: 'Stock settings (applies to every location)',
      }),
    ).toHaveClass('text-left', 'text-sm', 'font-medium', 'border-t')
    expect(
      screen.getByRole('heading', {
        name: 'Advanced Stock Settings (applies to every location)',
      }),
    ).toHaveClass('border-t')
  })
})
