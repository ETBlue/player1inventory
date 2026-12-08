import type { GraphQLResolveInfo } from 'graphql'
import type { Context } from '../context.js'

// ── The `Item.note` use log (notes plan PR 1, task 1.6) ──
//
// `Item.note` is the old name of `Item.description`, kept for old web bundles
// (design docs/global/notes/2026-12-07-notes-design.md, D4 and section 5.1a).
// Release 3 (notes PR 8) removes the GraphQL field and the `note` inputs. That
// is safe only when no deployed bundle uses them: dropping a field a bundle
// still selects fails its whole query. An installed PWA updates only after a
// visit, so the server prints one line for a request that still uses them:
//
//   item-note-use how=select op=GetItems
//   item-note-use how=input op=UpdateItem
//
// The line holds the operation name only: no value, no id, no person. At most
// one line per request (`requestCache.itemNoteUseLogged`), so a list of 300
// items prints one line, not 300. Release 3 starts only after the log has been
// silent for 7 days after release 2 (the plan, *Deploy order*).
//
// Called from the `Item.note` field resolver (`how=select`) and from every
// mutation that receives an item `note` input (`how=input`): `createItem`,
// `updateItem`, `applyUnitSwitch` (the web saves the whole Info tab through it
// when the tracked unit changes), `bulkCreateItems`, `bulkUpsertItems`.
//
// Silent under Vitest (`process.env.VITEST`), so the resolver tests that
// select `note` print nothing. A test of the log itself sets
// `P1I_ITEM_NOTE_USE_LOG=1` (`vi.stubEnv`). Vitest never runs in production,
// so the real server always prints.

export type ItemNoteUse = 'select' | 'input'

/** The line printed for one use. Exported for the test. */
export function itemNoteUseLine(how: ItemNoteUse, info?: Pick<GraphQLResolveInfo, 'operation'>): string {
  const op = info?.operation?.name?.value ?? 'anonymous'
  return `item-note-use how=${how} op=${op}`
}

/**
 * Print the `item-note-use` line, at most once per request. A context with
 * no `requestCache` (a unit test that builds its own) prints every time.
 */
export function logItemNoteUse(
  ctx: Context,
  how: ItemNoteUse,
  info?: Pick<GraphQLResolveInfo, 'operation'>,
): void {
  if (process.env.VITEST && !process.env.P1I_ITEM_NOTE_USE_LOG) return
  const cache = ctx.requestCache
  if (cache) {
    if (cache.itemNoteUseLogged) return
    cache.itemNoteUseLogged = true
  }
  console.log(itemNoteUseLine(how, info))
}
