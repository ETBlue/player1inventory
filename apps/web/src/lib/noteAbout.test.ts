import { describe, expect, it } from 'vitest'
import { aboutBlocks, aboutOf, hasAboutContent } from './noteAbout'

describe('aboutOf', () => {
  it('is undefined with no row (a "none" group)', () => {
    expect(aboutOf(undefined, 'No vendor')).toBeUndefined()
  })

  it('takes the description and the links of the row, with the shown name', () => {
    const links = [{ url: 'https://www.costco.com.tw/', kind: 'website' }]
    expect(
      aboutOf({ description: 'Bring the card.', links }, 'Costco'),
    ).toEqual({ placeName: 'Costco', description: 'Bring the card.', links })
  })

  it('leaves out an empty description and an empty link list (cloud sends null)', () => {
    expect(aboutOf({ description: null, links: [] }, 'Costco')).toEqual({
      placeName: 'Costco',
    })
  })
})

describe('hasAboutContent', () => {
  it('is false for nothing, a blank description, or no links', () => {
    expect(hasAboutContent(undefined)).toBe(false)
    expect(hasAboutContent({ placeName: 'Costco', description: '  ' })).toBe(
      false,
    )
    expect(hasAboutContent({ placeName: 'Costco', links: [] })).toBe(false)
  })

  it('is true for a description or a link', () => {
    expect(hasAboutContent({ placeName: 'Home', description: 'Kitchen' })).toBe(
      true,
    )
    expect(
      hasAboutContent({
        placeName: 'Costco',
        links: [{ url: 'https://www.costco.com.tw/', kind: 'website' }],
      }),
    ).toBe(true)
  })
})

describe('aboutBlocks', () => {
  it('turns one block, a list or nothing into a list, in order, without gaps', () => {
    const a = { placeName: 'A', description: 'a' }
    const b = { placeName: 'B', description: 'b' }
    expect(aboutBlocks(undefined)).toEqual([])
    expect(aboutBlocks(a)).toEqual([a])
    expect(aboutBlocks([a, undefined, b])).toEqual([a, b])
  })
})
