import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SECTION_SPACE_ABOVE, SectionHeading, sectionHeadingClassName } from '.'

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
      'border-accessory-default',
    )
  })

  // Owner request 2026-12-06: the line is close to the heading text, far
  // from the content above it, and less emphasized (dashed)
  it('has a dashed line close to its text, with space above the line', () => {
    render(<SectionHeading>Stock settings</SectionHeading>)
    const heading = screen.getByRole('heading', { name: 'Stock settings' })
    expect(heading).toHaveClass('border-dashed')
    // The gap between the line and the text is the small one
    expect(heading).toHaveClass('pt-1')
    expect(heading).not.toHaveClass('pt-3')
    // The space between the content above and the line
    expect(heading).toHaveClass(SECTION_SPACE_ABOVE)
  })

  it('has no space above it when it has no line (the first heading)', () => {
    render(<SectionHeading lineAbove={false}>Stock settings</SectionHeading>)
    const heading = screen.getByRole('heading', { name: 'Stock settings' })
    expect(heading).not.toHaveClass(SECTION_SPACE_ABOVE)
    expect(heading).not.toHaveClass('pt-1')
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
      'text-left text-sm font-medium mt-6 border-t border-dashed border-accessory-default pt-1',
    )
    // An accordion trigger: the space goes on the Accordion, not on it
    expect(sectionHeadingClassName({ spaceAbove: false })).toBe(
      'text-left text-sm font-medium border-t border-dashed border-accessory-default pt-1',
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
