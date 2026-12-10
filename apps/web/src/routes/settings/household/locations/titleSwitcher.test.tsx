import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The title of the location page is a switcher to the other location pages
// (owner request 2026-12-10), in the order of Settings › Locations. LOCAL
// mode here; the role rules are in `$id.cloud.test.tsx` (*title switcher*).

const OFFICE = 'loc-office'
const CABIN = 'loc-cabin'

beforeEach(async () => {
  localStorage.setItem('data-mode', 'local')
  localStorage.setItem('e2e-skip-onboarding', 'true')
  sessionStorage.clear()
  await db.locations.clear()
  const now = new Date()
  // Custom order: My Home, Office, Cabin. By name it would be Cabin first
  await db.locations.bulkPut([
    {
      id: DEFAULT_LOCATION_ID,
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    { id: OFFICE, name: 'Office', order: 1, createdAt: now, updatedAt: now },
    { id: CABIN, name: 'cabin', order: 2, createdAt: now, updatedAt: now },
  ])
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  await db.delete()
  await db.open()
})

function renderAt(entries: string[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: entries,
      initialIndex: entries.length - 1,
    }),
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

const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((o) => o.textContent?.replace('(current)', '').trim())

describe('location page title switcher', APP_TEST_TIMEOUT, () => {
  it('user sees the locations in the order of the Locations list, with the current one marked', async () => {
    const user = userEvent.setup()
    // Given the location page of My Home
    renderAt([`/settings/household/locations/${DEFAULT_LOCATION_ID}`])

    // When the user opens the title
    const trigger = await screen.findByRole(
      'button',
      { name: 'My Home' },
      APP_LOAD_WAIT,
    )
    expect(trigger.closest('h1')).toBe(
      screen.getByRole('heading', { level: 1, name: 'My Home' }),
    )
    await user.click(trigger)

    // Then the list is in the Custom order, names as stored
    expect(optionNames()).toEqual(['My Home', 'Office', 'cabin'])
    expect(screen.getByRole('option', { name: /My Home/ })).toHaveTextContent(
      '(current)',
    )
    expect(
      screen.getByRole('option', { name: /Office/ }),
    ).not.toHaveTextContent('(current)')
  })

  it('user can switch to another location page, and Back still goes to the list', async () => {
    const user = userEvent.setup()
    const router = renderAt([
      '/settings/household/locations',
      `/settings/household/locations/${DEFAULT_LOCATION_ID}`,
    ])

    await user.click(
      await screen.findByRole('button', { name: 'My Home' }, APP_LOAD_WAIT),
    )
    await user.click(screen.getByRole('option', { name: 'Office' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/locations/${OFFICE}`,
      ),
    )
    // The new page shows the new location in the title and in the field
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Office' }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        within(screen.getByRole('main')).getByRole('textbox', {
          name: 'Name',
        }),
      ).toHaveValue('Office'),
    )
    // The switch replaced the entry: one step back is the list
    router.history.back()
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/settings/household/locations',
      ),
    )
  })

  it('user with an unsaved name is asked first, and Discard switches with a clean field', async () => {
    const user = userEvent.setup()
    const router = renderAt([
      `/settings/household/locations/${DEFAULT_LOCATION_ID}`,
    ])

    const field = await within(
      await screen.findByRole('main', {}, APP_LOAD_WAIT),
    ).findByRole('textbox', { name: 'Name' }, APP_LOAD_WAIT)
    await user.clear(field)
    await user.type(field, 'Home sweet home')

    await user.click(screen.getByRole('button', { name: 'My Home' }))
    await user.click(screen.getByRole('option', { name: 'cabin' }))

    // Asked first: still on My Home
    expect(
      await screen.findByRole('heading', { name: /unsaved changes/i }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(
      `/settings/household/locations/${DEFAULT_LOCATION_ID}`,
    )

    await user.click(screen.getByRole('button', { name: /discard/i }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/locations/${CABIN}`,
      ),
    )
    // The typed text does not carry over to the next location
    await waitFor(() =>
      expect(
        within(screen.getByRole('main')).getByRole('textbox', {
          name: 'Name',
        }),
      ).toHaveValue('cabin'),
    )
    expect((await db.locations.get(DEFAULT_LOCATION_ID))?.name).toBe('My Home')
  })
})
