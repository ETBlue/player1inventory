import { describe, expect, it } from 'vitest'
import en from './en.json'
import tw from './tw.json'

/**
 * Recursively collect all leaf key paths from a nested object.
 * E.g. { a: { b: 'x' } } → ['a.b']
 */
/** Every leaf `[key path, value]` pair of a locale file. */
function collectEntries(
  obj: Record<string, unknown>,
  prefix = '',
): Array<[string, unknown]> {
  const entries: Array<[string, unknown]> = []
  for (const key of Object.keys(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    const value = obj[key]
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      entries.push(...collectEntries(value as Record<string, unknown>, fullKey))
    } else {
      entries.push([fullKey, value])
    }
  }
  return entries
}

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = []
  for (const key of Object.keys(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    const value = obj[key]
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      keys.push(...collectKeys(value as Record<string, unknown>, fullKey))
    } else {
      keys.push(fullKey)
    }
  }
  return keys
}

describe('locale files', () => {
  it('en.json and tw.json have the same translation keys', () => {
    // Given both locale files
    const enKeys = collectKeys(en as Record<string, unknown>).sort()
    const twKeys = collectKeys(tw as Record<string, unknown>).sort()

    // When comparing their key sets
    // A missing `_one` key in a locale causes i18next to fall back to another
    // language for count 1 (it does NOT fall back to that locale's own
    // `_other`) — so both plural forms must be present in every locale.
    const missingInTw = enKeys.filter((k) => !twKeys.includes(k))
    const missingInEn = twKeys.filter((k) => !enKeys.includes(k))

    // Then they are identical
    expect(missingInTw, 'Keys in en.json missing from tw.json').toEqual([])
    expect(missingInEn, 'Keys in tw.json missing from en.json').toEqual([])
  })

  it('tw.json says vendor as 供應商 only, never 廠商 or 商家', () => {
    // Given the TW locale file
    // When looking for the two old words for "vendor"
    // (owner decision 2026-12-03: vendor is 供應商 in TW)
    const oldWords = ['廠商', '商家']
    const withOldWord = collectEntries(tw as Record<string, unknown>)
      .filter(
        ([, value]) =>
          typeof value === 'string' &&
          oldWords.some((word) => value.includes(word)),
      )
      .map(([key, value]) => `${key}: ${String(value)}`)

    // Then no text uses them
    expect(withOldWord, 'TW texts that say 廠商 or 商家').toEqual([])
  })

  it('tw.json says template as 模版 only, never 範本 or 範例', () => {
    // Given the TW locale file
    // When looking for the two old words for "template"
    // (owner decision 2026-12-14, review of PR #641: template is 模版)
    const oldWords = ['範本', '範例']
    const withOldWord = collectEntries(tw as Record<string, unknown>)
      .filter(
        ([, value]) =>
          typeof value === 'string' &&
          oldWords.some((word) => value.includes(word)),
      )
      .map(([key, value]) => `${key}: ${String(value)}`)

    // Then no text uses them
    expect(withOldWord, 'TW texts that say 範本 or 範例').toEqual([])
  })

  it('tw.json says approve as 採用 and reject as 駁回 in the name texts', () => {
    // Given the TW texts of the name suggestion features
    // (owner decision 2026-12-14, second review of PR #641)
    const nameKeys = ['missingNames.', 'common.nameProposals.']
    const oldWords = ['核准', '拒絕']
    const withOldWord = collectEntries(tw as Record<string, unknown>)
      .filter(
        ([key, value]) =>
          nameKeys.some((prefix) => key.startsWith(prefix)) &&
          typeof value === 'string' &&
          oldWords.some((word) => value.includes(word)),
      )
      .map(([key, value]) => `${key}: ${String(value)}`)

    // Then none of them says 核准 or 拒絕
    expect(withOldWord, 'name texts that say 核准 or 拒絕').toEqual([])
  })

  it('tw.json says template item as 來自模版的品項, never 模版品項', () => {
    // Given the TW locale file
    // (owner decision 2026-12-14, third review of PR #641: a template item is
    // 來自模版的品項 and a template vendor is 來自模版的供應商)
    const oldWords = ['模版品項', '模版供應商']
    const withOldWord = collectEntries(tw as Record<string, unknown>)
      .filter(
        ([, value]) =>
          typeof value === 'string' &&
          oldWords.some((word) => value.includes(word)),
      )
      .map(([key, value]) => `${key}: ${String(value)}`)

    // Then no text uses them
    expect(withOldWord, 'TW texts that say 模版品項 or 模版供應商').toEqual([])
  })

  it('tw.json says decline as 婉拒 in the ownership offer texts', () => {
    // Given the TW texts about an ownership offer
    // (owner decision 2026-12-14, third review of PR #641: declining an offer
    // is 婉拒, not 拒絕)
    const withOldWord = collectEntries(tw as Record<string, unknown>)
      .filter(
        ([key, value]) =>
          (key.startsWith('ownership.') || key.includes('.ownership')) &&
          typeof value === 'string' &&
          value.includes('拒絕'),
      )
      .map(([key, value]) => `${key}: ${String(value)}`)

    // Then none of them says 拒絕
    expect(withOldWord, 'ownership texts that say 拒絕').toEqual([])
  })

  it('tw.json failure messages say 「X失敗」, never start with 無法', () => {
    // Given the TW texts whose key names an error or a failure
    // (owner decision 2026-12-14, third review of PR #641: every failed
    // action says 「X失敗」. 無法 later in a text, for a result such as
    // 所以無法儲存, stays)
    const startsWithCannot = collectEntries(tw as Record<string, unknown>)
      .filter(
        ([key, value]) =>
          /error|fail/i.test(key) &&
          typeof value === 'string' &&
          value.startsWith('無法'),
      )
      .map(([key, value]) => `${key}: ${String(value)}`)

    // Then none of them starts with 無法
    expect(startsWithCannot, 'failure texts that start with 無法').toEqual([])
  })

  it('no text says "here" or "this location": it names the location', () => {
    // Given both locale files
    // When looking for "here" and "this location" (EN) and their TW words
    // (owner rules 2026-12-09; design guide *Voice & Tone › Copy Guidelines*:
    // "Be specific: name the location; never 'here' or 'this location'.")
    const hereWords: Array<[Record<string, unknown>, RegExp]> = [
      [en as Record<string, unknown>, /\bhere\b|\bthis location\b/i],
      [
        tw as Record<string, unknown>,
        /這裡|此處|這邊|這個地點|此據點|這個據點/,
      ],
    ]
    const withHere = hereWords.flatMap(([file, pattern]) =>
      collectEntries(file)
        .filter(([, value]) => typeof value === 'string' && pattern.test(value))
        .map(([key, value]) => `${key}: ${String(value)}`),
    )

    // Then no text uses them. A "here" that does not mean a location (for
    // example "click here") would need its own exception, with a reason
    expect(withHere, 'texts that say "here" or "this location"').toEqual([])
  })
})
