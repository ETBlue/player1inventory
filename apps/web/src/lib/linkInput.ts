import { type Link, storedLinksOf } from '@/types'

// The `links` variable of a cloud write (catalog templates plan task L2.3).
//
// The server reads it with `linksForWrite` (`apps/server/src/lib/links.ts`):
//
// | The variable | The server |
// |---|---|
// | absent or `null` | keeps the stored list |
// | a list | stores the checked list; `[]` clears it |
//
// So the key is sent only when the update NAMES `links` with a list. Each link
// is rebuilt as `{ url, kind?, title? }` (`storedLinksOf`; the title since
// plan PR L1b, which the server takes in the same release as plan PR L2): a link read from the
// Apollo cache carries `__typename` and may carry `kind: null`, and an extra
// key fails GraphQL validation for the whole mutation.
export function linksVar(updates: object): { links?: Link[] } {
  if (!('links' in updates)) return {}
  const value = (updates as { links?: unknown }).links
  return Array.isArray(value) ? { links: storedLinksOf(value) } : {}
}
