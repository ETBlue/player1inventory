import type { MockedProviderProps } from '@apollo/client/testing/react'
import {
  MyAccessTokensDocument,
  MyHouseholdsDocument,
} from '@/generated/graphql'

/**
 * `MockedProvider` mocks for a story that shows the Access tokens page
 * (`routes/settings/access-tokens.stories.tsx`): the list reads
 * `MyAccessTokens`, and the new token dialog `MyHouseholds`. No token, one
 * household. Demo data only.
 *
 * Without them the list shows "Could not load your tokens." (the mock link
 * answers a query it has no mock for with an error).
 */
export const accessTokenStoryMocks: NonNullable<MockedProviderProps['mocks']> =
  [
    {
      request: { query: MyAccessTokensDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: { data: { myAccessTokens: [] } },
    },
    {
      request: { query: MyHouseholdsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: {
        data: {
          myHouseholds: [
            {
              __typename: 'HouseholdChoice',
              id: 'hh-story',
              name: 'the Lin home',
              role: 'owner',
              isActive: true,
            },
          ],
        },
      },
    },
  ]
