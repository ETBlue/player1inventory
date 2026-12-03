import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LoadingSpinner } from './LoadingSpinner'

describe('LoadingSpinner', () => {
  it('user with a screen reader hears that the page is loading', () => {
    // Given the page-level spinner
    render(<LoadingSpinner />)

    // Then it is a status region with a text a screen reader can say
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')

    // And the spinning icon itself is hidden from screen readers
    expect(document.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
