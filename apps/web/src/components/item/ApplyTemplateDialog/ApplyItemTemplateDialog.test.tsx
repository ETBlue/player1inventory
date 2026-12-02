import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApplyCurrent } from '@/lib/applyTemplate'
import { suggest, type TemplateSuggestion } from '@/lib/templateSuggestions'
import { ApplyItemTemplateDialog } from '.'

// Catalog names task P.3: the item dialog looks the template tags up in the
// household's tag lists. These tests set what the two list hooks answer.
const lists = vi.hoisted(() => ({
  tags: { data: undefined, isLoading: false, isError: false } as {
    data: unknown[] | undefined
    isLoading: boolean
    isError: boolean
  },
  tagTypes: { data: undefined, isLoading: false, isError: false } as {
    data: unknown[] | undefined
    isLoading: boolean
    isError: boolean
  },
}))

// The two creates (task P.4): each records its call and gives a new id
const creates = vi.hoisted(() => ({
  calls: [] as { kind: string; input: Record<string, unknown> }[],
  failOn: undefined as string | undefined,
  // While set, every create waits for this promise (a slow network)
  hold: undefined as Promise<void> | undefined,
}))

vi.mock('@/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks')>()
  const make = (kind: string) => ({
    mutateAsync: async (input: Record<string, unknown>) => {
      creates.calls.push({ kind, input })
      if (creates.hold) await creates.hold
      const en = (input.names as { en?: string }).en
      if (en === creates.failOn) throw new Error('boom')
      return { id: `${kind}-${creates.calls.length}` }
    },
    isPending: false,
  })
  return {
    ...real,
    useTags: () => lists.tags,
    useTagTypes: () => lists.tagTypes,
    useCreateTag: () => make('tag'),
    useCreateTagType: () => make('tagType'),
  }
})

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))

const MILK = suggest('item', 'Milk').find(
  (e) => e.key === 'milk',
) as TemplateSuggestion<'item'>

const NEW_ITEM: ApplyCurrent = {
  names: { en: 'milk' },
  tagIds: [],
  settings: {
    packageUnitNames: {},
    measurementUnitNames: {},
    amountPerPackage: undefined,
    consumeAmount: 1,
    targetUnit: 'package',
  },
}

function renderDialog(onApply = vi.fn()) {
  render(
    <ApplyItemTemplateDialog
      entry={MILK}
      current={NEW_ITEM}
      onApply={onApply}
      onCancel={vi.fn()}
    />,
  )
  return onApply
}

beforeEach(() => {
  creates.calls = []
  creates.failOn = undefined
  creates.hold = undefined
  toastError.mockClear()
  lists.tags = { data: [], isLoading: false, isError: false }
  lists.tagTypes = { data: [], isLoading: false, isError: false }
})

describe('ApplyItemTemplateDialog', () => {
  it('lists a template tag the household does not have, checked', () => {
    renderDialog()
    expect(
      screen.getByRole('checkbox', {
        name: 'Refrigerated (not in this household yet)',
      }),
    ).toBeChecked()
  })

  it('says the tags could not be loaded, and lists none, when a list fails', () => {
    lists.tags = { data: undefined, isLoading: false, isError: true }
    renderDialog()
    expect(
      screen.getByText('The tags could not be loaded, so none are offered.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/not in this household yet/)).toBeNull()
    // The rest of the dialog still works
    expect(screen.getByRole('checkbox', { name: 'Units' })).toBeChecked()
  })

  it('waits for the lists before it opens', () => {
    lists.tagTypes = { data: undefined, isLoading: true, isError: false }
    renderDialog()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Apply with no missing tag chosen applies at once, with no second dialog', async () => {
    const user = userEvent.setup()
    const onApply = renderDialog()
    for (const name of [
      'Refrigerated (not in this household yet)',
      'Drinks (not in this household yet)',
    ]) {
      await user.click(screen.getByRole('checkbox', { name }))
    }
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Create tags from the template?')).toBeNull()
    expect(creates.calls).toEqual([])
  })

  it('Leave them out applies the rest, without the missing tags', async () => {
    const user = userEvent.setup()
    const onApply = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.click(
      await screen.findByRole('button', { name: 'Leave them out' }),
    )
    expect(onApply).toHaveBeenCalledTimes(1)
    const [next] = onApply.mock.calls[0] as [ApplyCurrent]
    expect(next.tagIds).toEqual([])
    // The rest of the choices are there
    expect(next.names).toEqual({ en: 'milk', tw: '牛奶' })
    expect(next.settings?.consumeAmount).toBe(250)
    expect(creates.calls).toEqual([])
  })

  it('creates the tag types first, then each parent before its child', async () => {
    const user = userEvent.setup()
    const onApply = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Create tags from the template?',
    })
    await user.click(
      within(dialog).getByRole('button', { name: 'Create tags' }),
    )
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1))
    expect(
      creates.calls.map(
        (c) => `${c.kind}:${(c.input.names as { en: string }).en}`,
      ),
    ).toEqual([
      'tagType:Preservation',
      'tagType:Category',
      'tag:Refrigerated',
      'tag:Food & Dining',
      'tag:Drinks',
    ])
    // Drinks is under the NEW Food & Dining, in the NEW Category type
    expect(creates.calls[4]?.input).toMatchObject({
      parentId: 'tag-4',
      typeId: 'tagType-2',
    })
    const [next, matches] = onApply.mock.calls[0] as [
      ApplyCurrent,
      { key: string; tagId: string | undefined }[],
    ]
    // The item gets the two chosen tags, not the parent
    expect(next.tagIds).toEqual(['tag-3', 'tag-5'])
    expect(matches.map((m) => [m.key, m.tagId])).toEqual([
      ['refrigerated', 'tag-3'],
      ['drinks', 'tag-5'],
    ])
    expect(toastError).not.toHaveBeenCalled()
  })

  it('Escape while the tags are being created keeps the dialog open and applies once', async () => {
    // Given every create waits
    let release = () => {}
    creates.hold = new Promise<void>((resolve) => {
      release = resolve
    })
    const user = userEvent.setup()
    const onApply = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.click(await screen.findByRole('button', { name: 'Create tags' }))
    await waitFor(() => expect(creates.calls).toHaveLength(1))

    // When the person presses Escape during the run
    await user.keyboard('{Escape}')

    // Then the dialog stays open, and nothing is applied yet
    expect(
      screen.getByRole('dialog', { name: 'Create tags from the template?' }),
    ).toBeInTheDocument()
    expect(onApply).not.toHaveBeenCalled()

    // And when the run ends, Apply happens once, with the created tags
    release()
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1))
    const [next] = onApply.mock.calls[0] as [ApplyCurrent]
    expect(next.tagIds).toEqual(['tag-3', 'tag-5'])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onApply).toHaveBeenCalledTimes(1)
  })

  it('two presses of Create tags before a render run the creates once', async () => {
    const user = userEvent.setup()
    const onApply = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    const button = await screen.findByRole('button', { name: 'Create tags' })

    // When the button is pressed twice before React renders again (both
    // presses see the button still enabled)
    await act(async () => {
      button.click()
      button.click()
    })

    // Then each tag type and tag is created once, and Apply happens once
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1))
    expect(creates.calls).toHaveLength(5)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onApply).toHaveBeenCalledTimes(1)
  })

  it('a create that fails half way keeps the tags made, applies the rest and says so', async () => {
    // Given the parent of Drinks cannot be created
    creates.failOn = 'Food & Dining'
    const user = userEvent.setup()
    const onApply = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.click(await screen.findByRole('button', { name: 'Create tags' }))
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1))
    // Then Drinks was never tried
    expect(creates.calls.map((c) => c.kind)).toEqual([
      'tagType',
      'tagType',
      'tag',
      'tag',
    ])
    // The item gets Refrigerated, made before the failure; the rest applies
    const [next] = onApply.mock.calls[0] as [ApplyCurrent]
    expect(next.tagIds).toEqual(['tag-3'])
    expect(next.settings?.consumeAmount).toBe(250)
    expect(toastError).toHaveBeenCalledWith(
      'Some tags could not be created. The item gets only the tags that were created.',
    )
  })
})
