import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TemplateStockBox.stories'

const { OnByDefault, OffByDefault, Waiting, CatalogOnly } =
  composeStories(stories)

describe('TemplateStockBox stories smoke tests', () => {
  it('OnByDefault names the location and is checked', () => {
    render(<OnByDefault />)
    expect(
      screen.getByRole('checkbox', { name: 'Also stock them at My Home' }),
    ).toBeChecked()
  })

  it('OffByDefault starts unchecked and the label toggles it', async () => {
    render(<OffByDefault />)
    const box = screen.getByRole('checkbox', {
      name: 'Also stock them at My Home',
    })
    expect(box).not.toBeChecked()
    await userEvent.click(screen.getByText('Also stock them at My Home'))
    expect(box).toBeChecked()
  })

  it('Waiting shows a loading line and no box', () => {
    render(<Waiting />)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading your locations',
    )
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('CatalogOnly says the items go into the catalog only', () => {
    render(<CatalogOnly />)
    expect(screen.getByText(/catalog only/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})
