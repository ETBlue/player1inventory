import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdChoice } from '@/hooks/useMyHouseholds'
import { HouseholdSwitcher } from './HouseholdSwitcher'

// Households H7 task L.4. The three hooks are fakes, so each test sets what
// `myHouseholds` answers and sees what the switcher asks for. The hooks
// themselves (the writes, the switch after them) are tested in
// `hooks/useMyHouseholds.test.tsx`.

const hooks = vi.hoisted(() => ({
  households: undefined as HouseholdChoice[] | undefined,
  isLoading: false,
  isError: false,
  switchTo: vi.fn<(id: string) => Promise<void>>(),
  switchPending: false,
  createAndSwitch: vi.fn<(name: string) => Promise<void>>(),
}))

vi.mock('@/hooks/useMyHouseholds', () => ({
  useMyHouseholds: () => ({
    data: hooks.households,
    isLoading: hooks.isLoading,
    isError: hooks.isError,
  }),
  useSwitchHousehold: () => ({
    switchTo: hooks.switchTo,
    isPending: hooks.switchPending,
  }),
  useCreateAnotherHousehold: () => ({
    createAndSwitch: hooks.createAndSwitch,
    isPending: false,
  }),
}))

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))

function choice(
  id: string,
  name: string,
  role: HouseholdChoice['role'],
  isActive: boolean,
): HouseholdChoice {
  return { __typename: 'HouseholdChoice', id, name, role, isActive }
}

// Lower case on purpose: names are shown as stored, never capitalized.
const LIN = choice('hh-lin', 'the Lin home', 'owner', true)
const CHEN = choice('hh-chen', 'chen flat', 'member', false)

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  hooks.households = [LIN, CHEN]
  hooks.isLoading = false
  hooks.isError = false
  hooks.switchPending = false
  hooks.switchTo.mockReset().mockResolvedValue(undefined)
  hooks.createAndSwitch.mockReset().mockResolvedValue(undefined)
  toastError.mockReset()
})

afterEach(() => {
  localStorage.removeItem('data-mode')
})

async function openDialog() {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /Switch to…/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Switch household' })
  return { user, dialog }
}

describe('HouseholdSwitcher', () => {
  it('user sees every household with its name as stored and their role', async () => {
    render(<HouseholdSwitcher />)
    const { dialog } = await openDialog()

    expect(
      within(dialog)
        .getAllByRole('radio')
        .map(
          (row) => dialog.querySelector(`label[for="${row.id}"]`)?.textContent,
        ),
    ).toEqual(['the Lin home Owner Current', 'chen flat Member'])
    // As stored: no ancestor of a name capitalizes it
    for (const name of ['the Lin home', 'chen flat']) {
      expect(within(dialog).getByText(name).closest('.capitalize')).toBeNull()
    }
  })

  it('user sees the current household checked and marked Current, and focus on it', async () => {
    render(<HouseholdSwitcher />)
    const { dialog } = await openDialog()

    const lin = within(dialog).getByRole('radio', { name: /the Lin home/ })
    expect(lin).toBeChecked()
    expect(lin).toHaveAccessibleName('the Lin home Owner Current')
    expect(
      within(dialog).getByRole('radio', { name: /chen flat/ }),
    ).not.toBeChecked()
    await waitFor(() => expect(lin).toHaveFocus())
  })

  it('user can switch to another household by picking it and pressing Switch', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()

    // Switch is off while the current household is picked
    const switchButton = within(dialog).getByRole('button', { name: 'Switch' })
    expect(switchButton).toBeDisabled()

    await user.click(within(dialog).getByRole('radio', { name: /chen flat/ }))
    // A pick alone switches nothing
    expect(hooks.switchTo).not.toHaveBeenCalled()
    expect(switchButton).toBeEnabled()

    await user.click(switchButton)
    expect(hooks.switchTo).toHaveBeenCalledTimes(1)
    expect(hooks.switchTo).toHaveBeenCalledWith('hh-chen')
  })

  it('user can switch with the keyboard: arrow to a row, then Enter', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()
    const lin = within(dialog).getByRole('radio', { name: /the Lin home/ })
    await waitFor(() => expect(lin).toHaveFocus())

    // Enter on the current household does nothing: Switch is off
    await user.keyboard('{Enter}')
    expect(hooks.switchTo).not.toHaveBeenCalled()

    // The arrow key moves the focus to the next row, and Space picks it.
    // (Radix also picks a row when the focus moves while an arrow key is
    // still down; user-event releases the key first.) A pick switches
    // nothing
    await user.keyboard('{ArrowDown}[Space]')
    expect(
      within(dialog).getByRole('radio', { name: /chen flat/ }),
    ).toBeChecked()
    expect(hooks.switchTo).not.toHaveBeenCalled()

    // Enter presses Switch
    await user.keyboard('{Enter}')
    expect(hooks.switchTo).toHaveBeenCalledTimes(1)
    expect(hooks.switchTo).toHaveBeenCalledWith('hh-chen')
  })

  it('user does not switch by opening the dialog or tapping a row', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()

    await user.click(within(dialog).getByRole('radio', { name: /chen flat/ }))
    await user.keyboard('{ArrowUp}')

    expect(hooks.switchTo).not.toHaveBeenCalled()
  })

  it('user can close the dialog with Cancel, and nothing changes', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()
    await user.click(within(dialog).getByRole('radio', { name: /chen flat/ }))

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(hooks.switchTo).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Switch to…/ })).toHaveFocus()
  })

  it('user sees the current household picked again when the dialog opens again', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()
    await user.click(within(dialog).getByRole('radio', { name: /chen flat/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const again = await openDialog()

    expect(
      within(again.dialog).getByRole('radio', { name: /the Lin home/ }),
    ).toBeChecked()
  })

  it('user sees every row and button off while a switch runs', async () => {
    hooks.switchPending = true
    render(<HouseholdSwitcher />)
    const { dialog } = await openDialog()

    for (const row of within(dialog).getAllByRole('radio')) {
      expect(row).toBeDisabled()
    }
    expect(
      within(dialog).getByRole('button', { name: 'Create new' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: /Switch/ }),
    ).toBeDisabled()
  })

  it('user sees a toast when the switch fails, and the dialog stays open', async () => {
    hooks.switchTo.mockRejectedValueOnce(new Error('server down'))
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()

    await user.click(within(dialog).getByRole('radio', { name: /chen flat/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Switch' }))

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Could not switch the household. Try again.',
      ),
    )
    expect(
      screen.getByRole('dialog', { name: 'Switch household' }),
    ).toBeVisible()
  })

  it('one household is still a list: that household and Create new', async () => {
    hooks.households = [LIN]
    render(<HouseholdSwitcher />)
    const { dialog } = await openDialog()

    expect(within(dialog).getAllByRole('radio')).toHaveLength(1)
    expect(
      within(dialog).getByRole('button', { name: 'Create new' }),
    ).toBeInTheDocument()
  })

  it('user can open the create dialog from Create new', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()

    await user.click(within(dialog).getByRole('button', { name: 'Create new' }))

    const create = await screen.findByRole('dialog', {
      name: 'Create a new household',
    })
    expect(
      screen.queryByRole('dialog', { name: 'Switch household' }),
    ).toBeNull()
    // Focus goes into the dialog, on the name field
    await waitFor(() =>
      expect(within(create).getByLabelText('Household name')).toHaveFocus(),
    )
  })

  it('user gets focus back on Switch to… when the create dialog closes', async () => {
    render(<HouseholdSwitcher />)
    const { user, dialog } = await openDialog()
    await user.click(within(dialog).getByRole('button', { name: 'Create new' }))
    const create = await screen.findByRole('dialog', {
      name: 'Create a new household',
    })

    await user.click(within(create).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: /Switch to…/ })).toHaveFocus()
  })

  it('user sees a loading line while the list loads', async () => {
    hooks.households = undefined
    hooks.isLoading = true
    render(<HouseholdSwitcher />)
    const { dialog } = await openDialog()

    expect(within(dialog).getByText('Loading households…')).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Create new' }),
    ).toBeEnabled()
    expect(
      within(dialog).getByRole('button', { name: 'Switch' }),
    ).toBeDisabled()
  })

  it('user sees an error line when the list cannot be read', async () => {
    hooks.households = undefined
    hooks.isError = true
    render(<HouseholdSwitcher />)
    const { dialog } = await openDialog()

    expect(
      within(dialog).getByText('Could not load your households.'),
    ).toBeInTheDocument()
  })

  it('the trigger says it opens a dialog', () => {
    render(<HouseholdSwitcher />)
    expect(screen.getByRole('button', { name: /Switch to…/ })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    )
  })

  it('the card variant names its button with the visible title first', () => {
    render(<HouseholdSwitcher variant="card" />)
    // WCAG 2.5.3: the name holds the visible text
    expect(
      screen.getByRole('button', {
        name: 'Switch to… Move to another household, or create one',
      }),
    ).toBeInTheDocument()
  })

  it('renders nothing in local mode', () => {
    localStorage.setItem('data-mode', 'local')
    const { container } = render(<HouseholdSwitcher />)
    expect(screen.queryByRole('button', { name: /Switch to…/ })).toBeNull()
    expect(container).toBeEmptyDOMElement()
  })
})
