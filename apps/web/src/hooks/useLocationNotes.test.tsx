import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { setLocationNote } from '@/db/operations'
import { DEFAULT_LOCATION_ID, NoteChangedError } from '@/types'
import { useLocationNotes, useSetLocationNote } from './useLocationNotes'

// The location notes hooks in local mode (notes plan task 5.3). Fixture rule
// T17: a note at ANOTHER location with the same target, and another target at
// the same location.

const HOME = DEFAULT_LOCATION_ID
const OFFICE = 'office'

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(async () => {
  localStorage.removeItem('data-mode')
  await db.locationNotes.clear()
  await setLocationNote(HOME, { kind: 'location' }, 'Home note', null)
  await setLocationNote(HOME, { kind: 'shelf', id: 's1' }, 'Shelf note', null)
  await setLocationNote(OFFICE, { kind: 'location' }, 'Office note', null)
})

describe('useLocationNotes (local)', () => {
  it('user sees the notes of this location only, by target key', async () => {
    const { result } = renderHook(() => useLocationNotes(HOME), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.data).toBeDefined())
    const notes = result.current.data
    expect(notes?.get('location')?.text).toBe('Home note')
    expect(notes?.get('shelf:s1')?.target).toEqual({ kind: 'shelf', id: 's1' })
    expect(notes?.get('location')?.updatedBy).toBeUndefined()
    expect(notes?.size).toBe(2)
  })

  it('user sees the new note after a write', async () => {
    const wrapper = makeWrapper()
    const { result } = renderHook(
      () => ({ notes: useLocationNotes(HOME), set: useSetLocationNote() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.notes.data).toBeDefined())
    const base = result.current.notes.data?.get('location')?.updatedAt ?? null

    await act(async () => {
      await result.current.set.setNote({
        locationId: HOME,
        target: { kind: 'location' },
        text: 'Changed',
        baseUpdatedAt: base,
      })
    })

    await waitFor(() =>
      expect(result.current.notes.data?.get('location')?.text).toBe('Changed'),
    )
  })

  it('user whose note was changed by someone else sees the new note after the refusal (L9)', async () => {
    const wrapper = makeWrapper()
    const { result } = renderHook(
      () => ({ notes: useLocationNotes(HOME), set: useSetLocationNote() }),
      { wrapper },
    )
    await waitFor(() =>
      expect(result.current.notes.data?.get('location')?.text).toBe(
        'Home note',
      ),
    )
    const base = result.current.notes.data?.get('location')?.updatedAt ?? null

    // Given another tab changed the note after this screen read it
    await new Promise((resolve) => setTimeout(resolve, 5))
    await setLocationNote(HOME, { kind: 'location' }, 'Other tab', base)

    // When this screen saves its draft with the old time
    let error: unknown
    await act(async () => {
      error = await result.current.set
        .setNote({
          locationId: HOME,
          target: { kind: 'location' },
          text: 'My draft',
          baseUpdatedAt: base,
        })
        .catch((err: unknown) => err)
    })

    // Then the save is refused, and the notes show the other tab's note
    expect(error).toBeInstanceOf(NoteChangedError)
    await waitFor(() =>
      expect(result.current.notes.data?.get('location')?.text).toBe(
        'Other tab',
      ),
    )
  })

  it('a stale write is refused with NoteChangedError', async () => {
    const { result } = renderHook(() => useSetLocationNote(), {
      wrapper: makeWrapper(),
    })

    await expect(
      result.current.setNote({
        locationId: HOME,
        target: { kind: 'location' },
        text: 'x',
        baseUpdatedAt: null,
      }),
    ).rejects.toBeInstanceOf(NoteChangedError)
  })
})
