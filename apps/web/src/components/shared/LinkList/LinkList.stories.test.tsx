import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LinkList.stories'

const { VendorLinks, OtherAndPlainText, LongAddress, BuiltInSources } =
  composeStories(stories)

describe('LinkList stories smoke tests', () => {
  it('VendorLinks lists four links named by their kind or title', () => {
    render(<VendorLinks />)
    const list = screen.getByRole('list', { name: 'Links of Costco' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(4)
    expect(within(list).getByText('Map')).toBeInTheDocument()
    expect(within(list).getByText('Online shop')).toBeInTheDocument()
    expect(within(list).getByText('Store list')).toBeInTheDocument()
    expect(within(list).getByText('Weekly flyer')).toBeInTheDocument()
  })

  it('OtherAndPlainText shows "Other site" and a plain text address', () => {
    render(<OtherAndPlainText />)
    expect(screen.getByText('Other site')).toBeInTheDocument()
    expect(screen.getByText('http://corner.example/old').tagName).toBe('SPAN')
  })

  it('LongAddress shows the kind as the link, not the long address', () => {
    render(<LongAddress />)
    expect(
      screen.getByRole('link', { name: 'Online shop (opens in a new tab)' }),
    ).toHaveClass('break-words')
    expect(screen.queryByText(/very-long-path/)).toBeNull()
  })

  it('BuiltInSources names what each source is about, and keeps a person title', () => {
    render(<BuiltInSources />)
    expect(
      screen.getByText('Meta-analysis: fish oil and inflammation markers'),
    ).toBeInTheDocument()
    expect(screen.getByText('Composition data (US)')).toBeInTheDocument()
    expect(screen.getByText('Where our dietitian looked')).toBeInTheDocument()
  })
})
