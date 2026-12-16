import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './CautionLine.stories'

const { Default, Narrow } = composeStories(stories)

describe('CautionLine stories smoke tests', () => {
  it('Default says this is not medical advice', () => {
    render(<Default />)
    expect(screen.getByText(/this is not medical advice/i)).toBeInTheDocument()
  })

  it('Narrow never claims a food cures, treats or prevents', () => {
    render(<Narrow />)
    const text = screen.getByText(/linked sources report/i).textContent ?? ''
    expect(text).not.toMatch(/cure|treat|prevent/i)
  })
})
