// The "Nutrients" step of Settings › Add from template (catalog templates
// design 10.3.5; plan PR N3b, task N3.3), local data (Dexie). The template's
// "Brown Rice" has 3.6 g fibre and 7.54 g protein per 100 g; both reach the
// "contains" limit.
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { setItemNutrients } from '@/db/referenceOperations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/template'],
    }),
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
}

beforeEach(async () => {
  localStorage.removeItem('data-mode')
  await Promise.all(db.tables.map((table) => table.clear()))
  localStorage.setItem('onboarding-dismissed', 'true')
})

afterEach(() => localStorage.clear())

async function pickBrownRice(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole('button', { name: /^\d+ items/i }, APP_LOAD_WAIT),
  )
  await user.click(
    await screen.findByRole('checkbox', { name: 'Add Brown Rice' }),
  )
  await user.click(screen.getByRole('button', { name: 'Back' }))
}

const nutrientRow = () =>
  screen.findByRole('button', { name: /nutrient suggestions/i }, APP_LOAD_WAIT)

async function addAndWait(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /preview/i }))
  await user.click(await screen.findByRole('button', { name: 'Add' }))
  expect(
    await screen.findByRole(
      'heading',
      { name: 'Added from the template' },
      APP_LOAD_WAIT,
    ),
  ).toBeInTheDocument()
}

describe('Add from template: the Nutrients step', () => {
  it(
    'user can accept a nutrient for a picked item; Add writes only the accepted one',
    APP_TEST_TIMEOUT,
    async () => {
      const user = userEvent.setup()
      renderPage()
      // Given brown rice is picked
      await pickBrownRice(user)

      // When the user opens the Nutrients step and accepts fibre only
      await user.click(await nutrientRow())
      const rice = screen.getByRole('region', { name: 'Brown Rice' })
      expect(within(rice).getAllByText('Suggested: contains')).toHaveLength(2)
      await user.click(
        within(rice).getByRole('button', { name: /accept dietary fibre/i }),
      )
      expect(
        within(rice).getByRole('button', { name: /accept dietary fibre/i }),
      ).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'Back' }))

      // Then the overview counts one decision, and the preview says so
      expect(await nutrientRow()).toHaveTextContent('1 decided')
      await user.click(screen.getByRole('button', { name: /preview/i }))
      expect(
        await screen.findByText('Nutrients: 1 accepted, 0 declined.'),
      ).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))

      // When the user adds
      await addAndWait(user)

      // Then the new item has fibre, and nothing else
      const [item] = await db.items.toArray()
      await waitFor(async () =>
        expect(
          (await db.itemNutrients.toArray()).map((r) => [
            r.itemId,
            r.nutrientRef,
            r.level,
            r.amount,
          ]),
        ).toEqual([[item?.id, 'b:dietary-fibre', 'contains', 3.6]]),
      )
    },
  )

  it('nothing is linked without Accept', APP_TEST_TIMEOUT, async () => {
    const user = userEvent.setup()
    renderPage()
    // Given brown rice is picked, and its suggestions are shown but not decided
    await pickBrownRice(user)
    await user.click(await nutrientRow())
    expect(
      screen.getByRole('button', { name: /accept dietary fibre/i }),
    ).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'Back' }))

    // When the user adds
    await addAndWait(user)

    // Then the item is made, with no nutrient row at all
    expect(await db.items.count()).toBe(1)
    expect(await db.itemNutrients.count()).toBe(0)
  })

  it(
    'user sees the suggestions of an item the household has, never a declined one, and can decline another',
    APP_TEST_TIMEOUT,
    async () => {
      const user = userEvent.setup()
      // Given the household's brown rice, with fibre declined at the
      // template's amount
      const rice = await createItem(
        { names: { en: 'Brown Rice' }, tagIds: [] },
        'local',
        { catalogOnly: true },
      )
      await setItemNutrients(rice.id, [
        {
          nutrientRef: 'b:dietary-fibre',
          level: 'declined',
          amount: 3.6,
          unit: 'g',
          basis: '100g',
        },
      ])
      renderPage()

      // When the user opens the Nutrients step
      await user.click(await nutrientRow())

      // Then only protein is suggested for the household's brown rice
      expect(
        screen.getByRole('heading', {
          name: 'Nutrient suggestions for your items',
        }),
      ).toBeInTheDocument()
      const group = screen.getByRole('region', { name: 'Brown Rice' })
      expect(
        within(group).getByRole('button', { name: /accept protein/i }),
      ).toBeInTheDocument()
      expect(within(group).queryByText(/dietary fibre/i)).toBeNull()

      // When the user declines protein and adds
      await user.click(
        within(group).getByRole('button', { name: /decline protein/i }),
      )
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await addAndWait(user)

      // Then both rows are declined, and no item was added
      expect(await db.items.count()).toBe(1)
      await waitFor(async () =>
        expect(
          (await db.itemNutrients.toArray())
            .map((r) => [r.nutrientRef, r.level])
            .sort(),
        ).toEqual([
          ['b:dietary-fibre', 'declined'],
          ['b:protein', 'declined'],
        ]),
      )
    },
  )
})
