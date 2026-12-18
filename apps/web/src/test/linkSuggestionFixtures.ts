import {
  GetVendorsDocument,
  LinkSuggestionsDocument,
} from '@/generated/graphql'
import { cloudVendor } from '@/test/cloudFixtures'

// The cloud "Suggested links" page (vendor links plan PR V2b). Shared by
// `link-suggestions.stories.tsx` (a story file must not export a fixture)
// and `link-suggestions.cloud.test.tsx`. Demo data only.
//
// - Fresh Mart: an online shop with an AI title (pending), and a website
//   that was rejected on 2026-12-18.
// - Corner Shop: a map link with no title (pending), from an account row
//   that is gone (`suggestedBy: null`).

const BEA = {
  __typename: 'PersonRef' as const,
  userId: 'user-links-bea',
  displayName: 'Bea Member',
  deleted: false,
  isMe: false,
}

export const FRESH_MART = 'vendor-links-fresh'
export const CORNER_SHOP = 'vendor-links-corner'

/** One `LinkSuggestion` as the `LinkSuggestions` query answers it. */
export interface LinkSuggestionMock {
  __typename: 'LinkSuggestion'
  id: string
  vendorId: string
  url: string
  kind: string
  title: string | null
  state: string
  suggestedBy: typeof BEA | null
  createdAt: string
  rejectedAt: string | null
}

export function linkSuggestion(
  over: Pick<LinkSuggestionMock, 'id' | 'vendorId' | 'url' | 'kind'> &
    Partial<LinkSuggestionMock>,
): LinkSuggestionMock {
  return {
    __typename: 'LinkSuggestion' as const,
    title: null,
    state: 'pending',
    suggestedBy: BEA,
    createdAt: '2026-12-17T08:00:00.000Z',
    rejectedAt: null,
    ...over,
  }
}

export const PENDING_LINKS = [
  linkSuggestion({
    id: 'ls-fresh-shop',
    vendorId: FRESH_MART,
    url: 'https://shop.freshmart.example/stores/42',
    kind: 'online-shop',
    title: 'Fresh Mart online shop',
  }),
  linkSuggestion({
    id: 'ls-corner-map',
    vendorId: CORNER_SHOP,
    url: 'https://maps.app.goo.gl/cornerShop1',
    kind: 'map',
    suggestedBy: null,
  }),
]

export const REJECTED_LINKS = [
  linkSuggestion({
    id: 'ls-fresh-site',
    vendorId: FRESH_MART,
    url: 'https://freshmart.example/',
    kind: 'website',
    state: 'rejected',
    rejectedAt: '2026-12-18T09:00:00.000Z',
  }),
]

/**
 * The reads of the page: the vendors and both suggestion lists. `pending`
 * and `rejected` (called on every read) let a test change what the server
 * answers after a write.
 */
export function linkSuggestionPageMocks(
  lists: {
    pending?: () => LinkSuggestionMock[]
    rejected?: () => LinkSuggestionMock[]
  } = {},
) {
  const pending = lists.pending ?? (() => PENDING_LINKS)
  const rejected = lists.rejected ?? (() => REJECTED_LINKS)
  const always = { maxUsageCount: Number.POSITIVE_INFINITY }
  return [
    {
      ...always,
      request: { query: GetVendorsDocument },
      result: {
        data: {
          vendors: [
            cloudVendor(FRESH_MART, 'Fresh Mart'),
            cloudVendor(CORNER_SHOP, 'Corner Shop'),
          ],
        },
      },
    },
    {
      ...always,
      request: {
        query: LinkSuggestionsDocument,
        variables: { state: 'pending' },
      },
      result: () => ({ data: { linkSuggestions: pending() } }),
    },
    {
      ...always,
      request: {
        query: LinkSuggestionsDocument,
        variables: { state: 'rejected' },
      },
      result: () => ({ data: { linkSuggestions: rejected() } }),
    },
  ]
}
