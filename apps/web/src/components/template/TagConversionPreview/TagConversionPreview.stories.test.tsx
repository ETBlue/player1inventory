import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as stories from './TagConversionPreview.stories'

const { Mixed, Merge, Converting, Failed, NothingToChange } =
  composeStories(stories)

describe('TagConversionPreview stories', () => {
  it('user sees what each tag becomes, the name it shows and its parent', () => {
    render(<Mixed />)
    const e = screen.getByTestId('conversion-preview-tag-e')
    expect(within(e).getByText('Convert to a nutrient')).toBeInTheDocument()
    expect(within(e).getByText('Vitamin E')).toBeInTheDocument()
    expect(within(e).getAllByText('Tocopherols (Vitamin E)')).toHaveLength(2)
    expect(within(e).getByText('Vitamins')).toBeInTheDocument()
    expect(within(e).getByText('3 items')).toBeInTheDocument()
    const own = screen.getByTestId('conversion-preview-tag-refined')
    expect(within(own).getByText('A new nutrient')).toBeInTheDocument()
    const kept = screen.getByTestId('conversion-preview-tag-wfpc')
    expect(within(kept).getByText('Keep as a tag')).toBeInTheDocument()
    expect(within(kept).queryByText('Becomes')).toBeNull()
  })

  it('user presses Confirm', async () => {
    render(<Mixed />)
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(Mixed.args.onConfirm).toHaveBeenCalledTimes(1)
  })

  it('marks two tags that go into one nutrient as a merge', () => {
    render(<Merge />)
    expect(screen.getAllByText('Merge into a nutrient')).toHaveLength(2)
  })

  it('turns both buttons off while the write runs', () => {
    render(<Converting />)
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
  })

  it('says that nothing was written after a failure', () => {
    render(<Failed />)
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing was written')
  })

  it('turns Confirm off when every tag is kept', () => {
    render(<NothingToChange />)
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
  })
})
