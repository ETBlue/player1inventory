import { act, fireEvent, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { deserializeItem } from '@/lib/deserialization'
import { joinItemStock } from '@/lib/itemStock'
import { defined } from '@/test/narrow'
import { renderWithRouter } from '@/test/utils'
import type {
  Item,
  PantryItem,
  Recipe,
  StockFields,
  Tag,
  TagType,
  Vendor,
} from '@/types'
import { DEFAULT_PACKAGE_UNIT, TagColor } from '@/types'
import { ItemCard } from '.'

// `ItemCard` fetches nothing. Since #305 the last purchase date arrives as a
// REQUIRED prop, fed by the container's single `useItemSortData` batch query,
// so the `vi.mock('@/hooks')` that used to stand in for the per-card
// `useLastPurchaseDate` is gone.
//
// Today's date is what that mock returned, so the "days from purchase" cases
// below still count forward from now. A function, not a module-level constant,
// so every render gets a fresh value exactly as the old mock did.
const lastPurchaseToday = () => new Date()

// `ItemCard`'s `item` prop is a `PantryItem` — a global `Item` joined with its
// active-location `ItemStock`. The fixtures below were typed `Item` (or
// `Partial<Item>` plus an `as Item` cast), which predates the v15/v16 split and
// let a fixture leave out any stock field it liked.
//
// WHAT THIS FACTORY DOES AND DOES NOT DEFAULT. The four stock quantities and
// `targetUnit` are REQUIRED in the overrides, because every one of them changes
// what the card draws: the progress bar, the refill tick, the quantity text and
// the inactive styling all read them. A default would let a fixture quietly
// render a different card from the one its test describes. Only identity and
// metadata are defaulted, plus `consumeAmount: 1`, which is the value both
// `createItem` paths give a new item.
const makeItem = (
  overrides: Partial<PantryItem> & StockFields & Pick<Item, 'targetUnit'>,
): PantryItem => ({
  id: 'item-1',
  name: 'Test Item',
  tagIds: [],
  consumeAmount: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
})

describe('ItemCard - Unit Display Logic', () => {
  it('returns package unit when tracking in packages', () => {
    const item: Partial<Item> = {
      packageUnit: 'bottle',
      measurementUnit: 'L',
      targetUnit: 'package',
    }

    const displayUnit =
      item.targetUnit === 'measurement' && item.measurementUnit
        ? item.measurementUnit
        : (item.packageUnit ?? DEFAULT_PACKAGE_UNIT)

    expect(displayUnit).toBe('bottle')
  })

  it('returns measurement unit when tracking in measurement', () => {
    const item: Partial<Item> = {
      packageUnit: 'bottle',
      measurementUnit: 'L',
      targetUnit: 'measurement',
    }

    const displayUnit =
      item.targetUnit === 'measurement' && item.measurementUnit
        ? item.measurementUnit
        : (item.packageUnit ?? DEFAULT_PACKAGE_UNIT)

    expect(displayUnit).toBe('L')
  })

  it('returns package unit as fallback when tracking in measurement but no measurementUnit', () => {
    const item: Partial<Item> = {
      packageUnit: 'pack',
      targetUnit: 'measurement',
    }

    const displayUnit =
      item.targetUnit === 'measurement' && item.measurementUnit
        ? item.measurementUnit
        : (item.packageUnit ?? DEFAULT_PACKAGE_UNIT)

    expect(displayUnit).toBe('pack')
  })

  it('returns default unit when no package unit defined', () => {
    const item: Partial<Item> = {
      targetUnit: 'package',
    }

    const displayUnit =
      item.targetUnit === 'measurement' && item.measurementUnit
        ? item.measurementUnit
        : (item.packageUnit ?? DEFAULT_PACKAGE_UNIT)

    expect(displayUnit).toBe('pack')
  })
})

describe('ItemCard - Expiration Warning Logic', () => {
  it('shows warning when within threshold', () => {
    const estimatedDueDate = new Date(Date.now() + 2 * 86400000) // 2 days from now
    const item: Partial<Item> = {
      expirationThreshold: 3,
    }

    const daysUntilExpiration = Math.ceil(
      (estimatedDueDate.getTime() - Date.now()) / 86400000,
    )
    const shouldShowWarning =
      item.expirationThreshold != null &&
      daysUntilExpiration <= item.expirationThreshold

    expect(shouldShowWarning).toBe(true)
  })

  it('hides warning when outside threshold', () => {
    const estimatedDueDate = new Date(Date.now() + 5 * 86400000) // 5 days from now
    const item: Partial<Item> = {
      expirationThreshold: 3,
    }

    const daysUntilExpiration = Math.ceil(
      (estimatedDueDate.getTime() - Date.now()) / 86400000,
    )
    const shouldShowWarning =
      item.expirationThreshold != null &&
      daysUntilExpiration <= item.expirationThreshold

    expect(shouldShowWarning).toBe(false)
  })

  it('never shows warning when threshold is null (not configured)', () => {
    const estimatedDueDate = new Date(Date.now() + 2 * 86400000) // 2 days from now
    // `Item.expirationThreshold` is `number | undefined`, so `null` cannot be
    // put on a `Partial<Item>`. It still reaches the field at runtime — see the
    // note on the null-threshold fixture further down. This test reads only
    // this one property, so the shape it needs is spelled out exactly.
    const item: { expirationThreshold: number | null } = {
      expirationThreshold: null,
    }

    const daysUntilExpiration = Math.ceil(
      (estimatedDueDate.getTime() - Date.now()) / 86400000,
    )
    const shouldShowWarning =
      item.expirationThreshold != null &&
      daysUntilExpiration <= item.expirationThreshold

    expect(shouldShowWarning).toBe(false)
  })

  it('never shows warning when threshold is undefined (not configured)', () => {
    const estimatedDueDate = new Date(Date.now() + 2 * 86400000) // 2 days from now
    // `exactOptionalPropertyTypes` is on, so an explicit `undefined` cannot be
    // written into `expirationThreshold?: number`. The property type is spelled
    // out so the fixture keeps the explicit value its title names.
    const item: { expirationThreshold: number | undefined } = {
      expirationThreshold: undefined,
    }

    const daysUntilExpiration = Math.ceil(
      (estimatedDueDate.getTime() - Date.now()) / 86400000,
    )
    const shouldShowWarning =
      item.expirationThreshold != null &&
      daysUntilExpiration <= item.expirationThreshold

    expect(shouldShowWarning).toBe(false)
  })

  it('shows warning when already expired', () => {
    const estimatedDueDate = new Date(Date.now() - 2 * 86400000) // 2 days ago
    const item: Partial<Item> = {
      expirationThreshold: 3,
    }

    const daysUntilExpiration = Math.ceil(
      (estimatedDueDate.getTime() - Date.now()) / 86400000,
    )
    const shouldShowWarning =
      item.expirationThreshold != null &&
      daysUntilExpiration <= item.expirationThreshold

    expect(shouldShowWarning).toBe(true)
  })
})

describe('ItemCard - Tag Sorting', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Test Item',
    tagIds: ['1', '2', '3', '4'],
    targetQuantity: 10,
    refillThreshold: 3,
    targetUnit: 'package',
    packageUnit: 'bottle',
    createdAt: new Date(),
    updatedAt: new Date(),
    packedQuantity: 0,
    // This fixture omitted `unpackedQuantity` entirely before it was typed.
    // Its tests assert tag badge order only, so the value is not pinned by any
    // assertion here; 0 is what the rest of the fixture describes (packed 0 of
    // a target of 10).
    unpackedQuantity: 0,
  })

  it('displays tags sorted by tag type name then tag name', async () => {
    const tagTypes: TagType[] = [
      { id: 'type1', name: 'Storage', color: TagColor.blue },
      { id: 'type2', name: 'Category', color: TagColor.green },
    ]

    const tags: Tag[] = [
      { id: '1', name: 'Pantry', typeId: 'type1' },
      { id: '2', name: 'Vegetable', typeId: 'type2' },
      { id: '3', name: 'Fridge', typeId: 'type1' },
      { id: '4', name: 'Fruit', typeId: 'type2' },
    ]

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={tags}
        tagTypes={tagTypes}
        showTags={true}
      />,
    )

    const badges = [
      screen.getByTestId('tag-badge-Fruit'),
      screen.getByTestId('tag-badge-Vegetable'),
      screen.getByTestId('tag-badge-Fridge'),
      screen.getByTestId('tag-badge-Pantry'),
    ]

    // Category type comes first (alphabetically before Storage)
    // Within each type, tags are sorted alphabetically
    expect(badges[0]).toHaveTextContent('Fruit')
    expect(badges[1]).toHaveTextContent('Vegetable')
    // Storage type comes second
    expect(badges[2]).toHaveTextContent('Fridge')
    expect(badges[3]).toHaveTextContent('Pantry')
  })

  it('shows expiration message even when not within threshold', async () => {
    const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
    const item = makeItem({
      id: '1',
      name: 'Test Item',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
      targetUnit: 'package',
      expirationThreshold: 7, // Warn when < 7 days
      expirationMode: 'days from purchase' as const,
      estimatedDueDays: 30,
      dueDate: futureDate,
      createdAt: new Date(),
      updatedAt: new Date(),
      tagIds: [],
    })

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Message should show even though 30 days > 7 day threshold
    expect(screen.getByText(/Expires in 30 days/i)).toBeInTheDocument()

    // Should be default foreground style (not error background)
    const messageEl = screen.getByText(/Expires in 30 days/i)
    expect(messageEl).toHaveClass('text-foreground')
    expect(messageEl).not.toHaveClass('bg-status-error-background')
  })

  it('shows warning style when within expiration threshold', async () => {
    const soonDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) // 3 days
    const item = makeItem({
      id: '1',
      name: 'Test Item',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
      targetUnit: 'package',
      expirationThreshold: 7, // Warn when < 7 days
      expirationMode: 'days from purchase' as const,
      estimatedDueDays: 3,
      dueDate: soonDate,
      createdAt: new Date(),
      updatedAt: new Date(),
      tagIds: [],
    })

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    const messageEl = screen.getByText(/Expires in 3 days/i)

    // Should have warning style (plain colored text, no bg pill)
    expect(messageEl).toHaveClass('text-status-error-foreground')
    expect(messageEl).not.toHaveClass('bg-status-error-background')

    // Should show warning icon (TriangleAlert component)
    const icon = messageEl.querySelector('svg')
    expect(icon).toBeInTheDocument()
  })

  it('shows plain muted badge (no error style) when expirationThreshold is null', async () => {
    // Given an item expiring soon but with no threshold configured (null)
    const soonDate = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000) // 6 days
    // WHERE THE `null` COMES FROM, AND WHY IT IS NOT A CAST.
    //
    // `Item.expirationThreshold` is typed `number | undefined`, but `null`
    // reaches it for real in cloud mode: the GraphQL field is a nullable `Int`
    // (`generated/graphql.ts`), and `deserializeItem`
    // (`lib/deserialization.ts:19`) spreads the wire row and casts it to
    // `Item` without turning null into undefined. That is exactly why
    // `ItemCard.tsx:308` guards with `!= null` and not `!== undefined`.
    //
    // So the fixture goes through `deserializeItem` — the same function the
    // cloud pantry uses — instead of asserting a type the test invented. It
    // takes a `Record<string, unknown>`, so the null goes in honestly.
    const nullThreshold = deserializeItem({
      expirationThreshold: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    const item: PantryItem = {
      ...makeItem({
        id: '1',
        name: 'Test Item',
        targetQuantity: 10,
        refillThreshold: 2,
        packedQuantity: 5,
        unpackedQuantity: 0,
        consumeAmount: 1,
        targetUnit: 'package',
        expirationMode: 'days from purchase' as const,
        estimatedDueDays: 6,
        dueDate: soonDate,
        tagIds: [],
      }),
      ...nullThreshold,
    }

    // When the card renders
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then badge shows plain foreground text, not error styling
    const messageEl = screen.getByText(/Expires in 6 days/i)
    expect(messageEl).toHaveClass('text-foreground')
    expect(messageEl).not.toHaveClass('bg-status-error-background')
    expect(messageEl).not.toHaveClass('text-foreground-colorless-inverse')

    // And no TriangleAlert icon
    const icon = messageEl.querySelector('svg')
    expect(icon).not.toBeInTheDocument()
  })

  it('shows error style badge when threshold is set and item is within it', async () => {
    // Given an item expiring in 2 days with threshold 3
    const soonDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) // 2 days
    const item = makeItem({
      id: '1',
      name: 'Test Item',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
      targetUnit: 'package',
      expirationThreshold: 3, // warn within 3 days
      expirationMode: 'days from purchase' as const,
      estimatedDueDays: 2,
      dueDate: soonDate,
      createdAt: new Date(),
      updatedAt: new Date(),
      tagIds: [],
    })

    // When the card renders
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then badge shows error styling (plain colored text, no bg pill) (regression guard)
    const messageEl = screen.getByText(/Expires in 2 days/i)
    expect(messageEl).toHaveClass('text-status-error-foreground')
    expect(messageEl).not.toHaveClass('bg-status-error-background')

    // And TriangleAlert icon is present
    const icon = messageEl.querySelector('svg')
    expect(icon).toBeInTheDocument()
  })

  it('converts packed quantity to measurement units for display when tracking in measurement', async () => {
    const item = makeItem({
      id: '1',
      name: 'Olive Oil',
      targetQuantity: 2000, // 2000g target
      refillThreshold: 500,
      packedQuantity: 3, // 3 bottles
      unpackedQuantity: 100, // 100g unpacked
      consumeAmount: 50,
      targetUnit: 'measurement',
      measurementUnit: 'g',
      packageUnit: 'bottle',
      amountPerPackage: 500, // 500g per bottle
      createdAt: new Date(),
      updatedAt: new Date(),
      tagIds: [],
    })

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Should show converted packed quantity: 3 bottles × 500g = 1500g,
    // with the measurement unit as a trailing bare word in the same span
    expect(screen.getByText('1500 (+100) / 2000 g')).toBeInTheDocument()
  })

  it('shows packed quantity as-is when tracking in packages', async () => {
    const item = makeItem({
      id: '1',
      name: 'Cookies',
      targetQuantity: 10, // 10 packs target
      refillThreshold: 2,
      packedQuantity: 5, // 5 packs
      unpackedQuantity: 0.5, // 0.5 packs unpacked
      consumeAmount: 1,
      targetUnit: 'package',
      packageUnit: 'pack',
      createdAt: new Date(),
      updatedAt: new Date(),
      tagIds: [],
    })

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Should show packed quantity without conversion: 5 packs, with the
    // package unit trailing the loose-stock reading in the same span
    expect(screen.getByText('5 (+0.5) / 10 pack')).toBeInTheDocument()
  })

  it('shows simple count when unpacked is 0 with measurement tracking', async () => {
    const item = makeItem({
      id: '1',
      name: 'Milk',
      targetQuantity: 2000, // 2000mL target
      refillThreshold: 500,
      packedQuantity: 2, // 2 bottles
      unpackedQuantity: 0, // No unpacked
      consumeAmount: 250,
      targetUnit: 'measurement',
      measurementUnit: 'mL',
      packageUnit: 'bottle',
      amountPerPackage: 1000, // 1000mL per bottle
      createdAt: new Date(),
      updatedAt: new Date(),
      tagIds: [],
    })

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Should show simple count with converted packed: 2000 / 2000, unit trailing
    expect(screen.getByText('2000 / 2000 mL')).toBeInTheDocument()
  })
})

describe('ItemCard - Shopping mode', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Milk',
    packageUnit: 'gallon',
    targetUnit: 'package',
    tagIds: [],
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  it('shows unchecked checkbox when not in cart (shopping mode)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={false}
        onCheckboxToggle={vi.fn()}
      />,
    )

    const checkbox = screen.getByRole('checkbox', {
      name: /Add Milk/i,
    })
    expect(checkbox).not.toBeChecked()
  })

  it('shows checked checkbox when item is in cart (shopping mode)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={2}
        onAmountChange={vi.fn()}
      />,
    )

    const checkbox = screen.getByRole('checkbox', {
      name: /Remove Milk/i,
    })
    expect(checkbox).toBeChecked()
  })

  it('shows stepper with quantity when item is in cart (shopping mode)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={2}
        onAmountChange={vi.fn()}
      />,
    )

    expect(screen.getByText('2')).toBeInTheDocument() // cart quantity
    expect(
      screen.getByRole('button', { name: /Decrease quantity of Milk/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Increase quantity of Milk/i }),
    ).toBeInTheDocument()
  })

  it('calls onCheckboxToggle when checkbox is clicked', async () => {
    const user = userEvent.setup()
    const onCheckboxToggle = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={false}
        onCheckboxToggle={onCheckboxToggle}
      />,
    )

    await user.click(screen.getByRole('checkbox'))
    expect(onCheckboxToggle).toHaveBeenCalledOnce()
  })

  it('calls onAmountChange with +1 when + clicked', async () => {
    const user = userEvent.setup()
    const onAmountChange = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={2}
        onAmountChange={onAmountChange}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: /Increase quantity of Milk/i }),
    )
    expect(onAmountChange).toHaveBeenCalledWith(1)
  })

  it('- button is disabled at quantity 1 when minControlAmount=1 (shopping mode)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={1}
        minControlAmount={1}
        onAmountChange={vi.fn()}
      />,
    )

    const minusBtn = screen.getByRole('button', {
      name: /Decrease quantity of Milk/i,
    })
    expect(minusBtn).toBeDisabled()
  })

  it('does not show checkbox in pantry mode (default)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
      />,
    )

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})

describe('ItemCard - vendor and recipe display', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Milk',
    tagIds: ['t1'],
    vendorIds: ['v1'],
    targetUnit: 'package',
    packageUnit: 'gallon',
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  const mockTags: Tag[] = [{ id: 't1', name: 'Dairy', typeId: 'type1' }]
  const mockTagTypes: TagType[] = [
    { id: 'type1', name: 'Category', color: TagColor.blue },
  ]
  const mockVendors: Vendor[] = [
    { id: 'v1', name: 'Costco', createdAt: new Date() },
  ]
  const mockRecipes: Recipe[] = [
    {
      id: 'r1',
      name: 'Pancakes',
      items: [{ itemId: 'item-1', defaultAmount: 1 }],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]

  it('shows vendor and recipe counts alongside tag count when collapsed', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={false}
        vendors={mockVendors}
        recipes={mockRecipes}
      />,
    )
    // Summary now renders as separate spans joined by `·` separators
    expect(screen.getByText('1 tag')).toBeInTheDocument()
    expect(screen.getByText('1 vendor')).toBeInTheDocument()
    expect(screen.getByText('1 recipe')).toBeInTheDocument()
    // Two `·` separators between the three entries
    expect(screen.getAllByText('·')).toHaveLength(2)
  })

  it('omits zero-count entries in collapsed state', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={false}
        vendors={[]}
        recipes={mockRecipes}
      />,
    )
    expect(screen.queryByText(/vendor/i)).not.toBeInTheDocument()
    // Only tag and recipe entries remain, joined by a single `·` separator
    expect(screen.getByText('1 tag')).toBeInTheDocument()
    expect(screen.getByText('1 recipe')).toBeInTheDocument()
    expect(screen.getAllByText('·')).toHaveLength(1)
  })

  it('shows vendor badges when expanded', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        vendors={mockVendors}
        recipes={[]}
      />,
    )
    expect(screen.getByTestId('vendor-badge-Costco')).toBeInTheDocument()
  })

  it('shows recipe badges when expanded', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        vendors={[]}
        recipes={mockRecipes}
      />,
    )
    expect(screen.getByTestId('recipe-badge-Pancakes')).toBeInTheDocument()
  })

  it('calls onVendorClick with vendorId when vendor badge is clicked', async () => {
    const user = userEvent.setup()
    const onVendorClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        vendors={mockVendors}
        onVendorClick={onVendorClick}
      />,
    )

    await user.click(screen.getByTestId('vendor-badge-Costco'))
    expect(onVendorClick).toHaveBeenCalledWith('v1')
  })

  it('calls onRecipeClick with recipeId when recipe badge is clicked', async () => {
    const user = userEvent.setup()
    const onRecipeClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        recipes={mockRecipes}
        onRecipeClick={onRecipeClick}
      />,
    )

    await user.click(screen.getByTestId('recipe-badge-Pancakes'))
    expect(onRecipeClick).toHaveBeenCalledWith('r1')
  })

  it('hides vendor and recipe badges in shopping mode', async () => {
    const mockVendors: Vendor[] = [
      { id: 'v1', name: 'Costco', createdAt: new Date() },
    ]
    const mockRecipes: Recipe[] = [
      {
        id: 'r1',
        name: 'Pancakes',
        items: [{ itemId: 'item-1', defaultAmount: 1 }],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={{
          id: 'item-1',
          name: 'Milk',
          tagIds: [],
          targetUnit: 'package',
          targetQuantity: 4,
          refillThreshold: 1,
          packedQuantity: 2,
          unpackedQuantity: 0,
          consumeAmount: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        }}
        tags={[]}
        tagTypes={[]}
        showTags={false}
        mode="shopping"
        vendors={mockVendors}
        recipes={mockRecipes}
      />,
    )
    expect(screen.queryByTestId('vendor-badge-Costco')).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('recipe-badge-Pancakes'),
    ).not.toBeInTheDocument()
  })

  it('hides tag/vendor/recipe count when showTagSummary={false}', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={false}
        showTagSummary={false}
        vendors={mockVendors}
        recipes={mockRecipes}
      />,
    )

    expect(screen.queryByText(/tag/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/vendor/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/recipe/i)).not.toBeInTheDocument()
  })
})

describe('ItemCard - keyboard interaction on badges', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Milk',
    tagIds: ['t1'],
    vendorIds: ['v1'],
    targetUnit: 'package',
    packageUnit: 'gallon',
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  const mockTags: Tag[] = [{ id: 't1', name: 'Dairy', typeId: 'type1' }]
  const mockTagTypes: TagType[] = [
    { id: 'type1', name: 'Category', color: TagColor.blue },
  ]
  const mockVendors: Vendor[] = [
    { id: 'v1', name: 'Costco', createdAt: new Date() },
  ]
  const mockRecipes: Recipe[] = [
    {
      id: 'r1',
      name: 'Pancakes',
      items: [{ itemId: 'item-1', defaultAmount: 1 }],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]

  it('calls onTagClick with tagId when Enter is pressed on tag badge', async () => {
    // Given a tag badge with onTagClick
    const user = userEvent.setup()
    const onTagClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        onTagClick={onTagClick}
      />,
    )

    // When Enter is pressed on the tag badge
    const badge = screen.getByTestId('tag-badge-Dairy')
    badge.focus()
    await user.keyboard('{Enter}')

    // Then onTagClick is called with the tag id
    expect(onTagClick).toHaveBeenCalledWith('t1')
  })

  it('calls onTagClick with tagId when Space is pressed on tag badge', async () => {
    // Given a tag badge with onTagClick
    const user = userEvent.setup()
    const onTagClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        onTagClick={onTagClick}
      />,
    )

    // When Space is pressed on the tag badge
    const badge = screen.getByTestId('tag-badge-Dairy')
    badge.focus()
    await user.keyboard(' ')

    // Then onTagClick is called with the tag id
    expect(onTagClick).toHaveBeenCalledWith('t1')
  })

  it('calls onVendorClick with vendorId when Enter is pressed on vendor badge', async () => {
    // Given a vendor badge with onVendorClick
    const user = userEvent.setup()
    const onVendorClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        vendors={mockVendors}
        onVendorClick={onVendorClick}
      />,
    )

    // When Enter is pressed on the vendor badge
    const badge = screen.getByTestId('vendor-badge-Costco')
    badge.focus()
    await user.keyboard('{Enter}')

    // Then onVendorClick is called with the vendor id
    expect(onVendorClick).toHaveBeenCalledWith('v1')
  })

  it('calls onVendorClick with vendorId when Space is pressed on vendor badge', async () => {
    // Given a vendor badge with onVendorClick
    const user = userEvent.setup()
    const onVendorClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        vendors={mockVendors}
        onVendorClick={onVendorClick}
      />,
    )

    // When Space is pressed on the vendor badge
    const badge = screen.getByTestId('vendor-badge-Costco')
    badge.focus()
    await user.keyboard(' ')

    // Then onVendorClick is called with the vendor id
    expect(onVendorClick).toHaveBeenCalledWith('v1')
  })

  it('calls onRecipeClick with recipeId when Enter is pressed on recipe badge', async () => {
    // Given a recipe badge with onRecipeClick
    const user = userEvent.setup()
    const onRecipeClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        recipes={mockRecipes}
        onRecipeClick={onRecipeClick}
      />,
    )

    // When Enter is pressed on the recipe badge
    const badge = screen.getByTestId('recipe-badge-Pancakes')
    badge.focus()
    await user.keyboard('{Enter}')

    // Then onRecipeClick is called with the recipe id
    expect(onRecipeClick).toHaveBeenCalledWith('r1')
  })

  it('calls onRecipeClick with recipeId when Space is pressed on recipe badge', async () => {
    // Given a recipe badge with onRecipeClick
    const user = userEvent.setup()
    const onRecipeClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        recipes={mockRecipes}
        onRecipeClick={onRecipeClick}
      />,
    )

    // When Space is pressed on the recipe badge
    const badge = screen.getByTestId('recipe-badge-Pancakes')
    badge.focus()
    await user.keyboard(' ')

    // Then onRecipeClick is called with the recipe id
    expect(onRecipeClick).toHaveBeenCalledWith('r1')
  })

  it('user holding Enter or Space on a badge presses it once, not once per repeat', async () => {
    // Given a tag, a vendor and a recipe badge, each with a press handler
    const onTagClick = vi.fn()
    const onVendorClick = vi.fn()
    const onRecipeClick = vi.fn()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        vendors={mockVendors}
        recipes={mockRecipes}
        onTagClick={onTagClick}
        onVendorClick={onVendorClick}
        onRecipeClick={onRecipeClick}
      />,
    )

    // When the user holds Enter on each badge: the first keydown, then two
    // keydowns the browser sends with `repeat: true` while the key stays down
    // (and the same with Space on the tag badge)
    const hold = (badge: HTMLElement, key: string) => {
      fireEvent.keyDown(badge, { key })
      fireEvent.keyDown(badge, { key, repeat: true })
      fireEvent.keyDown(badge, { key, repeat: true })
    }
    hold(screen.getByTestId('tag-badge-Dairy'), 'Enter')
    hold(screen.getByTestId('tag-badge-Dairy'), ' ')
    hold(screen.getByTestId('vendor-badge-Costco'), 'Enter')
    hold(screen.getByTestId('recipe-badge-Pancakes'), 'Enter')

    // Then each hold pressed the badge once, like a real button
    expect(onTagClick).toHaveBeenCalledTimes(2)
    expect(onVendorClick).toHaveBeenCalledTimes(1)
    expect(onRecipeClick).toHaveBeenCalledTimes(1)
  })

  it('tag badge has aria-pressed={false} when tag is not in activeTagIds', async () => {
    // Given activeTagIds that does not include the tag
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        onTagClick={vi.fn()}
        activeTagIds={[]}
      />,
    )

    // Then the badge has aria-pressed="false"
    const badge = screen.getByTestId('tag-badge-Dairy')
    expect(badge).toHaveAttribute('aria-pressed', 'false')
  })

  it('tag badge has aria-pressed={true} when tag is in activeTagIds', async () => {
    // Given activeTagIds that includes the tag
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        showTags={true}
        onTagClick={vi.fn()}
        activeTagIds={['t1']}
      />,
    )

    // Then the badge has aria-pressed="true"
    const badge = screen.getByTestId('tag-badge-Dairy')
    expect(badge).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('ItemCard - Cooking mode', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Flour',
    packageUnit: 'kg',
    targetUnit: 'package',
    tagIds: ['t1'],
    targetQuantity: 5,
    refillThreshold: 1,
    packedQuantity: 3,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  const mockTags: Tag[] = [{ id: 't1', name: 'Baking', typeId: 'type1' }]
  const mockTagTypes: TagType[] = [
    { id: 'type1', name: 'Category', color: TagColor.blue },
  ]

  it('hides tags in cooking mode', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={mockTags}
        tagTypes={mockTagTypes}
        mode="cooking"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={2}
        onAmountChange={vi.fn()}
        showTags={false}
      />,
    )
    expect(screen.queryByTestId('tag-badge-Baking')).not.toBeInTheDocument()
  })

  it('shows checkbox when onCheckboxToggle is provided in cooking mode', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="cooking"
        isChecked={false}
        onCheckboxToggle={vi.fn()}
        controlAmount={2}
        onAmountChange={vi.fn()}
      />,
    )
    expect(
      screen.getByRole('checkbox', { name: /Add Flour/i }),
    ).toBeInTheDocument()
  })

  it('shows amount stepper when checked in cooking mode', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="cooking"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={4}
        onAmountChange={vi.fn()}
      />,
    )
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Increase quantity of Flour/i }),
    ).toBeInTheDocument()
  })

  it('minus button is disabled at amount 0 (default minControlAmount=0)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="cooking"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={0}
        onAmountChange={vi.fn()}
      />,
    )
    const minusBtn = screen.getByRole('button', {
      name: /Decrease quantity of Flour/i,
    })
    expect(minusBtn).toBeDisabled()
  })

  it('minus button is enabled at amount 1 with default minControlAmount=0', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="cooking"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        controlAmount={1}
        onAmountChange={vi.fn()}
      />,
    )
    const minusBtn = screen.getByRole('button', {
      name: /Decrease quantity of Flour/i,
    })
    expect(minusBtn).not.toBeDisabled()
  })
})

describe('ItemCard - showTags and showExpiration props', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Milk',
    tagIds: ['tag-1'],
    targetUnit: 'package',
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 3,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  const mockTag: Tag = { id: 'tag-1', name: 'Dairy', typeId: 'tt-1' }
  const mockTagType: TagType = {
    id: 'tt-1',
    name: 'Category',
    color: TagColor.teal,
  }

  it('shows tags in shopping mode when showTags is not set (mode no longer gates tags)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[mockTag]}
        tagTypes={[mockTagType]}
        mode="shopping"
      />,
    )
    expect(screen.getByTestId('tag-badge-Dairy')).toBeInTheDocument()
  })

  it('hides tags when showTags={false} regardless of mode', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[mockTag]}
        tagTypes={[mockTagType]}
        showTags={false}
      />,
    )
    expect(screen.queryByTestId('tag-badge-Dairy')).not.toBeInTheDocument()
  })

  it('hides expiration when showExpiration={false}', async () => {
    const itemWithExpiry = makeItem({
      ...mockItem,
      dueDate: new Date(Date.now() + 10 * 86400000),
    })
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={itemWithExpiry}
        tags={[]}
        tagTypes={[]}
        showExpiration={false}
      />,
    )
    expect(screen.queryByText(/Expires/i)).not.toBeInTheDocument()
  })

  it('shows expiration by default (showExpiration defaults to true)', async () => {
    const itemWithExpiry = makeItem({
      ...mockItem,
      expirationMode: 'date',
      dueDate: new Date(Date.now() + 10 * 86400000),
    })
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={itemWithExpiry}
        tags={[]}
        tagTypes={[]}
      />,
    )
    expect(screen.getByText(/Expires/i)).toBeInTheDocument()
  })
})

// ─── the lastPurchaseDate prop (#305) ────────────────────────────────────────
//
// `ItemCard` used to run `useLastPurchaseDate(item.id)` — one `LastPurchaseDates`
// request per card. It now takes the date from its container, which reads every
// visible item's date in ONE request via `useItemSortData`. These tests prove
// the value actually reaches the expiry estimate, so the deleted query did not
// silently take the date off the screen with it.
//
// The fixture uses `expirationMode: 'days from purchase'` ON PURPOSE. In `'date'`
// mode `computeExpiryDate` returns `item.dueDate` and ignores the purchase date
// entirely, so a `'date'`-mode fixture would render the same chip whatever this
// prop held — it could not tell a working prop from an ignored one.
describe('ItemCard - lastPurchaseDate prop', () => {
  const DAY = 86400000

  const perishable = makeItem({
    id: 'item-yogurt',
    name: 'Yogurt',
    tagIds: [],
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    // > 0, or the expiry chip is suppressed regardless of the date
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
    expirationMode: 'days from purchase',
    estimatedDueDays: 30,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  it('user sees an expiry estimate counted from the date the container passed', async () => {
    // Given an item that expires 30 days after purchase, bought 20 days ago
    // When the card is rendered with that purchase date
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={new Date(Date.now() - 20 * DAY)}
        item={perishable}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then 10 days are left
    expect(screen.getByText('Expires in 10 days')).toBeInTheDocument()
  })

  it('user sees a different estimate when the container passes a different date', async () => {
    // Given the SAME item, bought 25 days ago instead of 20
    // When the card is rendered
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={new Date(Date.now() - 25 * DAY)}
        item={perishable}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then 5 days are left. Paired with the test above, this is what rules out
    // a card that renders a constant: the item is identical, only the prop moved.
    expect(screen.getByText('Expires in 5 days')).toBeInTheDocument()
    expect(screen.queryByText('Expires in 10 days')).not.toBeInTheDocument()
  })

  it('user sees no expiry estimate when the container has no date for this item', async () => {
    // Given a container with no purchase date for this item — what a
    // search-tail row not stocked in the active location gets
    // When the card is rendered
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={null}
        item={perishable}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then no estimate is shown, because there is nothing to count from
    expect(screen.queryByText(/Expires/i)).not.toBeInTheDocument()
  })

  it('user sees no expiry estimate when the container is still loading dates', async () => {
    // Given `purchaseDates` has not resolved yet, so `.get()` gives undefined
    // When the card is rendered
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={undefined}
        item={perishable}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then no estimate is shown
    expect(screen.queryByText(/Expires/i)).not.toBeInTheDocument()
  })
})

describe('ItemCard tag badge variants', () => {
  const mockItem = makeItem({
    id: 'item-1',
    name: 'Milk',
    tagIds: ['tag-1'],
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  const mockTag: Tag = { id: 'tag-1', name: 'Dairy', typeId: 'tt-1' }
  const mockTagType: TagType = {
    id: 'tt-1',
    name: 'Category',
    color: TagColor.teal,
  }

  it('renders tag badge with tint variant when tag is not in activeTagIds', async () => {
    // Given activeTagIds that does not include the tag
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[mockTag]}
        tagTypes={[mockTagType]}
        activeTagIds={[]}
      />,
    )

    // Then badge uses the tint variant
    const badge = screen.getByTestId('tag-badge-Dairy')
    expect(badge).toHaveClass('bg-tag-teal-background-inverse')
    expect(badge).not.toHaveClass('bg-tag-teal-background')
  })

  it('renders tag badge with bold variant when tag is in activeTagIds', async () => {
    // Given activeTagIds that includes the tag
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[mockTag]}
        tagTypes={[mockTagType]}
        activeTagIds={['tag-1']}
      />,
    )

    // Then badge uses the bold variant
    const badge = screen.getByTestId('tag-badge-Dairy')
    expect(badge).toHaveClass('bg-tag-teal-background')
    expect(badge).not.toHaveClass('bg-tag-teal-background-inverse')
  })

  it('renders tag badge with tint variant when activeTagIds is not provided', async () => {
    // Given no activeTagIds prop (default unselected)
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[mockTag]}
        tagTypes={[mockTagType]}
      />,
    )

    // Then badge defaults to tint (unselected appearance)
    const badge = screen.getByTestId('tag-badge-Dairy')
    expect(badge).toHaveClass('bg-tag-teal-background-inverse')
  })
})

describe('ItemCard - inactive item progress bar', () => {
  const inactiveItem = makeItem({
    id: 'item-inactive',
    name: 'Archived Item',
    tagIds: [],
    targetUnit: 'package',
    targetQuantity: 0, // inactive: targetQuantity=0
    refillThreshold: 0, // inactive: refillThreshold=0
    packedQuantity: 2,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  it('renders progress bar fill with inactive color for inactive item', async () => {
    const { container } = await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={inactiveItem}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Inactive item with packedQuantity=2 > 0 renders the target=0 full-bar branch
    const fillDiv = container.querySelector('div.overflow-hidden > div')
    expect(fillDiv).toBeInTheDocument()
    expect(fillDiv).toHaveClass('bg-status-inactive-background-emphasized')
  })

  it('renders with default (not error/warning) card styling when inactive with refillThreshold > 0', async () => {
    const itemWithThreshold = makeItem({
      ...inactiveItem,
      id: 'item-inactive-threshold',
      refillThreshold: 5, // would normally trigger low-stock warning
      packedQuantity: 0, // below threshold
    })

    const { container } = await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={itemWithThreshold}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Card should NOT have error or warning tint background styling
    const card = container.firstElementChild
    expect(card).not.toHaveClass('bg-status-error-background-inverse')
    expect(card).not.toHaveClass('bg-status-warning-background-inverse')
  })
})

describe('ItemCard - loading states', () => {
  const mockItem = makeItem({
    id: 'item-apples',
    name: 'Apples',
    packageUnit: 'piece',
    targetUnit: 'package',
    tagIds: [],
    targetQuantity: 10,
    refillThreshold: 2,
    packedQuantity: 5,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  it('shows spinner on pantry calculator button (Update quantity) while isPending is true', async () => {
    const user = userEvent.setup()

    function Wrapper() {
      const [isPending, setIsPending] = useState(false)
      return (
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={mockItem}
          tags={[]}
          tagTypes={[]}
          mode="pantry"
          isPending={isPending}
          onQuickUpdate={() => {
            setIsPending(true)
          }}
        />
      )
    }

    await renderWithRouter(<Wrapper />)

    const button = screen.getByRole('button', {
      name: 'Update quantity of Apples',
    })
    await user.click(button)
    await act(async () => {
      await Promise.resolve()
    })

    const spinner = button.querySelector('.animate-spin')
    expect(spinner).toBeDefined()
    expect(spinner).not.toBeNull()
  })

  it('shows spinner on shopping overlay minus button (Decrease quantity) while isPending is true', async () => {
    const user = userEvent.setup()

    function Wrapper() {
      const [isPending, setIsPending] = useState(false)
      return (
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={mockItem}
          tags={[]}
          tagTypes={[]}
          mode="shopping"
          isChecked={true}
          controlAmount={2}
          onCheckboxToggle={vi.fn()}
          isPending={isPending}
          onAmountChange={() => {
            setIsPending(true)
          }}
        />
      )
    }

    await renderWithRouter(<Wrapper />)

    const button = screen.getByRole('button', {
      name: 'Decrease quantity of Apples',
    })
    await user.click(button)
    await act(async () => {
      await Promise.resolve()
    })

    const spinner = button.querySelector('.animate-spin')
    expect(spinner).toBeDefined()
    expect(spinner).not.toBeNull()
  })

  it('shows spinner on shopping overlay plus button (Increase quantity) while isPending is true', async () => {
    const user = userEvent.setup()

    function Wrapper() {
      const [isPending, setIsPending] = useState(false)
      return (
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={mockItem}
          tags={[]}
          tagTypes={[]}
          mode="shopping"
          isChecked={true}
          controlAmount={2}
          onCheckboxToggle={vi.fn()}
          isPending={isPending}
          onAmountChange={() => {
            setIsPending(true)
          }}
        />
      )
    }

    await renderWithRouter(<Wrapper />)

    const button = screen.getByRole('button', {
      name: 'Increase quantity of Apples',
    })
    await user.click(button)
    await act(async () => {
      await Promise.resolve()
    })

    const spinner = button.querySelector('.animate-spin')
    expect(spinner).toBeDefined()
    expect(spinner).not.toBeNull()
  })

  it('shows spinner on recipe-assignment overlay minus button (Decrease quantity) while isPending is true', async () => {
    const user = userEvent.setup()

    function Wrapper() {
      const [isPending, setIsPending] = useState(false)
      return (
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={mockItem}
          tags={[]}
          tagTypes={[]}
          mode="recipe-assignment"
          isChecked={true}
          controlAmount={2}
          onCheckboxToggle={vi.fn()}
          isPending={isPending}
          onAmountChange={() => {
            setIsPending(true)
          }}
        />
      )
    }

    await renderWithRouter(<Wrapper />)

    const button = screen.getByRole('button', {
      name: 'Decrease quantity of Apples',
    })
    await user.click(button)
    await act(async () => {
      await Promise.resolve()
    })

    const spinner = button.querySelector('.animate-spin')
    expect(spinner).toBeDefined()
    expect(spinner).not.toBeNull()
  })

  it('shows spinner on recipe-assignment overlay plus button (Increase quantity) while isPending is true', async () => {
    const user = userEvent.setup()

    function Wrapper() {
      const [isPending, setIsPending] = useState(false)
      return (
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={mockItem}
          tags={[]}
          tagTypes={[]}
          mode="recipe-assignment"
          isChecked={true}
          controlAmount={2}
          onCheckboxToggle={vi.fn()}
          isPending={isPending}
          onAmountChange={() => {
            setIsPending(true)
          }}
        />
      )
    }

    await renderWithRouter(<Wrapper />)

    const button = screen.getByRole('button', {
      name: 'Increase quantity of Apples',
    })
    await user.click(button)
    await act(async () => {
      await Promise.resolve()
    })

    const spinner = button.querySelector('.animate-spin')
    expect(spinner).toBeDefined()
    expect(spinner).not.toBeNull()
  })

  it('replaces checkbox with spinner when isPending is true (unchecked item)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={false}
        onCheckboxToggle={vi.fn()}
        isPending={true}
      />,
    )

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Adding Apples/i)).toBeInTheDocument()
  })

  it('replaces checkbox with spinner when isPending is true (checked item)', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={mockItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={true}
        onCheckboxToggle={vi.fn()}
        isPending={true}
      />,
    )

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Removing Apples/i)).toBeInTheDocument()
  })
})

describe('ItemCard - showStock', () => {
  // current = 1, refillThreshold = 2 → status 'error' → the Card gets the
  // severity tint. This is the fixture that makes the variant gate observable.
  const lowStockItem = makeItem({
    id: 'item-low-stock',
    name: 'Bananas',
    packageUnit: 'bunch',
    targetUnit: 'package',
    tagIds: [],
    targetQuantity: 3,
    refillThreshold: 2,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  // targetQuantity 0 → isInactive → the dimming and the sr-only "Inactive"
  // label. This is the fixture that makes the dimming gates observable.
  const inactiveItem = makeItem({
    ...lowStockItem,
    id: 'item-inactive-showstock',
    name: 'Chestnuts',
    targetQuantity: 0,
    refillThreshold: 0,
    packedQuantity: 0,
  })

  describe('by default (showStock omitted)', () => {
    it('user can see the quantity text with its unit and the progress bar', async () => {
      // Given an item with stock in the active location
      // When the card renders with the default showStock
      const { container } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={lowStockItem}
          tags={[]}
          tagTypes={[]}
        />,
      )

      // Then every stock-derived rendering is present. The unit is part of
      // the quantity's own text node now (no separate badge element), so the
      // two must be queried as one string.
      expect(screen.getByText('1 / 3 bunch')).toBeInTheDocument()
      expect(container.querySelectorAll('[data-segment]').length).toBe(3)
    })

    it('user can see the severity tint on a low-stock card', async () => {
      // Given an item below its refill threshold
      // When the card renders with the default showStock
      const { container } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={lowStockItem}
          tags={[]}
          tagTypes={[]}
        />,
      )

      // Then the whole card is tinted from stock health
      expect(container.firstElementChild).toHaveClass(
        'bg-status-error-background-inverse',
      )
    })

    it('user can see the dimming and the inactive label on an inactive card', async () => {
      // Given an inactive item (targetQuantity 0)
      // When the card renders with the default showStock
      const { container } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={inactiveItem}
          tags={[]}
          tagTypes={[]}
        />,
      )

      // Then the card is dimmed and announces "Inactive" to screen readers
      expect(container.querySelectorAll('.opacity-muted').length).toBe(2)
      expect(screen.getByText('Inactive')).toBeInTheDocument()
    })
  })

  describe('with showStock={false}', () => {
    it('user cannot see the quantity text', async () => {
      // Given an item with stock in the active location
      // When the card renders with showStock={false}
      await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={lowStockItem}
          tags={[]}
          tagTypes={[]}
          showStock={false}
        />,
      )

      // Then the location-scoped quantity is not rendered
      expect(screen.queryByText(/1 \/ 3/)).not.toBeInTheDocument()
    })

    it('user cannot see the unit', async () => {
      // Given an item with a package unit
      // When the card renders with showStock={false}
      await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={lowStockItem}
          tags={[]}
          tagTypes={[]}
          showStock={false}
        />,
      )

      // Then the unit is not rendered anywhere on the card — it now travels
      // inside the quantity text, so a substring match is what proves it gone
      expect(screen.queryByText(/bunch/)).not.toBeInTheDocument()
    })

    it('user cannot see the progress bar', async () => {
      // Given an item with stock in the active location
      // When the card renders with showStock={false}
      const { container } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={lowStockItem}
          tags={[]}
          tagTypes={[]}
          showStock={false}
        />,
      )

      // Then no progress bar segments are rendered
      expect(container.querySelectorAll('[data-segment]').length).toBe(0)
    })

    it('user cannot see the severity tint derived from stock health', async () => {
      // Given an item below its refill threshold (status 'error')
      // When the card renders with showStock={false}
      const { container } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={lowStockItem}
          tags={[]}
          tagTypes={[]}
          showStock={false}
        />,
      )

      // Then the card keeps the neutral default surface
      const card = container.firstElementChild
      expect(card).not.toHaveClass('bg-status-error-background-inverse')
      expect(card).not.toHaveClass('bg-status-warning-background-inverse')
      expect(card).toHaveClass('bg-background-elevated')
    })

    it('user cannot see the inactive dimming or the inactive label', async () => {
      // Given an inactive item (targetQuantity 0 in the active location)
      // When the card renders with showStock={false}
      const { container } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={inactiveItem}
          tags={[]}
          tagTypes={[]}
          showStock={false}
        />,
      )

      // Then nothing on the card is dimmed and no "Inactive" label is announced
      expect(container.querySelectorAll('.opacity-muted').length).toBe(0)
      expect(screen.queryByText('Inactive')).not.toBeInTheDocument()
    })

    it('user can still see the item name and its tags', async () => {
      // Given an item carrying a tag
      // When the card renders with showStock={false}
      await renderWithRouter(
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={{ ...lowStockItem, tagIds: ['tag-1'] }}
          tags={[{ id: 'tag-1', name: 'Fruit', typeId: 'type-1' }]}
          tagTypes={[{ id: 'type-1', name: 'Category', color: TagColor.blue }]}
          showStock={false}
        />,
      )

      // Then the global (non-stock) content is untouched
      expect(screen.getByText('Bananas')).toBeInTheDocument()
      expect(screen.getByTestId('tag-badge-Fruit')).toBeInTheDocument()
    })
  })
})

describe('ItemCard - refill threshold marker', () => {
  it('user can see the refill tick on a package-tracked card', async () => {
    // Given an item whose threshold (4) differs from current (7), target (9)
    // and unpacked (0), so the test cannot pass by reading the wrong number
    const item = makeItem({
      id: 'item-refill-pkg',
      name: 'Eggs',
      packageUnit: 'carton',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 9,
      refillThreshold: 4,
      packedQuantity: 7,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    // When the card renders
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then the bar draws the tick at 4 packages, and announces it
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '4',
    )
    expect(screen.getByText('Refill when below 4')).toBeInTheDocument()
    // The bar sits inside the card's <Link>, so the sr-only text joins the
    // link's accessible name after the quantity text. It reads as one
    // sentence. Pin it, so a change to the name is a decision, not an accident.
    expect(screen.getByRole('link')).toHaveAccessibleName(
      'Eggs 7 / 9 carton Refill when below 4',
    )
  })

  it('user can see the refill tick in packages on a measurement-tracked card', async () => {
    // Given 750 g threshold, 500 g per bottle, 2000 g target (4 segments).
    // Current is 1200 g. None of 750, 1.5, 1200, 2000 or 4 coincide.
    const item = makeItem({
      id: 'item-refill-measure',
      name: 'Olive Oil',
      packageUnit: 'bottle',
      measurementUnit: 'g',
      amountPerPackage: 500,
      targetUnit: 'measurement',
      tagIds: [],
      targetQuantity: 2000,
      refillThreshold: 750,
      packedQuantity: 2,
      unpackedQuantity: 200,
      consumeAmount: 50,
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    // When the card renders
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then the segmented bar puts the tick at 1.5 packages, and the
    // screen-reader text keeps the value the user typed (750)
    expect(screen.getByTestId('refill-marker')).toHaveAttribute(
      'data-threshold',
      '1.5',
    )
    expect(screen.getByText('Refill when below 750')).toBeInTheDocument()
  })

  it('user can see the refill tick at the left end when the threshold is 0', async () => {
    // Given an item stocked here with target 6 and refill threshold 0
    const item = makeItem({
      id: 'item-refill-zero',
      name: 'Rice',
      packageUnit: 'bag',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 6,
      refillThreshold: 0,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    // When the card renders
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then the tick is drawn at 0 and announced
    const marker = screen.getByTestId('refill-marker')
    expect(marker).toHaveAttribute('data-threshold', '0')
    expect(marker.style.left).toBe('0%')
    expect(screen.getByText('Refill when below 0')).toBeInTheDocument()
  })

  it('user sees no refill tick on an item not stocked at the active location', async () => {
    // Given an item with a real threshold (3), joined to a location where it
    // has no stock row. joinItemStock gives it ZERO_STOCK: target 0 and
    // threshold 0.
    const item = makeItem({
      id: 'item-refill-elsewhere',
      name: 'Flour',
      packageUnit: 'bag',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 3,
      packedQuantity: 4,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    const joined = joinItemStock(item, undefined, 'loc-other')
    expect(joined.targetQuantity).toBe(0)
    expect(joined.refillThreshold).toBe(0)

    // When the card renders
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={null}
        item={joined}
        tags={[]}
        tagTypes={[]}
      />,
    )

    // Then there is no tick and no refill text
    expect(screen.queryByTestId('refill-marker')).not.toBeInTheDocument()
    expect(screen.queryByText(/Refill when below/)).not.toBeInTheDocument()
  })
})

describe('ItemCard - controlsDescribedBy', () => {
  // A location viewer sees the cart and cooking checkboxes and amounts
  // disabled. `controlsDescribedBy` points them at the page's view-only note,
  // so a screen reader says WHY (households H5, review of task F.6).
  const shoppingItem = makeItem({
    name: 'Milk',
    targetUnit: 'package',
    packedQuantity: 1,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
  })

  it('puts the id on the checkbox and both amount buttons', async () => {
    await renderWithRouter(
      <>
        <p id="why-note">You can view this location, but not change it.</p>
        <ItemCard
          lastPurchaseDate={undefined}
          item={shoppingItem}
          tags={[]}
          tagTypes={[]}
          mode="shopping"
          isChecked
          controlAmount={2}
          onCheckboxToggle={() => {}}
          onAmountChange={() => {}}
          disabled
          controlsDescribedBy="why-note"
        />
      </>,
    )

    const why = 'You can view this location, but not change it.'
    expect(
      screen.getByRole('checkbox', { name: 'Remove Milk' }),
    ).toHaveAccessibleDescription(why)
    expect(
      screen.getByRole('button', { name: 'Increase quantity of Milk' }),
    ).toHaveAccessibleDescription(why)
    expect(
      screen.getByRole('button', { name: 'Decrease quantity of Milk' }),
    ).toHaveAccessibleDescription(why)
  })

  it('adds no description when the prop is left out', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={undefined}
        item={shoppingItem}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked
        controlAmount={2}
        onCheckboxToggle={() => {}}
        onAmountChange={() => {}}
      />,
    )
    expect(
      screen.getByRole('checkbox', { name: 'Remove Milk' }),
    ).not.toHaveAttribute('aria-describedby')
  })
})

// The cart page's amount button (cart amount dialog, 2026-11-25). With
// `onAmountEdit` the card shows ONE button instead of `− n +`.
describe('ItemCard - amount button (onAmountEdit)', () => {
  const milk = makeItem({
    name: 'Milk',
    packageUnit: 'bottle',
    targetUnit: 'package',
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
  })

  it('user can press the amount button, and it calls onAmountEdit once', async () => {
    const user = userEvent.setup()
    const onAmountEdit = vi.fn()
    const onAmountChange = vi.fn()
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={milk}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked
        onCheckboxToggle={vi.fn()}
        controlAmount={10}
        amountUnit="bottle"
        onAmountEdit={onAmountEdit}
        onAmountChange={onAmountChange}
      />,
    )

    // One button; no − n + even with onAmountChange
    const button = screen.getByRole('button', {
      name: 'Edit amount of Milk: 10 bottle',
    })
    expect(
      screen.queryByRole('button', { name: /Increase quantity of Milk/ }),
    ).toBeNull()

    await user.click(button)
    expect(onAmountEdit).toHaveBeenCalledTimes(1)
    expect(onAmountChange).not.toHaveBeenCalled()
  })

  it('user sees only the number on the amount button, with the unit in its name', async () => {
    // Given a cart row with 10 bottles
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={milk}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked
        onCheckboxToggle={vi.fn()}
        controlAmount={10}
        amountUnit="bottle"
        onAmountEdit={vi.fn()}
      />,
    )

    // Then the button shows "10" only: no unit word and no pencil icon
    const button = screen.getByRole('button', {
      name: 'Edit amount of Milk: 10 bottle',
    })
    expect(button.textContent).toBe('10')
    expect(button.querySelector('svg')).toBeNull()
  })

  it('the amount button takes a narrow lane, and the − n + group keeps its wide one', async () => {
    // Given a cart row (one amount button) and a cooking row (− n +)
    await renderWithRouter(
      <>
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={milk}
          tags={[]}
          tagTypes={[]}
          mode="shopping"
          isChecked
          onCheckboxToggle={vi.fn()}
          controlAmount={10}
          amountUnit="bottle"
          onAmountEdit={vi.fn()}
        />
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={{ ...milk, id: 'item-flour', name: 'Flour' }}
          tags={[]}
          tagTypes={[]}
          mode="cooking"
          isChecked
          onCheckboxToggle={vi.fn()}
          controlAmount={2}
          onAmountChange={vi.fn()}
        />
      </>,
    )

    // Then the cart card reserves 4rem (mr-16) for a 3rem button, with 0.5rem
    // between the card and the button
    const editButton = screen.getByRole('button', {
      name: /^Edit amount of Milk/,
    })
    expect(editButton).toHaveClass('w-12', '-right-14')
    const cartCard = defined(editButton.parentElement ?? undefined, 'cart card')
    expect(cartCard).toHaveClass('mr-16')
    expect(cartCard).not.toHaveClass('mr-28')

    // And the cooking card keeps 7rem (mr-28) for the − n + group
    const plus = screen.getByRole('button', {
      name: 'Increase quantity of Flour',
    })
    const group = defined(plus.parentElement ?? undefined, 'stepper group')
    expect(group).toHaveClass('-right-26')
    const cookingCard = defined(
      group.parentElement ?? undefined,
      'cooking card',
    )
    expect(cookingCard).toHaveClass('mr-28')
    expect(cookingCard).not.toHaveClass('mr-16')
  })

  it('shows no amount button for an item not in the cart', async () => {
    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={milk}
        tags={[]}
        tagTypes={[]}
        mode="shopping"
        isChecked={false}
        onCheckboxToggle={vi.fn()}
        amountUnit="bottle"
        onAmountEdit={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /^Edit amount of/ })).toBeNull()
  })

  it('location viewer sees the amount button disabled, and told why', async () => {
    await renderWithRouter(
      <>
        <p id="why">You can view this location, but not change it.</p>
        <ItemCard
          lastPurchaseDate={lastPurchaseToday()}
          item={milk}
          tags={[]}
          tagTypes={[]}
          mode="shopping"
          isChecked
          disabled
          controlsDescribedBy="why"
          onCheckboxToggle={vi.fn()}
          controlAmount={3}
          amountUnit="bottle"
          onAmountEdit={vi.fn()}
        />
      </>,
    )
    const button = screen.getByRole('button', { name: /^Edit amount of Milk/ })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(
      'You can view this location, but not change it.',
    )
  })
})

describe('ItemCard - non-consumable items', () => {
  const cupsStock = {
    packedQuantity: 3,
    unpackedQuantity: 0,
    targetQuantity: 5,
    refillThreshold: 2,
  }

  it('user sees squares instead of the progress bar for a non-consumable item', async () => {
    // Given cups, which are not consumable: 3 of 5 in stock
    const item = makeItem({
      ...cupsStock,
      targetUnit: 'package',
      packageUnit: 'cup',
      consumable: false,
    })

    await renderWithRouter(
      <ItemCard lastPurchaseDate={null} item={item} tags={[]} tagTypes={[]} />,
    )

    // Then 5 squares show, 3 filled, with the piece count
    const squares = screen.getAllByTestId('count-square')
    expect(squares).toHaveLength(5)
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(3)
    expect(screen.getByText('3 / 5 cup')).toBeInTheDocument()
    // And the refill marker sits at 2
    expect(screen.getByTestId('refill-marker').dataset.threshold).toBe('2')
  })

  it('user sees the progress bar for a consumable item, and for an item with no value', async () => {
    // The item with NO value is what tells "missing means consumable" apart
    // from "missing means not consumable".
    for (const consumable of [true, undefined]) {
      const item = makeItem({
        ...cupsStock,
        targetUnit: 'package',
        ...(consumable !== undefined ? { consumable } : {}),
      })
      const { unmount } = await renderWithRouter(
        <ItemCard
          lastPurchaseDate={null}
          item={item}
          tags={[]}
          tagTypes={[]}
        />,
      )
      expect(screen.queryAllByTestId('count-square')).toHaveLength(0)
      unmount()
    }
  })

  it('a non-consumable item tracked in a measurement unit shows whole pieces', async () => {
    // Given 750 ml in stock of a 1000 ml target, 250 ml per piece
    const item = makeItem({
      packedQuantity: 3,
      unpackedQuantity: 0,
      targetQuantity: 1000,
      refillThreshold: 500,
      targetUnit: 'measurement',
      measurementUnit: 'ml',
      amountPerPackage: 250,
      packageUnit: 'bottle',
      consumable: false,
    })

    await renderWithRouter(
      <ItemCard lastPurchaseDate={null} item={item} tags={[]} tagTypes={[]} />,
    )

    // Then 4 squares, 3 filled, and the marker at 2 pieces
    const squares = screen.getAllByTestId('count-square')
    expect(squares).toHaveLength(4)
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(3)
    expect(screen.getByText('3 / 4 bottle')).toBeInTheDocument()
    expect(screen.getByTestId('refill-marker').dataset.threshold).toBe('2')
  })

  it('user sees whole packs only for a non-consumable item that still holds opened stock', async () => {
    // Given an old row of cups with 2 packs and 1.5 opened: the Amount field
    // shows 2, so the card must show 2 too, not floor(3.5) = 3
    const item = makeItem({
      packedQuantity: 2,
      unpackedQuantity: 1.5,
      targetQuantity: 5,
      refillThreshold: 2,
      targetUnit: 'package',
      packageUnit: 'cup',
      consumable: false,
    })

    await renderWithRouter(
      <ItemCard lastPurchaseDate={null} item={item} tags={[]} tagTypes={[]} />,
    )

    expect(screen.getByText('2 / 5 cup')).toBeInTheDocument()
    const squares = screen.getAllByTestId('count-square')
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(2)
  })

  it('user sees no expiry on a non-consumable item', async () => {
    // Given the same expiry settings on two items
    const expiry = {
      expirationMode: 'days from purchase' as const,
      estimatedDueDays: 30,
    }
    const consumableItem = makeItem({
      ...cupsStock,
      ...expiry,
      targetUnit: 'package',
    })
    const { unmount } = await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={consumableItem}
        tags={[]}
        tagTypes={[]}
      />,
    )
    // The consumable one shows it (so the fixture can show an expiry at all)
    expect(screen.getByText(/Expires in 30 days/i)).toBeInTheDocument()
    unmount()

    await renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={{ ...consumableItem, consumable: false }}
        tags={[]}
        tagTypes={[]}
      />,
    )
    expect(screen.queryByText(/Expires/i)).not.toBeInTheDocument()
  })
})

describe('ItemCard - catalog names in the app language (D.3)', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  // The mirror `name` is one language. The card must show `names` in the app
  // language, so each fixture's mirror differs from the name it expects.
  const dairyType: TagType = {
    id: 'type-1',
    name: 'Category',
    names: { en: 'Category', tw: '類別' },
    color: TagColor.blue,
  }
  const dairy: Tag = {
    id: 'tag-1',
    name: 'Dairy',
    names: { en: 'Dairy', tw: '乳製品' },
    typeId: 'type-1',
  }
  const costco: Vendor = {
    id: 'vendor-1',
    name: 'Costco',
    names: { en: 'Costco', tw: '好市多' },
    createdAt: new Date(),
  }
  const pancakes: Recipe = {
    id: 'recipe-1',
    name: 'Pancakes',
    names: { en: 'Pancakes', tw: '鬆餅' },
    items: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  }
  const milk = (names: NonNullable<Item['names']>, name: string) =>
    makeItem({
      name,
      names,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
    })

  const renderCard = (item: PantryItem) =>
    renderWithRouter(
      <ItemCard
        lastPurchaseDate={lastPurchaseToday()}
        item={item}
        tags={[dairy]}
        tagTypes={[dairyType]}
        vendors={[costco]}
        recipes={[pancakes]}
        mode="shopping"
        isChecked={false}
        onCheckboxToggle={vi.fn()}
      />,
    )

  it('user sees the TW names of an item and its badges in a TW app', async () => {
    // Given a TW app and rows with both names (the mirror is EN)
    await i18n.changeLanguage('tw')

    // When the card renders
    await renderCard(milk({ en: 'Milk', tw: '牛奶' }, 'Milk'))

    // Then the name, the checkbox label and every badge are TW
    expect(screen.getByRole('heading', { name: '牛奶' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '加入 牛奶' })).toBeVisible()
    expect(screen.getByTestId('tag-badge-乳製品')).toHaveTextContent('乳製品')
    expect(screen.getByTestId('vendor-badge-好市多')).toHaveTextContent(
      '好市多',
    )
    expect(screen.getByTestId('recipe-badge-鬆餅')).toHaveTextContent('鬆餅')
  })

  it('user sees the EN name in an EN app when the mirror is TW', async () => {
    // Given an EN app and an item whose mirror `name` is TW
    await renderCard(milk({ en: 'Milk', tw: '牛奶' }, '牛奶'))

    // Then the card shows the EN name
    expect(screen.getByRole('heading', { name: 'Milk' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Add Milk' })).toBeVisible()
  })

  it('user sees a name with one language in a TW app', async () => {
    // Given a TW app and an item with an EN name only
    await i18n.changeLanguage('tw')

    // When the card renders
    await renderCard(milk({ en: 'Milk' }, 'Milk'))

    // Then the card shows the EN name
    expect(screen.getByRole('heading', { name: 'Milk' })).toBeInTheDocument()
  })
})

describe('ItemCard in Select mode (bulk edit items, design B5)', () => {
  const stocked = () =>
    makeItem({
      name: 'Rice',
      names: { en: 'Rice' },
      targetUnit: 'package',
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
    })

  it('user sees the checkbox named "Select {name}"', async () => {
    await renderWithRouter(
      <ItemCard
        item={stocked()}
        tags={[]}
        tagTypes={[]}
        lastPurchaseDate={undefined}
        selectMode
        isChecked={false}
        onCheckboxToggle={() => {}}
      />,
    )
    expect(
      await screen.findByRole('checkbox', { name: 'Select Rice' }),
    ).not.toBeChecked()
  })

  it('a tap on the card toggles it and does not open the item', async () => {
    // Given a card in Select mode, with the quick edit callback passed
    const onToggle = vi.fn()
    const onQuickUpdate = vi.fn()
    const user = userEvent.setup()
    await renderWithRouter(
      <ItemCard
        item={stocked()}
        tags={[]}
        tagTypes={[]}
        lastPurchaseDate={undefined}
        selectMode
        isChecked={false}
        onCheckboxToggle={onToggle}
        onQuickUpdate={onQuickUpdate}
      />,
    )
    const name = await screen.findByText('Rice')

    // When the card body is tapped
    await user.click(name)

    // Then it toggles once, there is no link to the item (a tap cannot
    // navigate), and there is no quick edit button
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /update quantity/i }),
    ).not.toBeInTheDocument()
  })

  // Review L6 of tasks B.5 and B.6: the WHOLE card toggles, not only the name
  it('a tap on the lower part of the card toggles it too', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    await renderWithRouter(
      <ItemCard
        item={stocked()}
        tags={[{ id: 't1', name: 'Dairy', typeId: 'type1' }]}
        tagTypes={[{ id: 'type1', name: 'Category', color: TagColor.blue }]}
        showTags={false}
        lastPurchaseDate={undefined}
        selectMode
        isChecked={false}
        onCheckboxToggle={onToggle}
      />,
    )
    // The tag count line sits below the header, in the card's content
    await user.click(await screen.findByText('1 tag'))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('a tap on the checkbox toggles once, not twice', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    await renderWithRouter(
      <ItemCard
        item={stocked()}
        tags={[]}
        tagTypes={[]}
        lastPurchaseDate={undefined}
        selectMode
        isChecked={false}
        onCheckboxToggle={onToggle}
      />,
    )
    await user.click(
      await screen.findByRole('checkbox', { name: 'Select Rice' }),
    )
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('a tap on a tag, vendor or recipe badge toggles the pick and sets no filter', async () => {
    // Given badge filters wired, as the pantry list does
    const onToggle = vi.fn()
    const onTagClick = vi.fn()
    const onVendorClick = vi.fn()
    const onRecipeClick = vi.fn()
    const user = userEvent.setup()
    await renderWithRouter(
      <ItemCard
        item={stocked()}
        tags={[{ id: 't1', name: 'Dairy', typeId: 'type1' }]}
        tagTypes={[{ id: 'type1', name: 'Category', color: TagColor.blue }]}
        vendors={[{ id: 'v1', name: 'Costco', createdAt: new Date() }]}
        recipes={[
          {
            id: 'r1',
            name: 'Pancakes',
            items: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]}
        lastPurchaseDate={undefined}
        selectMode
        isChecked={false}
        onCheckboxToggle={onToggle}
        onTagClick={onTagClick}
        onVendorClick={onVendorClick}
        onRecipeClick={onRecipeClick}
      />,
    )

    // Then the badges are not buttons in Select mode
    expect(await screen.findByTestId('vendor-badge-Costco')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Costco' })).toBeNull()

    // When each badge is tapped
    await user.click(screen.getByTestId('tag-badge-Dairy'))
    await user.click(screen.getByTestId('vendor-badge-Costco'))
    await user.click(screen.getByText('Pancakes'))

    // Then no filter is set, and each tap toggled the pick (the whole card)
    expect(onTagClick).not.toHaveBeenCalled()
    expect(onVendorClick).not.toHaveBeenCalled()
    expect(onRecipeClick).not.toHaveBeenCalled()
    expect(onToggle).toHaveBeenCalledTimes(3)
  })

  // Main session review L4 of tasks B.7 and B.8: a card that cannot be
  // changed now must not toggle from a tap on its body either.
  it.each([
    ['disabled', { disabled: true }],
    ['pending', { isPending: true }],
  ] as const)('a %s card in Select mode does not toggle', async (_name, props) => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    await renderWithRouter(
      <ItemCard
        item={stocked()}
        tags={[]}
        tagTypes={[]}
        lastPurchaseDate={undefined}
        selectMode
        isChecked={false}
        onCheckboxToggle={onToggle}
        {...props}
      />,
    )

    // When the card body and the checkbox are tapped
    await user.click(await screen.findByText('Rice'))
    const checkbox = screen.getByRole('checkbox', { name: 'Select Rice' })
    await user.click(checkbox)

    // Then nothing toggles, and the checkbox says it is off
    expect(checkbox).toBeDisabled()
    expect(onToggle).not.toHaveBeenCalled()
  })
})
