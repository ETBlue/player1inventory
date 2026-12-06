import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LayoutInnerPages.stories'

const {
  Default,
  WithIcon,
  WithToolbarEnd,
  WithIconLinkAndSave,
  WithTabs,
  WithScrollableContent,
} = composeStories(stories)

describe('LayoutInnerPages stories smoke tests', () => {
  it('Default renders back button and title', () => {
    render(<Default />)
    expect(screen.getByRole('button', { name: /go back/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Page Title',
    )
  })

  it('WithIcon renders icon alongside title', () => {
    render(<WithIcon />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Tagged Item',
    )
    expect(screen.getByRole('button', { name: /go back/i })).toBeInTheDocument()
  })

  it('WithToolbarEnd renders action button', () => {
    render(<WithToolbarEnd />)
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('WithIconLinkAndSave renders the icon link after Save, last in the top bar', () => {
    render(<WithIconLinkAndSave />)
    const link = screen.getByRole('link', { name: 'Manage tags' })
    const save = screen.getByRole('button', { name: 'Save' })
    // Both sit in the toolbar row with the back button
    const toolbar = screen.getByRole('button', { name: /go back/i })
      .parentElement as HTMLElement
    expect(toolbar).toContainElement(link)
    expect(toolbar).toContainElement(save)
    // And the link comes after Save, as the last control of the row
    expect(
      save.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(toolbar.lastElementChild).toBe(link)
  })

  it('WithTabs renders the tab row under the toolbar, each tab named', () => {
    render(<WithTabs />)
    const row = screen.getByRole('navigation', { name: 'Sections' })
    expect(within(row).getByRole('link', { name: 'Info' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(row).getByRole('link', { name: 'Tags' })).toBeInTheDocument()
    // The row is a second row, not inside the toolbar with the back button
    const toolbar = screen.getByRole('button', { name: /go back/i })
      .parentElement as HTMLElement
    expect(toolbar).not.toContainElement(row)
  })

  it('WithScrollableContent renders children', () => {
    render(<WithScrollableContent />)
    expect(screen.getByText('Item 1')).toBeInTheDocument()
    expect(screen.getByText('Item 40')).toBeInTheDocument()
  })
})
