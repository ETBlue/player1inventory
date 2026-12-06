import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  ACCESS_TOKEN_LENGTH,
  ACCESS_TOKEN_PREFIX,
  expiresAtFor,
  hashToken,
  lastFourOf,
  looksLikeToken,
  newPlainToken,
} from './accessTokens.js'

// The pure parts of the personal access tokens (MCP plan PR 2a, task 2a.2;
// design docs/global/mcp/2026-12-06-mcp-shopping-design.md, sections 9.1 and
// 9.4 step 1).

describe('newPlainToken', () => {
  it('is p1i_pat_ and 43 characters of the base64url alphabet: 51 in all', () => {
    const token = newPlainToken()
    expect(ACCESS_TOKEN_PREFIX).toBe('p1i_pat_')
    expect(token.startsWith('p1i_pat_')).toBe(true)
    expect(token).toHaveLength(51)
    expect(ACCESS_TOKEN_LENGTH).toBe(51)
    expect(token.slice(8)).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it('two calls give two different tokens', () => {
    expect(newPlainToken()).not.toBe(newPlainToken())
  })
})

describe('hashToken', () => {
  it('is the hex SHA-256 of the whole token', () => {
    // The SHA-256 of "abc", from FIPS 180-2, appendix B.1.
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('hashes the prefix too, not only the random part', () => {
    const token = newPlainToken()
    expect(hashToken(token)).toBe(createHash('sha256').update(token).digest('hex'))
    expect(hashToken(token)).not.toBe(hashToken(token.slice(8)))
  })

  it('never returns the token itself', () => {
    const token = newPlainToken()
    expect(hashToken(token)).not.toContain(token.slice(8))
  })
})

describe('lastFourOf', () => {
  it('is the last four characters', () => {
    expect(lastFourOf('p1i_pat_xxxxAbCd')).toBe('AbCd')
  })
})

describe('expiresAtFor', () => {
  const NOW = new Date('2026-12-06T10:20:30.000Z')

  it('DAYS_30 is 30 days of 24 hours later', () => {
    expect(expiresAtFor('DAYS_30', NOW)?.toISOString()).toBe('2027-01-05T10:20:30.000Z')
  })

  it('DAYS_90 is 90 days of 24 hours later', () => {
    expect(expiresAtFor('DAYS_90', NOW)?.toISOString()).toBe('2027-03-06T10:20:30.000Z')
  })

  it('YEAR_1 is the same date a year later', () => {
    expect(expiresAtFor('YEAR_1', NOW)?.toISOString()).toBe('2027-12-06T10:20:30.000Z')
  })

  it('NEVER is null', () => {
    expect(expiresAtFor('NEVER', NOW)).toBeNull()
  })

  it('does not change the date it is given', () => {
    const now = new Date(NOW)
    expiresAtFor('YEAR_1', now)
    expect(now.toISOString()).toBe(NOW.toISOString())
  })
})

describe('looksLikeToken (design 9.4, step 1)', () => {
  const token = 'p1i_pat_' + 'A'.repeat(43)

  it('accepts "Bearer " and a token of the right shape', () => {
    expect(looksLikeToken(`Bearer ${token}`)).toBe(true)
    expect(looksLikeToken(`Bearer ${newPlainToken()}`)).toBe(true)
  })

  it('refuses a missing header', () => {
    expect(looksLikeToken(undefined)).toBe(false)
    expect(looksLikeToken('')).toBe(false)
  })

  it('refuses Bearer abc', () => {
    expect(looksLikeToken('Bearer abc')).toBe(false)
  })

  it('refuses a JWT (a Clerk session token)', () => {
    // A JWT of the same length as a token, so only the prefix tells them apart.
    const jwt = 'eyJhbGciOi.eyJzdWIiOiJ1c2VyIn0.' + 'x'.repeat(51 - 31)
    expect(jwt).toHaveLength(51)
    expect(looksLikeToken(`Bearer ${jwt}`)).toBe(false)
  })

  it('refuses a token with the prefix missing', () => {
    expect(looksLikeToken(`Bearer ${'A'.repeat(51)}`)).toBe(false)
    expect(looksLikeToken(`Bearer ${'A'.repeat(43)}`)).toBe(false)
  })

  it('refuses a wrong length, one character more or less', () => {
    expect(looksLikeToken(`Bearer ${token}A`)).toBe(false)
    expect(looksLikeToken(`Bearer ${token.slice(0, -1)}`)).toBe(false)
  })

  it('refuses a character outside base64url, and another scheme', () => {
    expect(looksLikeToken(`Bearer ${token.slice(0, -1)}+`)).toBe(false)
    expect(looksLikeToken(`Basic ${token}`)).toBe(false)
    expect(looksLikeToken(token)).toBe(false)
  })
})
