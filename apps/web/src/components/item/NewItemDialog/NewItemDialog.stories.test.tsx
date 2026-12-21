import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as stories from './NewItemDialog.stories'

// composeStories doesn't run a story's own `beforeEach` (see
// DataModeCard/index.stories.test.tsx) — CloudMode's `data-mode` localStorage
// key is set/cleared manually below instead.
const {
  Default,
  MatchingExisting,
  CreateNew,
  AlreadyStockedExactMatch,
  CloudMode,
  CloudExactMatch,
  Empty,
  AfterTemplatePick,
  NotConsumable,
  PhoneHeight,
  NewTemplateTags,
  TagMenuOpen,
  FromTagPage,
  FromRecipePage,
} = composeStories(stories)

// setup.ts globally stubs `usePantryDataQuery` to always return
// `data: undefined` (all other tests run in local mode, so cloud data is
// never needed there) — that stub wins over the CloudMode story's
// `MockedProvider` mock under vitest (MockedProvider only takes effect for a
// real Apollo context, e.g. actual Storybook). Override it here, scoped to
// this file, so the smoke tests below see the same catalog and locations the
// story mocks. This factory REPLACES setup.ts's rather than layering on it, so
// every hook the assertions depend on has to be repeated.
const CLOUD_KITCHEN = 'cloud-kitchen'
vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  const item = (id: string, name: string) => ({
    id,
    name,
    tagIds: [],
    targetUnit: 'package',
    targetQuantity: 10,
    refillThreshold: 2,
    packedQuantity: 5,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  return {
    ...original,
    useGetLocationsQuery: () => ({
      data: {
        locations: [
          {
            id: CLOUD_KITCHEN,
            name: 'Kitchen',
            order: 0,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'cloud-garage',
            name: 'Garage',
            order: 1,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      loading: false,
      error: undefined,
    }),
    // Milk is stocked in the Kitchen, Flour is stocked nowhere here — the same
    // two-location split the story mocks, so "already here" and "stockable"
    // are distinguishable rather than one blanket state.
    usePantryDataQuery: () => ({
      data: {
        items: [item('item-milk', 'Milk'), item('item-flour', 'Flour')],
        itemStocks: [
          {
            id: 'stock-milk-kitchen',
            itemId: 'item-milk',
            locationId: CLOUD_KITCHEN,
            targetQuantity: 3,
            refillThreshold: 1,
            packedQuantity: 2,
            unpackedQuantity: 0,
            dueDate: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      loading: false,
      error: undefined,
      networkStatus: 7,
      refetch: vi.fn(),
    }),
  }
})

describe('NewItemDialog stories smoke tests', () => {
  const sectionHeading = (name: string) =>
    screen.findByRole('heading', { level: 3, name })

  it('Empty shows the three sections with the create defaults', async () => {
    render(<Empty />)
    expect(
      await sectionHeading('Item info (applies to every location)'),
    ).toBeInTheDocument()
    expect(
      await sectionHeading('Stock Settings (applies to every location)'),
    ).toBeInTheDocument()
    expect(
      await sectionHeading('Tags (applies to every location)'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/^amount per consume/i)).toHaveValue(1)
    expect(
      await screen.findByRole('button', { name: 'Preservation: None' }),
    ).toBeInTheDocument()
  })

  it('AfterTemplatePick shows the filled fields and the tag on', async () => {
    const { container } = render(<AfterTemplatePick />)
    await AfterTemplatePick.play?.({ canvasElement: container } as never)
    expect(screen.getByRole('combobox', { name: /^name$/i })).toHaveValue(
      'Soy Milk',
    )
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '豆漿',
    )
    expect(screen.getByLabelText(/^amount per package/i)).toHaveValue(2000)
    expect(
      await screen.findByRole('button', { name: 'Preservation: Refrigerated' }),
    ).toBeInTheDocument()
  })

  it('NewTemplateTags shows new tag type rows, new tags and the note', async () => {
    const { container } = render(<NewTemplateTags />)
    await NewTemplateTags.play?.({ canvasElement: container } as never)
    expect(
      await screen.findByRole('button', {
        name: 'Category (new): Drinks (new)',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'When you press Create, these are added to the household too:',
      ),
    ).toBeInTheDocument()
  })

  it('TagMenuOpen shows the Category menu with the new tags', async () => {
    const { container } = render(<TagMenuOpen />)
    await TagMenuOpen.play?.({ canvasElement: container } as never)
    expect(
      await screen.findByRole('menuitemcheckbox', { name: 'Drinks new' }),
    ).toHaveAttribute('aria-checked', 'true')
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Food & Dining new' }),
    ).toHaveAttribute('aria-checked', 'false')
  })

  it('FromTagPage says where the item goes and keeps the tag on', async () => {
    render(<FromTagPage />)
    expect(await screen.findByRole('dialog')).toHaveAccessibleDescription(
      'It will get this tag: Refrigerated',
    )
    expect(
      await screen.findByRole('button', { name: 'Preservation: Refrigerated' }),
    ).toBeInTheDocument()
    expect(
      // Only the household row: the template rows "Peanut Butter · 花生醬"
      // and "Butter · 奶油" (food batch, 2026-12-21) match /Butter/ too
      await screen.findByRole('option', { name: /^Butter(?! ·)/ }),
    ).toHaveAttribute('aria-disabled', 'true')
  })

  it('FromRecipePage fixes Consumable on', async () => {
    render(<FromRecipePage />)
    const consumable = await screen.findByRole('switch', { name: 'Consumable' })
    expect(consumable).toBeChecked()
    expect(consumable).toBeDisabled()
  })

  it('NotConsumable hides the measurement fields', async () => {
    const { container } = render(<NotConsumable />)
    await NotConsumable.play?.({ canvasElement: container } as never)
    expect(screen.getByRole('switch', { name: 'Consumable' })).not.toBeChecked()
    expect(
      screen.queryByRole('switch', { name: /track in measurement/i }),
    ).toBeNull()
  })

  it('PhoneHeight keeps Create outside the scrolling body', async () => {
    render(<PhoneHeight />)
    const create = await screen.findByRole('button', {
      name: 'Create "Kombucha"',
    })
    const body = screen
      .getByRole('combobox', { name: /^name$/i })
      .closest('.overflow-y-auto')
    expect(body).not.toBeNull()
    expect(body).not.toContainElement(create)
  })

  it('Default renders the dialog with a search combobox', async () => {
    render(<Default />)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(
      await screen.findByRole('combobox', { name: /name/i }),
    ).toBeInTheDocument()
  })

  it('MatchingExisting lists a selectable existing item', async () => {
    render(<MatchingExisting />)
    // "Butter" exists globally but is not stocked here → selectable option
    // Only the household row: the template row "Peanut Butter · 花生醬"
    // matches /butter/ too, once the template has loaded
    expect(
      await screen.findByRole('option', { name: /^Butter(?! ·)/ }),
    ).toBeEnabled()
  })

  it('CreateNew offers a Create option for an unmatched name', async () => {
    render(<CreateNew />)
    expect(
      await screen.findByRole('option', { name: /create .*kombucha/i }),
    ).toBeInTheDocument()
  })

  it('AlreadyStockedExactMatch shows inline feedback naming the item and location', async () => {
    render(<AlreadyStockedExactMatch />)
    // Wait for the inline feedback first — it only renders once the catalog
    // query has actually resolved (exactMatchItem populated from real data).
    // Querying the "Milk" option before that can transiently match the
    // "Create Milk" row instead (rendered while allItems is still empty on
    // the very first render, since initialName sets the query synchronously
    // — unlike the real-Dexie test, which types char-by-char and so never
    // observes that pre-load window).
    expect(
      await screen.findByText('Milk is already in My Home.'),
    ).toBeInTheDocument()
    const option = await screen.findByRole('option', { name: /milk/i })
    expect(option).toHaveAttribute('aria-disabled', 'true')
  })

  describe('CloudMode', () => {
    beforeEach(() => localStorage.setItem('data-mode', 'cloud'))
    afterEach(() => localStorage.removeItem('data-mode'))

    it('renders a stockable catalog option as selectable and a stocked one as disabled', async () => {
      render(<CloudMode />)
      // Since Task 9b the dialog reads `stockId` in cloud exactly as in local:
      // Flour is stocked nowhere here so it can be added, Milk is already in
      // the active Kitchen so it cannot. Asserting BOTH is the point — a
      // dialog that disabled everything (the old cloud behaviour) or enabled
      // everything would fail one of them.
      expect(
        await screen.findByRole('option', { name: /flour/i }),
      ).toHaveAttribute('aria-disabled', 'false')
      expect(
        await screen.findByRole('option', { name: /milk/i }),
      ).toHaveAttribute('aria-disabled', 'true')
    })

    it('CloudExactMatch names the location the item is already stocked in', async () => {
      render(<CloudExactMatch />)
      // The location-naming string local mode uses, now that cloud has
      // locations of its own.
      expect(
        await screen.findByText('Milk is already in Kitchen.'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /create/i }),
      ).not.toBeInTheDocument()
    })
  })
})
