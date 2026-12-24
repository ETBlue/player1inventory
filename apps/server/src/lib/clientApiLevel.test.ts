import { CLIENT_API_LEVEL, CLIENT_TOO_OLD } from '@p1i/types'
import { GraphQLError } from 'graphql'
import { describe, expect, it } from 'vitest'
import {
  clientApiLevelFrom,
  clientTooOldError,
  isClientTooOld,
  MIN_CLIENT_API_LEVEL,
  minClientApiLevel,
} from './clientApiLevel.js'
import { typeDefs } from '../schema/index.js'

// The client version check (design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D3 and D5).

describe('clientApiLevelFrom', () => {
  it.each([
    ['1', 1],
    ['0', 0],
    ['12', 12],
    [3, 3],
  ])('reads %j as %d', (value, level) => {
    expect(clientApiLevelFrom(value)).toBe(level)
  })

  it.each([
    ['no value', undefined],
    ['an empty string', ''],
    ['a word', 'new'],
    ['a negative number', '-1'],
    ['a fraction', '1.5'],
    ['a header sent twice', ['2', '2']],
    ['a number with a space', ' 1'],
    ['a huge number', '99999999999'],
    ['null', null],
  ])('counts %s as level 0', (_name, value) => {
    expect(clientApiLevelFrom(value)).toBe(0)
  })
})

describe('isClientTooOld', () => {
  it('refuses a level below the minimum', () => {
    expect(isClientTooOld(1, 2)).toBe(true)
  })

  it('accepts a level at the minimum', () => {
    expect(isClientTooOld(2, 2)).toBe(false)
  })

  it('accepts a level above the minimum', () => {
    expect(isClientTooOld(3, 2)).toBe(false)
  })
})

describe('MIN_CLIENT_API_LEVEL', () => {
  it('refuses nothing yet: a request with no level (0) passes', () => {
    // Raise it only in a LATER release than the one that ships the web that
    // sends the level (design D3).
    expect(MIN_CLIENT_API_LEVEL).toBe(0)
    expect(isClientTooOld(clientApiLevelFrom(undefined), MIN_CLIENT_API_LEVEL)).toBe(false)
  })

  it('is never above the level this web sends', () => {
    expect(MIN_CLIENT_API_LEVEL).toBeLessThanOrEqual(CLIENT_API_LEVEL)
  })
})

describe('CLIENT_API_LEVEL', () => {
  it('is at least 2: plan PR L3 removed Item.wikidataUrl from the schema', () => {
    // A web of level 1 may still select or send `wikidataUrl`. The level
    // must be above 1, so a later `MIN_CLIENT_API_LEVEL` of 2 can refuse
    // those bundles and not this one. Raise this number with each bump.
    expect(typeDefs.some((file) => /^\s*wikidataUrl\s*:/m.test(file))).toBe(false)
    expect(CLIENT_API_LEVEL).toBeGreaterThanOrEqual(2)
  })
})

describe('minClientApiLevel', () => {
  it('outside E2E mode it is the constant, whatever the env says', () => {
    expect(minClientApiLevel({ e2eTestMode: false, env: { E2E_MIN_CLIENT_API_LEVEL: '5' } })).toBe(
      MIN_CLIENT_API_LEVEL,
    )
  })

  it('in E2E mode E2E_MIN_CLIENT_API_LEVEL raises it', () => {
    expect(minClientApiLevel({ e2eTestMode: true, env: { E2E_MIN_CLIENT_API_LEVEL: '1' } })).toBe(1)
  })

  it('in E2E mode with no or a bad value it is the constant', () => {
    expect(minClientApiLevel({ e2eTestMode: true, env: {} })).toBe(MIN_CLIENT_API_LEVEL)
    expect(minClientApiLevel({ e2eTestMode: true, env: { E2E_MIN_CLIENT_API_LEVEL: 'x' } })).toBe(
      MIN_CLIENT_API_LEVEL,
    )
  })
})

describe('clientTooOldError', () => {
  it('is a GraphQLError with the code CLIENT_TOO_OLD and HTTP status 200', () => {
    const error = clientTooOldError()
    expect(error).toBeInstanceOf(GraphQLError)
    expect(error.extensions.code).toBe(CLIENT_TOO_OLD)
    expect(error.extensions.http).toEqual({ status: 200 })
  })
})
