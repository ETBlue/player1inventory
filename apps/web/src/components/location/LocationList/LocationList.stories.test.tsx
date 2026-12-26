import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { elementAt } from '@/test/narrow'
import * as stories from './LocationList.stories'

const {
  CloudLastLocation,
  CloudLocations,
  DefaultOnly,
  ManagerWithNoAccessRow,
  ManagerWithPeopleLinks,
  MemberOwnOrder,
  MixedCaseNames,
  MultipleLocations,
  NoOrganizer,
  SortedByName,
  SubLocations,
  SubLocationsActiveDeep,
  WithDescriptions,
} = composeStories(stories)

describe('LocationList stories smoke tests', () => {
  it('DefaultOnly renders the default location without a delete control', () => {
    render(<DefaultOnly />)
    // Default location name is visible
    expect(screen.getByText('My Home')).toBeInTheDocument()
    // No delete button is rendered for the default location
    expect(
      screen.queryByRole('button', { name: /delete my home/i }),
    ).not.toBeInTheDocument()
  })

  it('MultipleLocations renders all locations and delete controls for non-default ones', () => {
    render(<MultipleLocations />)
    expect(screen.getByText('My Home')).toBeInTheDocument()
    expect(screen.getByText('Office')).toBeInTheDocument()
    expect(screen.getByText('Beach House')).toBeInTheDocument()
    // Non-default locations expose a delete control
    expect(
      screen.getByRole('button', { name: /delete office/i }),
    ).toBeInTheDocument()
  })
})

describe('LocationList in cloud mode (no default location)', () => {
  it('user in cloud mode can delete and drag every location, the first one too', () => {
    // Given cloud rows, which carry no `isDefault`
    render(<CloudLocations />)

    // Then every row has a delete button and a drag handle, and none is
    // labelled as the default
    for (const name of ['Home', 'Office']) {
      expect(
        screen.getByRole('button', { name: `Delete ${name}` }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: `Drag to reorder ${name}` }),
      ).toBeInTheDocument()
    }
    expect(screen.queryByText('Default')).not.toBeInTheDocument()
  })

  it('CloudLastLocation still shows Delete on its only row', () => {
    // The list does not know which row is the last one; the server decides
    render(<CloudLastLocation />)
    expect(
      screen.getByRole('button', { name: 'Delete Home' }),
    ).toBeInTheDocument()
  })
})

describe('LocationList name casing', () => {
  it('user sees location names rendered exactly as stored', () => {
    // Given locations stored with deliberate mixed casing
    render(<MixedCaseNames />)

    // Then each name keeps its stored casing and carries no capitalize class
    for (const name of ['my Garage', 'iHerb pantry']) {
      const label = screen.getByText(name)
      expect(label).toBeInTheDocument()
      expect(label.className).not.toMatch(/capitalize/)
    }
  })

  it('user sees the dragged location name as stored in the drag overlay', async () => {
    // Given a mixed-case location list
    const user = userEvent.setup()
    render(<MixedCaseNames />)

    // When the user picks up "my Garage" with the keyboard
    const handle = screen.getByRole('button', {
      name: 'Drag to reorder my Garage',
    })
    handle.focus()
    await user.keyboard(' ')

    // Then the drag overlay shows the name as stored, with no capitalize class
    // `lib` is ES2020 in tsconfig.test.json, so `Array.prototype.at` does not
    // exist. `elementAt` also keeps the className check honest: on a missing
    // element `undefined?.className` would not match /capitalize/ and the
    // assertion would pass for the wrong reason.
    const labels = screen.getAllByText('my Garage')
    const overlayLabel = elementAt(labels, labels.length - 1)
    expect(overlayLabel).toBeDefined()
    expect(labels).toHaveLength(2)
    expect(overlayLabel.className).not.toMatch(/capitalize/)
  })
})

describe('LocationList roles (households H5 task F.3)', () => {
  it('ManagerWithNoAccessRow shows No access and lets the manager delete that row', () => {
    render(<ManagerWithNoAccessRow />)
    expect(screen.getByText('No access')).toBeInTheDocument()
    expect(screen.getByText('Viewer')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Delete Shed' }),
    ).toBeInTheDocument()
    // No row has a Rename button, the organized Garage included (since
    // 2026-12-07 the name is edited on the location page)
    expect(
      screen.getByRole('button', { name: 'Delete Garage' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Rename / })).toBeNull()
  })

  it('user of a screen reader hears "Your role:" before the role and before No access', () => {
    // The role text is read right after the name. Without context a screen
    // reader says "Kitchen Viewer". A visually hidden prefix gives
    // "Kitchen, Your role: Viewer".
    render(<ManagerWithNoAccessRow />)
    for (const shown of ['Viewer', 'No access']) {
      const label = screen.getByText(shown)
      expect(label.textContent).toBe(`Your role: ${shown}`)
      // The prefix is for screen readers only
      expect(within(label).getByText('Your role:')).toHaveClass('sr-only')
    }
  })

  it('MemberOwnOrder shows the role, drag handles and no Delete', () => {
    render(<MemberOwnOrder />)
    expect(screen.getByText('Participant')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete / })).toBeNull()
    expect(
      screen.getAllByRole('button', { name: /^Drag to reorder / }),
    ).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Rename / })).toBeNull()
  })

  it('SortedByName has Delete but no drag handle', () => {
    render(<SortedByName />)
    expect(
      screen.queryByRole('button', { name: /^Drag to reorder / }),
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Delete Attic' }),
    ).toBeInTheDocument()
  })

  it('NoOrganizer warns on the row with no organizer only', () => {
    render(<NoOrganizer />)
    expect(screen.getAllByText('No organizer')).toHaveLength(1)
  })

  it('a list without showRoles shows no role text', () => {
    render(<CloudLocations />)
    expect(screen.queryByText('Organizer')).not.toBeInTheDocument()
    expect(screen.queryByText('No access')).not.toBeInTheDocument()
  })
})

describe('LocationList links to the people page (households H5c task H.6)', () => {
  it('ManagerWithPeopleLinks links every name, the No access one too', () => {
    render(<ManagerWithPeopleLinks />)
    for (const [id, name] of [
      ['cloud-kitchen', 'Kitchen'],
      ['cloud-shed', 'Shed'],
      ['cloud-garage', 'my Garage'],
    ] as const) {
      const link = screen.getByRole('link', { name: `Open ${name}` })
      expect(link).toHaveAttribute(
        'href',
        `/settings/household/locations/${id}`,
      )
      // The visible text is the name as stored, with no capitalize
      expect(link).toHaveTextContent(name)
      expect(link.className).not.toMatch(/capitalize/)
      // Underlined at rest, not only on hover, so it reads as a link
      expect(link.className).toMatch(/(^|\s)underline(\s|$)/)
    }
    // The drag handle is still its own button, outside the link
    const handle = screen.getByRole('button', { name: 'Drag to reorder Shed' })
    expect(handle.closest('a')).toBeNull()
  })

  it('a list without canOpen has no link', () => {
    // Local mode and every older caller pass no `canOpen`
    render(<CloudLocations />)
    expect(screen.getByText('Home')).toBeInTheDocument()
    expect(screen.queryAllByRole('link')).toEqual([])
  })
})

// Issue #541: a row without Delete (the local default, or a cloud member's
// row) must keep the Delete button's space, or its card is shorter. jsdom
// has no layout, so the test compares the size classes. The E2E test
// `settings/locations.spec.ts` measures the real heights.
describe('LocationList card height', () => {
  it('user sees the default location card as tall as the others: its spacer has the Delete button size', () => {
    // Given a list with the default location and one other
    render(<MultipleLocations />)

    // When the rows render
    const spacer = screen.getByTestId('location-delete-spacer')
    const deleteButton = screen.getByRole('button', { name: /delete office/i })

    // Then the spacer has the same height and width classes as Delete
    const sizeClasses = (el: Element) =>
      el.className
        .split(/\s+/)
        .filter((c) => /^[hw]-\d+$/.test(c))
        .sort()
    expect(sizeClasses(deleteButton)).toEqual(['h-8', 'w-8'])
    expect(sizeClasses(spacer)).toEqual(sizeClasses(deleteButton))
  })
  it('WithDescriptions shows one description line, under Office', () => {
    render(<WithDescriptions />)
    expect(
      screen.getByText('Second floor, room 204. The fridge is shared.'),
    ).toHaveClass('truncate')
    expect(document.querySelectorAll('[data-description-line]')).toHaveLength(1)
  })
})

describe('LocationList sub-locations (sub-locations PR W1a)', () => {
  it('user sees sub-locations folded and can open a branch', async () => {
    const user = userEvent.setup()
    render(<SubLocations />)
    expect(screen.getByText('House')).toBeInTheDocument()
    expect(screen.queryByText('Go bag')).toBeNull()

    const fold = screen.getByRole('button', { name: 'Sub-locations of House' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await user.click(fold)

    expect(screen.getByText('Go bag')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sub-locations of House' }),
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText('Power')).toBeNull()
  })

  it('user sees the branch of the active location open', () => {
    render(<SubLocationsActiveDeep />)
    expect(screen.getByText('Power')).toBeInTheDocument()
    expect(screen.queryByText('Trunk box')).toBeNull()
  })
})
