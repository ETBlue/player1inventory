import { VENDOR_CATEGORIES, type VendorCategory } from '@p1i/types'
import * as z from 'zod/v4'
import type { McpAuth } from '../../mcpAuth.js'
import { prisma } from '../../prisma.js'
import {
  type CreateVendorCategorySuggestionsAnswer,
  createVendorCategorySuggestions,
  MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS,
  MAX_VENDOR_CATEGORY_SUGGESTIONS_PER_CALL,
} from '../../vendorCategorySuggestions.js'

// The `suggest_vendor_categories` tool (vendor categories plan PR VC1b, task
// VC1b.5; design 2026-12-19, 6.3). The third tool that writes: it adds rows
// to `VendorCategorySuggestion` and nothing else. A household owner or
// manager reviews them in the app before any vendor's categories change.
//
// Like `suggest_links`, it does NOT run a GraphQL mutation through
// `runQuery`: the token's household pin holds only for a query
// (lib/mcp/context.ts). It calls the server function
// `createVendorCategorySuggestions` with the token's person and household,
// and that function checks the role and the ids itself (lib/authz.ts).
//
// `category` is a plain string here, not an enum, so a wrong key is a skip
// with the reason CATEGORY_INVALID, not a refusal of the whole call.

/**
 * A short English hint per key, for the tool description. The app's own EN
 * labels are web locale texts (apps/web/src/i18n/locales/), which the server
 * cannot read, so the hints live here (plan, *What the design got wrong*).
 * `suggestVendorCategories.test.ts` checks that every key has one.
 */
export const VENDOR_CATEGORY_HINTS: Readonly<Record<VendorCategory, string>> = {
  supermarket: 'supermarket',
  hypermarket: 'hypermarket, a very large supermarket',
  warehouse: 'warehouse club, bulk packs with a membership',
  convenience: 'convenience store',
  'department-store': 'department store',
  drugstore: 'drugstore: cosmetics, personal care and some medicine',
  pharmacy: 'pharmacy with a pharmacist',
  'home-goods': 'home goods and household items, variety store',
  furniture: 'furniture and home decor',
  hardware: 'hardware and DIY',
  bookstore: 'bookstore and stationery',
  electronics: 'electronics and home appliances',
  'sports-outdoor': 'sports and outdoor gear',
  baby: 'baby and kids',
  pet: 'pet supplies',
  organic: 'organic and health food',
  'specialty-food': 'specialty or imported food',
  bakery: 'bakery',
  'food-maker': "a food maker's own shop",
  market: 'traditional market',
  'farm-direct': 'direct from farms or farmers',
  restaurant: 'restaurant and takeout',
  online: 'online shop',
  'group-buy': 'group buying',
  'duty-free': 'duty-free shop',
  other: 'none of the others',
}

const KEY_LIST = VENDOR_CATEGORIES.map((key) => `${key} (${VENDOR_CATEGORY_HINTS[key]})`).join(', ')

export const SUGGEST_VENDOR_CATEGORIES_DESCRIPTION = `Suggest categories for vendors (shops, from list_vendors, which also lists the categories each vendor has). This tool only ADDS suggestions: a household owner or manager reviews each one in the app before any vendor changes. A vendor may have several categories; suggest only the ones the store really is. Each entry has "vendorId" and "category", one of these keys: ${KEY_LIST}. Entries are skipped (with a reason) when the vendor is gone (TARGET_NOT_FOUND), the category is not one of the keys (CATEGORY_INVALID), the vendor has the category already (ALREADY_SET), the same category waits for review already (ALREADY_SUGGESTED), a person rejected that category for that vendor before (REJECTED_BEFORE; a rejection is kept until a person deletes or restores it), or the entry is twice in the call (DUPLICATE_IN_CALL). At most ${MAX_VENDOR_CATEGORY_SUGGESTIONS_PER_CALL} per call; at most ${MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS} category suggestions may wait for review in a household. Answers "added" and "skipped" ([{ index, reason }]).`

export const SUGGEST_VENDOR_CATEGORIES_INPUT = z.object({
  entries: z
    .array(
      z.object({
        vendorId: z.string().min(1).describe('A vendor id from list_vendors.'),
        category: z.string().min(1).max(100).describe('One category key, for example supermarket or online.'),
      }),
    )
    .min(1)
    .max(MAX_VENDOR_CATEGORY_SUGGESTIONS_PER_CALL),
})

export type SuggestVendorCategoriesInput = z.infer<typeof SUGGEST_VENDOR_CATEGORIES_INPUT>

export async function suggestVendorCategories(
  auth: Pick<McpAuth, 'userId' | 'householdId'>,
  input: SuggestVendorCategoriesInput,
): Promise<CreateVendorCategorySuggestionsAnswer> {
  return createVendorCategorySuggestions(prisma, { userId: auth.userId, householdId: auth.householdId }, input.entries)
}
