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

/**
 * The one-line Claude Code command that adds this server, as in the public
 * guide (`apps/design/src/content/docs/guides/mcp.mdx`, "Claude Code"). One
 * line, with no `\` line break, so it pastes in any shell. The new token
 * dialog shows it with its own Copy button. While the command row is hidden,
 * the dialog shows `claudeCodeCommand(serverUrl, TOKEN_MASK)`: only the token
 * part is hidden.
 *
 * Quoting: the token goes inside double quotes. A token is `p1i_pat_` plus
 * 43 base64url characters (`A-Z a-z 0-9 _ -`, see
 * `apps/server/src/lib/accessTokens.ts`), so it never holds `"`, `$`, `` ` ``,
 * `\` or `!`, which a shell reads inside double quotes. The URL is not quoted.
 * It comes from `mcpEndpointUrl()`, the app's own build setting, an
 * `http(s)://host[:port]/mcp` URL with no space, `&`, `;` or quote.
 */
export function claudeCodeCommand(serverUrl: string, token: string): string {
  return `claude mcp add --transport http p1i ${serverUrl} --header "Authorization: Bearer ${token}"`
}

/**
 * What the new token dialog shows in place of a hidden token: 8 dots. It is
 * always 8, so it does not tell the token's length.
 */
export const TOKEN_MASK = '••••••••'
