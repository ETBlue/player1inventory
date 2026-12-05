import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './TagTreeLines.stories'

const { UnderPills } = composeStories(stories)

describe('TagTreeLines stories smoke tests', () => {
  it('UnderPills draws one line per level of each child tag', () => {
    render(<UnderPills />)
    expect(screen.getByText('Brie')).toBeInTheDocument()
    // Cheese 1, Brie 2, Milk 1; Dairy and Fruit none
    expect(screen.getAllByTestId('tag-tree-line')).toHaveLength(4)
    expect(screen.getAllByTestId('tag-tree-stub')).toHaveLength(3)
  })
})
