import type { Context } from '../../context.js'

// The `Context` a tool call runs its queries with (MCP plan PR 2b, task 2b.4;
// design docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.4,
// "From token to Context").
//
// ── THE HOUSEHOLD PIN ──
//
// A token reads ONE household: the one it was made for (owner answers 16 and
// 21). `requireHousehold` (lib/authz.ts) reads `requestCache.householdId`
// first, so with the pin it never looks at `User.activeHouseholdId`. The
// person may switch the app to another household; the token keeps reading
// its own.
//
// A pinned household holds for a QUERY. It does not hold for a `Mutation`
// field (`forgetRolesAroundEach` forgets it). The MCP runs only queries
// (`runQuery` refuses anything else), so the pin always holds here.
//
// Why the pin is safe: the token check (`lib/mcpAuth.ts`) has already checked
// that the person is still a member of the token's household. And the role
// helpers still check each location role on their own (decision H18), so a
// pinned household grants nothing by itself.
//
// - No `clientId`: the MCP never publishes, so it needs none.
// - No `shownHouseholdId`: nothing to compare; the household is pinned.
// - A NEW `requestCache` per tool call, as `createGraphQLContext` makes one
//   per HTTP request, so nothing outlives the call.

export interface McpCaller {
  userId: string
  householdId: string
}

export function mcpContext({ userId, householdId }: McpCaller): Context {
  return {
    userId,
    language: 'en',
    requestCache: { householdId: Promise.resolve(householdId) },
  }
}
