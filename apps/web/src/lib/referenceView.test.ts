import { describe, expect, it } from 'vitest'
import type { EffectsQuery } from '@/generated/graphql'
import { effectViewOfWire } from './referenceView'

type WireEffect = EffectsQuery['effects'][number]

const wire = (overrides: Partial<WireEffect>): WireEffect =>
  ({
    ref: 'b:inflammation',
    origin: 'household',
    names: [{ lang: 'en', value: 'Inflammatory markers' }],
    description: [],
    goodDirection: 'raises',
    links: [],
    retired: null,
    builtIn: {
      rev: 1,
      names: [{ lang: 'en', value: 'Inflammatory markers' }],
      description: [],
      goodDirection: 'lowers',
      links: [],
    },
    builtInChangedSince: false,
    ...overrides,
  }) as WireEffect

describe('effectViewOfWire', () => {
  it('keeps the good direction of the row and of its built-in value', () => {
    const view = effectViewOfWire(wire({}))
    expect(view.goodDirection).toBe('raises')
    expect(view.builtIn?.goodDirection).toBe('lowers')
  })

  it('reads a missing good direction as null', () => {
    const view = effectViewOfWire(
      wire({ goodDirection: null, builtIn: null, origin: 'own', ref: 'h:x' }),
    )
    expect(view.goodDirection).toBeNull()
  })
})
