import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Toolbar } from '.'

describe('Toolbar', () => {
  it('renders children', () => {
    render(
      <Toolbar>
        <button type="button">Click me</button>
      </Toolbar>,
    )
    expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument()
  })

  it('applies base toolbar classes', () => {
    const { container } = render(<Toolbar>content</Toolbar>)
    const div = container.firstChild as HTMLElement
    expect(div.className).toContain('bg-background-surface')
    expect(div.className).toContain('border-b-2')
    expect(div.className).toContain('px-3')
  })

  it('marks itself as row 1 by default', () => {
    const { container } = render(<Toolbar>content</Toolbar>)
    expect(container.firstChild).toHaveAttribute('data-toolbar-row', 'row1')
  })

  it('row 2 has no background and no line, and keeps the padding', () => {
    const { container } = render(<Toolbar variant="row2">content</Toolbar>)
    const div = container.firstChild as HTMLElement
    expect(div).toHaveAttribute('data-toolbar-row', 'row2')
    expect(div).not.toHaveClass('bg-background-surface')
    expect(div).not.toHaveClass('border-b-2')
    expect(div).toHaveClass('px-3', 'py-2')
  })

  it('merges extra className', () => {
    const { container } = render(
      <Toolbar className="justify-between">content</Toolbar>,
    )
    const div = container.firstChild as HTMLElement
    expect(div.className).toContain('justify-between')
    expect(div.className).toContain('bg-background-surface')
  })
})
