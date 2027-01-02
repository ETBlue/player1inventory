import { useUser } from '@clerk/react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { E2E_USER_ID_STORAGE_KEY } from '@/lib/e2eUser'
import { WithRouterContext } from '@/test/routerContext'
import { AccountLabel, AccountPanel } from '.'

// A Clerk user with every field the panel reads. The two dates differ, so a
// test can tell "last sign-in" from "account created".
// Typed the way Clerk types these fields: the name and both dates can be null.
type ClerkUserFixture = {
  id: string
  fullName: string | null
  primaryEmailAddress: { emailAddress: string } | null
  lastSignInAt: Date | null
  createdAt: Date | null
}

const CLERK_USER: ClerkUserFixture = {
  id: 'user_123',
  fullName: 'Ada Lovelace',
  primaryEmailAddress: { emailAddress: 'ada@example.com' },
  lastSignInAt: new Date(2026, 9, 30),
  createdAt: new Date(2025, 0, 15),
}

vi.mock('@clerk/react', () => ({
  useUser: vi.fn(),
  useClerk: vi.fn(() => ({ signOut: vi.fn() })),
}))

function clerkReturns(user: ClerkUserFixture | null) {
  vi.mocked(useUser).mockReturnValue({
    user,
    isLoaded: true,
    isSignedIn: user !== null,
  } as unknown as ReturnType<typeof useUser>)
}

// Every label/value pair in the account card, in order.
function accountRows() {
  return Array.from(document.querySelectorAll('dl > div')).map((row) => [
    row.querySelector('dt')?.textContent,
    row.querySelector('dd')?.textContent,
  ])
}

beforeEach(() => {
  // Real Clerk unless a test says otherwise. Set to '' rather than relying on
  // the environment, so a developer's own env file cannot change the result.
  vi.stubEnv('VITE_E2E_TEST_USER_ID', '')
  clerkReturns(CLERK_USER)
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllEnvs()
  vi.mocked(useUser).mockReset()
})

describe('AccountPanel', () => {
  it('user in local mode sees only the data mode card in Account', () => {
    // Given local mode (no data-mode key)
    // When the Account panel renders
    render(<AccountPanel />, { wrapper: WithRouterContext })

    // Then the data mode card is there, so a local user can reach sign-in
    expect(screen.getByText('Offline Mode')).toBeInTheDocument()

    // And no account card, name, email or date. Clerk has a full user ready,
    // so this fails if the panel shows Clerk data in local mode.
    expect(screen.queryByText('Account details')).not.toBeInTheDocument()
    expect(accountRows()).toEqual([])
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
    expect(useUser).not.toHaveBeenCalled()

    // And theme and language are not here: they are in Preferences
    expect(screen.queryByText('Theme')).not.toBeInTheDocument()
    expect(screen.queryByText('Language')).not.toBeInTheDocument()

    // And no access tokens: local mode has no server (MCP plan PR 3b)
    expect(screen.queryByText('Access tokens')).not.toBeInTheDocument()
  })

  it('user in cloud mode sees a link to the Access tokens page between the account card and the data mode card', () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When the panel renders
    render(<AccountPanel />, { wrapper: WithRouterContext })

    // Then the three cards come in this order
    const details = screen.getByText('Account details')
    const tokens = screen.getByRole('link', { name: /^Access tokens/ })
    expect(tokens).toHaveAttribute('href', '/settings/access-tokens')
    const dataMode = screen.getByText('Cloud Mode')
    expect(
      details.compareDocumentPosition(tokens) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      tokens.compareDocumentPosition(dataMode) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('user in cloud mode sees their name, email and both dates, then the data mode card', () => {
    // Given cloud mode with a real Clerk user
    localStorage.setItem('data-mode', 'cloud')

    // When the panel renders
    render(<AccountPanel />, { wrapper: WithRouterContext })

    // Then the account card lists name, email, last sign-in and account
    // created, each with its own value
    const details = screen.getByText('Account details')
    expect(accountRows()).toEqual([
      ['Name', 'Ada Lovelace'],
      ['Email', 'ada@example.com'],
      ['Last sign-in', 'Oct 30, 2026'],
      ['Account created', 'Jan 15, 2025'],
    ])

    // And the data mode card follows it
    const dataMode = screen.getByText('Cloud Mode')
    expect(
      details.compareDocumentPosition(dataMode) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // And theme and language are not here
    expect(screen.queryByText('Theme')).not.toBeInTheDocument()
  })

  it('leaves out an account field Clerk does not have', () => {
    // Given a cloud user with no name and no last sign-in yet
    localStorage.setItem('data-mode', 'cloud')
    clerkReturns({ ...CLERK_USER, fullName: '', lastSignInAt: null })

    // When the panel renders
    render(<AccountPanel />, { wrapper: WithRouterContext })

    // Then only the two fields with a value are listed
    expect(accountRows()).toEqual([
      ['Email', 'ada@example.com'],
      ['Account created', 'Jan 15, 2025'],
    ])
  })

  it('user in E2E cloud mode sees the test user id and the data mode card, and Clerk is never asked', () => {
    // Given E2E cloud mode, where main.tsx renders no ClerkProvider. Make
    // useUser throw, as the real one does without a provider.
    localStorage.setItem('data-mode', 'cloud')
    vi.stubEnv('VITE_E2E_TEST_USER_ID', 'e2e-user-1')
    vi.mocked(useUser).mockImplementation(() => {
      throw new Error('useUser called with no ClerkProvider')
    })

    // When the panel renders
    render(<AccountPanel />, { wrapper: WithRouterContext })

    // Then the stand-in shows the test user id, and nothing from Clerk
    expect(screen.getByText('Account details')).toBeInTheDocument()
    expect(accountRows()).toEqual([['Test user ID', 'e2e-user-1']])
    expect(useUser).not.toHaveBeenCalled()

    // And the data mode card is there too
    expect(screen.getByText('Cloud Mode')).toBeInTheDocument()
  })

  it("user in E2E cloud mode acting as another person sees that person's id", () => {
    // Given the E2E build, and a two-browser spec that made this context a
    // different person through the localStorage override (households H5
    // task F.8). The card must show the id this context really sends.
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(E2E_USER_ID_STORAGE_KEY, 'e2e-user-2')
    vi.stubEnv('VITE_E2E_TEST_USER_ID', 'e2e-user-1')
    vi.mocked(useUser).mockImplementation(() => {
      throw new Error('useUser called with no ClerkProvider')
    })

    render(<AccountPanel />, { wrapper: WithRouterContext })

    expect(accountRows()).toEqual([['Test user ID', 'e2e-user-2']])
    localStorage.removeItem(E2E_USER_ID_STORAGE_KEY)
  })
})

describe('AccountLabel', () => {
  it('says Account in local mode', () => {
    render(<AccountLabel />)
    expect(screen.getByText('Account')).toBeInTheDocument()
    expect(useUser).not.toHaveBeenCalled()
  })

  it("is the user's name in cloud mode", () => {
    localStorage.setItem('data-mode', 'cloud')
    render(<AccountLabel />)
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('falls back to Account when the cloud user has no name', () => {
    localStorage.setItem('data-mode', 'cloud')
    clerkReturns({ ...CLERK_USER, fullName: '  ' })
    render(<AccountLabel />)
    expect(screen.getByText('Account')).toBeInTheDocument()
  })

  it('says Account in E2E cloud mode, without asking Clerk', () => {
    localStorage.setItem('data-mode', 'cloud')
    vi.stubEnv('VITE_E2E_TEST_USER_ID', 'e2e-user-1')
    vi.mocked(useUser).mockImplementation(() => {
      throw new Error('useUser called with no ClerkProvider')
    })
    render(<AccountLabel />)
    expect(screen.getByText('Account')).toBeInTheDocument()
  })
})
