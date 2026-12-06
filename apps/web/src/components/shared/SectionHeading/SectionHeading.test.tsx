import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SectionHeading, sectionHeadingClassName } from '.'

describe('SectionHeading', () => {
  it('is an h3 by default', () => {
    render(<SectionHeading>Stock settings</SectionHeading>)
    expect(
      screen.getByRole('heading', { level: 3, name: 'Stock settings' }),
    ).toBeInTheDocument()
  })

  it('is an h2 with as="h2"', () => {
    render(<SectionHeading as="h2">Stock settings</SectionHeading>)
    expect(
      screen.getByRole('heading', { level: 2, name: 'Stock settings' }),
    ).toBeInTheDocument()
  })

  it('is left-aligned, with no line on its left or right', () => {
    render(<SectionHeading>Stock settings</SectionHeading>)
    const heading = screen.getByRole('heading', { name: 'Stock settings' })
    expect(heading).toHaveClass('text-left')
    expect(heading).not.toHaveClass('text-center')
    // No row around it that would hold the two side lines
    expect(heading.parentElement).not.toHaveClass('grid')
    expect(heading.parentElement?.children).toHaveLength(1)
  })

  it('has a line above it by default', () => {
    render(<SectionHeading>Stock settings</SectionHeading>)
    expect(screen.getByRole('heading', { name: 'Stock settings' })).toHaveClass(
      'border-t',
      'border-accessory-emphasized',
    )
  })

  it('has no line above it with lineAbove={false} (the first heading)', () => {
    render(<SectionHeading lineAbove={false}>Stock settings</SectionHeading>)
    expect(
      screen.getByRole('heading', { name: 'Stock settings' }),
    ).not.toHaveClass('border-t')
  })

  it('puts the id and the className on the heading', () => {
    render(
      <SectionHeading id="consumable-heading" className="mb-2">
        Consumable
      </SectionHeading>,
    )
    const heading = screen.getByRole('heading', { name: 'Consumable' })
    expect(heading).toHaveAttribute('id', 'consumable-heading')
    expect(heading).toHaveClass('mb-2')
  })

  it('sectionHeadingClassName gives a folding heading the same look', () => {
    expect(sectionHeadingClassName()).toBe(
      'text-left text-sm font-medium border-t border-accessory-emphasized pt-3',
    )
    expect(sectionHeadingClassName({ lineAbove: false })).toBe(
      'text-left text-sm font-medium',
    )
  })

  it('keeps the text as written: no uppercase', () => {
    // A heading can hold a location name, which must show as stored
    render(<SectionHeading>At my Garage (only this location)</SectionHeading>)
    const heading = screen.getByRole('heading', {
      name: 'At my Garage (only this location)',
    })
    expect(heading).toHaveClass('text-sm', 'font-medium')
    expect(heading).not.toHaveClass('uppercase')
  })
})
