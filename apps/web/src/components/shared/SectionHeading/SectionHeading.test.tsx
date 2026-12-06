import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SectionHeading } from '.'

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

  it('has one line on each side of the heading, in a 3-column grid', () => {
    render(<SectionHeading>Stock settings</SectionHeading>)
    const heading = screen.getByRole('heading', { name: 'Stock settings' })
    const row = heading.parentElement as HTMLElement
    expect(row).toHaveClass('grid', 'grid-cols-[1fr_auto_1fr]')
    const cells = Array.from(row.children)
    expect(cells).toHaveLength(3)
    expect(cells[0]).toHaveClass('h-px', 'bg-accessory-emphasized')
    expect(cells[1]).toBe(heading)
    expect(cells[2]).toHaveClass('h-px', 'bg-accessory-emphasized')
  })

  it('puts the id on the heading and the className on the row', () => {
    render(
      <SectionHeading id="consumable-heading" className="my-2">
        Consumable
      </SectionHeading>,
    )
    const heading = screen.getByRole('heading', { name: 'Consumable' })
    expect(heading).toHaveAttribute('id', 'consumable-heading')
    expect(heading.parentElement).toHaveClass('my-2')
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
