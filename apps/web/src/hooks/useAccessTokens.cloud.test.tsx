import { useApolloClient } from '@apollo/client/react'
import { MockedProvider } from '@apollo/client/testing/react'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  type AccessTokenFieldsFragment,
  CreateAccessTokenDocument,
  MyAccessTokensDocument,
  RevokeAccessTokenDocument,
} from '@/generated/graphql'
import {
  useCreateAccessToken,
  useMyAccessTokens,
  useRevokeAccessToken,
} from './useAccessTokens'

// MCP plan PR 3b, task 3b.1. Real Apollo through `MockedProvider` and the
// app's own cache (`createCache`), so the test sees what the cache that is
// saved to IndexedDB would hold. `src/test/setup.ts` stubs the generated
// hooks; this file puts the real modules back.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

// A made-up token. Never a real one.
const PLAIN = 'p1i_pat_demoDEMOdemoDEMOdemoDEMOdemoDEMOdemoAbCd'

function token(
  id: string,
  overrides: Partial<AccessTokenFieldsFragment> = {},
): AccessTokenFieldsFragment {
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
      name: 'The Lin home',
    },
    hasAccess: true,
    ...overrides,
  }
}

// Every value the code wrote into the Apollo cache, as JSON. Apollo 4.1.6
// writes a mutation's answer under ROOT_MUTATION and deletes it again in the
// same batch (`core/QueryInfo.js`, `markMutationResult`, `keepRootFields`),
// so `client.extract()` after the write cannot see a plain token that passed
// through the cache. The writes can. A write is enough to leak it: a cache
// save (`apollo/persistence.ts`) or an `update` function in between would
// read it.
let cacheWrites: string[] = []

function spiedCache() {
  const cache = createCache()
  const write = cache.write.bind(cache)
  cache.write = (options) => {
    cacheWrites.push(JSON.stringify(options.result))
    return write(options)
  }
  return cache
}

let listReads = 0
let list: AccessTokenFieldsFragment[] = []
let createFails = false
let createVariables: Record<string, unknown>[] = []

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MockedProvider
      cache={spiedCache()}
      mocks={[
        {
          request: { query: MyAccessTokensDocument },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: () => {
            listReads += 1
            return { data: { myAccessTokens: list } }
          },
        },
        {
          request: { query: CreateAccessTokenDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: (variables: Record<string, unknown>) => {
            createVariables.push(variables)
            if (createFails) {
              return {
                errors: [
                  {
                    message: 'Too many tokens',
                    extensions: { code: 'BAD_USER_INPUT' },
                  },
                ],
              }
            }
            const created = token('tok-new', { name: String(variables.name) })
            list = [created, ...list]
            return {
              data: {
                createAccessToken: {
                  __typename: 'CreatedAccessToken',
                  plainToken: PLAIN,
                  token: created,
                },
              },
            }
          },
        },
        {
          request: { query: RevokeAccessTokenDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: (variables: Record<string, unknown>) => {
            const revoked = token(String(variables.id), {
              revokedAt: '2026-12-07T00:00:00.000Z',
            })
            list = list.map((row) => (row.id === revoked.id ? revoked : row))
            return { data: { revokeAccessToken: revoked } }
          },
        },
      ]}
    >
      {children}
    </MockedProvider>
  )
}

function useAll() {
  return {
    client: useApolloClient(),
    list: useMyAccessTokens(),
    create: useCreateAccessToken(),
    revoke: useRevokeAccessToken(),
  }
}

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  listReads = 0
  cacheWrites = []
  list = [token('tok-1')]
  createFails = false
  createVariables = []
})

afterEach(() => {
  localStorage.removeItem('data-mode')
})

describe('useMyAccessTokens', () => {
  it('user sees their own tokens from the server', async () => {
    const { result } = renderHook(() => useMyAccessTokens(), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.map((row) => row.id)).toEqual(['tok-1'])
    expect(result.current.isError).toBe(false)
  })

  it('sends no request in local mode', () => {
    localStorage.setItem('data-mode', 'local')
    const { result } = renderHook(() => useMyAccessTokens(), { wrapper })

    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(false)
    expect(listReads).toBe(0)
  })
})

describe('useCreateAccessToken', () => {
  it('user can create a token: the plain token comes back once and never reaches the Apollo cache', async () => {
    // Given the token list is shown
    const { result } = renderHook(() => useAll(), { wrapper })
    await waitFor(() => expect(result.current.list.data).toBeDefined())
    const readsBefore = listReads

    // When the person creates a token
    let plain = ''
    await act(async () => {
      const created = await result.current.create.create({
        name: 'Claude',
        expiry: 'DAYS_90',
        householdId: 'hh-lin',
      })
      plain = created.plainToken
    })

    // Then the caller gets the plain token, once
    expect(plain).toBe(PLAIN)
    expect(createVariables).toEqual([
      { name: 'Claude', expiry: 'DAYS_90', householdId: 'hh-lin' },
    ])

    // And the plain token never passed through the Apollo cache, which is
    // saved to IndexedDB: no write held it, and the cache does not hold it
    expect(cacheWrites.length).toBeGreaterThan(0)
    expect(cacheWrites.filter((json) => json.includes('p1i_pat_'))).toEqual([])
    const cache = JSON.stringify(result.current.client.extract())
    expect(cache).not.toContain('p1i_pat_')

    // And the list was read again, so it shows the new token
    expect(listReads).toBeGreaterThan(readsBefore)
    await waitFor(() =>
      expect(result.current.list.data?.map((row) => row.id)).toEqual([
        'tok-new',
        'tok-1',
      ]),
    )
  })

  it('rejects when the server refuses the create', async () => {
    createFails = true
    const { result } = renderHook(() => useAll(), { wrapper })
    await waitFor(() => expect(result.current.list.data).toBeDefined())

    let error: unknown
    await act(async () => {
      await result.current.create
        .create({ name: 'Claude', expiry: 'NEVER', householdId: 'hh-lin' })
        .catch((err: unknown) => {
          error = err
        })
    })

    expect(String(error)).toContain('Too many tokens')
    expect(result.current.create.isPending).toBe(false)
  })
})

describe('useRevokeAccessToken', () => {
  it('user can revoke a token, and the list is read again', async () => {
    const { result } = renderHook(() => useAll(), { wrapper })
    await waitFor(() => expect(result.current.list.data).toBeDefined())
    const readsBefore = listReads

    await act(async () => {
      await result.current.revoke.revoke('tok-1')
    })

    expect(listReads).toBeGreaterThan(readsBefore)
    await waitFor(() =>
      expect(result.current.list.data?.[0]?.revokedAt).toBe(
        '2026-12-07T00:00:00.000Z',
      ),
    )
  })
})
