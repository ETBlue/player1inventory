import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as stories from './ShelfFilterPicksDialog.stories'

const {
  SingleOpenAxis,
  ThreeOpenAxes,
  ChildTags,
  SomeAlreadyMet,
  WriteFailed,
  MarkNotConsumable,
  MarkNotConsumableLoading,
  MarkNotConsumableViewOnlyLocation,
  MarkConsumable,
} = composeStories(stories)

// One table row's cells in order; a field cell reads "before → value".
const rowCells = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => {
      const input = within(cell).queryByRole('spinbutton')
      return input
        ? `${cell.textContent?.trim()} ${(input as HTMLInputElement).value}`
        : cell.textContent?.trim()
    })

describe('ShelfFilterPicksDialog stories smoke tests', () => {
  it('SingleOpenAxis renders the dialog with the pre-selected radio', async () => {
    render(<SingleOpenAxis />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Costco' })).toBeChecked()
  })

  it('ThreeOpenAxes renders radios for every axis', () => {
    render(<ThreeOpenAxes />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Frozen' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Costco' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Pancakes' })).toBeInTheDocument()
  })

  it('ChildTags lists the child tags indented, with the named tag picked', () => {
    render(<ChildTags />)
    expect(screen.getByRole('radio', { name: 'Dairy' })).toBeChecked()
    const grandchild = screen.getByRole('radio', { name: 'Oat milk' })
    expect(grandchild).not.toBeChecked()
    expect((grandchild.parentElement as HTMLElement).style.marginLeft).toBe(
      '48px',
    )
  })

  it('SomeAlreadyMet shows the met axis read-only', () => {
    render(<SomeAlreadyMet />)
    expect(screen.getByText(/already set: fridge/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: 'Fridge' }),
    ).not.toBeInTheDocument()
  })

  it('WriteFailed shows the inline error after the play function submits', async () => {
    await WriteFailed.run()
    expect(screen.getByText(/couldn't add to this shelf/i)).toBeInTheDocument()
  })

  it('MarkNotConsumable shows the lines and each location with its fields', () => {
    render(<MarkNotConsumable />)
    expect(
      screen.getByRole('radio', { name: 'Mark as not consumable' }),
    ).toBeChecked()
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'It will be removed from 1 recipe',
    )
    const rows = screen.getAllByRole('row').slice(1)
    expect(rowCells(rows[0] as HTMLElement)).toEqual([
      'Home',
      '0.5 → 0',
      '2.5 → 3',
      '0.5 → 1',
    ])
    expect(rowCells(rows[1] as HTMLElement)).toEqual([
      'Office',
      '0.25 → 0',
      '1.5 → 2',
      '0 → 0',
    ])
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled()
  })

  it('MarkNotConsumableLoading shows "Loading data…" with Add off', () => {
    render(<MarkNotConsumableLoading />)
    expect(screen.getByRole('dialog')).toHaveTextContent('Loading data…')
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('MarkNotConsumableViewOnlyLocation shows the Office row as text with the note', () => {
    render(<MarkNotConsumableViewOnlyLocation />)
    const office = screen.getAllByRole('row')[2] as HTMLElement
    expect(rowCells(office)).toEqual([
      'OfficeYou can view this location, but not change it.',
      '0.25 → 0',
      '1.5 → 2',
      '0 → 0',
    ])
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  })

  it('MarkConsumable shows the picked radio and no table', () => {
    render(<MarkConsumable />)
    expect(
      screen.getByRole('radio', { name: 'Mark as consumable' }),
    ).toBeChecked()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled()
  })
})
