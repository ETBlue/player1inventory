import { useNotesDeletedWithQuery } from '@/generated/graphql'
import { useDataMode } from './useDataMode'
import { useNotesAbout } from './useNotesAbout'

// Does a delete take notes with it? For the delete confirms (notes design
// 10.6). Closes gap G7 in cloud mode.
//
// | Mode | Answer |
// |---|---|
// | local | `useNotesAbout`: every row of the `locationNotes` store. It already sees every note |
// | cloud, the server answered | `notesDeletedWith(kind, id) > 0`: every note of the household, also at locations this device never loaded |
// | cloud, while it loads, or after an error | a note found in either the cached count or `useNotesAbout` (the notes in this device's Apollo cache, the answer before G7 was closed) |
//
// Call it only while the confirm is open: `NotesDeletedToo` renders it
// inside the dialog, and the dialog mounts its content only when open. The
// query is `cache-and-network` (the cloud read rule, *Cloud read fetch
// policy* above), so each opening asks the server again.
//
// The error fallback matters for one deploy: the web and the server ship in
// the same release, so for a few minutes a new bundle can meet the OLD
// server, which does not know `notesDeletedWith`. That query then fails
// (GraphQL validation) and the confirm says what it said before. The query is
// in its own document (`notesDeletedWith.graphql`) so nothing else fails.
//
// While the answer loads the line shows when the cache already knows a note.
// Delete is never blocked; the line appears (or goes) when the server answers.

export type NoteDeleteTarget = {
  kind: 'location' | 'vendor' | 'shelf' | 'recipe'
  id: string
}

const WIRE_KIND = {
  location: 'LOCATION',
  vendor: 'VENDOR',
  shelf: 'SHELF',
  recipe: 'RECIPE',
} as const

export function useNotesDeletedWith(target: NoteDeleteTarget): boolean {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const about = useNotesAbout()
  const known =
    target.kind === 'location'
      ? about.atLocation(target.id)
      : about.aboutTarget({ kind: target.kind, id: target.id })

  const { data, error, loading } = useNotesDeletedWithQuery({
    variables: { kind: WIRE_KIND[target.kind], id: target.id },
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  if (!isCloud) return known
  const count = data?.notesDeletedWith
  // The server answered in this mount: its count is the whole truth
  if (!loading && !error && typeof count === 'number') return count > 0
  // Loading, failed, or an old server: any note we know of
  return (typeof count === 'number' && count > 0) || known
}
