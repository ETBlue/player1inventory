import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_REFERENCE,
  type ReferenceLink,
  SOURCE_LINK_URLS,
  sourceLinkInfo,
} from '@/types'

// Every URL the built-in nutrient and effect data links to: the links of the
// rows, the sources of the limits, and the links of retired rows
function builtInUrls(): Set<string> {
  const urls = new Set<string>()
  const add = (links: readonly ReferenceLink[] | undefined) => {
    for (const link of links ?? []) urls.add(link.url)
  }
  for (const n of BUILT_IN_REFERENCE.nutrients) {
    add(n.links)
    add(n.retired?.links)
    for (const limit of [n.limits.contains, n.limits.high]) {
      if (limit?.source) urls.add(limit.source)
    }
  }
  for (const e of BUILT_IN_REFERENCE.effects) {
    add(e.links)
    add(e.retired?.links)
  }
  for (const x of BUILT_IN_REFERENCE.nutrientEffects) {
    add(x.links)
    add(x.retired?.links)
  }
  return urls
}

describe('sourceLinkInfo', () => {
  it('every built-in source link says what it is about, in EN and TW, and where it comes from', () => {
    const missing: string[] = []
    for (const url of builtInUrls()) {
      const info = sourceLinkInfo(url)
      if (
        info === undefined ||
        info.title.en.trim() === '' ||
        info.title.tw.trim() === '' ||
        info.source.trim() === ''
      ) {
        missing.push(url)
      }
    }
    expect(missing).toEqual([])
  })

  it('every TW title is written in TW, not a copy of the EN title', () => {
    const copies = SOURCE_LINK_URLS.filter((url) => {
      const info = sourceLinkInfo(url)
      // A TW title has at least one Han character
      return info === undefined || !/\p{Script=Han}/u.test(info.title.tw)
    })
    expect(copies).toEqual([])
  })

  it('every entry is a URL the built-in data uses', () => {
    const used = builtInUrls()
    expect(SOURCE_LINK_URLS.filter((url) => !used.has(url))).toEqual([])
  })

  it('two built-in links never share a title', () => {
    const titles = SOURCE_LINK_URLS.map((url) => sourceLinkInfo(url)?.title.en)
    expect(new Set(titles).size).toBe(titles.length)
  })

  it('a URL that is not a built-in source has no entry', () => {
    expect(sourceLinkInfo('https://example.com/')).toBeUndefined()
    // A space around the address does not hide an entry
    expect(sourceLinkInfo(' https://fdc.nal.usda.gov/ ')?.title.en).toBe(
      'Composition data (US)',
    )
  })
})
