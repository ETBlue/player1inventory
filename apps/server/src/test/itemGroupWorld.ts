// One Prisma double for the interchangeable group resolvers (plan PR G1a):
// the household world (roles, locations, `ItemStock`), the `Item` and
// `Recipe` stores (`ownedRowFake`, scope `householdId`), the inventory log
// store, and `itemGroupFake`, all on ONE client with ONE `$transaction` that
// rolls every store back.
//
// `$queryRaw` records the SQL text of each call (the stock row lock of
// `setItemGroupStock`) and answers `[]`. It does NOT lock: the fake runs two
// transactions at the same time (householdWorld.ts).
//
// The cascades: `deleteItems(ids)` (an item delete takes its stock rows and
// its member row), `deleteLocations(ids)` (a location delete takes its
// stock rows and its group stock rows), and `recipe.delete` (a recipe
// delete takes its group lines).
//
// ```ts
// vi.mock('../lib/prisma.js', async () => {
//   const { createItemGroupWorld } = await import('../test/itemGroupWorld.js')
//   const g = createItemGroupWorld()
//   return { prisma: { ...g.world.client, $g: g } }
// })
// ```
import { createHouseholdWorld } from './householdWorld.js'
import { createInventoryLogFake } from './inventoryLogFake.js'
import { createItemGroupFake } from './itemGroupFake.js'
import { createOwnedRowFake } from './ownedRowFake.js'
import type { RollbackStore } from './stockFake.js'

type CatalogRow = { id: string; householdId: string } & Record<string, unknown>

export function createItemGroupWorld() {
  const world = createHouseholdWorld()
  const items = createOwnedRowFake<CatalogRow>({ model: 'Item', scope: 'householdId', rows: [] })
  const logs = createInventoryLogFake()
  const groups = createItemGroupFake({
    recipeHousehold: (id) => recipes.state.rows.find((r) => r.id === id)?.householdId,
  })
  // `include: { items, groupLines }` on a recipe read. This world has no
  // `RecipeItem` store, so `items` is always empty; `groupLines` reads the
  // group fake's recipe lines.
  const recipes = createOwnedRowFake<CatalogRow>({
    model: 'Recipe',
    scope: 'householdId',
    rows: [],
    relations: (row) => ({
      items: [],
      groupLines: groups.state.lines.filter((l) => l.recipeId === row.id).map((l) => ({ ...l })),
    }),
  })
  const rawSql: string[] = []

  world.extend(
    {
      item: items.client,
      recipe: {
        ...recipes.client,
        // ON DELETE CASCADE from `Recipe`: its group lines go.
        delete: async (args: Parameters<typeof recipes.client.delete>[0]) => {
          const row = await recipes.client.delete(args)
          groups.forgetRecipes([row.id])
          return row
        },
      },
      // No `RecipeItem` store: a recipe here holds no item lines. A write of
      // an empty list (an import with `items: []`) only has to answer.
      recipeItem: {
        deleteMany: async () => ({ count: 0 }),
        createMany: async ({ data }: { data: unknown[] }) => {
          if (data.length > 0) throw new Error('itemGroupWorld has no RecipeItem store')
          return { count: 0 }
        },
      },
      inventoryLog: logs.client,
      ...groups.client,
      $queryRaw: async (strings: TemplateStringsArray) => {
        rawSql.push(strings.join('?'))
        return []
      },
    },
    [items.state, recipes.state, logs.state, groups.state] as unknown as RollbackStore[],
  )

  /** An item of `householdId`: consumable, tracked in packages, unless set. */
  function addItem(row: CatalogRow) {
    items.state.rows.push({
      name: row.id,
      names: { en: row.id },
      targetUnit: 'package',
      consumable: true,
      amountPerPackage: null,
      measurementUnit: null,
      ...row,
    })
  }

  function addRecipe(row: CatalogRow) {
    recipes.state.rows.push({ name: row.id, names: { en: row.id }, ...row })
  }

  /** ON DELETE CASCADE from `Item`: its stock rows and its member row go. */
  function deleteItems(ids: string[]) {
    items.state.rows = items.state.rows.filter((r) => !ids.includes(r.id))
    world.stock.state.itemStocks = world.stock.state.itemStocks.filter((s) => !ids.includes(s.itemId))
    groups.forgetItems(ids)
  }

  /** ON DELETE CASCADE from `Location`: its stock rows and group stock rows go. */
  function deleteLocations(ids: string[]) {
    world.stock.state.locations = world.stock.state.locations.filter((l) => !ids.includes(l.id))
    world.stock.state.itemStocks = world.stock.state.itemStocks.filter((s) => !ids.includes(s.locationId))
    groups.forgetLocations(ids)
  }

  function resetAll() {
    world.reset()
    items.state.rows = []
    recipes.state.rows = []
    logs.state.logs = []
    groups.reset()
    rawSql.length = 0
  }

  return { world, items, recipes, logs, groups, rawSql, addItem, addRecipe, deleteItems, deleteLocations, resetAll }
}

export type ItemGroupWorld = ReturnType<typeof createItemGroupWorld>
