// One Prisma double for the nutrient and effect WRITES (catalog templates
// plan PR N1c-1): the household world, plus `Item`, own `Nutrient` and
// `Effect` (`ownedRowFake`) and the three tables of `referenceFake`, all on
// ONE client with ONE `$transaction` that rolls every store back.
//
// It also models what Postgres does when an own nutrient or effect is
// deleted (migration 20261215000000_add_reference_models):
//
// | Delete | Postgres | Here |
// |---|---|---|
// | `Nutrient` | its `ItemNutrient` and `NutrientEffect` rows go (CASCADE); its children's `parentId` becomes NULL (SET NULL) | `forgetNutrients`, and `parentId = null` on the rows left |
// | `Effect` | its `NutrientEffect` rows go (CASCADE) | `forgetEffects` |
//
// Use it inside a `vi.mock('../lib/prisma.js', …)` factory:
//
// ```ts
// vi.mock('../lib/prisma.js', async () => {
//   const { createReferenceWorld } = await import('../test/referenceWorld.js')
//   const r = createReferenceWorld()
//   return { prisma: { ...r.world.client, $r: r } }
// })
// ```
import { createHouseholdWorld } from './householdWorld.js'
import { createOwnedRowFake } from './ownedRowFake.js'
import { createReferenceFake } from './referenceFake.js'
import type { RollbackStore } from './stockFake.js'

type Where = Record<string, unknown>

export interface ReferenceWorldOptions {
  /** Wraps `$transaction`, for a test that needs to see when a callback runs. */
  onTransaction?: (run: () => Promise<unknown>) => Promise<unknown>
}

export function createReferenceWorld(options: ReferenceWorldOptions = {}) {
  const world = createHouseholdWorld()
  const items = createOwnedRowFake({
    model: 'Item',
    scope: 'householdId',
    rows: [],
    relations: () => ({ tags: [], vendors: [] }),
  })
  const nutrients = createOwnedRowFake({ model: 'Nutrient', scope: 'householdId', columns: ['parentId'] })
  const effects = createOwnedRowFake({ model: 'Effect', scope: 'householdId' })
  const reference = createReferenceFake({
    items: () => items.state.rows as unknown as { id: string; householdId: string }[],
  })

  const idsOf = async (client: { findMany: (a: { where?: Where }) => Promise<unknown[]> }, where?: Where) =>
    (await client.findMany({ where })).map((row) => (row as { id: string }).id)

  const nutrientClient = {
    ...nutrients.client,
    deleteMany: async (args: { where?: Where } = {}) => {
      const gone = await idsOf(nutrients.client, args.where)
      const result = await nutrients.client.deleteMany(args)
      reference.forgetNutrients(gone)
      for (const row of nutrients.state.rows as unknown as { parentId: string | null }[]) {
        if (row.parentId !== null && gone.includes(row.parentId)) row.parentId = null
      }
      return result
    },
    delete: async () => {
      throw new Error('referenceWorld: use deleteMany for Nutrient, so the cascades run here')
    },
  }
  const effectClient = {
    ...effects.client,
    deleteMany: async (args: { where?: Where } = {}) => {
      const gone = await idsOf(effects.client, args.where)
      const result = await effects.client.deleteMany(args)
      reference.forgetEffects(gone)
      return result
    },
    delete: async () => {
      throw new Error('referenceWorld: use deleteMany for Effect, so the cascades run here')
    },
  }

  world.extend(
    { item: items.client, nutrient: nutrientClient, effect: effectClient, ...reference.client },
    [
      items.state,
      nutrients.state,
      effects.state,
      reference.state.referenceOverrides,
      reference.state.nutrientEffects,
      reference.state.itemNutrients,
    ] as unknown as RollbackStore[],
  )
  if (options.onTransaction) {
    const plain = world.client.$transaction
    const wrap = options.onTransaction
    world.extend({ $transaction: (arg: unknown) => wrap(() => plain(arg)) })
  }

  /** Empty the extra stores (the world's own `reset` does not know them). */
  function resetReference() {
    items.state.rows = []
    nutrients.state.rows = []
    effects.state.rows = []
    for (const store of Object.values(reference.state)) store.rows = []
  }

  return { world, items, nutrients, effects, reference, resetReference }
}

export type ReferenceWorld = ReturnType<typeof createReferenceWorld>
