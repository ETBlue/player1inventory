import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NameProposals.stories'

const { Ai, AiGoneAccount, Template, Both, NewAi } = composeStories(stories)

describe('NameProposalOption stories smoke tests', () => {
  it('Ai shows the text and "AI: Bea"', () => {
    render(<Ai />)
    expect(screen.getByText('鮮奶')).toBeInTheDocument()
    expect(screen.getByText('AI: Bea')).toBeInTheDocument()
  })

  it('AiGoneAccount shows "AI" alone', () => {
    render(<AiGoneAccount />)
    expect(screen.getByText('AI')).toBeInTheDocument()
  })

  it('Template shows "Template"', () => {
    render(<Template />)
    expect(screen.getByText('Template')).toBeInTheDocument()
  })

  it('Both names both sources', () => {
    render(<Both />)
    expect(screen.getByText('AI: Bea · Template')).toBeInTheDocument()
  })

  it('NewAi shows the "New" mark', () => {
    render(<NewAi />)
    expect(screen.getByText('New')).toBeInTheDocument()
  })
})
