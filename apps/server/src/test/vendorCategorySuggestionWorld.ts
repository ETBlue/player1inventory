// One Prisma double for the vendor category suggestion writers (vendor
// categories plan PR VC1b): the household world, the `Vendor` store
// (`ownedRowFake`, scope `householdId`) and `vendorCategorySuggestionFake`,
// all on ONE client with ONE `$transaction` that rolls every store back.
//
// `$queryRaw` records the SQL text of each call (the vendor row lock of
// `addVendorCategories`) and answers `[]`. It does NOT lock: the fake runs
// two transactions at the same time (householdWorld.ts).
//
// `deleteVendor(ids)` models the ON DELETE CASCADE from a vendor to its rows.
//
// ```ts
// vi.mock('../lib/prisma.js', async () => {
//   const { createVendorCategorySuggestionWorld } = await import('../test/vendorCategorySuggestionWorld.js')
//   const v = createVendorCategorySuggestionWorld()
//   return { prisma: { ...v.world.client, $v: v } }
// })
// ```
import { createHouseholdWorld } from './householdWorld.js'
import { createOwnedRowFake } from './ownedRowFake.js'
import type { RollbackStore } from './stockFake.js'
import { createVendorCategorySuggestionFake } from './vendorCategorySuggestionFake.js'

type VendorRow = { id: string; householdId: string } & Record<string, unknown>

export function createVendorCategorySuggestionWorld() {
  const world = createHouseholdWorld()
  const suggestions = createVendorCategorySuggestionFake()
  const vendors = createOwnedRowFake<VendorRow>({ model: 'Vendor', scope: 'householdId', rows: [] })
  const rawSql: string[] = []

  world.extend(
    {
      vendor: vendors.client,
      vendorCategorySuggestion: suggestions.client,
      $queryRaw: async (strings: TemplateStringsArray) => {
        rawSql.push(strings.join('?'))
        return []
      },
    },
    [vendors.state, suggestions.state] as unknown as RollbackStore[],
  )

  /** A vendor of `householdId`, with its categories (default none). */
  function addVendor(row: VendorRow) {
    vendors.state.rows.push({ name: row.id, names: { en: row.id }, links: [], categories: [], ...row })
  }

  /** The stored vendor row, by id. */
  function vendorOf(id: string): VendorRow | undefined {
    return vendors.state.rows.find((r) => r.id === id)
  }

  /** ON DELETE CASCADE: deleting vendors takes their rows. */
  function deleteVendor(ids: string[]) {
    vendors.state.rows = vendors.state.rows.filter((r) => !ids.includes(r.id))
    suggestions.forget(ids)
  }

  function resetAll() {
    world.reset()
    vendors.state.rows = []
    suggestions.reset()
    rawSql.length = 0
  }

  return { world, vendors, suggestions, rawSql, addVendor, vendorOf, deleteVendor, resetAll }
}

export type VendorCategorySuggestionWorld = ReturnType<typeof createVendorCategorySuggestionWorld>
