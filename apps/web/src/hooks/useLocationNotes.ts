import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import { getLocationNotes, setLocationNote } from '@/db/operations'
import {
  LocationNotesDocument,
  type LocationNotesQuery,
  type NoteTargetKind,
  useLocationNotesQuery,
  useSetLocationNoteMutation,
} from '@/generated/graphql'
import { hasGraphQLErrorReason } from '@/lib/graphqlErrorCode'
import {
  type LocationNote,
  NoteChangedError,
  type NoteTarget,
  noteTargetKey,
  parseNoteTarget,
  TEXT_MAX_LENGTH,
  TextTooLongError,
} from '@/types'
import { useDataMode } from './useDataMode'

// Location notes, both modes (notes design 2026-12-07, section 10.1; notes
// plan task 5.3). A note is a short message for the people at one location,
// about the location itself or one vendor, shelf or recipe there (L1, L3).
//
// | Mode | Read | Write |
// |---|---|---|
// | cloud | `LocationNotes` (`cache-and-network`; the live kind `NOTE` refetches it) | `SetLocationNote`, then `LocationNotes` again |
// | local | `getLocationNotes` (TanStack key `['locationNotes', id]`) | `setLocationNote`, then that key is invalidated |
//
// Both modes throw the same two errors from a write, so a component catches
// one class whatever the mode:
//
// | Error | Cloud | Local |
// |---|---|---|
// | `NoteChangedError` | `BAD_USER_INPUT`, reason `NOTE_CHANGED` | thrown by `setLocationNote` |
// | `TextTooLongError` | `BAD_USER_INPUT`, reason `TEXT_TOO_LONG` | thrown by `cleanText` |
//
// Every other error is passed through as it is (`FORBIDDEN`, a network
// error, `NOTE_TARGET_GONE`).

/** The person who last wrote a note (cloud only; local mode has one person). */
export interface NoteAuthor {
  name: string
  deleted: boolean
  isMe: boolean
}

/** One note as the screens read it, in both modes. */
export interface PlaceNote {
  target: NoteTarget
  text: string
  updatedAt: Date
  /** Cloud only. Missing in local mode, and when the author's row is gone. */
  updatedBy?: NoteAuthor
}

/** Every note of one location, by `targetKey` (`noteTargetKey`). */
export type PlaceNotes = ReadonlyMap<string, PlaceNote>

const KIND_FROM_WIRE: Record<NoteTargetKind, NoteTarget['kind']> = {
  LOCATION: 'location',
  VENDOR: 'vendor',
  SHELF: 'shelf',
  RECIPE: 'recipe',
}

const KIND_TO_WIRE: Record<NoteTarget['kind'], NoteTargetKind> = {
  location: 'LOCATION',
  vendor: 'VENDOR',
  shelf: 'SHELF',
  recipe: 'RECIPE',
}

type WireNote = LocationNotesQuery['locationNotes'][number]

/** A cloud note in the shape of `PlaceNote`. */
export function placeNoteFromWire(note: WireNote): PlaceNote {
  const kind = KIND_FROM_WIRE[note.kind]
  const target: NoteTarget =
    kind === 'location' ? { kind } : { kind, id: note.targetId ?? null }
  return {
    target,
    text: note.text,
    updatedAt: new Date(note.updatedAt),
    ...(note.updatedBy
      ? {
          updatedBy: {
            name: note.updatedBy.displayName,
            deleted: note.updatedBy.deleted,
            isMe: note.updatedBy.isMe,
          },
        }
      : {}),
  }
}

/**
 * A local note in the shape of `PlaceNote`, or `null` for a stored key
 * `parseNoteTarget` cannot read (only a hand-edited backup could write one).
 */
export function placeNoteFromLocal(note: LocationNote): PlaceNote | null {
  const target = parseNoteTarget(note.targetKey)
  if (!target) return null
  return { target, text: note.text, updatedAt: note.updatedAt }
}

function byKey(notes: PlaceNote[]): PlaceNotes {
  return new Map(notes.map((n) => [noteTargetKey(n.target), n]))
}

/**
 * Every note of one location, as a map by `targetKey`. Skipped while
 * `locationId` is `undefined`.
 *
 * Cloud: `cache-and-network` with the usual pair of rules (`hooks/CLAUDE.md`,
 * *Cloud read fetch policy*). A note of another location in the answer is
 * dropped: the map is by target only, so a note of another place must never
 * stand in for this one.
 */
export function useLocationNotes(locationId: string | undefined): {
  data: PlaceNotes | undefined
  isLoading: boolean
  isError: boolean
} {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['locationNotes', locationId],
    queryFn: async () => {
      const rows = await getLocationNotes(locationId ?? '')
      return byKey(
        rows.map(placeNoteFromLocal).filter((n): n is PlaceNote => n !== null),
      )
    },
    enabled: !isCloud && !!locationId,
  })

  const cloud = useLocationNotesQuery({
    variables: { locationId: locationId ?? '' },
    skip: !isCloud || !locationId,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data
        ? byKey(
            cloud.data.locationNotes
              .filter((n) => n.locationId === locationId)
              .map(placeNoteFromWire),
          )
        : undefined,
      isLoading: cloud.loading && !cloud.data,
      isError: !!cloud.error && !cloud.data,
    }
  }
  return {
    data: local.data,
    isLoading: !!locationId && local.isPending,
    isError: local.isError,
  }
}

export interface SetLocationNoteVars {
  locationId: string
  target: NoteTarget
  /** The new text. `''` (or only white space) clears the note. */
  text: string
  /** The `updatedAt` of the note the screen showed, or `null` for none. */
  baseUpdatedAt: Date | null
}

/**
 * Write or clear one note. Resolves to the stored note, or `null` when it was
 * cleared. Rejects with `NoteChangedError` when someone changed the note
 * since the screen read it (L9), and with `TextTooLongError` over 1000
 * characters. The notes are read again either way after a write that worked.
 */
export function useSetLocationNote(): {
  setNote: (vars: SetLocationNoteVars) => Promise<PlaceNote | null>
  isPending: boolean
} {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const [cloudSet, { loading }] = useSetLocationNoteMutation()

  const local = useMutation({
    mutationFn: async (vars: SetLocationNoteVars) => {
      const note = await setLocationNote(
        vars.locationId,
        vars.target,
        vars.text,
        vars.baseUpdatedAt,
      )
      return note ? placeNoteFromLocal(note) : null
    },
    onSuccess: (_note, vars) =>
      queryClient.invalidateQueries({
        queryKey: ['locationNotes', vars.locationId],
      }),
    // Someone else changed the note (L9): read the notes again, so the
    // screen can show the new note while it keeps the person's draft.
    onError: (err, vars) => {
      if (err instanceof NoteChangedError) {
        return queryClient.invalidateQueries({
          queryKey: ['locationNotes', vars.locationId],
        })
      }
      return undefined
    },
  })

  if (mode === 'cloud') {
    return {
      setNote: async (vars) => {
        let result: Awaited<ReturnType<typeof cloudSet>>
        try {
          result = await cloudSet({
            variables: {
              locationId: vars.locationId,
              target: {
                kind: KIND_TO_WIRE[vars.target.kind],
                id: vars.target.kind === 'location' ? null : vars.target.id,
              },
              text: vars.text,
              baseUpdatedAt: vars.baseUpdatedAt
                ? vars.baseUpdatedAt.toISOString()
                : null,
            },
          })
        } catch (err) {
          const error = noteWriteError(err)
          // Someone else changed the note (L9): read the notes again before
          // the refusal reaches the screen, so it can show the new note while
          // it keeps the person's draft. Any other refusal reads nothing.
          if (error instanceof NoteChangedError) {
            await refetchAfterWrite(notesOf(vars.locationId))
          }
          throw error
        }
        await refetchAfterWrite(notesOf(vars.locationId))
        const note = result.data?.setLocationNote
        return note ? placeNoteFromWire(note) : null
      },
      isPending: loading || isRefetching,
    }
  }
  return {
    setNote: (vars) => local.mutateAsync(vars),
    isPending: local.isPending,
  }
}

// This location's notes only, by variables: a refetch by document would also
// read every other mounted location's notes.
function notesOf(locationId: string) {
  return [{ query: LocationNotesDocument, variables: { locationId } }]
}

/**
 * The error a cloud note write rejects with: the two note refusals become the
 * local error classes, so a component catches the same class in both modes.
 * Exported for the tests.
 */
export function noteWriteError(err: unknown): unknown {
  if (hasGraphQLErrorReason(err, 'NOTE_CHANGED')) return new NoteChangedError()
  if (hasGraphQLErrorReason(err, 'TEXT_TOO_LONG')) {
    // The server's message names the length, but its text is not read (see
    // `hasGraphQLErrorReason`). Over the limit is all the screen needs.
    return new TextTooLongError(TEXT_MAX_LENGTH + 1)
  }
  return err
}
