import { describe, expect, it } from 'vitest'
import { SOCKET_TIMEOUT_SECONDS, withConnectionTimeouts } from './prismaUrl.js'

// Every URL here is MADE UP (`*.invalid` hosts, `u:p` credentials).
// Bug doc: docs/global/bugs/2026-12-29-bug-server-db-drop-recovery.md

const POOLED = 'postgresql://u:p@db-pooler.example.invalid/app?sslmode=require&channel_binding=require'

describe('withConnectionTimeouts', () => {
  it('adds socket_timeout, so a query on a silent connection fails instead of hanging', () => {
    const out = new URL(withConnectionTimeouts(POOLED))
    expect(out.searchParams.get('socket_timeout')).toBe(String(SOCKET_TIMEOUT_SECONDS))
  })

  it('keeps every other part of the URL', () => {
    const out = new URL(withConnectionTimeouts(POOLED))
    expect(out.username).toBe('u')
    expect(out.password).toBe('p')
    expect(out.host).toBe('db-pooler.example.invalid')
    expect(out.pathname).toBe('/app')
    expect(out.searchParams.get('sslmode')).toBe('require')
    expect(out.searchParams.get('channel_binding')).toBe('require')
  })

  it('keeps a socket_timeout the URL already sets (the owner can change it by env var)', () => {
    const out = new URL(withConnectionTimeouts(`${POOLED}&socket_timeout=90`))
    expect(out.searchParams.getAll('socket_timeout')).toEqual(['90'])
  })

  it('works on a URL with no query string and on the postgres: scheme', () => {
    const out = new URL(withConnectionTimeouts('postgres://u:p@localhost:5432/p1i_e2e'))
    expect(out.searchParams.get('socket_timeout')).toBe(String(SOCKET_TIMEOUT_SECONDS))
  })

  it('returns a string that is not a postgres URL unchanged', () => {
    expect(withConnectionTimeouts('')).toBe('')
    expect(withConnectionTimeouts('not a url')).toBe('not a url')
    expect(withConnectionTimeouts('file:./dev.db')).toBe('file:./dev.db')
  })

  it('waits longer than the longest interactive transaction, so no good query is cut off', async () => {
    const { LONG_TRANSACTION } = await import('./transactionLimits.js')
    expect(SOCKET_TIMEOUT_SECONDS * 1000).toBeGreaterThan(LONG_TRANSACTION.timeout)
  })
})
