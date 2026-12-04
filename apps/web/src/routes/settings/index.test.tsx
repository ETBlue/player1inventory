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
import { entriesFromUrls } from '@/lib/navigationHistory'
import { saveNavigationHistory } from '@/lib/sessionStorage'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT } from '@/test/appLoad'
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
    it('user sees no bottom bar on the settings page, and a Back icon in the top bar', async () => {
      // Given the mobile /settings page
      mockScreen({ desktop: false })
      renderSettings()
      const title = await screen.findByRole('heading', {
        level: 1,
        name: 'Settings',
      })

      // Then the bottom bar is gone (owner request, 2026-11-23)
      expect(
        screen.queryByRole('navigation', { name: 'Bottom navigation' }),
      ).toBeNull()

      // And Back sits before the title, as an icon with the name "Back"
      const back = screen.getByRole('button', { name: 'Back' })
      expect(back).toHaveTextContent(/^$/)
      expect(
        back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })

    it('user goes Back from the settings menu to the item page they came from', async () => {
      // Given the user saw a cart, then an item, then the settings menu
      sessionStorage.clear()
      saveNavigationHistory(
        entriesFromUrls([
          '/cooking',
          '/shopping/v1?q=milk',
          '/items/i1',
          '/settings',
        ]),
      )
      mockScreen({ desktop: false })
      const router = renderSettings()

      // When the user presses Back
      await userEvent.click(
        await screen.findByRole('button', { name: 'Back' }, APP_LOAD_WAIT),
      )

      // Then they are on the item page again, not the cart: an item page is
      // higher than settings (owner answers 3 and 4). The desktop household
      // sidebar's Back uses the same rule
      await waitFor(() => {
        expect(router.state.location.href).toBe('/items/i1')
      })
    })

    it('user who opened the settings menu from a link goes Back to the pantry', async () => {
      // Given the user opened the settings menu straight from a link, so the
      // history holds no other page
      mockScreen({ desktop: false })
      const router = renderSettings()

      // When the user presses Back
      await userEvent.click(
        await screen.findByRole('button', { name: 'Back' }, APP_LOAD_WAIT),
      )

      // Then they are on the pantry (the fallback)
      await waitFor(() => {
        expect(router.state.location.href).toBe('/')
      })
    })

    it('user stays on /settings and sees both accordion items open', async () => {
      // Given a mobile screen
      mockScreen({ desktop: false })

      // When the user opens /settings
      const router = renderSettings()

      // Then the page shows the two accordion triggers
      const household = await screen.findByRole('button', { name: /My data/ })
      // Scoped to <main>: the full route tree also mounts the desktop
      // sidebar, whose 👤 button has the same name (jsdom loads no CSS, so
      // its `hidden lg:flex` hides nothing here).
      const user = within(screen.getByRole('main')).getByRole('button', {
        name: /Preferences/,
      })

      // And both items are open (owner request, 2026-12-04): the household
      // links and the preference cards show without a tap
      expect(household).toHaveAttribute('aria-expanded', 'true')
      expect(user).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Locations')).toBeVisible()
      expect(screen.getByText('Theme')).toBeVisible()

      // And the page did not move away
      expect(router.state.location.pathname).toBe('/settings')
    })

    it('user sees six household links pointing at the household pages', async () => {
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
            /^(General|Locations|Shelves|Vendors|Recipes|Tags)/,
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
      ])
      expect(
        within(region).getByRole('link', { name: /Members/ }),
      ).toHaveTextContent('People in this household, and invites')
    })

    it('user sees theme, language and data mode in the open preferences item, and can close it', async () => {
      // Given a mobile screen with /settings open
      mockScreen({ desktop: false })
      renderSettings()
      const user = userEvent.setup()
      const trigger = await within(await screen.findByRole('main')).findByRole(
        'button',
        { name: /Preferences/ },
      )

      // Then the item starts open, with the theme, language and data mode
      // cards
      expect(trigger).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Theme')).toBeInTheDocument()
      expect(screen.getByText('Language')).toBeInTheDocument()
      expect(screen.getByText('Offline Mode')).toBeInTheDocument()

      // And no account details, which are cloud only
      expect(screen.queryByText('Account')).not.toBeInTheDocument()

      // When the user closes the item
      await user.click(trigger)

      // Then the preference cards are gone, and the household links stay
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText('Theme')).not.toBeInTheDocument()
      expect(screen.getByText('Locations')).toBeInTheDocument()
    })

    it('user in cloud mode sees their name on the preferences item, and their account inside it', async () => {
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

      // Then the preferences item carries their name
      const main = await screen.findByRole('main')
      const trigger = await within(main).findByRole('button', {
        name: /Ada Lovelace/,
      })
      expect(
        within(main).queryByRole('button', { name: /Preferences/ }),
      ).not.toBeInTheDocument()

      // And both items start open, with no tap: the household item and
      // this one (owner request, 2026-12-04)
      expect(
        within(main).getByRole('button', { name: /My data/ }),
      ).toHaveAttribute('aria-expanded', 'true')
      expect(trigger).toHaveAttribute('aria-expanded', 'true')

      // And the account card and the preference cards are inside it
      expect(screen.getByText('ada@example.com')).toBeInTheDocument()
      expect(screen.getByText('Oct 30, 2026')).toBeInTheDocument()
      expect(screen.getByText('Jan 15, 2025')).toBeInTheDocument()
      expect(screen.getByText('Theme')).toBeInTheDocument()
      expect(screen.getByText('Cloud Mode')).toBeInTheDocument()
    })
  })
})
