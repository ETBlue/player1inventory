// A stateful Prisma double for `vendor` + `cart`, used by
// `resolvers/cartBootstrap.test.ts` to run createVendor and bootstrapCarts
// against one another end to end.
//
// Why a stateful fake and not the call recorders the other cart specs use:
// Task 2's question is "does this vendor have a cart at the location I just
// switched to", and that is an END STATE spanning two mutations. A recorder can
// only answer "was createMany called with these arguments", which restates the
// implementation instead of testing it, and would stay green if the two halves
// wrote ids that did not match each other.
//
// It models CONSTRAINTS, not the happy path (root CLAUDE.md → "Write test
// doubles to model the constraint, not the happy path"):
//
//   - `Cart.id` is a PRIMARY KEY. A second `create` or an un-flagged
//     `createMany` on an existing id throws the way Postgres raises P2002.
//     A fake that silently overwrote would hide exactly the bug PR 3b's
//     re-key introduces — two writers producing the same cart id.
//   - `createMany({ skipDuplicates: true })` skips instead, which is real
//     Prisma behaviour on PostgreSQL, so the resolver's race tolerance is a
//     tested choice rather than an untested assumption.
//   - `where` matching models Prisma's own semantics
//     (`where.x === undefined || row.x === where.x`), never a hardcoded
//     ownership match. A fake that hardcoded `c.userId === where.userId` would
//     keep a scoping assertion green after the resolver dropped the scope.
//
// What it deliberately does NOT model: transactions, cart items, and the
// `checkout` flow's own `lastPurchasedAt` bump. Those belong to
// `cart.resolver.test.ts`. (`cart.upsert` DOES apply its `update` payload key
// by key, so a column an upsert writes can be read back — see the note on
// `upsert` below.)

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface FakeVendor {
  id: string
  name: string
  // Households H3a. A vendor belongs to a household (task 3.7), and
  // `bootstrapCarts` reads the vendors of the location's household (task
  // 3.8). NOT NULL since task 3.14, which also dropped `Vendor.userId`.
  householdId: string
}

// No `userId`: households H3b task B.3 dropped `Cart.userId`. A write or a
// `where` that names it THROWS here, the way Prisma refuses an unknown
// argument, so a resolver that still writes or filters it fails its test.
export interface FakeCart {
  id: string
  locationId: string
  lastPurchasedAt: Date | null
  // The text of a vendor cart (cart description plan, task 1.5). A row that
  // was never written with them has neither key: read it as `null` and `[]`.
  description?: string | null
  links?: unknown[]
}

export interface ShoppingFakeState {
  vendors: FakeVendor[]
  carts: FakeCart[]
}

type Where = Record<string, unknown>

/** Prisma's P2002, as Postgres raises it for a duplicate `Cart.id`. */
export class CartIdConstraintError extends Error {
  code = 'P2002'
  constructor(id: string) {
    super(`Unique constraint failed on the fields: (\`id\`) — (${id})`)
  }
}

// Every key each store models, and how. A key outside these specs, or a value
// shape its kind does not allow, THROWS. `checkWhere` runs ONCE per client
// call, before the store is searched — never inside the per-row matcher, which
// an empty store never calls. See `whereKeys.ts`.
const VENDOR_WHERE: WhereSpec = { id: 'equals', householdId: 'equals' }
// `locationId` takes `{ in }` since households H3b task B.3: with no
// `Cart.userId`, `requireOwnRowOrUnclaimed` finds a cart through the
// locations the caller has a role on.
const CART_WHERE: WhereSpec = { id: 'in', locationId: 'in' }

function checkVendorWhere(where: Where | undefined): void {
  checkWhere('shoppingFake(vendor)', where, VENDOR_WHERE)
}

function checkCartWhere(where: Where | undefined): void {
  checkWhere('shoppingFake(cart)', where, CART_WHERE)
}

// `undefined ||` on every key, deliberately: that is Prisma's semantics, and it
// is what makes dropping a key from a resolver's where clause visible.
function matchesVendor(row: FakeVendor, where: Where): boolean {
  if (where.id !== undefined && row.id !== where.id) return false
  if (where.householdId !== undefined && row.householdId !== where.householdId) return false
  return true
}

function matchesCart(row: FakeCart, where: Where): boolean {
  const loc = where.locationId
  if (loc !== undefined) {
    if (typeof loc === 'string') {
      if (row.locationId !== loc) return false
    } else {
      const list = (loc as { in?: string[] }).in
      if (list !== undefined && !list.includes(row.locationId)) return false
    }
  }
  const id = where.id
  if (id !== undefined) {
    if (typeof id === 'string') return row.id === id
    const list = (id as { in?: string[] }).in
    if (list !== undefined && !list.includes(row.id)) return false
  }
  return true
}

// Every read and write returns a COPY of the stored row (`structuredClone`, so
// `lastPurchasedAt` is copied too), never the stored object. Prisma returns a
// new object for every call. Until 2026-11-15 this fake returned the live row,
// the same flaw `stockFake` had.
function copy<T>(row: T): T {
  return structuredClone(row)
}

export function createShoppingFake() {
  const state: ShoppingFakeState = { vendors: [], carts: [] }
  let seq = 0

  function refuseCartUserId(data: Record<string, unknown>): void {
    if ('userId' in data) {
      throw new Error('shoppingFake(cart): "userId" is not a column of Cart since households H3b task B.3.')
    }
  }

  function insertCart(data: Record<string, unknown>): FakeCart {
    refuseCartUserId(data)
    const id = data.id as string
    if (state.carts.some((c) => c.id === id)) throw new CartIdConstraintError(id)
    const row: FakeCart = {
      id,
      locationId: data.locationId as string,
      lastPurchasedAt: (data.lastPurchasedAt as Date | null) ?? null,
      // Set only when written, so a row of an older test keeps its exact shape.
      ...('description' in data ? { description: data.description as string | null } : {}),
      ...('links' in data ? { links: data.links as unknown[] } : {}),
    }
    state.carts.push(row)
    return row
  }

  const client = {
    vendor: {
      findMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkVendorWhere(where)
        return state.vendors.filter((v) => matchesVendor(v, where)).map(copy)
      },
      // `Vendor` has no `userId` since households H3a task 3.14, and its
      // `householdId` is NOT NULL. A write that breaks either rule throws, as
      // Prisma would.
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if ('userId' in data) {
          throw new Error('shoppingFake(vendor): "userId" is not a column of Vendor since households H3a task 3.14.')
        }
        if (typeof data.householdId !== 'string') {
          throw new Error('shoppingFake(vendor): `householdId` is required (NOT NULL since households H3a task 3.14).')
        }
        const row: FakeVendor = {
          id: `vendor-${++seq}`,
          name: data.name as string,
          householdId: data.householdId,
        }
        state.vendors.push(row)
        return copy(row)
      },
      delete: async ({ where }: { where: Where }) => {
        checkVendorWhere(where)
        const idx = state.vendors.findIndex((v) => matchesVendor(v, where))
        if (idx === -1) throw new Error('Vendor not found')
        const [row] = state.vendors.splice(idx, 1)
        return row ? copy(row) : row
      },
    },
    cart: {
      findUnique: async ({ where }: { where: Where }) => {
        checkCartWhere(where)
        const row = state.carts.find((c) => matchesCart(c, where))
        return row ? copy(row) : null
      },
      findFirst: async ({ where = {} }: { where?: Where } = {}) => {
        checkCartWhere(where)
        const row = state.carts.find((c) => matchesCart(c, where))
        return row ? copy(row) : null
      },
      findMany: async ({
        where = {},
        orderBy,
      }: { where?: Where; orderBy?: unknown } = {}) => {
        checkCartWhere(where)
        const rows = state.carts.filter((c) => matchesCart(c, where))
        // Only `[{ id: 'asc' }]` is used by the resolvers, so that is the only
        // order modelled. Anything else is left unsorted rather than quietly
        // pretending to have applied it.
        if (Array.isArray(orderBy) && (orderBy[0] as { id?: string })?.id === 'asc') {
          rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        }
        return rows.map(copy)
      },
      create: async ({ data }: { data: Record<string, unknown> }) => copy(insertCart(data)),
      createMany: async ({
        data,
        skipDuplicates = false,
      }: {
        data: Record<string, unknown>[]
        skipDuplicates?: boolean
      }) => {
        let count = 0
        for (const row of data) {
          const id = row.id as string
          if (state.carts.some((c) => c.id === id)) {
            if (skipDuplicates) continue
            throw new CartIdConstraintError(id)
          }
          insertCart(row)
          count++
        }
        return { count }
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: Where
        create: Record<string, unknown>
        update: Record<string, unknown>
      }) => {
        checkCartWhere(where)
        refuseCartUserId(update)
        const existing = state.carts.find((c) => matchesCart(c, where))
        if (!existing) return copy(insertCart(create))
        // Only the keys `update` actually carries are applied — Prisma's own
        // semantics, and what makes a stray `locationId` in `update` visible
        // here as a cart that MOVED. This used to return the existing row
        // untouched, on the grounds that `update: {}` was the only payload any
        // resolver passed; `bulkUpsertShoppingCarts` passes a real one
        // (import.resolver.ts), so an untouched return left the "a re-import
        // must not move an existing cart" rule unpinned — the fake would have
        // dropped the wrong `locationId` on the floor and the test would have
        // passed either way. `vendor.resolver.ts`'s `update: {}` is unaffected:
        // an empty object applies nothing.
        for (const [key, value] of Object.entries(update)) {
          if (value === undefined) continue
          ;(existing as unknown as Record<string, unknown>)[key] = value
        }
        return copy(existing)
      },
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkCartWhere(where)
        const before = state.carts.length
        state.carts = state.carts.filter((c) => !matchesCart(c, where))
        return { count: before - state.carts.length }
      },
    },
  }

  function reset(vendors: FakeVendor[] = [], carts: FakeCart[] = []) {
    state.vendors = vendors
    state.carts = carts
    seq = 0
  }

  return { state, client, reset }
}

export type ShoppingFake = ReturnType<typeof createShoppingFake>
