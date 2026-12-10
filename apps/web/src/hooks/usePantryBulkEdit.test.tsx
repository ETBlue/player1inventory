import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// Esc ends Select mode (bulk edit polish, decisions BP11 and BP12; owner
// answer P4). Through the real Pantry list route, with local data (Dexie).
// An Escape that something else used (a dialog, a menu, the search text)
// does not end Select mode: that one is marked with `preventDefault`.

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
  ])
  sessionStorage.clear()
  localStorage.setItem('e2e-skip-onboarding', 'true')
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  localStorage.removeItem('e2e-skip-onboarding')
  vi.restoreAllMocks()
})

function renderPantry() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

function makeItem(name: string) {
  return createItem(
    {
      name,
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
    },
    DEFAULT_LOCATION_ID,
  )
}

const selectToggle = () => screen.getByRole('button', { name: 'Select' })
const selectBar = () => screen.queryByRole('region', { name: 'Selected items' })

/** Two items, the Pantry list open, Select mode on, Milk picked */
async function startSelectMode() {
  await makeItem('Milk')
  await makeItem('Bread')
  const user = userEvent.setup()
  renderPantry()
  // The first wait after a full-app render: on a loaded machine the first
  // render of a worker took 1145 to 1440 ms, more than the 1000 ms default
  // (issue #544; see `test/appLoad.ts`)
  await user.click(
    await screen.findByRole('button', { name: 'Select' }, APP_LOAD_WAIT),
  )
  await user.click(screen.getByText('Milk'))
  expect(selectBar()).not.toBeNull()
  return user
}

describe('Esc in Select mode', APP_TEST_TIMEOUT, () => {
  it('user leaves Select mode with Esc, and the focus goes to the Select toggle', async () => {
    // Given Select mode, with the focus on a card checkbox
    const user = await startSelectMode()
    screen.getByRole('checkbox', { name: 'Select Milk' }).focus()

    // When Esc is pressed
    await user.keyboard('{Escape}')

    // Then Select mode ends, and the focus is on the Select toggle
    expect(selectBar()).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Select Milk' })).toBeNull()
    expect(selectToggle()).toHaveFocus()
    expect(selectToggle()).toHaveAttribute('aria-pressed', 'false')
  })

  it('user clears the search text with the first Esc, and leaves Select mode with the second', async () => {
    // Given Select mode and "mi" typed in the search field
    const user = await startSelectMode()
    await user.click(screen.getByRole('button', { name: 'Toggle search' }))
    const input = await screen.findByPlaceholderText(/search items/i)
    await user.type(input, 'mi')
    expect(input).toHaveFocus()

    // When Esc is pressed once
    await user.keyboard('{Escape}')

    // Then the search is empty, and Select mode is still on
    expect(input).toHaveValue('')
    expect(selectBar()).not.toBeNull()

    // When Esc is pressed again, with the search empty
    await user.keyboard('{Escape}')

    // Then Select mode ends
    expect(selectBar()).toBeNull()
  })

  it('user closes the bulk edit dialog with Esc, and Select mode stays', async () => {
    // Given the bulk edit dialog open
    const user = await startSelectMode()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await screen.findByRole('dialog', { name: 'Edit 1 item' })

    // When Esc is pressed
    await user.keyboard('{Escape}')

    // Then the dialog closes, and Select mode is still on
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(selectBar()).not.toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Select Milk' })).toBeChecked()
  })

  it('user closes the sort menu with Esc, and Select mode stays', async () => {
    // Given the sort menu open (a Radix DropdownMenu)
    const user = await startSelectMode()
    await user.click(screen.getByRole('button', { name: 'Sort by criteria' }))
    await screen.findByRole('menu')

    // When Esc is pressed
    await user.keyboard('{Escape}')

    // Then the menu closes, and Select mode is still on
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(selectBar()).not.toBeNull()
  })

  it('an Esc that ends an input method composition does not end Select mode', async () => {
    await startSelectMode()
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true })
    expect(selectBar()).not.toBeNull()
  })

  it('the Safari Esc that ends a composition (keyCode 229) does not end Select mode', async () => {
    await startSelectMode()
    fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 229 })
    expect(selectBar()).not.toBeNull()
  })

  it('user who presses Cancel gets the focus on the Select toggle', async () => {
    const user = await startSelectMode()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(selectBar()).toBeNull()
    expect(selectToggle()).toHaveFocus()
  })

  it('Esc does nothing after Select mode ends: the listener is gone', async () => {
    // Given Select mode, ended with the Select toggle
    const user = await startSelectMode()
    await user.click(selectToggle())
    expect(selectBar()).toBeNull()

    // When the focus is on the search toggle and Esc is pressed
    const searchToggle = screen.getByRole('button', { name: 'Toggle search' })
    searchToggle.focus()
    await user.keyboard('{Escape}')

    // Then the focus stays there. A listener left behind would run the
    // Esc handler again, and it moves the focus to the Select toggle.
    expect(searchToggle).toHaveFocus()
    expect(screen.getByText('Milk')).toBeInTheDocument()
  })
})
