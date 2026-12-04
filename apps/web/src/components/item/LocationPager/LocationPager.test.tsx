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

  it('user hears each dot named by its location only, as it looks', async () => {
    const user = userEvent.setup()

    // Given the pager opens on the current location
    render(<Harness />)

    // Then every dot is named by its location only: the dots do not show
    // "current" on screen, so a screen reader does not hear it there either
    // (owner request 2026-12-04, "align screen reader with visible UI")
    expect(screen.getByRole('tab', { name: 'My Home' })).toBeInTheDocument()
    expect(
      screen.queryAllByRole('tab', { name: /current location/i }),
    ).toHaveLength(0)

    // When the user pages away
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then the names stay the same
    expect(screen.getByRole('tab', { name: 'My Home' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Cabin' })).toBeInTheDocument()
    expect(
      screen.queryAllByRole('tab', { name: /current location/i }),
    ).toHaveLength(0)
  })

  it('user hears the location and the same caption the page shows when the page turns', async () => {
    const user = userEvent.setup()
    const live = () =>
      document.body.querySelector('[aria-live="polite"]') as HTMLElement

    // Given the pager opens on the current location
    render(<Harness />)

    // Then the live region says the location and "Current location"
    expect(live()).toHaveTextContent(/^My Home: Current location$/)

    // When the user pages to another location
    await user.click(screen.getByRole('tab', { name: 'Cabin' }))

    // Then it says that location and "Not current location", the same
    // words as the caption on screen
    expect(live()).toHaveTextContent(/^Cabin: Not current location$/)

    // When the user goes back
    await user.click(screen.getByRole('tab', { name: 'My Home' }))

    // Then it says "Current location" again
    expect(live()).toHaveTextContent(/^My Home: Current location$/)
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
