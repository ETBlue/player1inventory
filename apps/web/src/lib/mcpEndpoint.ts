import { DEFAULT_GRAPHQL_HTTP_URL } from '@/apollo/constants'

// Where an AI agent connects (MCP plan PR 3b). The server answers MCP at
// `/mcp`, next to `/graphql` on the same host (`apps/server/src/index.ts`).

/**
 * The public setup guide, on the design guide site
 * (`apps/design/src/content/docs/guides/mcp.mdx`). The Account panel's
 * "How to connect" link opens it.
 */
export const MCP_GUIDE_URL =
  'https://design.player1inventory.etblue.tw/guides/mcp/'

/**
 * The `/mcp` URL of the server this app talks to: the GraphQL URL with its
 * last `/graphql` replaced by `/mcp`. The app shows it next to a new token,
 * so the public guide never has to name the server's host.
 */
export function mcpEndpointUrl(
  graphqlUrl: string = import.meta.env.VITE_GRAPHQL_HTTP_URL ??
    DEFAULT_GRAPHQL_HTTP_URL,
): string {
  return graphqlUrl.replace(/\/graphql\/?$/, '/mcp')
}
