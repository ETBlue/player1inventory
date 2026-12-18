import { ApolloProvider } from '@apollo/client/react'
import { useUser } from '@clerk/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { mockScreen } from '@/test/viewport'

describe('Settings page (/settings)', () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.delete()
    await db.open()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    localStorage.removeItem('data-mode')
    // restoreAllMocks does not undo mockReturnValue on setup.ts's vi.fn, so
    // put back its signed-in user with no name.
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 'test-user-id',
        primaryEmailAddress: { emailAddress: 'test@example.com' },
      },
      isLoaded: true,
      isSignedIn: true,
    } as unknown as ReturnType<typeof useUser>)
  })

  function renderSettings() {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/settings'] }),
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

  describe('on desktop', () => {
    it('user lands on the household config page', async () => {
      // Given a desktop screen
      mockScreen({ desktop: true })

      // When the user opens /settings
      const router = renderSettings()

      // Then the router moves to /settings/household
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/settings/household')
      })
      expect(
        await screen.findByRole('heading', { level: 1, name: 'General' }),
      ).toBeInTheDocument()
    })
  })

  describe('on mobile', () => {
    it('user sees the bottom bar with Settings active, and no Back in the top bar', async () => {
      // Given the mobile /settings page
      mockScreen({ desktop: false })
      renderSettings()
      await screen.findByRole('heading', { level: 1, name: 'Settings' })

      // Then the bottom bar shows, with the Settings tab active: /settings is
      // one of the four tab pages (owner request, 2026-12-05)
      const nav = screen.getByRole('navigation', { name: 'Bottom navigation' })
      expect(within(nav).getByRole('link', { name: 'Settings' })).toHaveClass(
        'text-foreground-emphasized',
      )

      // And the top bar has no Back button
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()

      // And the page has exactly one h1, its own title
      // (scoped to <main>: jsdom loads no CSS, so the desktop sidebar's h1,
      // hidden on a phone by `hidden lg:flex`, is still in the DOM)
      expect(
        within(screen.getByRole('main')).getAllByRole('heading', { level: 1 }),
      ).toHaveLength(1)
    })

    it('user in cloud mode sees exactly one h1 on the settings page', async () => {
      // Given the mobile /settings page in cloud mode
      mockScreen({ desktop: false })
      localStorage.setItem('data-mode', 'cloud')
      vi.stubEnv('VITE_E2E_TEST_USER_ID', '')
      renderSettings()
      await screen.findByRole('heading', { level: 1, name: 'Settings' })

      // Then the title is the only h1
      // (scoped to <main>: jsdom loads no CSS, so the desktop sidebar's h1,
      // hidden on a phone by `hidden lg:flex`, is still in the DOM)
      expect(
        within(screen.getByRole('main')).getAllByRole('heading', { level: 1 }),
      ).toHaveLength(1)
    })

    it('user stays on /settings and sees all three accordion items open', async () => {
      // Given a mobile screen
      mockScreen({ desktop: false })

      // When the user opens /settings
      const router = renderSettings()

      // Then the page shows three accordion triggers, in order: My data,
      // Account, Preferences. Scoped to <main>: the full route tree also
      // mounts the desktop sidebar, whose 👤 and ⚙ buttons have the same
      // names (jsdom loads no CSS, so its `hidden lg:flex` hides nothing).
      const main = await screen.findByRole('main')
      await within(main).findByRole('button', { name: /My data/ })
      const triggers = within(main)
        .getAllByRole('button')
        .filter((button) => button.hasAttribute('aria-expanded'))
      expect(triggers.map((button) => button.textContent?.trim())).toEqual([
        'My data',
        'Account',
        'Preferences',
      ])

      // And all three are open (owner request, 2026-12-04): the household
      // links, the data mode card and the preference cards show without a tap
      for (const trigger of triggers) {
        expect(trigger).toHaveAttribute('aria-expanded', 'true')
      }
      expect(screen.getByText('Locations')).toBeVisible()
      expect(screen.getByText('Offline Mode')).toBeVisible()
      expect(screen.getByText('Theme')).toBeVisible()

      // And the page did not move away
      expect(router.state.location.pathname).toBe('/settings')
    })

    it('user sees the household links pointing at the household pages', async () => {
      // Given a mobile screen
      mockScreen({ desktop: false })

      // When the user opens /settings
      renderSettings()

      // Then the open household item holds six links, in this order
      const household = await screen.findByRole('button', { name: /My data/ })
      const regionId = household.getAttribute('aria-controls')
      expect(regionId).toBeTruthy()
      const region = document.getElementById(regionId ?? '')
      expect(region).not.toBeNull()
      const links = within(region as HTMLElement).getAllByRole('link')
      expect(
        links.map((link) => [
          link.textContent?.match(
            /^(General|Locations|Shelves|Vendors|Recipes|Tags|Nutrients|Effects|Missing names)/,
          )?.[0],
          link.getAttribute('href'),
        ]),
      ).toEqual([
        ['General', '/settings/household'],
        ['Locations', '/settings/household/locations'],
        ['Shelves', '/settings/household/shelves'],
        ['Vendors', '/settings/household/vendors'],
        ['Recipes', '/settings/household/recipes'],
        ['Tags', '/settings/household/tags'],
        ['Nutrients', '/settings/household/nutrients'],
        ['Effects', '/settings/household/effects'],
        ['Missing names', '/settings/household/names'],
      ])
    })

    it('user in cloud mode sees Members second among the household links', async () => {
      // Given a mobile screen in cloud mode (households H5b task G.9)
      mockScreen({ desktop: false })
      localStorage.setItem('data-mode', 'cloud')
      vi.stubEnv('VITE_E2E_TEST_USER_ID', '')

      // When the user opens /settings
      renderSettings()

      // Then the household item holds seven links, Members second
      const main = await screen.findByRole('main')
      const general = await within(main).findByRole('link', { name: /General/ })
      const region = general.closest('[role="region"]') as HTMLElement
      const hrefs = within(region)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
      expect(hrefs).toEqual([
        '/settings/household',
        '/settings/household/members',
        '/settings/household/locations',
        '/settings/household/shelves',
        '/settings/household/vendors',
        '/settings/household/recipes',
        '/settings/household/tags',
        '/settings/household/nutrients',
        '/settings/household/effects',
        '/settings/household/names',
        '/settings/household/link-suggestions',
      ])
      expect(
        within(region).getByRole('link', { name: /Members/ }),
      ).toHaveTextContent('People in this household, and invites')
    })

    it('user sees theme and language in the open preferences item, and can close it', async () => {
      // Given a mobile screen with /settings open
      mockScreen({ desktop: false })
      renderSettings()
      const user = userEvent.setup()
      const trigger = await within(await screen.findByRole('main')).findByRole(
        'button',
        { name: /Preferences/ },
      )

      // Then the item starts open, with the theme and language cards
      expect(trigger).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Theme')).toBeInTheDocument()
      expect(screen.getByText('Language')).toBeInTheDocument()

      // When the user closes the item
      await user.click(trigger)

      // Then the preference cards are gone, and the data mode card (in
      // Account) and the household links stay
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText('Theme')).not.toBeInTheDocument()
      expect(screen.getByText('Offline Mode')).toBeInTheDocument()
      expect(screen.getByText('Locations')).toBeInTheDocument()
    })

    it('user sees only the data mode card in the open local account item, and can close it', async () => {
      // Given a mobile screen in local mode with /settings open
      mockScreen({ desktop: false })
      renderSettings()
      const user = userEvent.setup()
      const trigger = await within(await screen.findByRole('main')).findByRole(
        'button',
        { name: /^Account$/ },
      )

      // Then the item starts open, with the data mode card and no account
      // details, which are cloud only
      expect(trigger).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Offline Mode')).toBeInTheDocument()
      expect(screen.queryByText('Account details')).not.toBeInTheDocument()

      // When the user closes the item
      await user.click(trigger)

      // Then the data mode card is gone, and the preference cards stay
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText('Offline Mode')).not.toBeInTheDocument()
      expect(screen.getByText('Theme')).toBeInTheDocument()
    })

    it('user in cloud mode sees their name on the account item, and their account inside it', async () => {
      // Given a mobile screen in cloud mode, signed in as Ada
      mockScreen({ desktop: false })
      localStorage.setItem('data-mode', 'cloud')
      vi.stubEnv('VITE_E2E_TEST_USER_ID', '')
      vi.mocked(useUser).mockReturnValue({
        user: {
          id: 'user_ada',
          fullName: 'Ada Lovelace',
          primaryEmailAddress: { emailAddress: 'ada@example.com' },
          lastSignInAt: new Date(2026, 9, 30),
          createdAt: new Date(2025, 0, 15),
        },
        isLoaded: true,
        isSignedIn: true,
      } as unknown as ReturnType<typeof useUser>)
      // When the user opens /settings
      renderSettings()

      // Then the account item carries their name, and the preferences item
      // keeps its own label
      const main = await screen.findByRole('main')
      const trigger = await within(main).findByRole('button', {
        name: /Ada Lovelace/,
      })
      expect(
        within(main).queryByRole('button', { name: /^Account$/ }),
      ).not.toBeInTheDocument()
      const preferences = within(main).getByRole('button', {
        name: /Preferences/,
      })

      // And all three items start open, with no tap (owner request,
      // 2026-12-04)
      expect(
        within(main).getByRole('button', { name: /My data/ }),
      ).toHaveAttribute('aria-expanded', 'true')
      expect(trigger).toHaveAttribute('aria-expanded', 'true')
      expect(preferences).toHaveAttribute('aria-expanded', 'true')

      // And the account card and the data mode card are inside the account
      // item
      const accountRegion = within(main).getByRole('region', {
        name: /Ada Lovelace/,
      })
      expect(
        within(accountRegion).getByText('ada@example.com'),
      ).toBeInTheDocument()
      expect(
        within(accountRegion).getByText('Oct 30, 2026'),
      ).toBeInTheDocument()
      expect(
        within(accountRegion).getByText('Jan 15, 2025'),
      ).toBeInTheDocument()
      expect(within(accountRegion).getByText('Cloud Mode')).toBeInTheDocument()
      expect(within(accountRegion).queryByText('Theme')).not.toBeInTheDocument()

      // And theme and language are in the preferences item
      const preferencesRegion = within(main).getByRole('region', {
        name: /Preferences/,
      })
      expect(within(preferencesRegion).getByText('Theme')).toBeInTheDocument()
    })
  })
})
