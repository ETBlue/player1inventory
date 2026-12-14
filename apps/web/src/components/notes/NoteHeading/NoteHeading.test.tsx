import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import type { NoteTarget } from '@/types'
import { NoteHeading } from '.'

// The TW Mandarin headings (owner, 2026-12-15): "在My Home的Costco購物車便條".
// The EN headings are in `NoteHeading.stories.test.tsx`.

type Case = [
  target: NoteTarget,
  name: string | undefined,
  withLocation: string,
  withoutLocation: string,
]

const CASES: Case[] = [
  [{ kind: 'location' }, undefined, 'My Home的便條', '據點便條'],
  [
    { kind: 'vendor', id: 'v1' },
    'Costco',
    '在My Home的Costco購物車便條',
    'Costco購物車便條',
  ],
  [
    { kind: 'vendor', id: null },
    undefined,
    '在My Home的未指定供應商購物車便條',
    '未指定供應商購物車便條',
  ],
  [{ kind: 'shelf', id: 's1' }, '冰箱', '在My Home的冰箱便條', '冰箱便條'],
  [
    { kind: 'shelf', id: null },
    undefined,
    '在My Home的未放上貨架品項便條',
    '未放上貨架品項便條',
  ],
  [{ kind: 'recipe', id: 'r1' }, '咖哩', '在My Home的咖哩便條', '咖哩便條'],
  [
    { kind: 'recipe', id: null },
    undefined,
    '在My Home的未加入食譜品項便條',
    '未加入食譜品項便條',
  ],
]

describe('NoteHeading in TW Mandarin', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it.each(CASES)('%o %s reads "%s"', (target, name, withLocation, without) => {
    const named = name === undefined ? {} : { name }
    const known = render(
      <NoteHeading target={target} {...named} location="My Home" />,
    )
    expect(known.container.textContent).toBe(withLocation)

    // The active location is not known yet
    const unknown = render(<NoteHeading target={target} {...named} />)
    expect(unknown.container.textContent).toBe(without)
  })
})
