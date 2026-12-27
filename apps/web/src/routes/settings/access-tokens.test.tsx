import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import type { AccessToken } from '@/hooks/useAccessTokens'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { mockScreen } from '@/test/viewport'

// The Access tokens page (`/settings/access-tokens`): two tabs, Active (the
// default) and Revoked. The token hooks are replaced; the list itself is
// tested in `components/settings/AccessTokens/AccessTokenList.test.tsx`.

function token(id: string, overrides: Partial<AccessToken> = {}): AccessToken {
  return {
    __typename: 'AccessToken',
    id,
    name: `Token ${id}`,
    lastFour: 'AbCd',
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    household: {
      __typename: 'AccessTokenHousehold',
      id: 'hh-lin',
      name: 'the Lin home',
    },
    hasAccess: true,
    ...overrides,
  }
}

// One open token and one revoked token
const TOKENS = [
  token('open', { name: 'Kitchen agent' }),
  token('gone', { name: 'Old agent', revokedAt: '2026-12-02T00:00:00.000Z' }),
]

vi.mock('@/hooks/useAccessTokens', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/hooks/useAccessTokens')>()
  return {
    ...actual,
    useMyAccessTokens: () => ({
      data: TOKENS,
      isError: false,
      isLoading: false,
    }),
    useCreateAccessToken: () => ({ create: vi.fn() }),
    useRevokeAccessToken: () => ({ revoke: vi.fn() }),
  }
})

beforeEach(async () => {
  await db.delete()
  await db.open()
  mockScreen({ desktop: false })
  vi.stubEnv('VITE_E2E_TEST_USER_ID', '')
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  localStorage.removeItem('data-mode')
})

function renderAt(path: string, mode: 'local' | 'cloud' = 'cloud') {
  localStorage.setItem('data-mode', mode)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return router
}

describe('the Access tokens page', () => {
  it('user sees the Active tab first, without the revoked token', async () => {
    // When the person opens the page
    renderAt('/settings/access-tokens')

    // Then the Active tab is the open one
    const tabs = await screen.findByRole('navigation', {
      name: 'Access token sections',
    })
    expect(within(tabs).getByRole('link', { name: 'Active' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      within(tabs).getByRole('link', { name: 'Revoked' }),
    ).not.toHaveAttribute('aria-current')
    // And it lists the open token only, with New token
    expect(await screen.findByText('Kitchen agent')).toBeInTheDocument()
    expect(screen.queryByText('Old agent')).toBeNull()
    expect(screen.getByRole('button', { name: 'New token' })).toBeEnabled()
  })

  it('user can open the Revoked tab and see the revoked token there', async () => {
    const router = renderAt('/settings/access-tokens')
    const user = userEvent.setup()
    const tabs = await screen.findByRole('navigation', {
      name: 'Access token sections',
    })

    // When the person opens the Revoked tab
    await user.click(within(tabs).getByRole('link', { name: 'Revoked' }))

    // Then it lists the revoked token, not the open one, and no New token
    expect(await screen.findByText('Old agent')).toBeInTheDocument()
    expect(screen.queryByText('Kitchen agent')).toBeNull()
    expect(screen.queryByRole('button', { name: 'New token' })).toBeNull()
    expect(router.state.location.pathname).toBe(
      '/settings/access-tokens/revoked',
    )
  })

  it('user in local mode is sent to Settings: local mode has no tokens', async () => {
    const router = renderAt('/settings/access-tokens', 'local')
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings'),
    )
    expect(screen.queryByText('Kitchen agent')).toBeNull()
  })
})
