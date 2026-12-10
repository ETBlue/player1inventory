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
// | `Tag` (plan PR N1c-2) | its `ItemTag` rows go (CASCADE); its children's `parentId` becomes NULL (SET NULL) | `forgetTags`, and `parentId = null` on the rows left |
//
// Since plan PR N1c-2 it also holds `Tag` (`ownedRowFake`, columns `typeId`
// and `parentId`) and `ItemTag` (`referenceFake`), and an item's
// `include: { tags }` reads the `ItemTag` rows.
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
  const items = createOwnedRowFake<{ id: string; householdId: string }>({
    model: 'Item',
    scope: 'householdId',
    rows: [],
    relations: (row) => ({
      tags: reference.state.itemTags.rows.filter((link) => link.itemId === row.id).map((link) => ({ ...link })),
      vendors: [],
    }),
  })
  const tags = createOwnedRowFake({ model: 'Tag', scope: 'householdId', columns: ['typeId', 'parentId'] })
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

  const tagClient = {
    ...tags.client,
    deleteMany: async (args: { where?: Where } = {}) => {
      const gone = await idsOf(tags.client, args.where)
      const result = await tags.client.deleteMany(args)
      reference.forgetTags(gone)
      for (const row of tags.state.rows as unknown as { parentId: string | null }[]) {
        if (row.parentId != null && gone.includes(row.parentId)) row.parentId = null
      }
      return result
    },
    delete: async () => {
      throw new Error('referenceWorld: use deleteMany for Tag, so the cascades run here')
    },
  }

  world.extend(
    { item: items.client, nutrient: nutrientClient, effect: effectClient, tag: tagClient, ...reference.client },
    [
      items.state,
      tags.state,
      reference.state.itemTags,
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
    tags.state.rows = []
    nutrients.state.rows = []
    effects.state.rows = []
    for (const store of Object.values(reference.state)) store.rows = []
  }

  return { world, items, tags, nutrients, effects, reference, resetReference }
}

export type ReferenceWorld = ReturnType<typeof createReferenceWorld>
