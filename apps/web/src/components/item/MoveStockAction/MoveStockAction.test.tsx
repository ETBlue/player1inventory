import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
import { MoveStockAction } from './MoveStockAction'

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
        <MoveStockAction
          item={item}
          sourceLocationId={house.id}
          onMoved={onMoved}
        />,
      ),
    )

    // When the user opens the dialog and picks Go bag, by its path
    await user.click(
      await screen.findByRole('button', { name: 'Move Water from House' }),
    )
    const dialog = await screen.findByRole('dialog')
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
        <MoveStockAction item={item} sourceLocationId={house.id} />
      </QueryClientProvider>,
    )

    // Then it is there at once, with no wait for a read
    const button = screen.getByRole('button', {
      name: 'Move Water from House',
    })
    // And it stays off until the rows are read: the move needs them
    expect(button).toBeDisabled()
    // And it turns on once the rows are read, with no hint under it
    await waitFor(() => expect(button).toBeEnabled())
    expect(button).not.toHaveAttribute('aria-describedby')
  })

  it('user sees no Move button where the source holds nothing', async () => {
    // Given water at House with 0 bottles, and 3 at Car
    const { house, car, item } = await setup()
    await upsertItemStock(item.id, house.id, { packedQuantity: 0 })
    const emptyHere = (await getItem(item.id, house.id)) as PantryItem
    const { rerender } = render(
      wrap(<MoveStockAction item={emptyHere} sourceLocationId={car.id} />),
    )

    // Then Car (3 bottles) has a Move button
    expect(
      await screen.findByRole('button', { name: 'Move Water from Car' }),
    ).toBeInTheDocument()

    // When the source is House (0 bottles)
    rerender(
      wrap(<MoveStockAction item={emptyHere} sourceLocationId={house.id} />),
    )

    // Then no Move button shows
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /^Move Water from/ }),
      ).not.toBeInTheDocument(),
    )
  })

  it('user sees why Move is off while the form has unsaved edits', async () => {
    // Given the button turned off by its form
    const { house, item } = await setup()
    render(
      wrap(
        <MoveStockAction
          item={item}
          sourceLocationId={house.id}
          disabled
          disabledHint="Save or discard your changes before you move stock."
        />,
      ),
    )

    // Then it is off and names the reason
    const button = await screen.findByRole('button', {
      name: 'Move Water from House',
    })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(
      'Save or discard your changes before you move stock.',
    )
    // And the reason sits to the right of the button, in one row that is
    // always two text lines tall, so the dialog keeps its height when the
    // reason comes and goes (owner review of #768)
    const hint = screen.getByText(
      'Save or discard your changes before you move stock.',
    )
    const row = button.parentElement as HTMLElement
    expect(hint.parentElement).toBe(row)
    expect(row).toHaveClass('flex', 'items-center', 'min-h-8')
    expect(hint).toHaveClass('leading-4')
  })
})
