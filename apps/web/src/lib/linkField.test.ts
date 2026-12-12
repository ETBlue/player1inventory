import { describe, expect, it } from 'vitest'
import type { Link } from '@/types'
import {
  linksForSave,
  linksHaveError,
  linkTitleError,
  linkTitleLength,
  sameLinks,
} from './linkField'

// The link title rules of the Links field (catalog templates plan PR L2c).

const URL_A = 'https://example.com/a'

describe('sameLinks compares the title', () => {
  it('a changed title is a change, so Save turns on', () => {
    expect(
      sameLinks([{ url: URL_A, title: 'Old' }], [{ url: URL_A, title: 'New' }]),
    ).toBe(false)
  })

  it('a title added to a link with none is a change', () => {
    expect(sameLinks([{ url: URL_A, title: 'New' }], [{ url: URL_A }])).toBe(
      false,
    )
  })

  it('an empty or blank title is the same as no title', () => {
    expect(sameLinks([{ url: URL_A, title: '' }], [{ url: URL_A }])).toBe(true)
    expect(sameLinks([{ url: URL_A, title: '   ' }], [{ url: URL_A }])).toBe(
      true,
    )
  })

  it('spaces around a title are not a change (the server trims them)', () => {
    expect(
      sameLinks(
        [{ url: URL_A, title: ' Label ' }],
        [{ url: URL_A, title: 'Label' }],
      ),
    ).toBe(true)
  })
})

describe('linkTitleError', () => {
  it('100 code points are allowed, 101 are too long', () => {
    expect(linkTitleError({ url: URL_A, title: 'a'.repeat(100) })).toBe(
      undefined,
    )
    expect(linkTitleError({ url: URL_A, title: 'a'.repeat(101) })).toBe(
      'tooLong',
    )
  })

  it('counts an emoji once and leaves out the spaces around the text', () => {
    // 100 emoji are 200 UTF-16 units, but 100 code points
    const title = `  ${'🥛'.repeat(100)}  `
    expect(linkTitleLength(title)).toBe(100)
    expect(linkTitleError({ url: URL_A, title })).toBe(undefined)
  })

  it('a too long title turns Save off', () => {
    const links: Link[] = [{ url: URL_A, title: 'a'.repeat(101) }]
    expect(linksHaveError(links)).toBe(true)
    expect(linksHaveError([{ url: URL_A, title: 'a'.repeat(100) }])).toBe(false)
  })
})

describe('linksForSave keeps the title', () => {
  it('keeps a title, trimmed, and drops a blank one', () => {
    expect(
      linksForSave(
        [
          { url: URL_A, title: ' Label photo ' },
          { url: 'https://example.com/b', title: '  ' },
        ],
        'item',
      ),
    ).toEqual([
      { url: URL_A, title: 'Label photo' },
      { url: 'https://example.com/b' },
    ])
  })

  it('keeps a stored line break in a title', () => {
    expect(
      linksForSave([{ url: URL_A, title: 'Line one\nLine two' }], 'item'),
    ).toEqual([{ url: URL_A, title: 'Line one\nLine two' }])
  })
})
