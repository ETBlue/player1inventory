import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './LinkSuggestionLine.stories'

const { Waiting, InternationalHost, Rejected, MemberReadOnly } =
  composeStories(stories)

describe('LinkSuggestionLine stories smoke tests', () => {
  it('user sees the AI title, the kind, the host in bold and the full address', () => {
    render(<Waiting />)
    expect(
      screen.getByText('Online shop of the Daan branch'),
    ).toBeInTheDocument()
    expect(screen.getByText('(Title written by the AI)')).toBeInTheDocument()
    expect(screen.getByText('Online shop')).toBeInTheDocument()
    // The host is bold, inside a link that opens a new tab safely
    const host = screen.getByText('shop.example.com')
    expect(host.tagName).toBe('STRONG')
    const link = host.closest('a')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(
      screen.getByText('https://shop.example.com/stores/42?ref=ai'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Add the link to shop.example.com to Fresh Mart',
      }),
    ).toBeInTheDocument()
  })

  it('user sees an international host in its xn-- form', () => {
    render(<InternationalHost />)
    expect(screen.getByText('xn--bcher-kva.example').tagName).toBe('STRONG')
    expect(screen.getByText('Map')).toBeInTheDocument()
    expect(screen.getByText('Sent by a deleted account')).toBeInTheDocument()
  })

  it('Rejected offers Restore and Delete forever', () => {
    render(<Rejected />)
    expect(
      screen.getByRole('button', {
        name: 'Restore the link to shop.example.com for Fresh Mart',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Delete the link to shop.example.com for Fresh Mart forever',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull()
  })

  it('a member sees the row with no buttons', () => {
    render(<MemberReadOnly />)
    expect(screen.getByText('shop.example.com')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
