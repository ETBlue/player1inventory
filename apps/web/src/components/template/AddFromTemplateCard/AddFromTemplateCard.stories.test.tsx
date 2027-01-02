import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './AddFromTemplateCard.stories'

const { Default } = composeStories(stories)

describe('AddFromTemplateCard stories smoke tests', () => {
  it('Default links to the Add from template page', async () => {
    render(<Default />)
    const link = await screen.findByRole('link', { name: 'Add from template' })
    expect(link).toHaveAttribute('href', '/settings/household/template')
  })
})
