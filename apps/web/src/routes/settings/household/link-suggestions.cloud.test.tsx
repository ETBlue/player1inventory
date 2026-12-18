// The "Suggested links" page in cloud mode (vendor links design 4.7; plan PR
// V2b). The real route tree, the real generated hooks and real Apollo
// through `MockedProvider`, so every write is checked by the variables the
// server would get. Fixtures: `@/test/linkSuggestionFixtures`.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import {
  AcceptLinkSuggestionsDocument,
  DeleteLinkSuggestionsDocument,
  RejectLinkSuggestionsDocument,
  RestoreLinkSuggestionsDocument,
} from '@/generated/graphql'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'
import {
  type LinkSuggestionMock,
  linkSuggestionPageMocks,
  PENDING_LINKS,
  REJECTED_LINKS,
} from '@/test/linkSuggestionFixtures'
import { mockScreen } from '@/test/viewport'

// The real generated hooks and Apollo React hooks, so `MockedProvider`
// takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

afterEach(() => {
  vi.restoreAllMocks()
})

type Calls = {
  accept: string[][]
  reject: string[][]
  restore: string[][]
  deleteForever: string[][]
}

type Skip = { id: string; reason: string }

/** The page as a manager (or `role`), with the four writes recorded. */
function renderPage(
  options: {
    role?: 'manager' | 'member'
    path?: string
    /** What acceptLinkSuggestions skips, by id */
    skip?: Skip[]
    /** What restoreLinkSuggestions answers: 0 when the vendor has the link */
    restoreAnswer?: number
  } = {},
) {
  onTestFinished(cloudRoleStorySetup())
  const calls: Calls = {
    accept: [],
    reject: [],
    restore: [],
    deleteForever: [],
  }
  // What the server holds after the writes of this test
  const gone = new Set<string>()
  const rejectedIds = new Set<string>()
  const restoredIds = new Set<string>()
  const skip = options.skip ?? []
  const restoreAnswer = options.restoreAnswer ?? 1
  const asRejected = (row: LinkSuggestionMock): LinkSuggestionMock => ({
    ...row,
    state: 'rejected',
    rejectedAt: '2026-12-18T10:00:00.000Z',
  })
  const mocks = [
    ...linkSuggestionPageMocks({
      pending: () => [
        ...PENDING_LINKS.filter(
          (row) => !gone.has(row.id) && !rejectedIds.has(row.id),
        ),
        ...REJECTED_LINKS.filter((row) => restoredIds.has(row.id)).map(
          (row) => ({ ...row, state: 'pending', rejectedAt: null }),
        ),
      ],
      rejected: () => [
        ...REJECTED_LINKS.filter(
          (row) => !restoredIds.has(row.id) && !gone.has(row.id),
        ),
        ...PENDING_LINKS.filter((row) => rejectedIds.has(row.id)).map(
          asRejected,
        ),
      ],
    }),
    {
      request: { query: AcceptLinkSuggestionsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { ids: string[] }) => {
        calls.accept.push(variables.ids)
        const skipped = skip.filter((s) => variables.ids.includes(s.id))
        for (const id of variables.ids) {
          const s = skipped.find((one) => one.id === id)
          if (!s || s.reason !== 'LINKS_TOO_MANY') gone.add(id)
        }
        return {
          data: {
            acceptLinkSuggestions: {
              __typename: 'AcceptLinkSuggestionsResult',
              added: variables.ids.length - skipped.length,
              skipped: skipped.map((s) => ({
                __typename: 'LinkSuggestionSkip',
                ...s,
              })),
            },
          },
        }
      },
    },
    {
      request: { query: RejectLinkSuggestionsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { ids: string[] }) => {
        calls.reject.push(variables.ids)
        for (const id of variables.ids) rejectedIds.add(id)
        return { data: { rejectLinkSuggestions: variables.ids.length } }
      },
    },
    {
      request: { query: RestoreLinkSuggestionsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { ids: string[] }) => {
        calls.restore.push(variables.ids)
        if (restoreAnswer > 0) {
          for (const id of variables.ids) restoredIds.add(id)
        }
        return { data: { restoreLinkSuggestions: restoreAnswer } }
      },
    },
    {
      request: { query: DeleteLinkSuggestionsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { ids: string[] }) => {
        calls.deleteForever.push(variables.ids)
        for (const id of variables.ids) gone.add(id)
        return { data: { deleteLinkSuggestions: variables.ids.length } }
      },
    },
  ]
  render(
    <CloudRolePage
      path={options.path ?? '/settings/household/link-suggestions'}
      householdRole={options.role ?? 'manager'}
      mocks={mocks}
    />,
  )
  return calls
}

const ADD_SHOP = 'Add the link to shop.freshmart.example to Fresh Mart'
const REJECT_SHOP = 'Reject the link to shop.freshmart.example for Fresh Mart'

describe('the Suggested links page (cloud)', APP_TEST_TIMEOUT, () => {
  it('user sees the suggestions grouped by store, each with its host and full address', async () => {
    renderPage()
    const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)

    // Then each store is a section, in name order
    const fresh = await within(main).findByRole(
      'region',
      { name: 'Fresh Mart (1)' },
      APP_LOAD_WAIT,
    )
    const corner = within(main).getByRole('region', { name: 'Corner Shop (1)' })
    expect(
      corner.compareDocumentPosition(fresh) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And the row shows the AI title, marked, the host in bold, the address
    expect(within(fresh).getByText('Fresh Mart online shop')).toBeVisible()
    expect(
      within(fresh).getByText('(Title written by the AI)'),
    ).toBeInTheDocument()
    expect(within(fresh).getByText('shop.freshmart.example').tagName).toBe(
      'STRONG',
    )
    expect(
      within(fresh).getByText('https://shop.freshmart.example/stores/42'),
    ).toBeInTheDocument()
    expect(within(corner).getByText('Map')).toBeInTheDocument()
  })

  it('user can add one suggested link to its store', async () => {
    const user = userEvent.setup()
    const calls = renderPage()

    await user.click(
      await screen.findByRole('button', { name: ADD_SHOP }, APP_LOAD_WAIT),
    )

    // Then acceptLinkSuggestions gets its id, and nothing is rejected
    await waitFor(() => expect(calls.accept).toEqual([['ls-fresh-shop']]))
    expect(calls.reject).toEqual([])
    expect(await screen.findByText('Added 1 link.')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: ADD_SHOP })).toBeNull(),
    )
  })

  it('user can add all shown links in one call', async () => {
    const user = userEvent.setup()
    const calls = renderPage()

    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Add all shown' },
        APP_LOAD_WAIT,
      ),
    )

    // Then one call carries every shown id, in the order shown
    await waitFor(() =>
      expect(calls.accept).toEqual([['ls-corner-map', 'ls-fresh-shop']]),
    )
    expect(await screen.findByText('Added 2 links.')).toBeInTheDocument()
  })

  it('user who opened the page for one store adds only the links of that store', async () => {
    const user = userEvent.setup()
    const calls = renderPage({
      path: '/settings/household/link-suggestions?vendor=vendor-links-fresh',
    })

    // Given only Fresh Mart is shown, with a way back to every store
    expect(
      await screen.findByText(
        /Only the links for Fresh Mart\./,
        {},
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('region', { name: 'Fresh Mart (1)' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Corner Shop (1)' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Show all stores' }),
    ).toHaveAttribute('href', '/settings/household/link-suggestions')

    // When the user adds all shown
    await user.click(
      await screen.findByRole('button', { name: 'Add all shown' }),
    )

    // Then only the shown store's id is sent
    await waitFor(() => expect(calls.accept).toEqual([['ls-fresh-shop']]))
  })

  it('user sees why a link was not added when the store has 10 links', async () => {
    const user = userEvent.setup()
    const calls = renderPage({
      skip: [{ id: 'ls-fresh-shop', reason: 'LINKS_TOO_MANY' }],
    })

    await user.click(
      await screen.findByRole('button', { name: ADD_SHOP }, APP_LOAD_WAIT),
    )

    await waitFor(() => expect(calls.accept).toEqual([['ls-fresh-shop']]))
    expect(
      await screen.findByText('1 link was not added: the store has 10 links.'),
    ).toBeInTheDocument()
    // And the suggestion still waits
    expect(screen.getByRole('button', { name: ADD_SHOP })).toBeInTheDocument()
  })

  it('user can reject a link, find it under Rejected, and restore it', async () => {
    const user = userEvent.setup()
    const calls = renderPage()

    await user.click(
      await screen.findByRole('button', { name: REJECT_SHOP }, APP_LOAD_WAIT),
    )
    await waitFor(() => expect(calls.reject).toEqual([['ls-fresh-shop']]))
    expect(calls.accept).toEqual([])
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: REJECT_SHOP })).toBeNull(),
    )

    // When the user opens Rejected
    await user.click(screen.getByRole('button', { name: 'Rejected' }))
    const restore = await screen.findByRole('button', {
      name: 'Restore the link to shop.freshmart.example for Fresh Mart',
    })
    // And no Add on Rejected
    expect(screen.queryByRole('button', { name: 'Add all shown' })).toBeNull()

    await user.click(restore)
    await waitFor(() => expect(calls.restore).toEqual([['ls-fresh-shop']]))
    expect(
      await screen.findByText('The suggestion is back in Waiting.'),
    ).toBeInTheDocument()
  })

  it('user sees why a restore did nothing when the store has the link now', async () => {
    const user = userEvent.setup()
    const calls = renderPage({ restoreAnswer: 0 })

    await screen.findByRole('button', { name: ADD_SHOP }, APP_LOAD_WAIT)
    await user.click(screen.getByRole('button', { name: 'Rejected' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Restore the link to freshmart.example for Fresh Mart',
      }),
    )

    await waitFor(() => expect(calls.restore).toEqual([['ls-fresh-site']]))
    expect(
      await screen.findByText('Not restored: the store has this link now.'),
    ).toBeInTheDocument()
  })

  it('user can delete a rejected link forever, after a confirm', async () => {
    const user = userEvent.setup()
    const calls = renderPage()
    await screen.findByRole('button', { name: ADD_SHOP }, APP_LOAD_WAIT)
    await user.click(screen.getByRole('button', { name: 'Rejected' }))

    await user.click(
      await screen.findByRole('button', {
        name: 'Delete the link to freshmart.example for Fresh Mart forever',
      }),
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText(
        /https:\/\/freshmart\.example\/ will be deleted/,
      ),
    ).toBeInTheDocument()
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete forever' }),
    )

    await waitFor(() =>
      expect(calls.deleteForever).toEqual([['ls-fresh-site']]),
    )
    expect(
      await screen.findByText('The suggestion was deleted.'),
    ).toBeInTheDocument()
    expect(await screen.findByText('No rejected links')).toBeInTheDocument()
  })

  it('household member sees both lists read only', async () => {
    const user = userEvent.setup()
    renderPage({ role: 'member' })
    const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)

    // The data first: the row shows
    expect(
      await within(main).findByText(
        'shop.freshmart.example',
        {},
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
    expect(
      await within(main).findByText(
        'Only a household owner or manager can add or change these.',
      ),
    ).toBeInTheDocument()
    expect(within(main).queryByRole('button', { name: /^Add/ })).toBeNull()
    expect(
      within(main).queryByRole('button', { name: /^Reject the link/ }),
    ).toBeNull()

    await user.click(within(main).getByRole('button', { name: 'Rejected' }))
    expect(
      await within(main).findByText('freshmart.example'),
    ).toBeInTheDocument()
    expect(within(main).queryByRole('button', { name: /^Restore/ })).toBeNull()
    expect(within(main).queryByRole('button', { name: /forever/ })).toBeNull()
  })

  it('user sees the count of waiting links next to Suggested links in the sidebar', async () => {
    mockScreen({ desktop: true })
    renderPage()

    const link = await screen.findByRole(
      'link',
      { name: 'Suggested links 2' },
      APP_LOAD_WAIT,
    )
    expect(link).toHaveAttribute('href', '/settings/household/link-suggestions')
  })

  it('user sees on a store Info tab how many of its links wait, with a link to review them', async () => {
    renderPage({ path: '/settings/household/vendors/vendor-links-fresh' })

    // Then the line counts only this store's waiting links (Corner Shop has
    // one too), and links to the page for this store
    expect(
      await screen.findByText(
        /1 suggested link waits for review\./,
        {},
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/settings/household/link-suggestions?vendor=vendor-links-fresh',
    )
  })
})
