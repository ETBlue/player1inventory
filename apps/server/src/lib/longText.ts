import { cleanText, normalizeText, TextTooLongError } from '@p1i/types'
import { GraphQLError } from 'graphql'

// ── The write rule for descriptions (design
// docs/global/notes/2026-12-07-notes-design.md, decisions C2, D3 and D4) ──
//
// Every writer of a `description` column runs its input through one helper
// here and spreads the answer into the Prisma `data` object, next to
// `namesForWrite` (lib/catalogNames.ts). The pure text rule, `cleanText`,
// lives in `@p1i/types`, so Dexie uses the same rule.
//
// | The write sends | The answer |
// |---|---|
// | no `description` key (`undefined`) | `{}`: a spread writes nothing, the stored text stays |
// | `null`, `''` or only white space | `{ description: null }`: the text is cleared |
// | a text | `{ description: <cleaned text> }`, or `TEXT_TOO_LONG` over 1000 code points |

/** `extensions.reason` when a text is longer than TEXT_MAX_LENGTH. */
export const TEXT_TOO_LONG = 'TEXT_TOO_LONG'

/** `cleanText`, with its length error as a GraphQL input refusal. */
export function cleanTextOrRefuse(text: string | null | undefined, field: string): string | null {
  try {
    return cleanText(text)
  } catch (error) {
    if (error instanceof TextTooLongError) {
      throw new GraphQLError(`${field} is too long (${error.length} characters; at most 1000).`, {
        extensions: { code: 'BAD_USER_INPUT', reason: TEXT_TOO_LONG, field },
      })
    }
    throw error
  }
}

/**
 * The `description` part of a Prisma `data` object. Absent (`undefined`)
 * keeps the stored text; `null` or an empty text clears it.
 *
 * ```ts
 * data: { ...namesForWrite({ names, name }), ...descriptionForWrite({ description }) }
 * ```
 */
export function descriptionForWrite({
  description,
}: {
  description?: string | null
}): { description?: string | null } {
  if (description === undefined) return {}
  return { description: cleanTextOrRefuse(description, 'description') }
}

/**
 * The `description` and `note` part of a Prisma `data` object for an item
 * (design 5.1a, steps 2 and 3). `Item.note` is the MIRROR of
 * `Item.description` for old web bundles until notes PR 8, so every item
 * writer writes BOTH columns with the same cleaned text:
 *
 * | The write sends | The answer |
 * |---|---|
 * | neither key | `{}`: both columns stay |
 * | `description` (also when `note` is sent too: `description` wins) | both columns get the cleaned `description` |
 * | only `note` (an old bundle) | both columns get the cleaned `note` |
 *
 * D5, the limit on old item notes: an item note written before the limit may
 * be longer than 1000 characters. An old bundle sends it back unchanged with
 * any other change. So the length is checked only when the cleaned text
 * differs from `stored`, the stored description. `stored: undefined` means
 * "not read": the length is always checked.
 *
 * `checkLength: false` is for the item imports only: a backup file may hold an
 * old long note, and a refusal would refuse the whole batch. Notes PR 3 made
 * this the final import rule for items; every other import description is
 * checked (see *Descriptions in the imports* in resolvers/import.resolver.ts).
 *
 * `apps/server/src/resolvers/itemDescriptionWriters.guard.test.ts` lists every
 * item writer and fails on a new one that is not listed.
 */
export function itemDescriptionForWrite({
  description,
  note,
  stored,
  checkLength = true,
}: {
  description?: string | null
  note?: string | null
  stored?: string | null
  checkLength?: boolean
}): { description?: string | null; note?: string | null } {
  const sent = description !== undefined ? description : note
  if (sent === undefined) return {}
  const normalized = normalizeText(sent)
  const unchanged = stored !== undefined && normalized === normalizeText(stored)
  const text = checkLength && !unchanged ? cleanTextOrRefuse(sent, 'description') : normalized
  return { description: text, note: text }
}
