import { ApolloLink, Observable } from '@apollo/client'
import { MockLink } from '@apollo/client/testing'
import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  AllCartsDocument,
  GetLocationsDocument,
  LocationNotesDocument,
} from '@/generated/graphql'
import {
  cloudRoleBaseMocks,
  cloudRoleStorySetup,
  ROLE_STORY_LOCATION,
} from '@/test/cloudRoleStory'
import { cartIdFor } from '@/types'
import { TargetNotesList } from '.'

// Cloud mode: the saved Apollo cache can say "no description" for a cart that
// has one (after an app update, `apollo/cloudCache.ts`). So no Edit and no Add
// before the server's first answer, or a person writes over a text they never
// saw (cart description plan, PR 2 traps).

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const KITCHEN = ROLE_STORY_LOCATION
const cart = (description: string | null) => ({
  __typename: 'Cart' as const,
  id: cartIdFor(KITCHEN, 'acme'),
  lastPurchasedAt: null,
  description,
  links: [],
})

/** The network answer of `AllCarts` waits until the test lets it go. */
function renderCached(cached: string | null, answer: 'ok' | 'fails') {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const cache = createCache()
  cache.writeQuery({
    query: AllCartsDocument,
    data: { allCarts: [cart(cached)] },
  })
  const mocks: NonNullable<MockedProviderProps['mocks']> = [
    ...cloudRoleBaseMocks('owner').filter(
      (m) => m.request.query !== GetLocationsDocument,
    ),
    {
      request: { query: GetLocationsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          locations: [
            {
              __typename: 'Location',
              description: null,
              id: KITCHEN,
              name: 'Kitchen',
              order: 0,
              createdAt: '2026-11-01T00:00:00.000Z',
              updatedAt: '2026-11-01T00:00:00.000Z',
              myRole: 'organizer',
              dataUpdatedAt: null,
              lastVisitedAt: null,
              parentId: null,
              topLocationId: KITCHEN,
              warnExpiring: false,
              warnNotChecked: false,
              notCheckedDays: 180,
              warnLowStock: false,
            },
          ],
        },
      },
    },
    {
      request: {
        query: LocationNotesDocument,
        variables: { locationId: KITCHEN },
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: { data: { locationNotes: [] } },
    },
    {
      request: { query: AllCartsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () =>
        answer === 'ok'
          ? { data: { allCarts: [cart('Server text')] } }
          : { errors: [{ message: 'The server is not reachable.' }] },
    },
  ]
  // Holds only `AllCarts` back, so the page shows the saved rows meanwhile
  const hold = new ApolloLink((operation, forward) =>
    operation.operationName === 'AllCarts'
      ? new Observable((observer) => {
          void gate.then(() => forward(operation).subscribe(observer))
        })
      : forward(operation),
  )
  render(
    <MockedProvider
      cache={cache}
      link={ApolloLink.from([hold, new MockLink(mocks)])}
    >
      <QueryClientProvider client={new QueryClient()}>
        <TargetNotesList target={{ kind: 'vendor', id: 'acme' }} name="Acme" />
      </QueryClientProvider>
    </MockedProvider>,
  )
  return { release: () => release() }
}

const noteCard = () =>
  screen.findByRole('article', { name: 'Note for Acme at Kitchen' })
const writeButton = () =>
  screen.queryByRole('button', { name: /description of Acme/ })

describe('TargetNotesList: the vendor description in cloud mode', () => {
  let cleanup = () => {}
  beforeEach(() => {
    cleanup = cloudRoleStorySetup()
  })
  afterEach(() => cleanup())

  it('user sees no Add a description while only the saved cache has answered', async () => {
    // Given a saved cart with no description, and one on the server
    const { release } = renderCached(null, 'ok')

    // When the note shows and the server has not answered for the carts
    await noteCard()
    await screen.findByRole('button', { name: 'Add a note' })
    expect(writeButton()).toBeNull()

    // Then, after the answer, the real text shows with Edit, not Add
    release()
    expect(await screen.findByText('Server text')).toBeInTheDocument()
    expect(writeButton()).toHaveAccessibleName(
      'Edit the description of Acme at Kitchen',
    )
  })

  it('user sees the saved text at once, and Edit only after the server answered', async () => {
    const { release } = renderCached('Saved text', 'ok')

    expect(await screen.findByText('Saved text')).toBeInTheDocument()
    await screen.findByRole('button', { name: 'Add a note' })
    expect(writeButton()).toBeNull()

    release()
    expect(await screen.findByText('Server text')).toBeInTheDocument()
    expect(writeButton()).not.toBeNull()
  })

  it('a failed answer with an empty saved cart says so, and offers no Add', async () => {
    const { release } = renderCached(null, 'fails')
    await noteCard()
    release()

    expect(
      await screen.findByText(
        'Could not load the description of Acme at Kitchen.',
      ),
    ).toBeInTheDocument()
    await waitFor(() => expect(writeButton()).toBeNull())
  })
})
