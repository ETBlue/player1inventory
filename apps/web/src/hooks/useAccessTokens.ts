import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  type AccessTokenExpiry,
  type AccessTokenFieldsFragment,
  type CreateAccessTokenMutation,
  MyAccessTokensDocument,
  useCreateAccessTokenMutation,
  useMyAccessTokensQuery,
  useRevokeAccessTokenMutation,
} from '@/generated/graphql'
import { useDataMode } from './useDataMode'

// Personal access tokens for the MCP endpoint (MCP plan PR 3b, task 3b.1;
// design docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9).
// Cloud only: local mode has no server and no tokens.
//
// | Hook | Server field | After the write |
// |---|---|---|
// | `useMyAccessTokens()` | `myAccessTokens` | — (a read) |
// | `useCreateAccessToken()` → `create(input)` | `createAccessToken` | `MyAccessTokens` read again |
// | `useRevokeAccessToken()` → `revoke(id)` | `revokeAccessToken` | `MyAccessTokens` read again |
//
// **The plain token must never reach the Apollo cache.** The cloud cache is
// saved to IndexedDB (`Player1InventoryCloudCache`, `apollo/persistence.ts`).
// A normal mutation writes its whole answer into the cache, under
// `ROOT_MUTATION`, `plainToken` included, and the next save would put the
// token on disk. So `createAccessToken` is sent with `fetchPolicy:
// 'no-cache'`: Apollo writes nothing, and the token lives only in the
// caller's component state. Pinned by `useAccessTokens.cloud.test.tsx`.
// Never log the token.
//
// No live event: the server publishes nothing for these two writes (a
// person's own tokens; no other tab shows them), so `MyAccessTokens` is not
// in `QUERIES_BY_KIND`. Each write reads the list again itself, through
// `refetchAfterWrite` (a failed read does not reject a write that worked).

export type AccessToken = AccessTokenFieldsFragment
export type CreatedAccessToken = CreateAccessTokenMutation['createAccessToken']

export interface CreateAccessTokenInput {
  name: string
  expiry: AccessTokenExpiry
  householdId: string
}

/**
 * The caller's own tokens, newest first, revoked ones too. Every household
 * the person made one in. `cache-and-network` with the usual pair of rules
 * (`hooks/CLAUDE.md`). Skipped in local mode, where `data` is `undefined`.
 */
export function useMyAccessTokens(): {
  data: AccessToken[] | undefined
  isLoading: boolean
  isError: boolean
} {
  const { mode } = useDataMode()
  const skip = mode !== 'cloud'
  const cloud = useMyAccessTokensQuery({
    skip,
    fetchPolicy: 'cache-and-network',
  })
  if (skip) return { data: undefined, isLoading: false, isError: false }
  return {
    data: cloud.data?.myAccessTokens,
    isLoading: cloud.loading && !cloud.data,
    isError: !!cloud.error && !cloud.data,
  }
}

/**
 * Make a token. Resolves to `{ plainToken, token }` once the list has been
 * read again. `plainToken` is shown ONCE: keep it in component state only.
 * A refusal (`BAD_USER_INPUT` for the name or the 20-token limit,
 * `FORBIDDEN` for a household the caller is not in) rejects.
 */
export function useCreateAccessToken() {
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const [createAccessToken, { loading }] = useCreateAccessTokenMutation({
    // See the file comment: the answer holds the plain token.
    fetchPolicy: 'no-cache',
  })
  return {
    create: async (
      input: CreateAccessTokenInput,
    ): Promise<CreatedAccessToken> => {
      const result = await createAccessToken({ variables: input })
      const created = result.data?.createAccessToken
      if (!created) throw new Error('createAccessToken returned no token')
      await refetchAfterWrite([MyAccessTokensDocument])
      return created
    },
    isPending: loading || isRefetching,
  }
}

/**
 * Revoke one of the caller's tokens. Resolves to the revoked row once the
 * list has been read again. An agent using it gets `401` at once.
 */
export function useRevokeAccessToken() {
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const [revokeAccessToken, { loading }] = useRevokeAccessTokenMutation()
  return {
    revoke: async (id: string): Promise<AccessToken> => {
      const result = await revokeAccessToken({ variables: { id } })
      const revoked = result.data?.revokeAccessToken
      if (!revoked) throw new Error('revokeAccessToken returned no token')
      await refetchAfterWrite([MyAccessTokensDocument])
      return revoked
    },
    isPending: loading || isRefetching,
  }
}
