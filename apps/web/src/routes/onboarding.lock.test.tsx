// The form lock of the onboarding overview (form lock plan, task 5): from
// the press of Confirm until the import settles, every button and the stock
// box are off. The import is a fake here, so the test decides when it ends.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'

const setup = vi.hoisted(() => ({
  mutateAsync: vi.fn<(input: unknown) => Promise<void>>(),
  isError: false,
}))
vi.mock('@/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks')>()
  return {
    ...real,
    useOnboardingSetup: () => ({
      mutateAsync: setup.mutateAsync,
      isPending: false,
      isError: setup.isError,
      error: null,
    }),
  }
})

function renderOnboarding() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/onboarding'] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

beforeEach(async () => {
  setup.mutateAsync.mockReset()
  setup.isError = false
  await db.items.clear()
  await db.itemStocks.clear()
  await db.vendors.clear()
})

afterEach(() => {
  localStorage.clear()
})

async function openOverviewWithMilk() {
  const user = userEvent.setup()
  await user.click(
    await screen.findByRole(
      'button',
      { name: 'Choose from a template...' },
      APP_LOAD_WAIT,
    ),
  )
  await user.click(screen.getByRole('button', { name: /^\d+ items/i }))
  await user.click(
    await screen.findByRole('checkbox', { name: 'Add Milk' }, APP_LOAD_WAIT),
  )
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await screen.findByRole(
    'checkbox',
    { name: /Also stock them at/ },
    APP_LOAD_WAIT,
  )
  return user
}

describe('onboarding overview while the import runs', () => {
  it(
    'user sees every button and the stock box off while the import waits',
    APP_TEST_TIMEOUT,
    async () => {
      // Given an import that does not end yet
      setup.mutateAsync.mockImplementation(() => new Promise(() => {}))
      renderOnboarding()
      const user = await openOverviewWithMilk()

      // When the user presses Confirm
      await user.click(screen.getByRole('button', { name: 'Confirm' }))

      // Then the two rows, Back, the stock box and Confirm are off
      expect(screen.getByRole('button', { name: /^\d+ items/i })).toBeDisabled()
      expect(
        screen.getByRole('button', { name: /^\d+ vendors/i }),
      ).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
      expect(
        screen.getByRole('checkbox', { name: /Also stock them at/ }),
      ).toBeDisabled()
      const confirm = screen.getByRole('button', { name: 'Confirm' })
      expect(confirm).toBeDisabled()
      expect(confirm.querySelector('.animate-spin')).not.toBeNull()
      expect(setup.mutateAsync).toHaveBeenCalledTimes(1)
    },
  )

  it(
    'user whose import fails can change the choice and confirm again',
    APP_TEST_TIMEOUT,
    async () => {
      // Given an import that will fail, then one that works
      let fail: (err: unknown) => void = () => {}
      setup.mutateAsync
        .mockImplementationOnce(
          () =>
            new Promise<void>((_resolve, reject) => {
              fail = reject
            }),
        )
        .mockResolvedValueOnce(undefined)
      const router = renderOnboarding()
      const user = await openOverviewWithMilk()
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      const box = screen.getByRole('checkbox', { name: /Also stock them at/ })
      expect(box).toBeDisabled()

      // When the import fails
      await act(async () => {
        fail(new Error('refused'))
      })

      // Then the overview works again: the stock box can be turned off,
      // and a second Confirm goes to the pantry
      expect(box).toBeEnabled()
      await user.click(box)
      await user.click(screen.getByRole('button', { name: 'Confirm' }))
      expect(setup.mutateAsync).toHaveBeenLastCalledWith(
        expect.objectContaining({ stockAt: undefined }),
      )
      await waitFor(
        () => expect(router.state.location.pathname).toBe('/'),
        APP_LOAD_WAIT,
      )
    },
  )
})
