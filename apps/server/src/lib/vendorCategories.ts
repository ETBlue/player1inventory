import { normalizeVendorCategories, type VendorCategory } from '@p1i/types'
import { GraphQLError } from 'graphql'

// ── The write rule for vendor categories (vendor categories design
// 2026-12-19, 5.1; plan PR VC1a, task VC1a.3) ──
//
// Every writer of `Vendor.categories` runs its input through this helper and
// spreads the answer into the Prisma `data` object, next to `linksForWrite`
// (lib/links.ts). The pure rule, `normalizeVendorCategories`, lives in
// `@p1i/types`, so the web uses the same list. The column is always the
// helper's answer, never the input as it came.
//
// | The write sends | The answer |
// |---|---|
// | no `categories` key, or `null` | `{}`: a spread writes nothing, the stored list stays |
// | a list | `{ categories: <known keys, built-in order, no repeats> }`; `[]` clears the list |
// | an unknown key (direct write) | `BAD_USER_INPUT`, reason `VENDOR_CATEGORY_INVALID` |
// | an unknown key (`forImport`) | the key is DROPPED, the row is written |
//
// A key is checked against THIS server's list. A key a newer server added is
// unknown here only during a rollback.

/** The `{ categories }` part of a Prisma `data` object, or `{}` to keep the stored list. */
export type VendorCategoriesWrite = { categories?: VendorCategory[] }

/**
 * The `categories` part of a Prisma `data` object.
 *
 * ```ts
 * data: { ...namesForWrite({ names, name }), ...vendorCategoriesForWrite({ categories }) }
 * ```
 */
export function vendorCategoriesForWrite(
  { categories }: { categories?: readonly string[] | null },
  { forImport = false }: { forImport?: boolean } = {},
): VendorCategoriesWrite {
  if (categories === undefined || categories === null) return {}
  const normalized = normalizeVendorCategories(categories)
  if (normalized.unknown.length > 0 && !forImport) {
    throw new GraphQLError('A vendor category must be one of the built-in keys.', {
      // The keys are not text a person typed: the web sends them from a
      // fixed list, so they may be named in the extensions.
      extensions: {
        code: 'BAD_USER_INPUT',
        reason: 'VENDOR_CATEGORY_INVALID',
        field: 'categories',
        unknown: normalized.unknown,
      },
    })
  }
  return { categories: normalized.categories }
}

/**
 * A stored `categories` column read back as a list. Prisma answers `[]` for
 * the column default; a test fake that never wrote the column answers
 * `undefined`, which reads as an empty list here.
 */
export function storedVendorCategoriesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : []
}
