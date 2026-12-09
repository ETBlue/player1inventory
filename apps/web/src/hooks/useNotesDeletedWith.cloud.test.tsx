import { MockedProvider } from '@apollo/client/testing/react'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import { NotesDeletedWithDocument } from '@/generated/graphql'
import { useNotesDeletedWith } from './useNotesDeletedWith'

// Notes design gap G7: the delete confirms ask the server how many notes a
// delete removes, at EVERY location, also one this device never loaded.
// Real Apollo through `MockedProvider` and the app's own cache.
// `src/test/setup.ts` stubs the generated hooks; this file puts the real
// modules back.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

// The cache-based answer (the notes of the locations this device has read;
// the answer before G7 was closed). Each test says what it found.
const cacheFound = { vendor: false }
vi.mock('./useNotesAbout', () => ({
  useNotesAbout: () => ({
    aboutTarget: () => cacheFound.vendor,
    atLocation: () => cacheFound.vendor,
  }),
}))

type Answer =
  | { count: number; delay?: number }
  | { error: string; code?: string }

let answer: Answer = { count: 0 }
let asked: Record<string, unknown>[] = []

function wrapper({ children }: { children: ReactNode }) {
  const delay = 'count' in answer ? answer.delay : undefined
  return (
    <MockedProvider
      cache={createCache()}
      mocks={[
        {
          request: { query: NotesDeletedWithDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          ...(delay !== undefined && { delay }),
          result: (variables: Record<string, unknown>) => {
            asked.push(variables)
            if ('error' in answer) {
              return {
                errors: [
                  {
                    message: answer.error,
                    extensions: {
                      code: answer.code ?? 'GRAPHQL_VALIDATION_FAILED',
                    },
                  },
                ],
              }
            }
            return { data: { notesDeletedWith: answer.count } }
          },
        },
      ]}
    >
      {children}
    </MockedProvider>
  )
}

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  answer = { count: 0 }
  asked = []
  cacheFound.vendor = false
})

afterEach(() => {
  localStorage.removeItem('data-mode')
})

describe('useNotesDeletedWith (cloud)', () => {
  it('user is told the notes go too when the only note is at a location this device never loaded', async () => {
    // Given the device's cache knows no note about the vendor, but the
    // server counts 1 (at a location the person never opened)
    cacheFound.vendor = false
    answer = { count: 1 }

    // When the confirm asks
    const { result } = renderHook(
      () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
      { wrapper },
    )

    // Then the server's answer says the notes go too
    await waitFor(() => expect(result.current).toBe(true))
    expect(asked).toEqual([{ kind: 'VENDOR', id: 'ven-1' }])
  })

  it('sends the kind of each target', async () => {
    answer = { count: 0 }
    renderHook(() => useNotesDeletedWith({ kind: 'location', id: 'loc-2' }), {
      wrapper,
    })
    renderHook(() => useNotesDeletedWith({ kind: 'shelf', id: 'sh-1' }), {
      wrapper,
    })
    renderHook(() => useNotesDeletedWith({ kind: 'recipe', id: 'rec-1' }), {
      wrapper,
    })
    await waitFor(() => expect(asked).toHaveLength(3))
    // Three providers answer in any order
    expect(asked).toEqual(
      expect.arrayContaining([
        { kind: 'LOCATION', id: 'loc-2' },
        { kind: 'SHELF', id: 'sh-1' },
        { kind: 'RECIPE', id: 'rec-1' },
      ]),
    )
  })

  it('the server count wins over an old note in the cache', async () => {
    // Given the cache still holds a note that was cleared since
    cacheFound.vendor = true
    answer = { count: 0 }
    const { result } = renderHook(
      () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
      { wrapper },
    )
    // Then, once the server answered, no line
    await waitFor(() => expect(asked).toHaveLength(1))
    await waitFor(() => expect(result.current).toBe(false))
  })

  it('shows the cache answer while the count loads, so Delete is never blocked by it', async () => {
    // Given the cache knows a note, and the server answers late
    cacheFound.vendor = true
    answer = { count: 2, delay: 50 }
    const { result } = renderHook(
      () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
      { wrapper },
    )
    // Then the line is there before the answer, and stays after it
    expect(result.current).toBe(true)
    await waitFor(() => expect(asked).toHaveLength(1))
    await waitFor(() => expect(result.current).toBe(true))
  })

  describe('an old server that does not know the query (the deploy window)', () => {
    beforeEach(() => {
      answer = {
        error: 'Cannot query field "notesDeletedWith" on type "Query".',
      }
    })

    it('user is still told about a note this device has read', async () => {
      cacheFound.vendor = true
      const { result } = renderHook(
        () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
        { wrapper },
      )
      await waitFor(() => expect(asked).toHaveLength(1))
      // Still true after the error arrived
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(result.current).toBe(true)
    })

    it('says nothing when this device has read no note', async () => {
      cacheFound.vendor = false
      const { result } = renderHook(
        () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
        { wrapper },
      )
      await waitFor(() => expect(asked).toHaveLength(1))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(result.current).toBe(false)
    })
  })

  it('a refused count (FORBIDDEN) falls back to the cache answer too', async () => {
    cacheFound.vendor = true
    answer = { error: 'Forbidden', code: 'FORBIDDEN' }
    const { result } = renderHook(
      () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
      { wrapper },
    )
    await waitFor(() => expect(asked).toHaveLength(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current).toBe(true)
  })
})

describe('useNotesDeletedWith (local)', () => {
  it('reads the local notes and asks no server', async () => {
    localStorage.setItem('data-mode', 'local')
    cacheFound.vendor = true
    const { result } = renderHook(
      () => useNotesDeletedWith({ kind: 'vendor', id: 'ven-1' }),
      { wrapper },
    )
    expect(result.current).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(asked).toEqual([])
  })
})
