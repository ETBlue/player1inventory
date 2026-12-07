import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CLOUD_LOCATION_SORTS, LOCAL_LOCATION_SORTS } from '@/lib/locationSort'
import { LocationSortSelect } from './LocationSortSelect'

describe('LocationSortSelect', () => {
  it('user sees the four sorts in cloud and can pick one', async () => {
    // Given the cloud choices with Custom chosen
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <LocationSortSelect
        value="custom"
        options={CLOUD_LOCATION_SORTS}
        onChange={onChange}
      />,
    )

    // When the user opens the control
    await user.click(screen.getByRole('combobox', { name: 'Sort by' }))

    // Then the four sorts are offered
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Custom',
      'Name',
      'Last updated',
      'Last visited',
    ])

    // And picking one reports it
    await user.click(screen.getByRole('option', { name: 'Last visited' }))
    expect(onChange).toHaveBeenCalledWith('lastVisited')
  })

  it('user sees only Name and Custom in local mode', async () => {
    const user = userEvent.setup()
    render(
      <LocationSortSelect
        value="custom"
        options={LOCAL_LOCATION_SORTS}
        onChange={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Sort by' }))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Custom',
      'Name',
    ])
  })
})

// Issue #539: the same look as the item lists' Sort by (ItemListToolbar).
describe('LocationSortSelect look', () => {
  it('user sees a ghost button, and the text "Sort by" only from lg up', () => {
    // Given the control
    render(
      <LocationSortSelect
        value="name"
        options={LOCAL_LOCATION_SORTS}
        onChange={vi.fn()}
      />,
    )

    // Then the trigger is the item lists' ghost button, named "Sort by"
    const trigger = screen.getByRole('combobox', { name: 'Sort by' })
    expect(trigger).toHaveTextContent('Name')
    expect(trigger).toHaveClass('border-transparent', 'px-0', 'font-normal')
    expect(trigger).not.toHaveClass('border-accessory-default')

    // And the visible text "Sort by" is hidden below lg (jsdom has no media
    // queries, so the classes are checked; the E2E test checks the widths)
    expect(screen.getByText('Sort by')).toHaveClass('hidden', 'lg:inline')
  })
})
