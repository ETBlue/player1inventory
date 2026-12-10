import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { CLIENT_API_LEVEL_HEADER } from '@p1i/types'
import cors from 'cors'
import express from 'express'
import { afterEach, describe, expect, it } from 'vitest'
import { corsOptions } from './cors.js'

// A real CORS preflight against the real `cors()` options of `index.ts`
// (client version check, design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D7).
//
// Why it matters: a browser sends a preflight before every `/graphql` POST
// with a custom header. If the server answered with a fixed header list that
// lacks one of the web's headers, the browser would block EVERY request of
// that web. A web that sends a NEW header must then never reach an old
// server. Today the options copy the requested headers, so any deploy order
// works. This test fails when someone adds a fixed list without the web's
// headers.

const ORIGIN = 'https://app.example.test'

/** Every custom header the web sends to `/graphql` (`apps/web/src/apollo/client.ts`). */
const WEB_HEADERS = [
  'content-type',
  'authorization',
  'x-app-language',
  'x-client-id',
  'x-household-id',
  CLIENT_API_LEVEL_HEADER,
]

let server: Server | undefined

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  server = undefined
})

async function start(): Promise<string> {
  const app = express()
  app.use(cors(corsOptions(ORIGIN)))
  app.post('/graphql', (_req, res) => {
    res.json({ data: {} })
  })
  server = createServer(app)
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}/graphql`
}

describe('the CORS preflight of /graphql', () => {
  it('allows every header the web sends, the client level header included', async () => {
    const url = await start()

    const answer = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        Origin: ORIGIN,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': WEB_HEADERS.join(','),
      },
    })

    expect(answer.status).toBeLessThan(300)
    expect(answer.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    const allowed = (answer.headers.get('access-control-allow-headers') ?? '')
      .toLowerCase()
      .split(',')
      .map((h) => h.trim())
    for (const header of WEB_HEADERS) expect(allowed).toContain(header)
  })
})
