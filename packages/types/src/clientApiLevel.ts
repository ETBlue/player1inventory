// The client version check (design
// docs/global/pwa/2026-12-10-client-version-check-design.md). Shared by the
// web, which sends its level, and the server, which refuses a level that is
// too old.

/**
 * The GraphQL API level this web bundle was built for.
 *
 * Bump it by hand in a PR that removes or changes a GraphQL field, argument or
 * input field that a deployed web bundle still uses. Then, in a LATER release,
 * raise `MIN_CLIENT_API_LEVEL` on the server
 * (`apps/server/src/lib/clientApiLevel.ts`). See root `CLAUDE.md`,
 * *Changing the GraphQL schema*.
 *
 * | Level | Since | Why |
 * |---|---|---|
 * | 1 | the client version check (2026-12-10) | the first level |
 * | 2 | catalog templates plan PR L3 | `Item.wikidataUrl` and the `wikidataUrl` input fields were removed; a bundle of level 1 can still send them |
 */
export const CLIENT_API_LEVEL = 2

/** The HTTP header that carries the level on every `/graphql` request. */
export const CLIENT_API_LEVEL_HEADER = 'x-client-api-level'

/** The key in the socket's `connectionParams` that carries the level. */
export const CLIENT_API_LEVEL_PARAM = 'clientApiLevel'

/** The GraphQL error code of a request whose level is too old. */
export const CLIENT_TOO_OLD = 'CLIENT_TOO_OLD'

/**
 * The close code of a socket whose level is too old. Like HTTP 426 "Upgrade
 * Required". The graphql-ws client would retry an unknown 4xxx code, so the
 * web's `shouldRetry` names this one.
 */
export const CLOSE_CLIENT_TOO_OLD = 4426
