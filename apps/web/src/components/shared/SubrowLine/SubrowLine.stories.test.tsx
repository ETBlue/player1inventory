import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './SubrowLine.stories'

const { Default } = composeStories(stories)

describe('SubrowLine stories smoke tests', () => {
  it('Default draws one 1px line between row 2 and the subrow', () => {
    render(<Default />)
    const subrow = screen.getByText('A subrow (search)')
    const line = subrow.previousElementSibling
    expect(line).toHaveAttribute('data-subrow-line')
    expect(line).toHaveClass('h-px', 'bg-accessory-default')
    expect(line).toHaveAttribute('aria-hidden', 'true')
  })
})
