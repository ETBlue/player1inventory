import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlaceNote } from '@/hooks/useLocationNotes'
import { isNoteUnseen, markNotesSeen, NOTES_SEEN_KEY } from './noteSeen'

const AT = new Date('2026-12-09T10:00:00.000Z')
const LATER = new Date('2026-12-09T11:00:00.000Z')

function note(over: Partial<PlaceNote> = {}): PlaceNote {
  return {
    target: { kind: 'vendor', id: 'v1' },
    text: 'Bring bags',
    updatedAt: AT,
    updatedBy: { name: 'Ana', deleted: false, isMe: false },
    ...over,
  }
}

describe('noteSeen', () => {
  beforeEach(() => localStorage.removeItem(NOTES_SEEN_KEY))
  afterEach(() => vi.restoreAllMocks())

  it('a note this device never showed is unseen', () => {
    expect(isNoteUnseen('home', note())).toBe(true)
  })

  it('a shown note is seen, until its time changes', () => {
    markNotesSeen('home', [note()])
    expect(isNoteUnseen('home', note())).toBe(false)
    expect(isNoteUnseen('home', note({ updatedAt: LATER }))).toBe(true)
  })

  it('seen is per location and per target', () => {
    // Given the vendor note at Home was shown
    markNotesSeen('home', [note()])
    // Then the same target at Office, and another target at Home, are not
    expect(isNoteUnseen('office', note())).toBe(true)
    expect(
      isNoteUnseen('home', note({ target: { kind: 'shelf', id: 'v1' } })),
    ).toBe(true)
  })

  it('a note the person wrote is never unseen', () => {
    expect(
      isNoteUnseen(
        'home',
        note({ updatedBy: { name: 'Me', deleted: false, isMe: true } }),
      ),
    ).toBe(false)
  })

  it('storage that throws counts as seen, and marking does not throw', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(isNoteUnseen('home', note())).toBe(false)
    expect(() => markNotesSeen('home', [note()])).not.toThrow()
  })

  it('a broken stored value counts as nothing seen', () => {
    localStorage.setItem(NOTES_SEEN_KEY, '[1,2]')
    expect(isNoteUnseen('home', note())).toBe(true)
    markNotesSeen('home', [note()])
    expect(isNoteUnseen('home', note())).toBe(false)
  })
})
