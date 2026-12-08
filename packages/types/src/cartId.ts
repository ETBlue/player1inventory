// Build the location-scoped cart id. vendorId === null means the no-vendor cart.
//
// Both `apps/web` and `apps/server` import this function. The server's cart
// re-key migration also builds the no-vendor id in SQL as
// `l."id" || ':no-vendor'`, so changing the format here makes that SQL wrong.
// `apps/server/src/lib/cartIdRules.test.ts` pins the exact ids.
export function cartIdFor(locationId: string, vendorId: string | null): string {
  return `${locationId}:${vendorId ?? 'no-vendor'}`
}

// Parse a location-scoped cart id back into its parts. Returns vendorId === null
// for the no-vendor cart. Handles vendor ids that themselves contain ':' by
// splitting only on the first colon.
//
// A cart id with no colon at all is a pre-migration id. It parses as
// `{ locationId: <the whole id>, vendorId: null }`. No real location has that
// id, so the server's `requireLocationRole` rejects it. That is on purpose: an
// old client must fail loudly rather than read another location's cart.
export function parseCartId(cartId: string): {
  locationId: string
  vendorId: string | null
} {
  const idx = cartId.indexOf(':')
  if (idx === -1) return { locationId: cartId, vendorId: null }
  const locationId = cartId.slice(0, idx)
  const rest = cartId.slice(idx + 1)
  return { locationId, vendorId: rest === 'no-vendor' ? null : rest }
}
