// One Prisma double for the link suggestion writers (vendor links plan PR
// V1b): the household world, the `Vendor` store (`ownedRowFake`, scope
// `householdId`) and `linkSuggestionFake`, all on ONE client with ONE
// `$transaction` that rolls every store back.
//
// `$queryRaw` records the SQL text of each call (the vendor row lock of
// `acceptLinkSuggestions`) and answers `[]`. It does NOT lock: the fake runs
// two transactions at the same time (householdWorld.ts).
//
// `deleteVendor(ids)` models the ON DELETE CASCADE from a vendor to its
// suggestions.
//
// ```ts
// vi.mock('../lib/prisma.js', async () => {
//   const { createLinkSuggestionWorld } = await import('../test/linkSuggestionWorld.js')
//   const l = createLinkSuggestionWorld()
//   return { prisma: { ...l.world.client, $l: l } }
// })
// ```
import { createHouseholdWorld } from './householdWorld.js'
import { createLinkSuggestionFake } from './linkSuggestionFake.js'
import { createOwnedRowFake } from './ownedRowFake.js'
import type { RollbackStore } from './stockFake.js'

type VendorRow = { id: string; householdId: string } & Record<string, unknown>

export function createLinkSuggestionWorld() {
  const world = createHouseholdWorld()
  const suggestions = createLinkSuggestionFake()
  const vendors = createOwnedRowFake<VendorRow>({ model: 'Vendor', scope: 'householdId', rows: [] })
  const rawSql: string[] = []

  world.extend(
    {
      vendor: vendors.client,
      linkSuggestion: suggestions.client,
      $queryRaw: async (strings: TemplateStringsArray) => {
        rawSql.push(strings.join('?'))
        return []
      },
    },
    [vendors.state, suggestions.state] as unknown as RollbackStore[],
  )

  /** A vendor of `householdId`, with its links (default none). */
  function addVendor(row: VendorRow) {
    vendors.state.rows.push({ name: row.id, names: { en: row.id }, links: [], ...row })
  }

  /** The stored vendor row, by id. */
  function vendorOf(id: string): VendorRow | undefined {
    return vendors.state.rows.find((r) => r.id === id)
  }

  /** ON DELETE CASCADE: deleting vendors takes their suggestions. */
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

export type LinkSuggestionWorld = ReturnType<typeof createLinkSuggestionWorld>
