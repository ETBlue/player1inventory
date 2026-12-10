import { CLIENT_TOO_OLD } from '@p1i/types'
import { GraphQLError } from 'graphql'

// ── The client version check (design
// docs/global/pwa/2026-12-10-client-version-check-design.md) ──
//
// The web sends its `CLIENT_API_LEVEL` (`@p1i/types`) on every `/graphql`
// request (`x-client-api-level`) and socket (`connectionParams.clientApiLevel`).
// A level below the minimum is refused: HTTP with the GraphQL error code
// `CLIENT_TOO_OLD` (in `createGraphQLContext`, BEFORE Apollo parses and
// validates the query), the socket with close code 4426 (`wsServer.ts`).
// `/mcp` is not checked: it takes a token, not a web bundle.

/**
 * The lowest level the server accepts. A request with no level counts as 0.
 *
 * At 0 nothing is refused. Raise it only in a LATER release than the one that
 * ships the web that sends the new level, or every open tab of the old web is
 * refused at once. Root `CLAUDE.md`, *Changing the GraphQL schema*.
 */
export const MIN_CLIENT_API_LEVEL = 0

/** A level above this is not a real level: read it as 0. */
const MAX_LEVEL = 1_000_000

/** One to seven digits, nothing else. */
const LEVEL_PATTERN = /^\d{1,7}$/

/**
 * The level a request or socket sends. A missing, empty or malformed value
 * (a word, a fraction, a header sent twice) is 0: a web from before the check.
 */
export function clientApiLevelFrom(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= MAX_LEVEL ? value : 0
  }
  if (typeof value !== 'string' || !LEVEL_PATTERN.test(value)) return 0
  const level = Number(value)
  return level <= MAX_LEVEL ? level : 0
}

export function isClientTooOld(level: number, min: number): boolean {
  return level < min
}

/**
 * The minimum this process uses. In E2E mode only, `E2E_MIN_CLIENT_API_LEVEL`
 * can raise it, so cloud E2E can test a refusal (design D5). A production
 * server never reads that variable.
 */
export function minClientApiLevel(input: {
  e2eTestMode: boolean
  env: Record<string, string | undefined>
}): number {
  if (input.e2eTestMode) {
    const raw = input.env.E2E_MIN_CLIENT_API_LEVEL
    if (raw !== undefined && LEVEL_PATTERN.test(raw)) return Number(raw)
  }
  return MIN_CLIENT_API_LEVEL
}

/**
 * The refusal of a too-old request. Thrown from the context function, so
 * Apollo answers it before it validates the query: an old bundle that selects
 * a removed field gets this code, not `GRAPHQL_VALIDATION_FAILED`. Apollo
 * passes a `GraphQLError` from the context through unchanged. HTTP status 200,
 * so Apollo Client reads it as a GraphQL error; without it Apollo Server
 * answers a context error with 500.
 */
export function clientTooOldError(): GraphQLError {
  return new GraphQLError('This version of the app is too old. Reload the page to update it.', {
    extensions: { code: CLIENT_TOO_OLD, http: { status: 200 } },
  })
}
