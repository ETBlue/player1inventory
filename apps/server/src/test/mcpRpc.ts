// Test helpers for the MCP endpoint (MCP plan PR 2b): one JSON-RPC call
// through the SDK handler's web-standard `fetch`, in process.

import type { McpAuth } from '../lib/mcpAuth.js'

/** The `authInfo` `toNodeHandler` passes for a request `mcpAuth` accepted. */
export function authInfoOf(auth: McpAuth) {
  return { token: auth.tokenId, clientId: auth.tokenId, scopes: [], extra: { mcp: auth } }
}

/** A JSON-RPC POST to `/mcp`, with the headers a real client sends. */
export function rpcRequest(id: number, method: string, params: Record<string, unknown> = {}): Request {
  return new Request('http://localhost/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
}

/**
 * The JSON-RPC answer of a response. A 2025-era request (the protocol
 * version every client sends today) is served by the SDK's stateless
 * fallback, which answers as an SSE stream even with `responseMode: 'json'`
 * (that option shapes only 2026-07-28 traffic). So read `data:` lines too.
 */
export async function rpcBody(response: Response) {
  const text = await response.text()
  if (!text) return undefined
  if (!(response.headers.get('content-type') ?? '').includes('text/event-stream')) return JSON.parse(text)
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim())
  return JSON.parse(data[data.length - 1] ?? 'null')
}
