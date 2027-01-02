import { beforeEach, describe, expect, it } from 'vitest'
import {
  readSubLocationView,
  SUB_LOCATION_VIEW_KEY,
  writeSubLocationView,
} from './subLocationView'

beforeEach(() => localStorage.clear())

describe('subLocationView (local store)', () => {
  it('gives the default (sub-locations included) with nothing stored', () => {
    expect(readSubLocationView('home')).toEqual({ includeSubLocations: true })
  })

  it('reads a saved choice', () => {
    writeSubLocationView('home', { includeSubLocations: false })
    expect(readSubLocationView('home')).toEqual({ includeSubLocations: false })
  })

  it('ignores the old warnings switch stored before 2027-01-02', () => {
    // Given a value saved by an older version, with the warnings switch off
    localStorage.setItem(
      SUB_LOCATION_VIEW_KEY,
      JSON.stringify({
        home: { includeSubLocations: true, includeSubLocationWarnings: false },
        bag: { includeSubLocationWarnings: false },
      }),
    )
    // Then the read gives only the include choice
    expect(readSubLocationView('home')).toEqual({ includeSubLocations: true })
    expect(readSubLocationView('bag')).toEqual({ includeSubLocations: true })
    // And the next write drops the old key
    writeSubLocationView('home', { includeSubLocations: false })
    const stored = JSON.parse(localStorage.getItem(SUB_LOCATION_VIEW_KEY) ?? '')
    expect(stored.home).toEqual({ includeSubLocations: false })
  })

  it('ignores a broken stored entry', () => {
    localStorage.setItem(SUB_LOCATION_VIEW_KEY, JSON.stringify({ home: 7 }))
    expect(readSubLocationView('home')).toEqual({ includeSubLocations: true })
  })
})
