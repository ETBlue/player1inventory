import { MockedProvider } from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  LocationNotesDocument,
  type LocationNotesQuery,
  SetLocationNoteDocument,
} from '@/generated/graphql'
import { NoteChangedError, TextTooLongError } from '@/types'
import { useLocationNotes, useSetLocationNote } from './useLocationNotes'

// The location notes hooks in cloud mode (notes plan task 5.3). Real Apollo
// through `MockedProvider`; `src/test/setup.ts` stubs the generated hooks, so
// this file puts the real modules back (`hooks/CLAUDE.md`).
//
// Fixture rule T17: the answer for Home also holds a note of ANOTHER location
// with the same target (a server bug the hook must not show), and Home has
// more than one target.

vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

type WireNote = LocationNotesQuery['locationNotes'][number]

const HOME = 'loc-home'
const OFFICE = 'loc-office'
const TIME = '2026-12-09T10:00:00.000Z'

function wireNote(
  locationId: string,
  kind: WireNote['kind'],
  targetId: string | null,
  text: string,
): WireNote {
  return {
    __typename: 'LocationNote',
    locationId,
    kind,
    targetId,
    text,
    updatedAt: TIME,
    updatedBy: {
      __typename: 'PersonRef',
      userId: 'u-mia',
      displayName: 'Mia',
      deleted: false,
      isMe: false,
    },
  }
}

const HOME_NOTES: WireNote[] = [
  wireNote(HOME, 'LOCATION', null, 'Home note'),
  wireNote(HOME, 'VENDOR', 'v1', 'Cart note'),
  wireNote(HOME, 'VENDOR', null, 'No vendor note'),
  // Not Home's: must be dropped
  wireNote(OFFICE, 'LOCATION', null, 'Office note'),
]

const NOTE_CHANGED = {
  errors: [
    {
      message: 'The note changed.',
      extensions: { code: 'BAD_USER_INPUT', reason: 'NOTE_CHANGED' },
    },
  ],
}
const TEXT_TOO_LONG = {
  errors: [
    {
      message: 'text is too long',
      extensions: { code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' },
    },
  ],
}
const FORBIDDEN = {
  errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
}

let writeAnswer: 'ok' | 'changed' | 'tooLong' | 'forbidden' = 'ok'
let reads = 0
let lastWriteVars: Record<string, unknown> | undefined

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>
      <MockedProvider
        cache={createCache()}
        mocks={[
          {
            request: {
              query: LocationNotesDocument,
              variables: { locationId: HOME },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              reads++
              return { data: { locationNotes: HOME_NOTES } }
            },
          },
          {
            request: {
              query: SetLocationNoteDocument,
              variables: (vars: Record<string, unknown>) => {
                lastWriteVars = vars
                return true
              },
            },
            maxUsageCount: Number.POSITIVE_INFINITY,
            result: () => {
              if (writeAnswer === 'changed') return NOTE_CHANGED
              if (writeAnswer === 'tooLong') return TEXT_TOO_LONG
              if (writeAnswer === 'forbidden') return FORBIDDEN
              return {
                data: {
                  setLocationNote: wireNote(HOME, 'LOCATION', null, 'New'),
                },
              }
            },
          },
        ]}
      >
        {children}
      </MockedProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  writeAnswer = 'ok'
  reads = 0
  lastWriteVars = undefined
})

afterEach(() => {
  localStorage.removeItem('data-mode')
})

describe('useLocationNotes (cloud)', () => {
  it('user sees the notes of this location, by target key', async () => {
    const { result } = renderHook(() => useLocationNotes(HOME), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    const notes = result.current.data

    // Then each of Home's notes is under its key, with its author
    expect(notes?.get('location')?.text).toBe('Home note')
    expect(notes?.get('vendor:v1')?.text).toBe('Cart note')
    expect(notes?.get('vendor:none')?.target).toEqual({
      kind: 'vendor',
      id: null,
    })
    expect(notes?.get('location')?.updatedAt).toEqual(new Date(TIME))
    expect(notes?.get('location')?.updatedBy).toEqual({
      name: 'Mia',
      deleted: false,
      isMe: false,
    })
    // And the Office note in the answer did not replace Home's
    expect(notes?.size).toBe(3)
  })

  it('reads nothing while there is no location id', () => {
    const { result } = renderHook(() => useLocationNotes(undefined), {
      wrapper,
    })
    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(false)
    expect(reads).toBe(0)
  })
})

describe('useSetLocationNote (cloud)', () => {
  it('user can write a note; the time goes as ISO text and the notes are read again', async () => {
    const { result } = renderHook(() => useSetLocationNote(), { wrapper })
    const base = new Date(TIME)

    const note = await result.current.setNote({
      locationId: HOME,
      target: { kind: 'vendor', id: null },
      text: 'New',
      baseUpdatedAt: base,
    })

    expect(note?.text).toBe('New')
    expect(lastWriteVars).toEqual({
      locationId: HOME,
      target: { kind: 'VENDOR', id: null },
      text: 'New',
      baseUpdatedAt: TIME,
    })
    await waitFor(() => expect(reads).toBe(1))
  })

  it('a stale note is refused with NoteChangedError, after the notes are read again (L9)', async () => {
    writeAnswer = 'changed'
    const { result } = renderHook(() => useSetLocationNote(), { wrapper })

    await expect(
      result.current.setNote({
        locationId: HOME,
        target: { kind: 'location' },
        text: 'x',
        baseUpdatedAt: null,
      }),
    ).rejects.toBeInstanceOf(NoteChangedError)
    // The notes were read again before the refusal arrived, so the screen
    // can show the other person's note beside the draft
    expect(reads).toBe(1)
  })

  it('any other refusal does not read the notes again', async () => {
    writeAnswer = 'tooLong'
    const { result } = renderHook(() => useSetLocationNote(), { wrapper })
    await result.current
      .setNote({
        locationId: HOME,
        target: { kind: 'location' },
        text: 'x',
        baseUpdatedAt: null,
      })
      .catch(() => {})
    expect(reads).toBe(0)
  })

  it('a text over the limit is refused with TextTooLongError', async () => {
    writeAnswer = 'tooLong'
    const { result } = renderHook(() => useSetLocationNote(), { wrapper })

    await expect(
      result.current.setNote({
        locationId: HOME,
        target: { kind: 'location' },
        text: 'x',
        baseUpdatedAt: null,
      }),
    ).rejects.toBeInstanceOf(TextTooLongError)
  })

  it('any other refusal is passed through as it is', async () => {
    writeAnswer = 'forbidden'
    const { result } = renderHook(() => useSetLocationNote(), { wrapper })

    const error = await result.current
      .setNote({
        locationId: HOME,
        target: { kind: 'location' },
        text: 'x',
        baseUpdatedAt: null,
      })
      .catch((err: unknown) => err)

    expect(error).not.toBeInstanceOf(NoteChangedError)
    expect(error).not.toBeInstanceOf(TextTooLongError)
    expect(error).toBeInstanceOf(Error)
  })
})
