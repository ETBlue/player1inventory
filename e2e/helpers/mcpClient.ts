import type { APIRequestContext, APIResponse } from '@playwright/test'
import { CLOUD_SERVER_URL } from '../constants'

// A tiny MCP client for the cloud E2E specs (MCP plan PR 2b, task 2b.8). It
// POSTs one JSON-RPC message to `/mcp` with a personal access token, the way
// any MCP client does over Streamable HTTP.
//
// The answer is JSON or an SSE stream. Every client today sends a 2025-era
// protocol version, and the SDK serves those through its stateless fallback,
// which answers as SSE (`event: message` + `data: {...}`). So the helper reads
// both shapes.

export const MCP_URL = `${CLOUD_SERVER_URL}/mcp`

/** The protocol version real clients send today. */
export const MCP_PROTOCOL_VERSION = '2025-06-18'

let nextId = 1

export type RpcAnswer = {
  status: number
  /** The JSON-RPC message, or `undefined` for an empty body. */
  body: { result?: Record<string, unknown>; error?: unknown } & Record<
    string,
    unknown
  >
  response: APIResponse
}

/** One JSON-RPC call. `token` undefined sends no `Authorization` header. */
export async function mcpCall(
  request: APIRequestContext,
  token: string | undefined,
  method: string,
  params: Record<string, unknown> = {},
): Promise<RpcAnswer> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  }
  if (token !== undefined) headers.Authorization = `Bearer ${token}`
  const response = await request.post(MCP_URL, {
    headers,
    data: { jsonrpc: '2.0', id: nextId++, method, params },
  })
  const text = await response.text()
  let body: RpcAnswer['body'] = {}
  if (text) {
    const type = response.headers()['content-type'] ?? ''
    if (type.includes('text/event-stream')) {
      const data = text
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice('data:'.length).trim())
      body = JSON.parse(data[data.length - 1] ?? '{}')
    } else {
      body = JSON.parse(text)
    }
  }
  return { status: response.status(), body, response }
}

/** `tools/call`, answering the tool's `structuredContent` (or throwing its error text). */
export async function callTool<T = Record<string, unknown>>(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { status, body } = await mcpCall(request, token, 'tools/call', {
    name,
    arguments: args,
  })
  if (status !== 200) throw new Error(`mcp ${name}: HTTP ${status}`)
  const result = body.result as
    | {
        isError?: boolean
        content?: { text?: string }[]
        structuredContent?: T
      }
    | undefined
  if (!result) throw new Error(`mcp ${name}: ${JSON.stringify(body)}`)
  if (result.isError)
    throw new Error(`mcp ${name} tool error: ${result.content?.[0]?.text}`)
  return result.structuredContent as T
}
