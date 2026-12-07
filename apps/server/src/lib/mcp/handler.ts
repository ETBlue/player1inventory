import { toNodeHandler } from '@modelcontextprotocol/node'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { errorCode, mcpAuthOf } from '../mcpAuth.js'
import { buildMcpServer, type McpServerDeps } from './server.js'

// The `/mcp` handler (MCP plan PR 2b, task 2b.7; design section 9.4,
// "Transport"): Streamable HTTP, stateless. `createMcpHandler` calls the
// factory once per HTTP request, so nothing is kept between requests and a
// second server instance needs nothing. `responseMode: 'json'`: no tool sends
// a message before its answer, so no stream is needed.
//
// The factory reads the caller that `mcpAuth` (lib/mcpAuth.ts) put on
// `req.auth`; `toNodeHandler` passes it on as `authInfo`. A request without
// one cannot get here through `index.ts`; if it does, the factory throws and
// the SDK answers an error, so no tool runs without a checked caller.
//
// Errors are logged by name and code only.

export function createMcpWebHandler(deps: McpServerDeps = {}) {
  return createMcpHandler(
    ({ authInfo }) => {
      const auth = mcpAuthOf({ auth: authInfo })
      if (!auth) throw new Error('mcp: no checked caller')
      return buildMcpServer(auth, deps)
    },
    {
      responseMode: 'json',
      onerror: (err) => console.error(`mcp handler error: ${errorCode(err)}`),
    },
  )
}

/** The Node `(req, res, body)` form, for Express. */
export function createMcpNodeHandler(deps: McpServerDeps = {}) {
  return toNodeHandler(createMcpWebHandler(deps), {
    onerror: (err) => console.error(`mcp node handler error: ${errorCode(err)}`),
  })
}
