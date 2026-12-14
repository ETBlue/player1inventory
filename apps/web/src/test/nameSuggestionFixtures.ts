import {
  GetItemDocument,
  GetRecipesDocument,
  GetShelvesDocument,
  GetTagsDocument,
  GetTagTypesDocument,
  GetVendorsDocument,
  ItemStocksForItemDocument,
  NameSuggestionsDocument,
  PantryDataDocument,
  RejectedNameProposalsDocument,
} from '@/generated/graphql'
import { cloudItem, cloudRecipe, cloudVendor } from '@/test/cloudFixtures'
import { ROLE_STORY_LOCATION } from '@/test/cloudRoleStory'

// The cloud "Missing names" page with stored AI suggestions (catalog
// templates plan PR M2). Shared by `names.stories.tsx` (a story file must
// not export a fixture) and `names.cloud.test.tsx`.
//
// - Milk (EN only): template 牛奶; Bea's agent sent 鮮奶 (pending).
// - 豆腐 (TW only): template Tofu; "Bean curd" was rejected on 2026-12-10.
// - Costco (EN only, a vendor): template 好市多; no suggestion. A test can
//   answer `REJECTED_PROPOSALS` (好市多 rejected, plan PR M2b).
// - 咖哩飯 (TW only, a recipe): no template row; "Curry rice" (pending)
//   from an account row that is gone (`suggestedBy: null`).

const BEA = {
  __typename: 'PersonRef' as const,
  userId: 'user-names-bea',
  displayName: 'Bea Member',
  deleted: false,
  isMe: false,
}

/** One `NameSuggestion` as the `NameSuggestions` query answers it. */
export interface NameSuggestionMock {
  __typename: 'NameSuggestion'
  id: string
  kind: string
  targetId: string
  field: string
  lang: string
  text: string
  source: string
  state: string
  suggestedBy: typeof BEA | null
  createdAt: string
  rejectedAt: string | null
}

export function suggestion(
  over: Pick<NameSuggestionMock, 'id' | 'kind' | 'targetId' | 'lang' | 'text'> &
    Partial<NameSuggestionMock>,
): NameSuggestionMock {
  return {
    __typename: 'NameSuggestion' as const,
    field: 'names',
    source: 'mcp',
    state: 'pending',
    suggestedBy: BEA,
    createdAt: '2026-12-09T08:00:00.000Z',
    rejectedAt: null,
    ...over,
  }
}

export const PENDING_SUGGESTIONS = [
  suggestion({
    id: 'sug-milk',
    kind: 'item',
    targetId: 'item-names-milk',
    lang: 'tw',
    text: '鮮奶',
  }),
  suggestion({
    id: 'sug-curry',
    kind: 'recipe',
    targetId: 'recipe-names-curry',
    lang: 'en',
    text: 'Curry rice',
    suggestedBy: null,
  }),
]

export const REJECTED_SUGGESTIONS = [
  suggestion({
    id: 'rej-tofu',
    kind: 'item',
    targetId: 'item-names-tofu',
    lang: 'en',
    text: 'Bean curd',
    state: 'rejected',
    rejectedAt: '2026-12-10T09:00:00.000Z',
  }),
]

/** One `NameProposalRejection` as `RejectedNameProposals` answers it. */
export interface ProposalRejectionMock {
  __typename: 'NameProposalRejection'
  id: string
  kind: string
  targetId: string
  field: string
  lang: string
  text: string
  rejectedBy: typeof BEA | null
  rejectedAt: string
}

export function proposalRejection(
  over: Pick<
    ProposalRejectionMock,
    'id' | 'kind' | 'targetId' | 'lang' | 'text'
  > &
    Partial<ProposalRejectionMock>,
): ProposalRejectionMock {
  return {
    __typename: 'NameProposalRejection' as const,
    field: 'names',
    rejectedBy: {
      ...BEA,
      userId: 'user-names-owner',
      displayName: 'Olive Owner',
      isMe: true,
    },
    rejectedAt: '2026-12-11T10:00:00.000Z',
    ...over,
  }
}

/**
 * Plan PR M2b: Costco's template proposal 好市多 was rejected. So by default
 * Costco shows no proposal, and the Rejected list holds it.
 */
export const REJECTED_PROPOSALS = [
  proposalRejection({
    id: 'npr-costco',
    kind: 'vendor',
    targetId: 'vendor-names-costco',
    lang: 'tw',
    text: '好市多',
  }),
]

/**
 * Every read of the page: the six catalog lists, both suggestion lists and
 * the rejected template proposals. `pending`, `rejected` and `proposals`
 * (called on every read) let a test change what the server answers after a
 * write.
 */
export function suggestionPageMocks(
  lists: {
    pending?: () => NameSuggestionMock[]
    rejected?: () => NameSuggestionMock[]
    proposals?: () => ProposalRejectionMock[]
  } = {},
) {
  const pending = lists.pending ?? (() => PENDING_SUGGESTIONS)
  const rejected = lists.rejected ?? (() => REJECTED_SUGGESTIONS)
  const proposals = lists.proposals ?? (() => [])
  const always = { maxUsageCount: Number.POSITIVE_INFINITY }
  return [
    {
      ...always,
      request: {
        query: PantryDataDocument,
        variables: { locationId: ROLE_STORY_LOCATION },
      },
      result: {
        data: {
          items: [
            cloudItem('item-names-milk', 'Milk'),
            cloudItem('item-names-tofu', '豆腐'),
          ],
          itemStocks: [],
        },
      },
    },
    {
      ...always,
      request: { query: GetTagsDocument },
      result: { data: { tags: [] } },
    },
    {
      ...always,
      request: { query: GetTagTypesDocument },
      result: { data: { tagTypes: [] } },
    },
    {
      ...always,
      request: { query: GetVendorsDocument },
      result: {
        data: { vendors: [cloudVendor('vendor-names-costco', 'Costco')] },
      },
    },
    {
      ...always,
      request: { query: GetRecipesDocument },
      result: {
        data: { recipes: [cloudRecipe('recipe-names-curry', '咖哩飯')] },
      },
    },
    {
      ...always,
      request: { query: GetShelvesDocument },
      result: { data: { shelves: [] } },
    },
    {
      ...always,
      request: {
        query: NameSuggestionsDocument,
        variables: { state: 'pending' },
      },
      result: () => ({ data: { nameSuggestions: pending() } }),
    },
    {
      ...always,
      request: {
        query: NameSuggestionsDocument,
        variables: { state: 'rejected' },
      },
      result: () => ({ data: { nameSuggestions: rejected() } }),
    },
    {
      ...always,
      request: { query: RejectedNameProposalsDocument },
      result: () => ({ data: { rejectedNameProposals: proposals() } }),
    },
  ]
}

/**
 * The two reads of the item page for Milk (plan PR M2c: the name proposals
 * on its Info tab). Add them to `suggestionPageMocks()`.
 */
export function milkItemPageMocks() {
  const always = { maxUsageCount: Number.POSITIVE_INFINITY }
  return [
    {
      ...always,
      request: { query: GetItemDocument, variables: { id: 'item-names-milk' } },
      result: { data: { item: cloudItem('item-names-milk', 'Milk') } },
    },
    {
      ...always,
      request: {
        query: ItemStocksForItemDocument,
        variables: { itemId: 'item-names-milk' },
      },
      result: { data: { itemStocksForItem: [] } },
    },
  ]
}
