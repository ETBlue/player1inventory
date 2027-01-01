// `MoveStockAction` in CLOUD mode: the request it sends for a move INTO the
// picked place (owner request 2027-01-01). The generated Apollo hooks are
// replaced by `cloudServerStub`, so the real cloud branch of `useMoveStock`
// runs and the request is recorded with its variables.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
} from '@/hooks/useActiveLocation'
import { CLOUD_LOCATIONS, LOC_A, LOC_B } from '@/test/cloudFixtures'
import {
  cloudServer,
  resetCloudServer,
  seedCloudHousehold,
} from '@/test/cloudServerStub'
import type { PantryItem } from '@/types'
import { MoveStockAction } from './MoveStockAction'

vi.mock('@/apollo/refetchAfterWrite', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefetchAfterWrite: () => ({
    refetchAfterWrite: async () => {},
    isRefetching: false,
  }),
}))

vi.mock('@/generated/graphql', async (importOriginal) => {
  const { stubGeneratedHooks } = await import('@/test/cloudServerStub')
  return stubGeneratedHooks(await importOriginal())
})

function wrap(children: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>{children}</ActiveLocationProvider>
    </QueryClientProvider>
  )
}

// Each row has its own `updatedAt`, so the test sees which one is sent
const KITCHEN_UPDATED = '2027-01-01T08:00:00.000Z'
const GARAGE_UPDATED = '2027-01-01T09:30:00.000Z'
const NOW = new Date('2027-01-01T00:00:00Z')

function row(locationId: string, packedQuantity: number, updatedAt: string) {
  return {
    __typename: 'ItemStock',
    id: `stock-${locationId}`,
    itemId: 'item-rice',
    locationId,
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity,
    unpackedQuantity: 0,
    dueDate: null,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt,
  }
}

// Rice, picked at Cloud Kitchen, which holds none
const RICE: PantryItem = {
  id: 'item-rice',
  name: 'rice',
  names: { en: 'rice' },
  tagIds: [],
  vendorIds: [],
  targetUnit: 'package',
  consumeAmount: 1,
  consumable: true,
  expirationMode: 'disabled',
  targetQuantity: 4,
  refillThreshold: 1,
  packedQuantity: 0,
  unpackedQuantity: 0,
  locationId: LOC_A,
  createdAt: NOW,
  updatedAt: NOW,
}

describe('MoveStockAction — cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    resetCloudServer()
    seedCloudHousehold(CLOUD_LOCATIONS)
    // Cloud Kitchen holds 0, Cloud Garage 3
    cloudServer.queries.useItemStocksForItemQuery = {
      itemStocksForItem: [
        row(LOC_A, 0, KITCHEN_UPDATED),
        row(LOC_B, 3, GARAGE_UPDATED),
      ],
    }
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  it('user moving stock into the picked place sends the real source and its row time', async () => {
    // Given the Move button of Cloud Kitchen, which holds no rice
    const user = userEvent.setup()
    const onMoved = vi.fn()
    render(
      wrap(
        <MoveStockAction item={RICE} locationId={LOC_A} onMoved={onMoved} />,
      ),
    )

    // When the user moves 2 packs from Cloud Garage into Cloud Kitchen
    await user.click(
      await screen.findByRole('button', {
        name: 'Move rice into Cloud Kitchen',
      }),
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('combobox', { name: 'Move from' }),
    )
    await user.click(screen.getByRole('option', { name: 'Cloud Garage' }))
    const more = within(dialog).getByRole('button', {
      name: /increase packed/i,
    })
    await user.click(more)
    await user.click(more)
    await user.click(within(dialog).getByRole('button', { name: 'Move' }))

    // Then one request went out: from Cloud Garage to Cloud Kitchen, with
    // the Garage row's time as the source guard and the Kitchen row's as
    // the target guard
    await waitFor(() => expect(onMoved).toHaveBeenCalled())
    expect(cloudServer.calls.useMoveStockMutation).toStrictEqual([
      {
        input: {
          itemId: 'item-rice',
          fromLocationId: LOC_B,
          toLocationId: LOC_A,
          packedQuantity: 2,
          unpackedQuantity: 0,
          fromBaseUpdatedAt: GARAGE_UPDATED,
          toBaseUpdatedAt: KITCHEN_UPDATED,
        },
      },
    ])
  })
})
