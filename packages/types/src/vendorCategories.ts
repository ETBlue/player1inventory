// ── Vendor categories (vendor categories design 2026-12-19, section 3) ──
//
// The 26 built-in kinds of shop. The key is stored on a vendor
// (`Vendor.categories`); the EN and TW labels are web locale texts. The order
// here is the group order in every vendor list.
//
// A key is never renamed or removed once stored: an old backup or an older
// server would not know the new key. A new key goes in at its place in the
// list, with two labels and template data.
//
// The server writes the list only through `vendorCategoriesForWrite`
// (apps/server/src/lib/vendorCategories.ts), which uses
// `normalizeVendorCategories` below.

export const VENDOR_CATEGORIES = [
  'supermarket',
  'hypermarket',
  'warehouse',
  'convenience',
  'department-store',
  'drugstore',
  'pharmacy',
  'home-goods',
  'furniture',
  'hardware',
  'bookstore',
  'electronics',
  'sports-outdoor',
  'baby',
  'pet',
  'organic',
  'specialty-food',
  'bakery',
  'food-maker',
  'market',
  'farm-direct',
  'restaurant',
  'online',
  'group-buy',
  'duty-free',
  'other',
] as const

export type VendorCategory = (typeof VENDOR_CATEGORIES)[number]

const KNOWN: ReadonlySet<string> = new Set(VENDOR_CATEGORIES)

/** Is this value one of the built-in keys? Exact match: `'Supermarket'` is not. */
export function isVendorCategory(value: unknown): value is VendorCategory {
  return typeof value === 'string' && KNOWN.has(value)
}

/**
 * A list of keys in the stored form: known keys only, in the built-in order,
 * with no repeats. `unknown` lists every value that was dropped because it is
 * not a key (each once, in the input order).
 */
export function normalizeVendorCategories(input: readonly unknown[]): {
  categories: VendorCategory[]
  unknown: string[]
} {
  const categories: VendorCategory[] = []
  const unknown: string[] = []
  for (const value of input) {
    if (isVendorCategory(value)) {
      if (!categories.includes(value)) categories.push(value)
    } else {
      const text = String(value)
      if (!unknown.includes(text)) unknown.push(text)
    }
  }
  categories.sort((a, b) => VENDOR_CATEGORIES.indexOf(a) - VENDOR_CATEGORIES.indexOf(b))
  return { categories, unknown }
}
