import type { PlaceNote } from '@/hooks/useLocationNotes'

// Demo notes for the note component stories and tests (notes plan task 7.2).
// Shared here because a `.stories.tsx` must not export a fixture.

const HOUR = 60 * 60 * 1000

export function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * HOUR)
}

export const locationNote: PlaceNote = {
  target: { kind: 'location' },
  text: 'The freezer door does not close well.\nPush it until it clicks.',
  updatedAt: hoursAgo(3),
  updatedBy: { name: 'Ana', deleted: false, isMe: false },
}

export const vendorNote: PlaceNote = {
  target: { kind: 'vendor', id: 'vendor-costco' },
  text: 'Bring the big bags. Use the member card.',
  updatedAt: hoursAgo(26),
  updatedBy: { name: 'Ben', deleted: false, isMe: true },
}

export const deletedAuthorNote: PlaceNote = {
  target: { kind: 'location' },
  text: 'Water the plants on Friday.',
  updatedAt: hoursAgo(50),
  updatedBy: { name: 'Old Friend', deleted: true, isMe: false },
}

export const localNote: PlaceNote = {
  target: { kind: 'location' },
  text: 'Check the rice before Sunday.',
  updatedAt: hoursAgo(1),
}

/** A note of exactly 1000 characters, the limit (design C2). */
export const longNote: PlaceNote = {
  target: { kind: 'location' },
  text: `${'Keep the shelf tidy. '.repeat(47)}${'x'.repeat(13)}`,
  updatedAt: hoursAgo(5),
  updatedBy: { name: 'Ana', deleted: false, isMe: false },
}
