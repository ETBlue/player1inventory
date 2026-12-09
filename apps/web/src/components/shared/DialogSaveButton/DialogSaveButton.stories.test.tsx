import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './DialogSaveButton.stories'

const { Dirty, Clean, Saving } = composeStories(stories)

describe('DialogSaveButton stories smoke tests', () => {
  it('Dirty shows Save, on, after Cancel', async () => {
    render(<Dirty />)
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(save).toBeEnabled()
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    expect(
      cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('Clean shows Save off', async () => {
    render(<Clean />)
    expect(await screen.findByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('Saving shows Save off', async () => {
    render(<Saving />)
    expect(await screen.findByRole('button', { name: /save/i })).toBeDisabled()
  })
})
