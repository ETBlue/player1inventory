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
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'

// On a phone the title of every household settings page is a switcher to the
// other pages of the household sidebar group (owner request 2026-12-10).
// LOCAL mode: six pages. The role and mode rules are in
// `components/household/HouseholdPageTitle/HouseholdPageTitle.test.tsx`.

beforeEach(async () => {
  localStorage.setItem('data-mode', 'local')
  localStorage.setItem('e2e-skip-onboarding', 'true')
  sessionStorage.clear()
  await db.delete()
  await db.open()
  await ensureDefaultLocationRow()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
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

// Every page and its title, in sidebar order (local mode)
const PAGES = [
  ['/settings/household', 'General'],
  ['/settings/household/locations', 'Locations'],
  ['/settings/household/shelves', 'Shelves'],
  ['/settings/household/vendors', 'Vendors'],
  ['/settings/household/recipes', 'Recipes'],
  ['/settings/household/tags', 'Tags'],
  ['/settings/household/nutrients', 'Nutrients'],
  ['/settings/household/effects', 'Effects'],
  ['/settings/household/names', 'Missing names'],
] as const

describe('household settings page title switcher', APP_TEST_TIMEOUT, () => {
  it.each(
    PAGES,
  )('user sees the title of %s as a switcher in the page heading', async (path, title) => {
    renderAt([path])
    const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)
    const trigger = await within(main).findByRole(
      'button',
      { name: title },
      APP_LOAD_WAIT,
    )
    expect(trigger.closest('h1')).toBe(
      within(main).getByRole('heading', { level: 1, name: title }),
    )
  })

  it('user can switch from General to Tags, and Back still goes to the settings menu', async () => {
    const user = userEvent.setup()
    // Given General, opened from the /settings menu
    const router = renderAt(['/settings', '/settings/household'])
    const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)

    // When the user picks Tags in the title list
    await user.click(
      await within(main).findByRole(
        'button',
        { name: 'General' },
        APP_LOAD_WAIT,
      ),
    )
    const names = screen
      .getAllByRole('option')
      .map((o) => o.textContent?.replace('(current)', '').trim())
    expect(names).toEqual(PAGES.map(([, title]) => title))
    await user.click(screen.getByRole('option', { name: 'Tags' }))

    // Then the Tags page shows
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings/household/tags'),
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tags' }),
    ).toBeInTheDocument()
    // And the switch replaced the entry: one step back is the menu
    router.history.back()
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/settings'),
    )
  })
})
