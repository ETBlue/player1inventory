// One Prisma double for the name suggestion writers (catalog templates plan
// PR M1): the household world, the eight catalog stores a suggestion can
// point at (`ownedRowFake`, scope `householdId`), `nameSuggestionFake` and
// (since plan PR M1b) `nameProposalRejectionFake`, all on ONE client with ONE
// `$transaction` that rolls every store back.
//
// `deleteTarget(column, ids)` models the ON DELETE CASCADE from a catalog row
// to its suggestions and its rejected template proposals. `ownedRowFake` ignores `select`, so a column missing
// from a `select` shows only on real SQL (`e2e/tests/mcp-suggestions-api.spec.ts`).
//
// ```ts
// vi.mock('../lib/prisma.js', async () => {
//   const { createNameSuggestionWorld } = await import('../test/nameSuggestionWorld.js')
//   const n = createNameSuggestionWorld()
//   return { prisma: { ...n.world.client, $n: n } }
// })
// ```
import { createHouseholdWorld } from './householdWorld.js'
import { createNameProposalRejectionFake } from './nameProposalRejectionFake.js'
import { createNameSuggestionFake, type TargetColumn } from './nameSuggestionFake.js'
import { createOwnedRowFake } from './ownedRowFake.js'
import type { RollbackStore } from './stockFake.js'

export const CATALOG_MODELS = {
  item: 'Item',
  tag: 'Tag',
  tagType: 'TagType',
  vendor: 'Vendor',
  recipe: 'Recipe',
  shelf: 'Shelf',
  nutrient: 'Nutrient',
  effect: 'Effect',
} as const
export type CatalogStoreKey = keyof typeof CATALOG_MODELS

type Row = { id: string; householdId: string } & Record<string, unknown>

export function createNameSuggestionWorld() {
  const world = createHouseholdWorld()
  const suggestions = createNameSuggestionFake()
  const rejections = createNameProposalRejectionFake()
  const stores = Object.fromEntries(
    Object.entries(CATALOG_MODELS).map(([key, model]) => [
      key,
      createOwnedRowFake<Row>({ model, scope: 'householdId', rows: [] }),
    ]),
  ) as Record<CatalogStoreKey, ReturnType<typeof createOwnedRowFake<Row>>>

  world.extend(
    {
      ...Object.fromEntries(Object.entries(stores).map(([key, store]) => [key, store.client])),
      nameSuggestion: suggestions.client,
      nameProposalRejection: rejections.client,
    },
    [...Object.values(stores).map((s) => s.state), suggestions.state, rejections.state] as unknown as RollbackStore[],
  )

  /** A catalog row of `householdId`, with its name maps. */
  function addRow(key: CatalogStoreKey, row: Row) {
    stores[key].state.rows.push({ names: {}, packageUnitNames: {}, measurementUnitNames: {}, ...row })
  }

  /** ON DELETE CASCADE: deleting catalog rows takes their suggestions. */
  function deleteTarget(key: CatalogStoreKey, ids: string[]) {
    stores[key].state.rows = stores[key].state.rows.filter((r) => !ids.includes(r.id))
    suggestions.forget(`${key}Id` as TargetColumn, ids)
    rejections.forget(`${key}Id` as TargetColumn, ids)
  }

  /** The stored row of one store, by id. */
  function rowOf(key: CatalogStoreKey, id: string): Row | undefined {
    return stores[key].state.rows.find((r) => r.id === id)
  }

  function resetAll() {
    world.reset()
    for (const store of Object.values(stores)) store.state.rows = []
    suggestions.reset()
    rejections.reset()
  }

  return { world, stores, suggestions, rejections, addRow, deleteTarget, rowOf, resetAll }
}

export type NameSuggestionWorld = ReturnType<typeof createNameSuggestionWorld>
