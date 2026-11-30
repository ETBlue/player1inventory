import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './tags.stories'

const {
  Default,
  PressedUnsaved,
  WithAssignedTags,
  EmptyTagTypes,
  WithNestedTags,
} = composeStories(stories)

describe('Item detail tags tab stories smoke tests', () => {
  it('Default renders the tag type name after setup', async () => {
    render(<Default />)
    expect(await screen.findByText('Season')).toBeInTheDocument()
  })

  it('Default renders the no-tags-assigned empty hint when no tags are selected', async () => {
    render(<Default />)
    expect(await screen.findByText('No tags assigned')).toBeInTheDocument()
  })

  it('PressedUnsaved shows the pressed badge and the Save on', async () => {
    render(<PressedUnsaved />)
    const user = userEvent.setup()

    // Present first: Save is there and off
    const summer = await screen.findByRole('button', { name: 'Summer' })
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled()

    // The press the story's `play` makes
    await user.click(summer)

    expect(summer).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled()
  })

  it('WithAssignedTags renders assigned tag badges after setup', async () => {
    render(<WithAssignedTags />)
    expect(await screen.findByText('Creamy')).toBeInTheDocument()
    expect(screen.getByText('Crunchy')).toBeInTheDocument()
  })

  it('EmptyTagTypes renders the New Tag Type button', async () => {
    render(<EmptyTagTypes />)
    expect(
      await screen.findByRole('button', { name: /new tag type/i }),
    ).toBeInTheDocument()
  })

  it('WithNestedTags renders parent and child tag badges with the tag type heading', async () => {
    render(<WithNestedTags />)
    // Tag type heading rendered as h2; use findAllBy to tolerate duplicate renders in test env
    const dietHeadings = await screen.findAllByRole('heading', {
      name: /diet/i,
    })
    expect(dietHeadings.length).toBeGreaterThanOrEqual(1)
    // Child tag badge is rendered (depth > 0 uses tree connectors, no ↳ prefix)
    expect(await screen.findByText('Vegan')).toBeInTheDocument()
  })

  it('Default shows the Manage tags link in the top bar', async () => {
    render(<Default />)
    expect(
      await screen.findByRole('link', { name: 'Manage tags' }),
    ).toHaveAttribute('href', '/settings/household/tags')
  })
})
