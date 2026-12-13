import { act, renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NameProposal } from '@/lib/nameProposals'
import { useNameProposalFills } from './useNameProposalFills'

const mode = { value: 'cloud' as 'cloud' | 'local' }
const apply = vi.fn()

vi.mock('./useDataMode', () => ({
  useDataMode: () => ({ mode: mode.value }),
}))
vi.mock('./useNameSuggestions', () => ({
  useNameSuggestionWrites: () => ({ apply }),
}))

const AI: NameProposal = {
  source: 'ai',
  text: '鮮奶',
  by: 'Bea',
  suggestionId: 's1',
  suggestionKey: 's1:鮮奶',
}
const BOTH: NameProposal = { ...AI, source: 'both', text: '牛奶' }
const TEMPLATE: NameProposal = { source: 'template', text: '牛奶' }

function setup() {
  return renderHook(() =>
    useNameProposalFills({ kind: 'item', targetId: 'item-1' }),
  )
}

beforeEach(() => {
  mode.value = 'cloud'
  apply.mockReset()
  apply.mockResolvedValue({ filled: 1, skipped: [] })
})

describe('useNameProposalFills', () => {
  it('leaves a picked AI language out of the maps and makes a fill with its suggestion id', () => {
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const plan = result.current.plan({ names: { en: 'Milk', tw: '鮮奶' } })
    expect(plan.maps).toEqual({ names: { en: 'Milk' } })
    expect(plan.fills).toEqual([
      {
        kind: 'item',
        targetId: 'item-1',
        field: 'names',
        lang: 'tw',
        text: '鮮奶',
        suggestionId: 's1',
      },
    ])
  })

  it('a proposal that names both sources is an AI pick', () => {
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', BOTH))
    const plan = result.current.plan({ names: { en: 'Milk', tw: '牛奶' } })
    expect(plan.fills).toHaveLength(1)
  })

  it('sends the edited text after a pick, still with the suggestion id', () => {
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const plan = result.current.plan({ names: { en: 'Milk', tw: ' 鮮奶粉 ' } })
    expect(plan.fills[0]).toMatchObject({ text: '鮮奶粉', suggestionId: 's1' })
  })

  it('a template pick after an AI pick uses the normal save', () => {
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    act(() => result.current.onPick('names')('tw', TEMPLATE))
    const plan = result.current.plan({ names: { en: 'Milk', tw: '牛奶' } })
    expect(plan.fills).toEqual([])
    expect(plan.maps).toEqual({ names: { en: 'Milk', tw: '牛奶' } })
  })

  it('an emptied field after a pick writes nothing for that language', () => {
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const plan = result.current.plan({ names: { en: 'Milk' } })
    expect(plan.fills).toEqual([])
  })

  it('handles each unit field on its own', () => {
    const { result } = setup()
    act(() =>
      result.current.onPick('packageUnitNames')('tw', { ...AI, text: '瓶' }),
    )
    const plan = result.current.plan({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: { en: 'ml' },
    })
    expect(plan.maps).toEqual({
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle' },
      measurementUnitNames: { en: 'ml' },
    })
    expect(plan.fills).toEqual([
      expect.objectContaining({ field: 'packageUnitNames', text: '瓶' }),
    ])
  })

  it('keeps the language in the page write when the name would be empty without it', () => {
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const plan = result.current.plan({ names: { tw: '鮮奶' } })
    expect(plan.maps).toEqual({ names: { tw: '鮮奶' } })
    expect(plan.fills).toEqual([])
  })

  it('local mode makes no fill', () => {
    mode.value = 'local'
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const plan = result.current.plan({ names: { en: 'Milk', tw: '鮮奶' } })
    expect(plan.fills).toEqual([])
  })

  it('apply sends the fills, and says so when someone else filled the name first', async () => {
    apply.mockResolvedValue({ filled: 0, skipped: ['s1'] })
    const info = vi.spyOn(toast, 'info')
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const { fills } = result.current.plan({
      names: { en: 'Milk', tw: '鮮奶' },
    })
    await act(() => result.current.apply(fills))
    expect(apply).toHaveBeenCalledWith(fills)
    expect(info).toHaveBeenCalledWith(
      '1 name was filled by someone else in the meantime.',
    )
    // The pick is used up: a second plan makes no fill
    expect(
      result.current.plan({ names: { en: 'Milk', tw: '鮮奶' } }).fills,
    ).toEqual([])
  })

  it('apply rejects when applyNames fails, and keeps the pick', async () => {
    apply.mockRejectedValue(new Error('refused'))
    const { result } = setup()
    act(() => result.current.onPick('names')('tw', AI))
    const { fills } = result.current.plan({
      names: { en: 'Milk', tw: '鮮奶' },
    })
    await expect(result.current.apply(fills)).rejects.toThrow('refused')
    expect(
      result.current.plan({ names: { en: 'Milk', tw: '鮮奶' } }).fills,
    ).toHaveLength(1)
  })

  it('apply with no fill sends nothing', async () => {
    const { result } = setup()
    await act(() => result.current.apply([]))
    expect(apply).not.toHaveBeenCalled()
  })
})
