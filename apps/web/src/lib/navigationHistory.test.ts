import { describe, expect, it } from 'vitest'
import {
  MAX_HISTORY_SIZE,
  type NavigationEntry,
  recordVisit,
} from './navigationHistory'

/** A short way to write one entry. */
function e(url: string, index: number | null, key: string | null) {
  return { url, index, key }
}

const notFirst = { firstInDocument: false }
const first = { firstInDocument: true }

describe('recordVisit', () => {
  it('R1: the same key again only updates the url (a re-render or a reload)', () => {
    // Given a history whose last entry has key k1
    const history = [e('/', 0, 'a'), e('/items/i1', 1, 'k1')]

    // When the same key is visited again, with a new search string
    const result = recordVisit(history, e('/items/i1?tab=x', 1, 'k1'), notFirst)

    // Then only the last entry's url changes, nothing is added
    expect(result).toEqual([e('/', 0, 'a'), e('/items/i1?tab=x', 1, 'k1')])
  })

  it('R1: a reload (first in document) with the same key adds nothing', () => {
    // Given a history whose last entry has key k1
    const history = [e('/', 0, 'a'), e('/items/i1', 1, 'k1')]

    // When the page reloads: a new document, but the browser keeps the key
    const result = recordVisit(history, e('/items/i1', 1, 'k1'), first)

    // Then the history is unchanged
    expect(result).toEqual(history)
  })

  it("R2: a key the list holds further back cuts the list after that entry (the browser's Back)", () => {
    // Given four entries
    const history = [
      e('/', 0, 'a'),
      e('/items/i1', 1, 'b'),
      e('/settings/household/tags', 2, 'c'),
      e('/settings/household/tags/t1', 3, 'd'),
    ]

    // When the browser goes Back two steps, to key b
    const result = recordVisit(history, e('/items/i1', 1, 'b'), notFirst)

    // Then the list ends at that entry
    expect(result).toEqual([e('/', 0, 'a'), e('/items/i1', 1, 'b')])
  })

  it("R2: the browser's Back from the Tags list to Milk leaves [Pantry, Milk]", () => {
    // Given Pantry, then Milk, then the Tags list
    const history = [
      e('/', 0, 'a'),
      e('/items/milk/tags', 1, 'k1'),
      e('/settings/household/tags', 2, 'k2'),
    ]

    // When the browser goes Back to Milk
    const result = recordVisit(
      history,
      e('/items/milk/tags', 1, 'k1'),
      notFirst,
    )

    // Then the Tags list is gone, so it cannot be found again (no loop)
    expect(result).toEqual([e('/', 0, 'a'), e('/items/milk/tags', 1, 'k1')])
  })

  it("R2: the browser's Back into an earlier document finds the entry by its key", () => {
    // Given Milk from a first document, then the Tags list opened by a new
    // document (page.goto), so its index restarted at 0
    const history = [
      e('/', 0, 'a'),
      e('/items/milk/tags', 1, 'k1'),
      e('/settings/household/tags', 0, 'k2'),
    ]

    // When the browser goes Back to Milk, which loads a document again
    const result = recordVisit(history, e('/items/milk/tags', 1, 'k1'), first)

    // Then the key finds Milk and the list is cut after it. The index alone
    // cannot do this: 1 is not smaller than the last index, 0.
    expect(result).toEqual([e('/', 0, 'a'), e('/items/milk/tags', 1, 'k1')])
  })

  it('R2: the entry it cuts to takes the url of the visit', () => {
    // Given an older entry with key b
    const history = [e('/?q=milk', 0, 'b'), e('/items/i1', 1, 'c')]

    // When the browser lands on key b with another search string
    const result = recordVisit(history, e('/?q=egg', 0, 'b'), notFirst)

    // Then that entry carries the new url
    expect(result).toEqual([e('/?q=egg', 0, 'b')])
  })

  it('R3: the first location of a new document is appended even with index 0', () => {
    // Given a history from an earlier document (the E2E page.goto case)
    const history = [e('/', 0, 'a'), e('/items/i1', 1, 'b')]

    // When a new document starts, with its index back at 0 and a new key
    const result = recordVisit(
      history,
      e('/settings/household/tags', 0, 'c'),
      first,
    )

    // Then the visit is appended; the index 0 says nothing here
    expect(result).toEqual([
      e('/', 0, 'a'),
      e('/items/i1', 1, 'b'),
      e('/settings/household/tags', 0, 'c'),
    ])
  })

  it('R4: the same index replaces the last entry (a replace)', () => {
    // Given the desktop settings menu at index 3
    const history = [e('/cooking', 2, 'a'), e('/settings', 3, 'b')]

    // When <Navigate replace> moves to /settings/household (same index, new key)
    const result = recordVisit(
      history,
      e('/settings/household', 3, 'c'),
      notFirst,
    )

    // Then the last entry is replaced, not kept beside the new one
    expect(result).toEqual([
      e('/cooking', 2, 'a'),
      e('/settings/household', 3, 'c'),
    ])
  })

  it('R5: a smaller index with an unknown key keeps the older entries and appends the visit', () => {
    // Given a list an in-app Back cut: the Tags list (index 2, key c) is gone,
    // and Milk was pushed again at index 3
    const history = [e('/', 0, 'a'), e('/items/milk', 3, 'e')]

    // When the browser goes Back to the Tags list (index 2, key c)
    const result = recordVisit(
      history,
      e('/settings/household/tags', 2, 'c'),
      notFirst,
    )

    // Then the entries with index <= 2 stay, and the visit is appended
    expect(result).toEqual([
      e('/', 0, 'a'),
      e('/settings/household/tags', 2, 'c'),
    ])
  })

  it('R5: a smaller index whose entry has another key takes the visit in its place', () => {
    // Given an entry at index 1 with another key (from another document)
    const history = [
      e('/', 0, 'a'),
      e('/cooking', 1, 'x'),
      e('/items/i1', 4, 'y'),
    ]

    // When the browser lands on index 1 with a key the list does not hold
    const result = recordVisit(history, e('/shopping', 1, 'z'), notFirst)

    // Then that entry is set to the visit, and the newer ones are cut
    expect(result).toEqual([e('/', 0, 'a'), e('/shopping', 1, 'z')])
  })

  it('R5: a smaller index with no older entry leaves only the visit', () => {
    // Given entries with index 2 and higher only
    const history = [e('/cooking', 2, 'a'), e('/items/i1', 3, 'b')]

    // When the browser lands on index 1 with an unknown key
    const result = recordVisit(history, e('/', 1, 'z'), notFirst)

    // Then the list holds only the visit
    expect(result).toEqual([e('/', 1, 'z')])
  })

  it('R6: the same pathname with a new index updates the last entry in place', () => {
    // Given the pantry at index 1
    const history = [e('/cooking', 0, 'a'), e('/', 1, 'b')]

    // When a push changes only the search string
    const result = recordVisit(history, e('/?q=milk', 2, 'c'), notFirst)

    // Then the last entry takes the new url, index and key
    expect(result).toEqual([e('/cooking', 0, 'a'), e('/?q=milk', 2, 'c')])
  })

  it('R6: the push of an in-app Back does not add the page again', () => {
    // Given the list an in-app Back cut to [Pantry, Milk]
    const history = [e('/', 0, 'a'), e('/items/milk', 1, 'b')]

    // When the Back pushes Milk's URL (a new index and a new key)
    const result = recordVisit(history, e('/items/milk', 5, 'n'), notFirst)

    // Then Milk is updated in place
    expect(result).toEqual([e('/', 0, 'a'), e('/items/milk', 5, 'n')])
  })

  it('R7: a new page is appended, and the list keeps the newest 50', () => {
    // Given a full list of 50 entries
    const history: NavigationEntry[] = Array.from(
      { length: MAX_HISTORY_SIZE },
      (_, i) => e(`/items/i${i}`, i, `k${i}`),
    )

    // When the user opens a new page
    const result = recordVisit(history, e('/cooking', 50, 'new'), notFirst)

    // Then it is appended, and the oldest entry is dropped
    expect(result).toHaveLength(MAX_HISTORY_SIZE)
    expect(result[0]).toEqual(e('/items/i1', 1, 'k1'))
    expect(result[result.length - 1]).toEqual(e('/cooking', 50, 'new'))
  })

  it('R3: a first visit to a full list also keeps the newest 50', () => {
    // Given a full list of 50 entries
    const history: NavigationEntry[] = Array.from(
      { length: MAX_HISTORY_SIZE },
      (_, i) => e(`/items/i${i}`, i, `k${i}`),
    )

    // When a new document starts
    const result = recordVisit(history, e('/cooking', 0, 'new'), first)

    // Then the oldest entry is dropped
    expect(result).toHaveLength(MAX_HISTORY_SIZE)
    expect(result[0]).toEqual(e('/items/i1', 1, 'k1'))
  })

  it('R6 runs before R5: an in-app Back to a page from an older document keeps its opener', () => {
    // Given Pantry, Milk and the Tags list from a first document. A new
    // document opened a tag (index 0), and an in-app Back cut the list back
    // to the Tags list (index 2 of the first document)
    const history = [
      e('/', 0, 'a'),
      e('/items/milk/tags', 1, 'b'),
      e('/settings/household/tags', 2, 'c'),
    ]

    // When the in-app Back pushes the Tags URL in the new document (index 1)
    const result = recordVisit(
      history,
      e('/settings/household/tags', 1, 'e'),
      notFirst,
    )

    // Then the Tags entry is updated in place, and Milk is still its opener
    expect(result).toEqual([
      e('/', 0, 'a'),
      e('/items/milk/tags', 1, 'b'),
      e('/settings/household/tags', 1, 'e'),
    ])
  })

  it('R5 keeps old entries with no index, because they are older than every entry with one', () => {
    // Given an old entry with no index, then Milk at index 3
    const history = [e('/', null, null), e('/items/milk', 3, 'e')]

    // When the browser goes Back to index 2, with a key the list does not hold
    const result = recordVisit(
      history,
      e('/settings/household/tags', 2, 'c'),
      notFirst,
    )

    // Then the old entry stays, and the visit comes after it
    expect(result).toEqual([
      e('/', null, null),
      e('/settings/household/tags', 2, 'c'),
    ])
  })

  it('R5 keeps old entries with no index also for a visit at index 0', () => {
    // Given an old entry with no index, then Milk at index 3
    const history = [e('/', null, null), e('/items/milk', 3, 'e')]

    // When the browser goes Back to index 0, with a key the list does not hold
    const result = recordVisit(history, e('/cooking', 0, 'c'), notFirst)

    // Then the old entry still stays. (JavaScript reads `null < 0` as false,
    // so this needs its own check for a `null` index.)
    expect(result).toEqual([e('/', null, null), e('/cooking', 0, 'c')])
  })

  it('a last entry with no index never triggers R4 or R5: the visit is appended', () => {
    // A negative control: removing the `last.index !== null` check leaves
    // this green, because JavaScript gives the same answer (see the comment
    // in recordVisit). It pins the behaviour, not that check.
    // Given an old list read from plain strings: no index, no key
    const history = [e('/', null, null), e('/items/i1', null, null)]

    // When a visit with index 0 arrives (not the first of the document)
    const result = recordVisit(
      history,
      e('/settings/household/tags', 0, 'c'),
      notFirst,
    )

    // Then nothing is replaced or cut: the visit is appended (R7)
    expect(result).toEqual([
      e('/', null, null),
      e('/items/i1', null, null),
      e('/settings/household/tags', 0, 'c'),
    ])
  })

  it('a visit with no key and no index never matches an old entry, and does not cut the list', () => {
    // Given an old entry with no key, and a newer one
    const history = [e('/', null, null), e('/items/i1', 1, 'b')]

    // When a visit with no key arrives
    const result = recordVisit(history, e('/cooking', null, null), notFirst)

    // Then the old entry is not taken as R2's match: the visit is appended
    expect(result).toEqual([
      e('/', null, null),
      e('/items/i1', 1, 'b'),
      e('/cooking', null, null),
    ])
  })

  it('a missing index or key in the visit is stored as null', () => {
    // Given a visit built from router state where the fields are missing
    const visit = { url: '/cooking' } as unknown as NavigationEntry

    // When it is recorded
    const result = recordVisit([e('/', 0, 'a')], visit, notFirst)

    // Then the stored entry has null fields, so JSON keeps them and the
    // loader accepts the list again
    expect(result[1]).toEqual({ url: '/cooking', index: null, key: null })
    expect(JSON.parse(JSON.stringify(result))[1]).toHaveProperty('key', null)
  })

  it('does not change the list it is given', () => {
    // Given a history
    const history = [e('/', 0, 'a'), e('/items/i1', 1, 'b')]
    const copy = structuredClone(history)

    // When visits that update in place and cut are recorded
    recordVisit(history, e('/items/i1?x=1', 1, 'b'), notFirst)
    recordVisit(history, e('/', 0, 'a'), notFirst)

    // Then the input is unchanged
    expect(history).toEqual(copy)
  })
})
