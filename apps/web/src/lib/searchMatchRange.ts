import { searchText } from '@p1i/types'

// A base character and the combining marks after it. NFKC can join such a
// group into one character (e + ◌́ is é), so the group is folded as a whole.
const GROUP = /\P{M}\p{M}*|\p{M}+/gu

/**
 * The part of `text` that a search for `query` matches, as `[start, end)`
 * offsets into the ORIGINAL `text`, or `null` for no match or a blank query.
 *
 * It compares the same way as the search (`searchText`: NFKC, trim, lower
 * case; design guide *Patterns › Search*), so a full-width query marks the
 * half-width name and the other way round. NFKC can change the length of a
 * text (㍿ becomes 株式会社, e + ◌́ becomes é), so the text is folded one
 * group at a time and each folded offset is mapped back to its group. A
 * match that starts or ends inside a group marks the whole group.
 */
export function searchMatchRange(
  text: string,
  query: string,
): [number, number] | null {
  const q = searchText(query)
  if (q === '') return null

  let folded = ''
  // For each code unit of `folded`: the start and end of its group in `text`
  const groupStart: number[] = []
  const groupEnd: number[] = []
  for (const match of text.matchAll(GROUP)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    const part = match[0].normalize('NFKC').toLowerCase()
    folded += part
    for (let i = 0; i < part.length; i++) {
      groupStart.push(start)
      groupEnd.push(end)
    }
  }

  const index = folded.indexOf(q)
  if (index === -1) return null
  const first = groupStart[index]
  const last = groupEnd[index + q.length - 1]
  if (first === undefined || last === undefined) return null
  return [first, last]
}
