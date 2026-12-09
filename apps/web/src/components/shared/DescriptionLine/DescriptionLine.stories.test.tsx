import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './DescriptionLine.stories'

const { Short, LongWithLineBreak, NoDescription } = composeStories(stories)

describe('DescriptionLine stories smoke tests', () => {
  it('Short shows the text in one muted, truncated line', () => {
    render(<Short />)
    const line = screen.getByText('Bulk buys only. Bring the member card.')
    expect(line).toHaveClass('truncate', 'text-sm', 'text-foreground-muted')
    expect(line).not.toHaveClass('capitalize')
  })

  it('LongWithLineBreak shows the line break as a space', () => {
    render(<LongWithLineBreak />)
    expect(
      screen.getByText(
        'Open 8:00 to 22:00 on weekdays and 9:00 to 21:00 on weekends. Parking is behind the shop, next to the gas station.',
      ),
    ).toBeInTheDocument()
  })

  it('NoDescription renders no line', () => {
    const { container } = render(<NoDescription />)
    // The decorator's name shows, so the story rendered
    expect(screen.getByText('Costco')).toBeInTheDocument()
    expect(container.querySelector('[data-description-line]')).toBeNull()
  })
})
