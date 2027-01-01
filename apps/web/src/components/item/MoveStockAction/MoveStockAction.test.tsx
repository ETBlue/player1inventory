import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shownOtherId } from '@/components/item/MoveStockDialog'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  getItem,
  getItemStock,
  getLocations,
  upsertItemStock,
} from '@/db/operations'
import type { PantryItem } from '@/types'
import { MoveStockAction, moveDirections } from './MoveStockAction'

// The Move… button with its real reads and write, local mode (Dexie). The
// dialog's own rules are in `MoveStockDialog.stories.test.tsx`.

function wrap(children: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

async function setup() {
  const house = await createLocation('House')
  const bag = await createLocation('Go bag', { parentId: house.id })
  const car = await createLocation('Car')
  const item = await createItem(
    {
      name: 'Water',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 10,
      refillThreshold: 2,
      packedQuantity: 6,
      unpackedQuantity: 0,
      consumeAmount: 1,
    },
    house.id,
  )
  // Car holds water too: it must not change when water moves to Go bag
  await upsertItemStock(item.id, car.id, { packedQuantity: 3 })
  const joined = (await getItem(item.id, house.id)) as PantryItem
  return { house, bag, car, item: joined }
}

describe('MoveStockAction (local)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
  })

  it('user can move stock into a sub-location from the Move button', async () => {
    // Given 6 bottles at House
    const user = userEvent.setup()
    const { house, bag, car, item } = await setup()
    const onMoved = vi.fn()
    render(
      wrap(
        <MoveStockAction item={item} locationId={house.id} onMoved={onMoved} />,
      ),
    )

    // When the user opens the dialog and picks Go bag, by its path
    await user.click(
      await screen.findByRole('button', {
        name: 'Move Water into or out of House',
      }),
    )
    const dialog = await screen.findByRole('dialog')
    // "Out of House" is picked first
    expect(
      within(dialog).getByRole('button', { name: 'Out of House' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('combobox', { name: 'Move to' }))
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    // Then House itself is not offered
    expect(options).toEqual(['House › Go bag', 'Car'])
    await user.click(screen.getByRole('option', { name: 'House › Go bag' }))

    // And moves 2 bottles
    const more = within(dialog).getByRole('button', {
      name: /increase packed/i,
    })
    await user.click(more)
    await user.click(more)
    await user.click(within(dialog).getByRole('button', { name: 'Move' }))

    // Then House keeps 4, Go bag has 2, and Car did not change
    await waitFor(() => expect(onMoved).toHaveBeenCalled())
    expect((await getItemStock(item.id, house.id))?.packedQuantity).toBe(4)
    expect((await getItemStock(item.id, bag.id))?.packedQuantity).toBe(2)
    expect((await getItemStock(item.id, car.id))?.packedQuantity).toBe(3)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('user sees the Move button in the first frame, before the stock rows load', async () => {
    // Given the page already read the locations (a pantry view does), but
    // not this item's rows at every location (bug 2026-12-31: the button
    // came in late and the quick edit dialog grew under the person's eyes)
    const { house, item } = await setup()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    queryClient.setQueryData(['locations'], await getLocations())

    // When the button mounts
    render(
      <QueryClientProvider client={queryClient}>
        <MoveStockAction item={item} locationId={house.id} />
      </QueryClientProvider>,
    )

    // Then it is there at once, with no wait for a read
    const button = screen.getByRole('button', {
      name: /^Move Water .*House$/,
    })
    // And it stays off until the rows are read: the move needs them
    expect(button).toBeDisabled()
    // And it turns on once the rows are read, with no hint under it
    await waitFor(() => expect(button).toBeEnabled())
    expect(button).not.toHaveAttribute('aria-describedby')
  })

  it('user can move stock into the picked place when it holds none', async () => {
    // Given water at House with 0 bottles, 3 at Car, none at Go bag
    const user = userEvent.setup()
    const { house, bag, car, item } = await setup()
    await upsertItemStock(item.id, house.id, { packedQuantity: 0 })
    const emptyHere = (await getItem(item.id, house.id)) as PantryItem
    const onMoved = vi.fn()
    render(
      wrap(
        <MoveStockAction
          item={emptyHere}
          locationId={house.id}
          onMoved={onMoved}
        />,
      ),
    )

    // Then House has a Move button for "into" only
    await user.click(
      await screen.findByRole('button', { name: 'Move Water into House' }),
    )
    const dialog = await screen.findByRole('dialog')

    // And the dialog opens on "into"; "Out of House" shows, off
    expect(
      within(dialog).getByRole('button', { name: 'Out of House' }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: 'Into House' }),
    ).toHaveAttribute('aria-pressed', 'true')
    // And "Move from" already shows Car, the first place with water, and
    // offers only Car (Go bag holds none)
    const from = within(dialog).getByRole('combobox', { name: 'Move from' })
    expect(from).toHaveTextContent('Car')
    await user.click(from)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Car',
    ])
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()

    // When the user moves all of Car's 3 bottles, with no pick of their own
    await user.click(within(dialog).getByRole('button', { name: 'Move all' }))
    await user.click(within(dialog).getByRole('button', { name: 'Move' }))

    // Then House has 3, Car 0, and Go bag did not change
    await waitFor(() => expect(onMoved).toHaveBeenCalled())
    expect((await getItemStock(item.id, house.id))?.packedQuantity).toBe(3)
    expect((await getItemStock(item.id, car.id))?.packedQuantity).toBe(0)
    expect(await getItemStock(item.id, bag.id)).toBeUndefined()
  })

  it('user sees no Move button when no move is possible', async () => {
    // Given water at House with 0 bottles, and no other place holds any
    const { house, car, item } = await setup()
    await upsertItemStock(item.id, house.id, { packedQuantity: 0 })
    await upsertItemStock(item.id, car.id, { packedQuantity: 0 })
    const emptyHere = (await getItem(item.id, house.id)) as PantryItem
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <MoveStockAction item={emptyHere} locationId={house.id} />
      </QueryClientProvider>,
    )

    // When the item's rows at every location are read (so the absence
    // below is not the loading state)
    await waitFor(() =>
      expect(
        queryClient.getQueryData(['itemStocks', item.id, 'all']),
      ).toHaveLength(2),
    )

    // Then no Move button shows at House
    expect(
      screen.queryByRole('button', { name: /^Move Water/ }),
    ).not.toBeInTheDocument()
  })

  it('user sees why Move is off while the form has unsaved edits', async () => {
    // Given the button turned off by its form
    const { house, item } = await setup()
    render(
      wrap(
        <MoveStockAction
          item={item}
          locationId={house.id}
          disabled
          disabledHint="Save or discard changes first."
        />,
      ),
    )

    // Then it is off and names the reason
    const button = await screen.findByRole('button', {
      name: 'Move Water into or out of House',
    })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('Save or discard changes first.')
    // And the reason sits to the right of the button, in the same row, on
    // one line, so the dialog keeps its height when the reason comes and
    // goes (owner review of #768)
    const hint = screen.getByText('Save or discard changes first.')
    const row = button.parentElement as HTMLElement
    expect(hint.parentElement).toBe(row)
    expect(row).toHaveClass('flex', 'items-center')
    expect(hint).toHaveClass('leading-4')
  })
})

describe('moveDirections', () => {
  const place = (id: string) => ({ locationId: id, label: id, name: id })
  const two = [place('a'), place('b')]

  it('gives "out" first when both are possible', () => {
    expect(
      moveDirections({
        canEditPlace: true,
        placeHolds: true,
        targets: two,
        sources: [place('a')],
      }),
    ).toEqual(['out', 'in'])
  })

  it('gives only "in" when the picked place holds none', () => {
    expect(
      moveDirections({
        canEditPlace: true,
        placeHolds: false,
        targets: two,
        sources: [place('a')],
      }),
    ).toEqual(['in'])
  })

  it('gives only "out" when no other place holds the item', () => {
    expect(
      moveDirections({
        canEditPlace: true,
        placeHolds: true,
        targets: two,
        sources: [],
      }),
    ).toEqual(['out'])
  })

  it('gives nothing when no move is possible', () => {
    // No other place may take it, and none holds it
    expect(
      moveDirections({
        canEditPlace: true,
        placeHolds: true,
        targets: [],
        sources: [],
      }),
    ).toEqual([])
    // Or the person may not change the picked place (a viewer)
    expect(
      moveDirections({
        canEditPlace: false,
        placeHolds: true,
        targets: two,
        sources: two,
      }),
    ).toEqual([])
  })
})

describe('shownOtherId', () => {
  const place = (id: string) => ({ locationId: id, label: id, name: id })

  it('"Move from" starts on the first place that holds stock', () => {
    expect(shownOtherId('in', null, [place('a'), place('b')])).toBe('a')
  })

  it('the place the person picked always wins', () => {
    expect(shownOtherId('in', 'b', [place('a'), place('b')])).toBe('b')
    expect(shownOtherId('out', 'b', [place('a'), place('b')])).toBe('b')
  })

  it('shows the first place when the rows come late, and nothing before', () => {
    // Before the rows of the other places are read: no place to show
    expect(shownOtherId('in', null, [])).toBeNull()
    // When they arrive, with no pick yet: the first one
    expect(shownOtherId('in', null, [place('c')])).toBe('c')
  })

  it('"Move to" has no start place', () => {
    expect(shownOtherId('out', null, [place('a')])).toBeNull()
  })
})
