import { parseCartId } from '@/types'

// The description and links of a cart row in a backup file (cart description
// design 2026-12-14, section 6.4). Every reader of these two fields goes
// through `cartTextOf`: the import of both modes, the length check
// (`checkBackupDescriptions`) and the count of dropped links
// (`countDroppedBackupLinks`).

/**
 * The `description` and `links` keys the file row has, as they are. A key the
 * row does not have stays absent: a file from before cart descriptions has
 * neither, and `replace` then keeps the stored value.
 *
 * The "no vendor" cart never has a description or links (decision Q1), so for
 * it the answer is always empty, whatever the file says.
 *
 * A cart id with no location is from a file before the Location feature: the
 * whole id is the vendor id, or `no-vendor`. `parseCartId` reads such an id as
 * a location, so it is checked here first.
 */
export function cartTextOf(row: Record<string, unknown>): {
  description?: unknown
  links?: unknown[]
} {
  const id = String(row.id)
  const isNoVendor = id.includes(':')
    ? parseCartId(id).vendorId === null
    : id === 'no-vendor'
  if (isNoVendor) return {}
  return {
    ...('description' in row ? { description: row.description } : {}),
    ...(Array.isArray(row.links) ? { links: row.links } : {}),
  }
}
