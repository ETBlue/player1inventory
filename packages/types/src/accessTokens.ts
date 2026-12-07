// The limits of the personal access tokens, shared by the web and the server
// (MCP shopping design 2026-12-06, section 9.2). The server's
// `createAccessToken` refuses a value outside them; the web token form
// (PR 3b) shows the same limits.

/** A token name is trimmed, then 1 to this many characters. */
export const ACCESS_TOKEN_NAME_MAX = 60

/** At most this many OPEN tokens (not revoked, not expired) per person. */
export const ACCESS_TOKENS_OPEN_MAX = 20
