import { CLIENT_API_LEVEL } from '@p1i/types'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLIENT_TOO_OLD_RELOAD_KEY,
  reportClientTooOld,
  resetClientTooOldForTests,
} from '@/apollo/clientTooOld'
import { ClientTooOldGate, ClientTooOldScreen } from '.'

afterEach(() => {
  resetClientTooOldForTests()
  sessionStorage.clear()
})

describe('ClientTooOldScreen', () => {
  it('user can press Reload once; a second press sends nothing', async () => {
    // Given the screen, with a reload that has not finished yet
    const onReload = vi.fn(() => new Promise<void>(() => {}))
    render(<ClientTooOldScreen onReload={onReload} />)
    const user = userEvent.setup()

    // When the person presses Reload twice
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    await user.click(screen.getByRole('button', { name: 'Reloading…' }))

    // Then the reload ran once
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('moves focus to the heading', () => {
    render(<ClientTooOldScreen onReload={async () => {}} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })
})

describe('ClientTooOldGate', () => {
  it('user sees the new-version screen instead of the page once the server refuses it', () => {
    // Given the page shows; the tab already reloaded once for this level, so
    // the report does not reload again (no loop)
    sessionStorage.setItem(CLIENT_TOO_OLD_RELOAD_KEY, String(CLIENT_API_LEVEL))
    render(
      <ClientTooOldGate>
        <p>Pantry page</p>
      </ClientTooOldGate>,
    )
    expect(screen.getByText('Pantry page')).toBeInTheDocument()

    // When the server refuses the page as too old
    act(() => reportClientTooOld())

    // Then the screen replaces the page
    expect(
      screen.getByRole('heading', {
        name: 'A new version of the app is ready',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Pantry page')).not.toBeInTheDocument()
  })
})
