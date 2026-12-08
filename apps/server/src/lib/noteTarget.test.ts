import { describe, expect, it } from 'vitest'
import {
  type NoteTarget,
  noteTargetKey,
  noteTargetOfCart,
  noteTargetOfGroup,
  parseNoteTarget,
} from '@p1i/types'

// The note target rules in `packages/types/src/notes.ts` (design 2026-12-07,
// descriptions and notes, section 5.2 and decision L3). The package has no
// test runner, so its tests run here, from the server.

const SHAPES: { target: NoteTarget; key: string }[] = [
  { target: { kind: 'location' }, key: 'location' },
  { target: { kind: 'vendor', id: 'v1' }, key: 'vendor:v1' },
  { target: { kind: 'vendor', id: null }, key: 'vendor:none' },
  { target: { kind: 'shelf', id: 's1' }, key: 'shelf:s1' },
  { target: { kind: 'shelf', id: null }, key: 'shelf:none' },
  { target: { kind: 'recipe', id: 'r1' }, key: 'recipe:r1' },
  { target: { kind: 'recipe', id: null }, key: 'recipe:none' },
]

describe('noteTargetKey and parseNoteTarget', () => {
  it.each(SHAPES)('round trips $key', ({ target, key }) => {
    expect(noteTargetKey(target)).toBe(key)
    expect(parseNoteTarget(key)).toEqual(target)
  })

  it('round trips a vendor id that holds a colon', () => {
    // An id from an old backup may hold ':'. Only the FIRST colon splits.
    const target: NoteTarget = { kind: 'vendor', id: 'a:b' }
    expect(noteTargetKey(target)).toBe('vendor:a:b')
    expect(parseNoteTarget('vendor:a:b')).toEqual(target)
  })

  it('answers null for a key it does not know', () => {
    expect(parseNoteTarget('')).toBeNull()
    expect(parseNoteTarget('tag:t1')).toBeNull()
    expect(parseNoteTarget('vendor:')).toBeNull()
    expect(parseNoteTarget('location:x')).toBeNull()
    expect(parseNoteTarget('vendor')).toBeNull()
  })
})

describe('noteTargetOfCart', () => {
  it('maps the No vendor cart to the vendor "none" group', () => {
    expect(noteTargetOfCart('loc1:no-vendor')).toEqual({ kind: 'vendor', id: null })
  })

  it('maps a vendor cart to its vendor, also with a colon in the id', () => {
    expect(noteTargetOfCart('loc1:v1')).toEqual({ kind: 'vendor', id: 'v1' })
    expect(noteTargetOfCart('loc1:a:b')).toEqual({ kind: 'vendor', id: 'a:b' })
  })
})

describe('noteTargetOfGroup', () => {
  it('maps both web "none" group ids to id null', () => {
    expect(noteTargetOfGroup('shelf', 'unsorted')).toEqual({ kind: 'shelf', id: null })
    expect(noteTargetOfGroup('vendor', 'unsorted')).toEqual({ kind: 'vendor', id: null })
    expect(noteTargetOfGroup('recipe', 'unsorted')).toEqual({ kind: 'recipe', id: null })
    expect(noteTargetOfGroup('vendor', 'no-vendor')).toEqual({ kind: 'vendor', id: null })
  })

  it('keeps a real id', () => {
    expect(noteTargetOfGroup('shelf', 's1')).toEqual({ kind: 'shelf', id: 's1' })
  })

  it('gives the No vendor cart and the Pantry "No vendor" view the same key', () => {
    expect(noteTargetKey(noteTargetOfGroup('vendor', 'unsorted'))).toBe(
      noteTargetKey(noteTargetOfCart('loc1:no-vendor')),
    )
  })
})
