import type { IncomingHttpHeaders } from 'node:http'
import { CLIENT_API_LEVEL_HEADER } from '@p1i/types'
import { appLanguageFrom, type Context, clientIdFrom, householdIdFrom } from '../context.js'
import {
  clientApiLevelFrom,
  clientTooOldError,
  isClientTooOld,
  MIN_CLIENT_API_LEVEL,
} from './clientApiLevel.js'
import type { ClientLevelVia } from './clientLevelLog.js'

/**
 * What the GraphQL context function needs from the outside. `index.ts` passes
 * the real ones. A test passes its own, so the function can be tested without
 * starting Apollo or Clerk.
 */
export interface GraphQLContextDeps {
  /** True when the server runs with `E2E_TEST_MODE=true`. */
  e2eTestMode: boolean
  /** The signed-in Clerk user id of a request, or `null`. */
  clerkUserId: (req: { headers: IncomingHttpHeaders }) => string | null
  /**
   * Make sure the `User` row exists. `index.ts` passes `ensureUserOrLog`
   * (lib/userRow.ts), which never throws, so a failure there never fails the
   * request (plan P11).
   */
  ensureUser: (userId: string) => Promise<void>
  /**
   * The lowest client level this server accepts (`lib/clientApiLevel.ts`).
   * `index.ts` passes `minClientApiLevel(...)`. Default
   * `MIN_CLIENT_API_LEVEL`.
   */
  minClientApiLevel?: number
  /** Count the request in the level log. `index.ts` passes `clientLevelLog.note`. */
  noteClientLevel?: (via: ClientLevelVia, level: number, refused: boolean) => void
}

/**
 * Who sent this request or opened this socket? The one rule for HTTP and for
 * the WebSocket (households H3c-1, decision P3), so the two cannot drift.
 *
 * - In E2E test mode, a non-empty `e2eUserId` is the user. It comes from the
 *   `x-e2e-user-id` header (HTTP) or `connectionParams.e2eUserId` (socket).
 * - Otherwise, or when there is no such id: the Clerk user, from `clerkUserId`.
 *   Outside E2E mode `e2eUserId` is never read.
 *
 * A found user goes through `ensureUser` once. `clerkUserId` may be async
 * (the socket checks a token) and may throw (a bad token); a throw is passed
 * on to the caller, and then `ensureUser` is not called.
 */
export async function identifyCaller(input: {
  e2eTestMode: boolean
  e2eUserId: unknown
  clerkUserId: () => string | null | Promise<string | null>
  ensureUser: (userId: string) => Promise<void>
}): Promise<string | null> {
  const testUserId =
    input.e2eTestMode && typeof input.e2eUserId === 'string' && input.e2eUserId.length > 0
      ? input.e2eUserId
      : null
  const userId = testUserId ?? (await input.clerkUserId())
  if (userId) await input.ensureUser(userId)
  return userId
}

/**
 * Build the context of one GraphQL request.
 *
 * Who the user is comes from `identifyCaller`: the `x-e2e-user-id` header in
 * E2E test mode, otherwise the Clerk session. The socket uses the same
 * function (`lib/wsServer.ts`).
 *
 * The context also carries `x-app-language` (households H3a, decision H3)
 * the tab id from `x-client-id` (households H3c-1, decision P4), and the
 * household the tab shows from `x-household-id` (households H7 task L.1,
 * decision T66). `graphqlContext.test.ts` checks all three, in E2E mode and
 * in Clerk mode.
 *
 * Before all of that it checks the client level (`x-client-api-level`) and
 * throws `CLIENT_TOO_OLD` when it is below the minimum.
 *
 * Every request gets a new, empty `requestCache`, so a value worked out for
 * one request is never seen by another.
 */
export function createGraphQLContext(deps: GraphQLContextDeps) {
  const min = deps.minClientApiLevel ?? MIN_CLIENT_API_LEVEL
  return async ({ req }: { req: { headers: IncomingHttpHeaders } }): Promise<Context> => {
    // The client version check comes FIRST (design
    // docs/global/pwa/2026-12-10-client-version-check-design.md, D4). Apollo
    // builds the context before it parses and validates the query, so an old
    // bundle that selects a removed field gets `CLIENT_TOO_OLD`, not a
    // validation error. And a refused request costs no Clerk call and no
    // `User` row write.
    const level = clientApiLevelFrom(req.headers[CLIENT_API_LEVEL_HEADER])
    const tooOld = isClientTooOld(level, min)
    deps.noteClientLevel?.('http', level, tooOld)
    if (tooOld) throw clientTooOldError()

    const userId = await identifyCaller({
      e2eTestMode: deps.e2eTestMode,
      e2eUserId: req.headers['x-e2e-user-id'],
      clerkUserId: () => deps.clerkUserId(req),
      ensureUser: deps.ensureUser,
    })
    return {
      userId,
      language: appLanguageFrom(req.headers['x-app-language']),
      clientId: clientIdFrom(req.headers['x-client-id']),
      shownHouseholdId: householdIdFrom(req.headers['x-household-id']),
      requestCache: {},
    }
  }
}
