// src/lib/sessionStorage.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { entriesFromUrls, type NavigationEntry } from './navigationHistory'
import { loadNavigationHistory, saveNavigationHistory } from './sessionStorage'

describe('Navigation History', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    sessionStorage.clear()
  })

  it('loads empty array when no history exists', () => {
    const history = loadNavigationHistory()
    expect(history).toEqual([])
  })

  it('saves and loads navigation history', () => {
    const history = entriesFromUrls(['/', '/items/123', '/items/123/tags'])

    saveNavigationHistory(history)
    const loaded = loadNavigationHistory()

    expect(loaded).toEqual(history)
  })

  it('overwrites previous history on save', () => {
    saveNavigationHistory(entriesFromUrls(['/', '/items/123']))
    saveNavigationHistory(entriesFromUrls(['/settings']))

    const loaded = loadNavigationHistory()

    expect(loaded).toEqual(entriesFromUrls(['/settings']))
  })

  it('returns empty array when stored data is invalid JSON', () => {
    sessionStorage.setItem('app-navigation-history', 'invalid json')
    const history = loadNavigationHistory()
    expect(history).toEqual([])
  })

  it('returns empty array when stored data is not an array', () => {
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify({ foo: 'bar' }),
    )
    const history = loadNavigationHistory()
    expect(history).toEqual([])
  })

  it('reads an old list of plain URLs as entries with no index and no key', () => {
    // Given a list stored before the history kept index and key
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/?q=milk', '/items/123']),
    )

    // When it is read
    const history = loadNavigationHistory()

    // Then each URL is an entry with no index and no key
    expect(history).toEqual([
      { url: '/?q=milk', index: null, key: null },
      { url: '/items/123', index: null, key: null },
    ])
  })

  it('saves and loads entries with their index and key', () => {
    const history: NavigationEntry[] = [
      { url: '/', index: 0, key: 'a1' },
      { url: '/items/123/tags', index: 1, key: 'b2' },
    ]

    saveNavigationHistory(history)

    // Stored as objects, not as strings
    expect(
      JSON.parse(sessionStorage.getItem('app-navigation-history') ?? ''),
    ).toEqual(history)
    expect(loadNavigationHistory()).toEqual(history)
  })

  it('reads a list that mixes old strings and entries', () => {
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/', { url: '/items/123', index: 3, key: 'k3' }]),
    )

    const history = loadNavigationHistory()

    expect(history).toEqual([
      { url: '/', index: null, key: null },
      { url: '/items/123', index: 3, key: 'k3' },
    ])
  })

  it('returns empty array when an item is neither a string nor an entry', () => {
    for (const bad of [
      123,
      null,
      { url: '/items' },
      { url: '/items', index: '1', key: null },
      { url: '/items', index: 1, key: 2 },
      { url: 5, index: 1, key: 'k' },
    ]) {
      sessionStorage.setItem(
        'app-navigation-history',
        JSON.stringify(['/', bad, { url: '/items', index: 1, key: 'k' }]),
      )
      expect(loadNavigationHistory()).toEqual([])
    }
  })
})
