import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './VendorLinkSuggestionsNote.stories'

const { TwoWaiting, OneWaiting, NoneWaiting } = composeStories(stories)

describe('VendorLinkSuggestionsNote stories smoke tests', () => {
  it('user sees how many links wait, and a link to the page for this vendor', () => {
    render(<TwoWaiting />)
    expect(
      screen.getByText(/2 suggested links wait for review\./),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/settings/household/link-suggestions?vendor=v-story',
    )
  })

  it('OneWaiting says it in the singular', () => {
    render(<OneWaiting />)
    expect(
      screen.getByText(/1 suggested link waits for review\./),
    ).toBeInTheDocument()
  })

  it('NoneWaiting shows nothing', () => {
    render(<NoneWaiting />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})
