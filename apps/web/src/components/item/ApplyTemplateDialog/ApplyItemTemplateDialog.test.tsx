import { render, screen } from '@testing-library/react'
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

vi.mock('@/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks')>()
  return {
    ...real,
    useTags: () => lists.tags,
    useTagTypes: () => lists.tagTypes,
  }
})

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

function renderDialog() {
  render(
    <ApplyItemTemplateDialog
      entry={MILK}
      current={NEW_ITEM}
      onApply={vi.fn()}
      onCancel={vi.fn()}
    />,
  )
}

beforeEach(() => {
  lists.tags = { data: [], isLoading: false, isError: false }
  lists.tagTypes = { data: [], isLoading: false, isError: false }
})

describe('ApplyItemTemplateDialog', () => {
  it('lists a template tag the household does not have', () => {
    renderDialog()
    expect(
      screen.getByText('Refrigerated (not in this household yet)'),
    ).toBeInTheDocument()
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
})
