import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routeTree } from '@/routeTree.gen'
import { mockScreen } from '@/test/viewport'

// The household name in CLOUD mode (households H3a, task 3.13), through the
// real route tree: the name card, the desktop household sidebar heading and
// the mobile `/settings` accordion trigger. The page title is NOT the name
// since 2026-11-23: it is "General" in both modes.
//
// Every generated Apollo hook is replaced with an inert stub (this factory
// REPLACES the one in `src/test/setup.ts`), and `useGetHouseholdQuery` answers
// from `state`. It honours `skip` the way Apollo does.
//
// The name is in lower case on purpose: it must be shown as stored, never
// capitalized (root `CLAUDE.md`, *Name Display Convention*).
const { state } = vi.hoisted(() => ({
  state: {
    household: undefined as
      | { id: string; name: string; role: 'owner' | 'manager' | 'member' }
      | undefined,
    // The purge mutations the danger zone sends (households H6, task J.7)
    clearAllData: vi.fn(),
    deleteAllLocations: vi.fn(),
  },
}))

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
  stubbed.useClearAllDataMutation = () => [
    state.clearAllData,
    { loading: false },
  ]
  stubbed.useDeleteAllLocationsMutation = () => [
    state.deleteAllLocations,
    { loading: false },
  ]
  stubbed.useGetHouseholdQuery = (options?: { skip?: boolean }) => {
    const household = options?.skip ? undefined : state.household
    return {
      data: household
        ? {
            household: {
              __typename: 'Household',
              hasOwner: true,
              maxLocationDepth: 4,
              pendingTransfer: null,
              ...household,
            },
          }
        : undefined,
      loading: !options?.skip && !household,
      error: undefined,
    }
  }
  return stubbed
})

const NAME = 'the lin home'

describe('Household name — cloud mode', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    // `__root.tsx` mounts the post-login copy dialog in cloud mode; this keeps
    // it closed.
    localStorage.setItem('migration-prompted', '1')
    state.household = { id: 'household-1', name: NAME, role: 'owner' }
    state.clearAllData
      .mockReset()
      .mockResolvedValue({ data: { clearAllData: true } })
    state.deleteAllLocations
      .mockReset()
      .mockResolvedValue({ data: { deleteAllLocations: true } })
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem('migration-prompted')
    vi.restoreAllMocks()
  })

  function renderAt(path: string) {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [path] }),
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    return router
  }

  it('user sees "General" as the household page title, not the household name', async () => {
    // Given a cloud household named in lower case
    renderAt('/settings/household')

    // Then the page title is "General", the label of this page's sidebar link
    expect(
      await screen.findByRole('heading', { level: 1, name: 'General' }),
    ).toBeInTheDocument()

    // And neither the household name nor "My data" is the page title
    expect(
      screen.queryByRole('heading', { level: 1, name: NAME }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { level: 1, name: 'My data' }),
    ).not.toBeInTheDocument()
  })

  it('user sees "General" as the title while the household name loads', async () => {
    // Given the household query has not answered yet
    state.household = undefined

    renderAt('/settings/household')

    // Then the title is still "General": it does not wait for the name
    expect(
      await screen.findByRole('heading', { level: 1, name: 'General' }),
    ).toBeInTheDocument()
  })

  it('household owner sees the name field on the household page', async () => {
    renderAt('/settings/household')

    const field = await screen.findByRole('textbox', {
      name: 'Household name',
    })
    expect(field).toHaveValue(NAME)
    // The export and import cards are still there
    expect(screen.getByText('Download my data')).toBeInTheDocument()
  })

  it('household manager sees the name read only on the household page', async () => {
    state.household = { id: 'household-1', name: NAME, role: 'manager' }

    renderAt('/settings/household')

    const main = await screen.findByRole('main')
    const field = await within(main).findByRole('textbox', {
      name: 'Household name',
    })
    expect(field).toHaveValue(NAME)
    expect(field).toHaveAttribute('readonly')
    expect(
      within(main).getByText('Only the household owner can change the name.'),
    ).toBeInTheDocument()

    // And the name shows as stored: nothing capitalizes it
    expect(field.closest('.capitalize')).toBeNull()
  })

  it('user sees the household name as the household sidebar heading on desktop', async () => {
    mockScreen({ desktop: true })

    renderAt('/settings/household')

    const nav = await screen.findByRole('navigation', {
      name: 'Sidebar navigation',
    })
    const heading = await within(nav).findByRole('heading', { name: NAME })
    expect(heading.closest('.capitalize')).toBeNull()
  })

  it('user sees the household name on the mobile settings accordion', async () => {
    mockScreen({ desktop: false })

    renderAt('/settings')

    const trigger = await screen.findByRole('button', { name: NAME })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.queryByRole('button', { name: /My data/ }),
    ).not.toBeInTheDocument()
  })
})

// The household danger zone on the household page (households H6, task J.7).
describe('Household danger zone — cloud mode', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem('migration-prompted', '1')
    state.household = { id: 'household-1', name: NAME, role: 'owner' }
    state.clearAllData
      .mockReset()
      .mockResolvedValue({ data: { clearAllData: true } })
    state.deleteAllLocations
      .mockReset()
      .mockResolvedValue({ data: { deleteAllLocations: true } })
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem('migration-prompted')
    vi.restoreAllMocks()
  })

  function renderPage() {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: ['/settings/household'],
      }),
      context: { queryClient },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('household owner sees the danger zone on the household page', async () => {
    renderPage()
    const main = await screen.findByRole('main')
    const zone = await within(main).findByRole('region', {
      name: 'Danger zone',
    })
    expect(
      within(zone).getByRole('button', { name: 'Delete household' }),
    ).toBeInTheDocument()
  })

  it.each([
    'manager',
    'member',
  ] as const)('household %s does not see the danger zone', async (role) => {
    state.household = { id: 'household-1', name: NAME, role }
    renderPage()
    const main = await screen.findByRole('main')
    // The page has loaded the role: the name card shows it as text
    expect(
      await within(main).findByText(
        'Only the household owner can change the name.',
      ),
    ).toBeInTheDocument()
    expect(
      within(main).queryByRole('region', { name: 'Danger zone' }),
    ).not.toBeInTheDocument()
  })

  it.each([
    ['Clear household', 'clearAllData'],
    ['Delete all locations', 'deleteAllLocations'],
  ] as const)('household owner can %s, and its mutation is sent once', async (label, mutation) => {
    const user = userEvent.setup()
    renderPage()
    const main = await screen.findByRole('main')
    await user.click(await within(main).findByRole('button', { name: label }))
    const dialog = await screen.findByRole('alertdialog')
    await user.type(
      within(dialog).getByRole('textbox', { name: `Type ${NAME} to confirm` }),
      NAME,
    )
    await user.click(within(dialog).getByRole('button', { name: label }))

    await waitFor(() => expect(state[mutation]).toHaveBeenCalledTimes(1))
    const other =
      mutation === 'clearAllData' ? 'deleteAllLocations' : 'clearAllData'
    expect(state[other]).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
  })
})
