import { useUser } from '@clerk/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import { mockScreen } from '@/test/viewport'
import { Sidebar } from './Sidebar'

// The main sidebar's 🏠 link and 👤 Account button in CLOUD mode (households
// H3a, task 3.13; MCP plan task 3a.2). Local mode is covered by
// `Sidebar.test.tsx`, which still expects "My data" and "Account".
//
// Every generated Apollo hook is an inert stub (this factory REPLACES the one
// in `src/test/setup.ts`). `useGetHouseholdQuery` answers with a household
// whose name is in lower case, and honours `skip` the way Apollo does.
vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  const queryStub = () => ({
    data: undefined,
    loading: false,
    error: undefined,
  })
  const mutationStub = () => [
    vi.fn().mockResolvedValue({ data: undefined }),
    { loading: false },
  ]
  const stubbed: Record<string, unknown> = { ...original }
  for (const key of Object.keys(stubbed)) {
    if (!key.startsWith('use')) continue
    if (key.endsWith('Mutation')) stubbed[key] = mutationStub
    else if (key.endsWith('Query')) stubbed[key] = queryStub
  }
  stubbed.useGetHouseholdQuery = (options?: { skip?: boolean }) => ({
    data: options?.skip
      ? undefined
      : {
          household: {
            __typename: 'Household',
            id: 'household-1',
            name: 'the lin home',
            role: 'member',
            hasOwner: true,
            maxLocationDepth: 4,
            pendingTransfer: null,
          },
        },
    loading: false,
    error: undefined,
  })
  return stubbed
})

function renderSidebar(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <ActiveLocationProvider>
          <Sidebar />
        </ActiveLocationProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('Sidebar — cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    mockScreen({ desktop: true })
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.mocked(useUser).mockReset()
  })

  it('user sees the household name on the pinned household link, as stored', async () => {
    // Given a cloud household named "the lin home"
    renderSidebar('/')

    // Then the pinned link is labelled with the name and goes to the
    // household page
    const nav = await screen.findByRole('navigation', {
      name: 'Sidebar navigation',
    })
    const link = await within(nav).findByRole('link', { name: 'the lin home' })
    expect(link).toHaveAttribute('href', '/settings/household')
    expect(
      within(nav).queryByRole('link', { name: 'My data' }),
    ).not.toBeInTheDocument()

    // And the name is not capitalized, and truncates instead of wrapping
    const label = within(link).getByText('the lin home')
    expect(label.closest('.capitalize')).toBeNull()
    expect(label).toHaveClass('truncate')
  })

  it('user sees their Clerk name on the Account button, as stored', async () => {
    // Given real cloud mode (no E2E user), signed in as a person whose name
    // starts in lower case
    vi.stubEnv('VITE_E2E_TEST_USER_ID', '')
    vi.mocked(useUser).mockReturnValue({
      user: { id: 'user_lin', fullName: 'lin mei' },
      isLoaded: true,
      isSignedIn: true,
    } as unknown as ReturnType<typeof useUser>)
    renderSidebar('/')

    // Then the 👤 Account button carries the name, and the ⚙ Preferences
    // button keeps its own label
    const nav = await screen.findByRole('navigation', {
      name: 'Sidebar navigation',
    })
    const button = within(nav).getByRole('button', { name: 'lin mei' })
    expect(
      within(nav).getByRole('button', { name: 'Preferences' }),
    ).toBeInTheDocument()
    expect(
      within(nav).queryByRole('button', { name: 'Account' }),
    ).not.toBeInTheDocument()

    // And the name is not capitalized, and truncates instead of wrapping
    const label = within(button).getByText('lin mei')
    expect(label.closest('.capitalize')).toBeNull()
    expect(label).toHaveClass('truncate')
  })
})
