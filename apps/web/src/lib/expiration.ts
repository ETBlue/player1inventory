// The expiry date rules moved to `@p1i/types` (`packages/types/src/expiration.ts`)
// in sub-locations plan PR S2, so the server's `locationWarnings` query uses the
// same rule as the item card. Web code and `expiration.test.ts` still import
// them from here.
export { computeExpiryDate, inferExpirationMode } from '@p1i/types'
