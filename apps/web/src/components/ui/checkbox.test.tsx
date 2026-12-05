import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Checkbox } from './checkbox'

describe('Checkbox', () => {
  it('shows a dash and says "mixed" when indeterminate', () => {
    render(<Checkbox aria-label="All" checked="indeterminate" />)
    const box = screen.getByRole('checkbox', { name: 'All' })
    expect(box).toHaveAttribute('aria-checked', 'mixed')
    expect(box).toHaveAttribute('data-state', 'indeterminate')
    expect(box).toHaveClass('data-[state=indeterminate]:bg-foreground-muted')
    expect(box.querySelector('.lucide-minus')).toHaveClass(
      'group-data-[state=indeterminate]:block',
    )
    expect(box.querySelector('.lucide-check')).toHaveClass(
      'group-data-[state=indeterminate]:hidden',
    )
  })

  it('shows a check when checked', () => {
    render(<Checkbox aria-label="All" checked />)
    const box = screen.getByRole('checkbox', { name: 'All' })
    expect(box).toHaveAttribute('aria-checked', 'true')
    expect(box.querySelector('.lucide-check')).not.toBeNull()
  })
})
