import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './NoteEditor.stories'

const { Empty, Editing, AtTheLimit, NoteChanged } = composeStories(stories)

describe('NoteEditor stories smoke tests', () => {
  it('Empty has a labelled field and the counter at 0', () => {
    render(<Empty />)
    expect(screen.getByLabelText('Add a note')).toHaveValue('')
    expect(screen.getByText('0 / 1000')).toHaveAttribute('aria-live', 'off')
  })

  it('Editing starts from the stored text', () => {
    render(<Editing />)
    expect(screen.getByLabelText('Edit note')).toHaveValue(
      'Bring the big bags.',
    )
  })

  it('AtTheLimit counts 1000 and speaks', () => {
    render(<AtTheLimit />)
    expect(screen.getByText('1000 / 1000')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    expect(screen.getByLabelText('Edit note')).toHaveAttribute(
      'maxLength',
      '1000',
    )
  })

  it('NoteChanged keeps the draft and says why', () => {
    render(<NoteChanged />)
    expect(screen.getByLabelText('Edit note')).toHaveValue('My draft text')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Someone changed this note.',
    )
  })
})
