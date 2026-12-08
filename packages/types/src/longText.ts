// The text rule for descriptions and notes (design 2026-12-07, descriptions
// and notes, decision C2). The server and Dexie both run it, so one rule
// decides what is stored in both modes.
//
// - `\r\n` and `\r` become `\n`.
// - The whole text is trimmed at both ends. Inner lines are kept.
// - Empty after cleaning means "no text": `null`.
// - At most TEXT_MAX_LENGTH Unicode code points (not UTF-16 units, so an emoji
//   counts as one).

export const TEXT_MAX_LENGTH = 1000

/** The thrown error when a cleaned text is longer than TEXT_MAX_LENGTH. */
export class TextTooLongError extends Error {
  readonly length: number
  constructor(length: number) {
    super(`Text is ${length} characters long; at most ${TEXT_MAX_LENGTH}.`)
    this.name = 'TextTooLongError'
    this.length = length
  }
}

/** The length of a text in Unicode code points. */
export function textLength(text: string): number {
  // The string iterator walks code points, so a surrogate pair counts once.
  let count = 0
  for (const _ of text) count++
  return count
}

/** Normalize line ends and trim. Empty → null. Does NOT check the length. */
export function normalizeText(text: string | null | undefined): string | null {
  if (text == null) return null
  const cleaned = text.replace(/\r\n?/g, '\n').trim()
  return cleaned === '' ? null : cleaned
}

/**
 * The cleaned text, or `null` for no text. Throws `TextTooLongError` when the
 * cleaned text is longer than TEXT_MAX_LENGTH code points.
 */
export function cleanText(text: string | null | undefined): string | null {
  const cleaned = normalizeText(text)
  if (cleaned !== null) {
    const length = textLength(cleaned)
    if (length > TEXT_MAX_LENGTH) throw new TextTooLongError(length)
  }
  return cleaned
}
