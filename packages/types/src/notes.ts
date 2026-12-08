import { parseCartId } from './cartId'

// The place a location note is about (design 2026-12-07, descriptions and
// notes, section 5.2, decisions L1 and L3). A note belongs to one location
// and one target:
//
// | Target | Key (`LocationNote.targetKey`) |
// |---|---|
// | the location itself | `location` |
// | a vendor (the cart note, L2), a shelf, a recipe | `vendor:<id>`, `shelf:<id>`, `recipe:<id>` |
// | the "none" group of each kind (No vendor, Unsorted, Not added to recipe) | `vendor:none`, `shelf:none`, `recipe:none` |
//
// The key is the unique key of `LocationNote` with `locationId`. It is a
// string on purpose: Postgres treats NULLs as different in a unique index, so
// a unique index on the nullable foreign keys would allow two location notes.
//
// Build a key ONLY with `noteTargetKey`, and read one only with
// `parseNoteTarget`. The server and the web both import these.
//
// `'none'` is never a real id: every vendor, shelf and recipe id is a cuid or
// a uuid.

export type NoteTargetKind = 'location' | 'vendor' | 'shelf' | 'recipe'

/** `id: null` is the "none" group of its kind (L3). */
export type NoteTarget =
  | { kind: 'location' }
  | { kind: 'vendor' | 'shelf' | 'recipe'; id: string | null }

const NONE = 'none'
const GROUP_KINDS: readonly string[] = ['vendor', 'shelf', 'recipe']

/** The `targetKey` of a target. */
export function noteTargetKey(target: NoteTarget): string {
  if (target.kind === 'location') return 'location'
  return `${target.kind}:${target.id ?? NONE}`
}

/**
 * The target a key names, or `null` for a key that is not one of the shapes
 * above. Splits on the FIRST colon only, so an id that holds `:` (an old
 * backup) round-trips.
 */
export function parseNoteTarget(key: string): NoteTarget | null {
  if (key === 'location') return { kind: 'location' }
  const idx = key.indexOf(':')
  if (idx === -1) return null
  const kind = key.slice(0, idx)
  const rest = key.slice(idx + 1)
  if (!GROUP_KINDS.includes(kind) || rest === '') return null
  return {
    kind: kind as 'vendor' | 'shelf' | 'recipe',
    id: rest === NONE ? null : rest,
  }
}

/**
 * The note target of a cart: its location × vendor note (L2). The No vendor
 * cart (`<locationId>:no-vendor`) maps to the vendor "none" group.
 */
export function noteTargetOfCart(cartId: string): NoteTarget {
  return { kind: 'vendor', id: parseCartId(cartId).vendorId }
}

/**
 * The web's two ids for a "none" group: `UNSORTED_GROUP_ID` of the Pantry
 * group views (`apps/web/src/hooks/usePantryGroups.ts`) and
 * `NO_VENDOR_CART_ID` of the cart page (`apps/web/src/hooks/useShoppingCartList.ts`).
 */
const NONE_GROUP_IDS: readonly string[] = ['unsorted', 'no-vendor']

/**
 * The note target of a Pantry group view or a cart page group. Both web
 * "none" group ids map to `id: null`, so the No vendor cart and the Pantry
 * "No vendor" view share the `vendor:none` note (L2, L3).
 */
export function noteTargetOfGroup(
  kind: 'vendor' | 'shelf' | 'recipe',
  groupId: string | null,
): NoteTarget {
  return {
    kind,
    id: groupId === null || NONE_GROUP_IDS.includes(groupId) ? null : groupId,
  }
}

/**
 * A location note as local mode stores it (Dexie store `locationNotes`, v24;
 * design 5.4) and as the backup file writes it (`locationNotes`, without
 * `id`). One row per `(locationId, targetKey)`. Local mode has one person, so
 * there is no author. Cloud reads `LocationNote` from GraphQL instead.
 */
export interface LocationNote {
  id: string
  locationId: string
  /** Built only by `noteTargetKey`. */
  targetKey: string
  /** Cleaned by `cleanText`; never empty (an empty text deletes the row). */
  text: string
  updatedAt: Date
}

/**
 * The thrown error when a note write names a `baseUpdatedAt` that is not the
 * stored note's time (decision L9): someone else changed the note since the
 * screen read it. Local `setLocationNote` throws it; the cloud hook maps the
 * server's `BAD_USER_INPUT` reason `NOTE_CHANGED` to it, so a component has
 * one error to catch in both modes.
 */
export class NoteChangedError extends Error {
  constructor() {
    super('The note was changed by someone else.')
    this.name = 'NoteChangedError'
  }
}
