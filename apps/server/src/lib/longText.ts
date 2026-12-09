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
 *
 * Two options, used only by the item writers (decision D5: an item note
 * written before the 1000 limit may be longer):
 *
 * | Option | Effect |
 * |---|---|
 * | `stored` | the stored text. The length is checked only when the cleaned text differs from it. `undefined` means "not read": the length is always checked |
 * | `checkLength: false` | no length check at all. For the item imports only: a backup file may hold an old long note, and a refusal would refuse the whole batch (see *Descriptions in the imports* in resolvers/import.resolver.ts) |
 *
 * Until notes PR 8 the item writers used `itemDescriptionForWrite`, which
 * also wrote the old `Item.note` column. PR 8 dropped that column.
 */
export function descriptionForWrite({
  description,
  stored,
  checkLength = true,
}: {
  description?: string | null
  stored?: string | null
  checkLength?: boolean
}): { description?: string | null } {
  if (description === undefined) return {}
  const normalized = normalizeText(description)
  const unchanged = stored !== undefined && normalized === normalizeText(stored)
  if (!checkLength || unchanged) return { description: normalized }
  return { description: cleanTextOrRefuse(description, 'description') }
}
