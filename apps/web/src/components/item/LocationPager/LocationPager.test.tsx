import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { Location } from '@/types'
import { LocationPager } from './LocationPager'

const locations: Location[] = ['My Home', 'Cabin', 'Office'].map(
  (name, order) => ({
    id: `loc-${order}`,
    name,
    order,
    isDefault: order === 0,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  }),
)

// A controlled harness so the pager's contract can be checked without the
// Stock tab around it — in particular the case where the parent REFUSES a page
// change (the Stock tab does exactly that when the form has unsaved edits).
function Harness({ accept = true }: { accept?: boolean }) {
  const [index, setIndex] = useState(0)
  return (
    <LocationPager
      locations={locations}
      currentIndex={index}
      activeLocationId="loc-0"
      onChange={(next) => {
        if (accept) setIndex(next)
      }}
      panelId="panel"
      tabIdPrefix="tab"
    />
  )
}

const dotOf = (tabName: string | RegExp) =>
  screen.getByRole('tab', { name: tabName }).querySelector('span')

describe('LocationPager', () => {
  it('moves the filled dot to the page being viewed', async () => {
    const user = userEvent.setup()

    // Given the pager opens on the first location
    render(<Harness />)

    // Then only that dot is filled — every other dot is hollow
    expect(dotOf(/my home/i)).toHaveAttribute('data-viewed')
    expect(dotOf('Cabin')).not.toHaveAttribute('data-viewed')
    expect(dotOf('Office')).not.toHaveAttribute('data-viewed')

    // When the user pages away
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then the fill follows the page, and nothing else does — fill is the
    // pager's only channel, so it must never mark two dots at once
    expect(dotOf('Cabin')).toHaveAttribute('data-viewed')
    expect(dotOf(/my home/i)).not.toHaveAttribute('data-viewed')
    expect(dotOf('Office')).not.toHaveAttribute('data-viewed')
  })

  it('keeps naming the active location on its own dot while paging elsewhere', async () => {
    const user = userEvent.setup()

    // Given the pager opens on the active location
    render(<Harness />)
    expect(
      screen.getByRole('tab', { name: 'My Home (current location)' }),
    ).toBeInTheDocument()

    // When the user pages away
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then the active location's dot keeps the suffix in its accessible name
    // and no other dot picks it up — the dots stopped drawing that fact when
    // fill was reassigned to page position, so the name is where it survives
    expect(
      screen.getByRole('tab', { name: 'My Home (current location)' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Cabin' })).toBeInTheDocument()
    expect(
      screen.getAllByRole('tab', { name: /\(current location\)$/ }),
    ).toHaveLength(1)
  })

  it('user sees on every page whether it is the current location', async () => {
    const user = userEvent.setup()

    // Given the pager opens on the current location
    render(<Harness />)
    expect(screen.getByText('Current location')).toBeInTheDocument()

    // When the user pages to each other location
    // Then the caption says this page is not the current location, and does
    // not name the current one (owner request 2026-12-04: the caption means
    // the same thing on every page)
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))
    expect(screen.getByText('Not current location')).toBeInTheDocument()
    expect(screen.queryByText(/^Current location/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Office' }))
    expect(screen.getByText('Not current location')).toBeInTheDocument()
    expect(screen.queryByText(/^Current location/)).not.toBeInTheDocument()

    // When the user goes back to the current location
    await user.click(screen.getByRole('tab', { name: /My Home/ }))

    // Then the caption says so again
    expect(screen.getByText('Current location')).toBeInTheDocument()
    expect(screen.queryByText('Not current location')).not.toBeInTheDocument()
  })

  it('keeps focus on the selected dot when the parent refuses the change', async () => {
    const user = userEvent.setup()

    // Given a parent that refuses page changes (the Stock tab's unsaved-edits
    // guard opens a discard dialog instead of turning the page)
    render(<Harness accept={false} />)
    const firstTab = screen.getByRole('tab', { name: /my home/i })
    firstTab.focus()

    // When an arrow key asks for the next page
    await user.keyboard('{ArrowRight}')

    // Then focus stays on the dot that is actually selected — moving it to a
    // page the pager never turned to strands focus on the wrong dot
    expect(firstTab).toHaveFocus()
    expect(firstTab).toHaveAttribute('aria-selected', 'true')
  })

  it('moves focus with the page when the parent accepts the change', async () => {
    const user = userEvent.setup()

    render(<Harness />)
    screen.getByRole('tab', { name: /my home/i }).focus()

    await user.keyboard('{ArrowRight}')

    expect(screen.getByRole('tab', { name: 'Cabin' })).toHaveFocus()
  })
})
